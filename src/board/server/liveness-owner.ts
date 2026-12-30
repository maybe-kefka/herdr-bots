import { createHash } from "node:crypto";
import { existsSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { hcGetTerminalAsync, hcRunAsync } from "../hc/cli.js";
import { pendingTerminalDeliveries } from "../hc/terminal-delivery.js";
import { parseHcCliResult } from "../hc/hc-cli-result.js";
import { currentTaskOwner, taskWorkers, type TaskAskEvent, type TaskOwnerRole, type TaskRecord } from "../shared/tasks.js";
import { atomicWriteJson, boardTaskDir, isRecord, listTasks, readJsonFile, readTaskOrNull, type BoardItem } from "../store/index.js";
import { isIdleStatus, referencesTerminal, toTerminal, type LivenessTerminal } from "./liveness-state.js";

export const DEFAULT_OWNER_IDLE_DEBOUNCE_MS = 9000;

interface Trigger {
  eventId: string;
  reason: string;
}

function askedByOwner(event: TaskAskEvent, owner: TaskOwnerRole, items: BoardItem[]): boolean {
  if (event.askerId) return event.askerId === owner.id;
  // Legacy events only link the inbox item. A redirected answer alone does not establish authorship.
  const item = items.find(item => item.id === event.itemId && item.taskId === event.taskId
    && (!event.home || item.home === event.home));
  return !!item && item.replyTo === owner.terminalId && (!item.bot || item.bot === owner.name);
}

function ownerTrigger(task: TaskRecord, items: BoardItem[]): Trigger | null {
  const { ownerEpoch } = task;
  const owner = currentTaskOwner(task);
  const workers = new Set(taskWorkers(task).filter(worker => worker.ownerEpoch === ownerEpoch).map(worker => worker.id));
  const reports = new Map<string, "reply" | "worker">();
  let trigger: Trigger | null = null;
  let current = ownerEpoch === 1;
  for (const event of task.timeline) {
    const eventId = event.id;
    if (event.kind === "owner") {
      if (event.epoch !== ownerEpoch || event.action === "detached") continue;
      current = true;
      const reason = { assigned: "接手任务", handoff: "接手移交任务", resumed: "恢复任务" }[event.action];
      trigger = { eventId, reason };
      continue;
    }
    if (!current || ("epoch" in event && event.epoch !== undefined && event.epoch !== ownerEpoch)) continue;
    if (event.kind === "message") {
      if (event.channel === "user") trigger = { eventId, reason: "收到用户追信息" };
      if (event.channel === "owner" && (!event.terminalId || event.terminalId === owner.terminalId)) trigger = null;
    }
    if (event.kind === "ask" && askedByOwner(event, owner, items)) trigger = null;
    if (event.kind === "done" || (event.kind === "reply" && !event.workerId)) trigger = null;
    if (event.kind !== "worker" && event.kind !== "reply") continue;
    if (!event.workerId || !workers.has(event.workerId)) continue;
    if (event.kind === "worker" && event.ownerEpoch !== ownerEpoch) continue;
    const status = event.kind === "worker" ? event.status : event.outcome === "result" ? "completed" : "blocked";
    if (status !== "completed" && status !== "blocked") continue;
    // Worker confirmation emits both a reply and a status with the same timestamp.
    const key = JSON.stringify([event.workerId, event.at, status]);
    const previous = reports.get(key);
    if (previous && previous !== event.kind) {
      reports.delete(key);
      continue;
    }
    reports.set(key, event.kind);
    trigger = { eventId, reason: status === "completed" ? "Worker 完成" : "Worker 报告阻塞" };
  }
  return trigger;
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
  | { state: "sending" | NonNullable<ReturnType<typeof waitReason>> }
  | Receipt
);

function isCurrent(notice: OwnerNotice, items: BoardItem[]): boolean {
  const task = readTaskOrNull(notice.home, notice.taskId);
  return !!task && task.status !== "done" && task.ownerEpoch === notice.epoch
    && currentTaskOwner(task).terminalId === notice.target
    && ownerTrigger(task, items)?.eventId === notice.eventId;
}

export class OwnerNudges {
  private tracking = new Map<string, OwnerDiagnostic>();
  private latest: OwnerSnapshot = { terminals: [], items: [], targets: new Set() };

  constructor(readonly debounceMs: number, private readonly getWorkspaces: () => string[]) {}

  snapshot() {
    return { ownerIdleDebounceMs: this.debounceMs, ownerTasks: [...this.tracking.values()] };
  }

  tick(homes: string[], snapshot: OwnerSnapshot, now: number): OwnerNotice[] {
    this.latest = snapshot;
    const next = new Map<string, OwnerDiagnostic>();
    const notices: OwnerNotice[] = [];
    for (const home of homes) {
      for (const task of listTasks(home)) {
        if (task.status === "done") continue;
        const target = currentTaskOwner(task).terminalId ?? "";
        const trigger = ownerTrigger(task, snapshot.items);
        if (!trigger) continue;
        const digest = createHash("sha256").update(trigger.eventId).digest("hex");
        const marker = join(boardTaskDir(home, task.id), `nudge-${digest}`);
        const entry = { ...trigger, taskId: task.id, epoch: task.ownerEpoch, target };
        const status = this.observe(marker, entry, now);
        next.set(marker, status);
        if (status.state === "idle" && now - status.since >= this.debounceMs) {
          notices.push({ ...entry, marker, home, since: status.since });
        }
      }
    }
    this.tracking = next;
    return notices;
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

  async deliver(notice: OwnerNotice, env: NodeJS.ProcessEnv, signal: AbortSignal): Promise<void> {
    const { taskId, target, reason, marker } = notice;
    const text = `[HARNESS_NUDGE] task_id=${taskId} | ${reason}后尚未向用户回应，请用 bots task reply --task-id ${taskId} --message "进展说明" 及时回应，完成后用 --result 汇报。`;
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
      if (this.tracking.has(marker)) this.tracking.set(marker, { ...tracking, ...outcome });
    } catch (error) {
      const entry = this.tracking.get(marker);
      if (entry) this.tracking.set(marker, { ...entry, state: "failed", error: String(error) });
    }
  }
}
