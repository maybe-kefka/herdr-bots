import {
  currentTaskOwner, taskWorkers, type TaskAskEvent, type TaskOwnerRole, type TaskRecord,
} from "@herdr-bots/protocol/tasks";
import { isRecord, type BoardItem } from "@herdr-bots/protocol/types";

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
