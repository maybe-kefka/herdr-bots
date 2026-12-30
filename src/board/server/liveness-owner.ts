import { createHash } from "node:crypto";
import { existsSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { hcGetTerminalAsync, hcRunAsync } from "../hc/cli.js";
import { pendingTerminalDeliveries } from "../hc/terminal-delivery.js";
import { parseHcCliResult } from "../hc/hc-cli-result.js";
import { currentTaskOwner } from "../shared/tasks.js";
import {
  atomicWriteJson, boardTaskDir, claimTaskDigest, invalidateTaskContext, isRecord, listBoardItems, listTasks,
  pendingEvents, readJsonFile, readTaskOrNull, taskDigestRow, type BoardItem, type DigestNotice,
} from "../store/index.js";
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

const DIGEST_TITLE_LIMIT = 80;

function digestText(rows: DigestNotice["rows"]): string {
  const header = "[TASK_DIGEST] Use bots task use <task_id> to read the pending input.";
  return [header, ...rows.map(row => {
    const title = Array.from(row.title.replace(/[\s\p{Cc}]+/gu, " ").trim()).slice(0, DIGEST_TITLE_LIMIT).join("");
    const types = [...new Set(row.inputs.map(event => event.kind))].join(",");
    return `task_id=${row.taskId} | title=${JSON.stringify(title)} | count=${row.inputs.length} | types=${types}`;
  })].join("\n");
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
  const stored = readJsonFile<unknown>(marker);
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
          const status: OwnerDiagnostic = row ? { ...entry, state: "digest" } : this.observe(marker, entry, now);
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

  private observe(marker: string, entry: OwnerEvent, now: number): OwnerDiagnostic {
    const last = this.tracking.get(marker);
    if (last && ["sending", "nudged", "unknown", "failed"].includes(last.state)) return last;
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
    const claim = await claimTaskDigest(notice, signal);
    if (!claim) return;
    const guard = node.status === "idle" ? ["--if", "idle"] : [];
    const sent = await hcRunAsync(["send", "--json", ...guard, target, "--", digestText(claim.rows)], { env, signal });
    const { error, errorKind, result } = parseHcCliResult(sent);
    if (!error && isRecord(result)) claim.finish("delivered");
    else if (!sent.error && errorKind) claim.finish("refused");
    else claim.finish("unknown");
  }

  async deliver(notice: OwnerNotice | DigestNotice, env: NodeJS.ProcessEnv, signal: AbortSignal): Promise<void> {
    if ("rows" in notice) {
      try { await this.deliverDigest(notice, env, signal); }
      catch (error) { if (!signal.aborted) console.error("[liveness] Task digest failed", error); }
      return;
    }
    const { taskId, target, reason, marker } = notice;
    const text = `[HARNESS_NUDGE] task_id=${taskId} | event_id=${notice.eventId} | ${reason}后尚未向用户回应，请用 bots task reply --task-id ${taskId} --ack ${notice.eventId} --message "进展说明" 及时回应，完成后用 --result 汇报。`;
    try {
      const raw = await hcGetTerminalAsync(target, { env, signal, timeout: 2000 });
      if (signal.aborted) return;
      const node = this.ready(notice, raw);
      if (!node) return;
      const tracking = { taskId, target, reason, eventId: notice.eventId, epoch: notice.epoch };
      // Claim before hc send. An interrupted send can have reached the terminal even without a receipt.
      writeFileSync(marker, "{}", { flag: "wx", mode: 0o600 });
      this.tracking.set(marker, { ...tracking, state: "sending" });
      const guard = node.status === "idle" ? ["--if", "idle"] : [];
      const sent = await hcRunAsync(["send", "--json", ...guard, target, "--", text], { env, signal });
      const { error, errorKind, result } = parseHcCliResult(sent);
      if (errorKind === "status_mismatch") {
        rmSync(marker, { force: true });
        this.tracking.delete(marker);
        return;
      }
      const outcome: Receipt = error && errorKind ? { state: "failed", error }
        : isRecord(result) ? { state: "nudged" }
        : { state: "unknown", error: error ?? "Missing hc send confirmation" };
      atomicWriteJson(marker, outcome);
      if (outcome.state === "nudged") invalidateTaskContext(notice.home, target, taskId);
      if (this.tracking.has(marker)) this.tracking.set(marker, { ...tracking, ...outcome });
    } catch (error) {
      const entry = this.tracking.get(marker);
      if (entry) this.tracking.set(marker, { ...entry, state: "failed", error: String(error) });
    }
  }
}
