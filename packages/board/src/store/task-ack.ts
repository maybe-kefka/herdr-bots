import { hcGetTerminal, hcGetTerminalAsync } from "@herdr-bots/hc/cli";
import {
  currentTaskOwner, taskWorkers, type TaskActor, type TaskAskEvent, type TaskOwnerRole, type TaskRecord,
} from "@herdr-bots/protocol/tasks";
import { listBoardItems } from "./items.js";
import { isRecord } from "./paths.js";
import type { TaskLocks } from "./task-storage.js";
import type { BoardItem } from "./types.js";

function askedByOwner(event: TaskAskEvent, owner: TaskOwnerRole, items: BoardItem[]): boolean {
  if (event.askerId) return event.askerId === owner.id;
  // Legacy events only link the inbox item. A redirected answer alone does not establish authorship.
  const item = items.find(item => item.id === event.itemId && item.taskId === event.taskId
    && (!event.home || item.home === event.home));
  return !!item && item.replyTo === owner.terminalId && (!item.bot || item.bot === owner.name);
}

export function pendingEvents(task: TaskRecord, items: BoardItem[]): Map<string, string> {
  const { ownerEpoch } = task;
  const owner = currentTaskOwner(task);
  const workers = new Set(taskWorkers(task).filter(worker => worker.ownerEpoch === ownerEpoch).map(worker => worker.id));
  const reports = new Map<string, "reply" | "worker">();
  const pending = new Map<string, string>();
  // Only pre-receipt responses use the historical timeline-order rule.
  function acknowledge(ids: readonly string[] | undefined) {
    if (ids === undefined) pending.clear();
    else for (const id of ids) pending.delete(id);
  }
  let terminal = owner.terminalId;
  let current = ownerEpoch === 1;
  for (const event of task.timeline) {
    const eventId = event.id;
    if (event.kind === "owner") {
      if (event.epoch !== ownerEpoch || event.action === "detached") continue;
      current = true;
      const reason = { assigned: "接手任务", handoff: "接手移交任务", resumed: "恢复任务" }[event.action];
      terminal = event.terminalId ?? owner.terminalId;
      pending.set(eventId, reason);
      continue;
    }
    if (!current || ("epoch" in event && event.epoch !== undefined && event.epoch !== ownerEpoch)) continue;
    if (event.kind === "message") {
      if (event.channel === "user") pending.set(eventId, "收到用户追信息");
      if (event.channel === "owner" && (!event.terminalId || event.terminalId === terminal)) acknowledge(event.ackEventIds);
    }
    if (event.kind === "ask" && askedByOwner(event, owner, items)) acknowledge(event.ackEventIds);
    if (event.kind === "done") pending.clear();
    if (event.kind === "reply" && !event.workerId) acknowledge(event.ackEventIds);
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
    pending.set(eventId, status === "completed" ? "Worker 完成" : "Worker 报告阻塞");
  }
  return pending;
}

interface Context { home: string; env?: NodeJS.ProcessEnv; hcEnabled?: boolean }
interface Response { actor: TaskActor; ackEventIds?: unknown }
type Turn = { target: string; start: number; turn: number; labels: unknown } | null;

export interface TaskResponseOptions {
  held?: TaskLocks;
  turn?: Turn;
}

// A launch receipt only identifies the watcher. Wait for its confirmation for this task and terminal.
export function withLaunchReceipt(task: TaskRecord, target: string | undefined, labels: unknown): TaskRecord {
  if (!target || currentTaskOwner(task).terminalId !== target || !isRecord(labels) ||
      labels.task !== task.id || labels.delivery !== "sent" || !labels["bots.delivery_watcher"]) return task;
  const ms = Number(labels["bots.delivery_ms"]);
  const deliveredTurn = labels["bots.delivery_turn"] === undefined ? undefined : Number(labels["bots.delivery_turn"]);
  if (!Number.isSafeInteger(ms) || ms <= 0 || ms > Date.now()) return task;
  if (deliveredTurn !== undefined && (!Number.isSafeInteger(deliveredTurn) || deliveredTurn < 0)) return task;
  let changed = false;
  const timeline = task.timeline.map(event => {
    if (event.kind !== "owner" && !(event.kind === "message" && event.channel === "user")) return event;
    if (event.epoch !== task.ownerEpoch || event.terminalId !== target || event.deliveryId !== labels["bots.delivery_watcher"] ||
        event.deliveredAt || (event.delivery !== undefined && event.delivery !== "resumed")) return event;
    changed = true;
    return { ...event, delivery: event.delivery ?? "delivered" as const, deliveredAt: new Date(ms).toISOString(), deliveredTurn };
  });
  return changed ? { ...task, timeline, updatedAt: new Date().toISOString() } : task;
}

function probe(context: Context, input: Response) {
  const actor = input.actor;
  if (input.ackEventIds !== undefined || context.hcEnabled === false || actor.kind !== "owner" || !actor.terminalId) return;
  const target = actor.terminalId;
  if (target.includes("/")) return;
  const requested = Date.now();
  return {
    target, options: { env: context.env, timeout: 2000 },
    boundary(raw: Record<string, unknown> | null): Turn {
      if (raw?.address !== target || raw.state !== "live") return null;
      const status = isRecord(raw.status) ? raw.status.state : raw.status;
      const { status_ms: start, turn } = raw;
      if (status !== "working" || typeof start !== "number" || !Number.isSafeInteger(start) || start <= 0 || start > requested ||
          typeof turn !== "number" || !Number.isSafeInteger(turn) || turn < 0) return null;
      return { target, start, turn, labels: raw.labels };
    },
  };
}

// Probe before waiting for the task lock. A later working turn cannot expand this response's scope.
export function ownerTurn(context: Context, input: Response): Turn {
  const check = probe(context, input);
  return check ? check.boundary(hcGetTerminal(check.target, check.options)) : null;
}

export async function ownerTurnAsync(context: Context, input: Response): Promise<Turn> {
  const check = probe(context, input);
  return check ? check.boundary(await hcGetTerminalAsync(check.target, check.options)) : null;
}

export function ownerReceipts(options: {
  home: string;
  task: TaskRecord;
  turn: Turn;
  ids?: readonly string[];
}): string[] {
  const { home, task, turn, ids } = options;
  if (ids === undefined && !turn) return [];
  // Only legacy Asks lack an author. Avoid reading the inbox on the normal task write path.
  const legacy = task.timeline.some(event => event.kind === "ask" && !event.askerId);
  const pending = pendingEvents(task, legacy ? listBoardItems(home) : []);
  if (ids !== undefined) return [...new Set(ids)].filter(id => pending.has(id));
  if (!turn) return [];
  return task.timeline.filter(event => {
    if (!pending.has(event.id) || (event.kind !== "message" && event.kind !== "owner" && event.kind !== "reply")) return false;
    if (event.terminalId !== turn.target || !event.deliveredAt ||
        (event.delivery !== "delivered" && event.delivery !== "resumed")) return false;
    if (event.deliveredTurn !== undefined && event.deliveredTurn >= turn.turn) return false;
    return Date.parse(event.deliveredAt) < turn.start;
  }).map(event => event.id);
}
