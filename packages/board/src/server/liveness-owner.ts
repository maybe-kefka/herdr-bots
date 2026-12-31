import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { basename, join } from "node:path";
import { boardTaskDir } from "@herdr-bots/collab/paths";
import { hcGetTerminalAsync } from "@herdr-bots/hc/cli";
import { pendingTerminalDeliveries, readTerminalDelivery, waitForTerminalDeliveryAsync } from "@herdr-bots/hc/delivery";
import { currentTaskOwner } from "@herdr-bots/protocol/tasks";
import { enqueueDelivery, deliveryStatus } from "@herdr-bots/collab/queue";
import { listTasks, withTaskLocks, readTaskOrNull } from "@herdr-bots/collab/storage";
import { readJsonFile } from "@herdr-bots/collab/io";
import { listBoardItems } from "@herdr-bots/collab/asks";
import { publishDeliveries } from "@herdr-bots/collab/delivery";
import { isRecord, type BoardItem } from "../store/index.js";
import { runtimeEntries } from "../config/runtime-entries.js";
import { pendingEvents } from "@herdr-bots/collab/task-ack";
import { taskDigestRow, type DigestNotice } from "@herdr-bots/collab/task-context";
import { isIdleStatus, referencesTerminal, toTerminal, type LivenessTerminal } from "./liveness-state.js";

export const DEFAULT_OWNER_IDLE_DEBOUNCE_MS = 9000;

interface Trigger {
  eventId: string;
  reason: string;
}

interface OwnerEvent extends Trigger {
  taskId: string;
  epoch: number;
  target: string;
}

interface OwnerNotice extends OwnerEvent {
  home: string;
  since: number;
  marker: string;
}

interface OwnerSnapshot {
  terminals: LivenessTerminal[];
  items: BoardItem[];
  targets: Set<string>;
}

function waitReason(node: LivenessTerminal | undefined, terminals: LivenessTerminal[], targets: Set<string>) {
  if (node?.state !== "live" || (node.kind && node.kind !== "agent")) return "offline";
  if (!isIdleStatus(node.status)) return "busy";
  if (node.pendingDelivery) return "outgoing";
  if (node.labels.delivery === "pending" || node.labels.delivery === "blocked") return "incoming";
  if (targets.has(node.address) || (node.name && targets.has(node.name))) return "incoming";
  if (terminals.some(other => other.state === "live" && other.kind === "job" && referencesTerminal(other.labels.owner, node))) {
    return "job";
  }
  return null;
}

type Receipt = { state: "nudged" } | { state: "failed" | "unknown"; error: string };

function receipt(marker: string): Receipt {
  const stored = readJsonFile(marker);
  if (isRecord(stored)) {
    if (stored.state === "nudged") return { state: "nudged" };
    if ((stored.state === "failed" || stored.state === "unknown") && typeof stored.error === "string") {
      return { state: stored.state, error: stored.error };
    }
  }
  return { state: "unknown", error: "Missing hc send confirmation" };
}

type OwnerDiagnostic = OwnerEvent & (
  | { state: "idle"; since: number }
  | { state: "sending" | "digest" | NonNullable<ReturnType<typeof waitReason>> }
  | Receipt
);

function isCurrent(notice: OwnerNotice, items: BoardItem[]): boolean {
  const task = readTaskOrNull(notice.home, notice.taskId);
  return !!task && task.status !== "done" && task.ownerEpoch === notice.epoch
    && currentTaskOwner(task).terminalId === notice.target
    && pendingEvents(task, items).has(notice.eventId)
    && !taskDigestRow(notice.home, task, { items: listBoardItems(notice.home) });
}

export async function publishNudge(home: string, env: NodeJS.ProcessEnv, target: string, id: string, signal: AbortSignal) {
  publishDeliveries(home, env, { target, until: id, nudgeSignal: signal, entry: runtimeEntries().boardEntry });
  while (!signal.aborted) {
    const result = await waitForTerminalDeliveryAsync(home, id, 100);
    if (result.status !== "queued") return result;
  }
  // Give the holder time to reap hc and record an ambiguous send without blocking stop on a busy FIFO.
  return waitForTerminalDeliveryAsync(home, id, 1000);
}

export class OwnerNudges {
  private tracking = new Map<string, OwnerDiagnostic>();
  private latest: OwnerSnapshot = { terminals: [], items: [], targets: new Set() };

  constructor(readonly debounceMs: number, private readonly getWorkspaces: () => string[]) {}

  snapshot() {
    return { ownerIdleDebounceMs: this.debounceMs, ownerTasks: [...this.tracking.values()] };
  }

  tick(homes: string[], snapshot: OwnerSnapshot, now: number): (DigestNotice | OwnerNotice)[] {
    this.latest = snapshot;
    const next = new Map<string, OwnerDiagnostic>();
    const notices: OwnerNotice[] = [];
    const digests: DigestNotice[] = [];
    for (const home of homes) {
      const byOwner = new Map<string, DigestNotice>();
      for (const task of listTasks(home)) {
        if (task.status === "done") continue;
        const target = currentTaskOwner(task).terminalId ?? "";
        const pending = pendingEvents(task, snapshot.items);
        const row = taskDigestRow(home, task, { items: snapshot.items, pending });
        if (row) {
          const notice = byOwner.get(target) ?? { home, target, rows: [] };
          notice.rows.push(row);
          byOwner.set(target, notice);
        }
        for (const [eventId, reason] of [...pending].reverse()) {
          const digest = createHash("sha256").update(eventId).digest("hex");
          const marker = join(boardTaskDir(home, task.id), `nudge-${digest}`);
          const entry = { eventId, reason, taskId: task.id, epoch: task.ownerEpoch, target };
          const status: OwnerDiagnostic = row ? { ...entry, state: "digest" } : this.observe(marker, { ...entry, home }, now);
          next.set(marker, status);
          if (status.state === "idle" && now - status.since >= this.debounceMs) {
            notices.push({ ...entry, marker, home, since: status.since });
          }
        }
      }
      for (const notice of byOwner.values()) {
        const node = snapshot.terminals.find(node => node.address === notice.target);
        if (node?.kind === "agent" && notice.rows.some(row => row.fresh)
          && !waitReason(node, snapshot.terminals, snapshot.targets)) digests.push(notice);
      }
    }
    this.tracking = next;
    return [...digests, ...notices];
  }

  private observe(marker: string, { home, ...entry }: OwnerEvent & { home: string }, now: number): OwnerDiagnostic {
    const last = this.tracking.get(marker);
    if (last && ["nudged", "unknown", "failed"].includes(last.state)) return last;
    const id = basename(marker);
    const status = deliveryStatus(home, id);
    if (status === "queued") return { ...entry, state: "sending" };
    if (status === "delivered") return { ...entry, state: "nudged" };
    if (status) {
      const result = readTerminalDelivery(home, id);
      return { ...entry, state: status === "unknown" ? "unknown" : "failed",
        error: "error" in result ? result.error : "Missing hc send confirmation" };
    }
    if (existsSync(marker)) return { ...entry, ...receipt(marker) };
    const { terminals, targets } = this.latest;
    const node = terminals.find(node => node.address === entry.target);
    const waiting = waitReason(node, terminals, targets);
    if (waiting) return { ...entry, state: waiting };
    const since = last?.state === "idle" && last.target === entry.target ? last.since : now;
    return { ...entry, state: "idle", since };
  }

  private ready(notice: OwnerNotice, raw: Record<string, unknown> | null) {
    const { target, marker } = notice;
    const tracking = this.tracking.get(marker);
    if (tracking?.state !== "idle" || tracking.since !== notice.since || tracking.target !== target) return;
    const homes = this.getWorkspaces();
    if (!homes.includes(notice.home)) return;
    const { senders, targets } = pendingTerminalDeliveries(homes);
    const node = raw?.address === target ? toTerminal(raw, senders) : undefined;
    const waiting = waitReason(node, this.latest.terminals, targets);
    if (waiting) {
      this.tracking.set(marker, { ...tracking, state: waiting });
      return;
    }
    if (isCurrent(notice, this.latest.items)) return node;
  }

  private async deliverDigest(notice: DigestNotice, env: NodeJS.ProcessEnv, signal: AbortSignal) {
    const { target, home } = notice;
    const raw = await hcGetTerminalAsync(target, { env, signal, timeout: 2000 });
    const homes = this.getWorkspaces();
    if (signal.aborted || raw?.address !== target || !homes.includes(home)) return;
    const { senders, targets } = pendingTerminalDeliveries(homes);
    const node = toTerminal(raw, senders);
    if (node.kind !== "agent" || waitReason(node, this.latest.terminals, targets)) return;
    const ids = publishDeliveries(home, env, { target, digest: true, entry: runtimeEntries().boardEntry });
    if (ids.length) await waitForTerminalDeliveryAsync(home, ids.at(-1)!);
  }

  async deliver(notice: OwnerNotice | DigestNotice, env: NodeJS.ProcessEnv, signal: AbortSignal): Promise<void> {
    if ("rows" in notice) {
      try { await this.deliverDigest(notice, env, signal); }
      catch (error) { if (!signal.aborted) console.error("[liveness] Task digest failed", error); }
      return;
    }
    const { taskId, target, reason, marker } = notice;
    const text = `[HARNESS_NUDGE] task_id=${taskId} | event_id=${notice.eventId} | ${reason}后尚未向用户回应，请用 board task reply --task-id ${taskId} --ack ${notice.eventId} --message "进展说明" 及时回应，完成后用 --result 汇报。`;
    try {
      const raw = await hcGetTerminalAsync(target, { env, signal, timeout: 2000 });
      if (signal.aborted) return;
      const node = this.ready(notice, raw);
      if (!node) return;
      const tracking = { taskId, target, reason, eventId: notice.eventId, epoch: notice.epoch };
      const id = basename(marker);
      const { home, epoch: ownerEpoch, eventId } = notice;
      const queued = await withTaskLocks(home, taskId, () => {
        if (deliveryStatus(home, id) || !isCurrent(notice, this.latest.items)) return false;
        enqueueDelivery(home, id, { target, message: text, context: { kind: "nudge", taskId, eventId, ownerEpoch } });
        return true;
      }, signal);
      if (!queued || signal.aborted) return;
      this.tracking.set(marker, { ...tracking, state: "sending" });
      const result = await publishNudge(home, env, target, id, signal);
      if (!this.tracking.has(marker) || result.status === "queued") return;
      const outcome: Receipt = result.status === "delivered" ? { state: "nudged" }
        : { state: result.status === "unknown" ? "unknown" : "failed", error: result.error };
      this.tracking.set(marker, { ...tracking, ...outcome });
    } catch (error) {
      const entry = this.tracking.get(marker);
      if (entry) this.tracking.set(marker, { ...entry, state: "failed", error: String(error) });
    }
  }
}
