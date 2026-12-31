import { setTimeout as delay } from "node:timers/promises";
import { boardTaskFile } from "@herdr-bots/collab/paths";
import { acquireFileLock, type TerminalReceipt } from "@herdr-bots/hc/delivery";
import { currentTaskOwner, isTaskId, type TaskRecord } from "@herdr-bots/protocol/tasks";
import { invalidateTaskContext } from "./task-context.js";
import { commitTask, readTask } from "@herdr-bots/collab/storage";
import { TaskStoreError } from "@herdr-bots/collab/errors";

const OWNER_LOCK_TIMEOUT_MS = 45_000;
const OWNER_LOCK_RETRY_MS = 25;

export type OwnerTarget = string | { id: string; create: () => Promise<TaskRecord> };

export function targetId(target: OwnerTarget): string {
  return typeof target === "string" ? target : target.id;
}

// Keep competing launches exclusive while independent Task commits can still proceed.
export async function withOwnerLock<T>(home: string, target: OwnerTarget, change: (task: TaskRecord) => T | Promise<T>): Promise<T> {
  const taskId = targetId(target);
  if (!isTaskId(taskId)) throw new TaskStoreError(`Task not found: ${taskId}`, 404);
  const path = `${boardTaskFile(home, taskId)}.owner.lock`;
  const deadline = Date.now() + OWNER_LOCK_TIMEOUT_MS;
  for (;;) {
    const release = acquireFileLock(path);
    if (release) {
      try { return await change(typeof target === "string" ? readTask(home, taskId) : await target.create()); }
      finally { release(); }
    }
    if (Date.now() >= deadline) throw new TaskStoreError("Owner change in progress", 409);
    await delay(OWNER_LOCK_RETRY_MS);
  }
}

export interface TaskDeliveryContext {
  readonly ownerTaskId: string;
  readonly eventId: string;
  readonly ownerEpoch: number;
  readonly target: string;
}

export interface TaskDelivery {
  id: string;
  target: string;
  context: TaskDeliveryContext;
}

// A receipt can arrive after closure. Match the queued attempt under the task lock even then.
function queuedEvent(task: TaskRecord, { id, target, context }: TaskDelivery) {
  const owner = currentTaskOwner(task);
  if (!id || task.id !== context.ownerTaskId || task.ownerEpoch !== context.ownerEpoch
    || owner.terminalId !== target || context.target !== target) return null;
  const event = task.timeline.find(item => item.id === context.eventId);
  if ((event?.kind !== "message" && event?.kind !== "owner") || event.epoch !== task.ownerEpoch
    || event.terminalId !== target || event.delivery !== "queued" || event.deliveryId !== id) return null;
  if (event.kind === "message" && event.channel !== "user") return null;
  if (event.kind === "owner" && (event.action === "detached"
    || event.name !== owner.name || event.workspace !== owner.workspace)) return null;
  return event;
}

export function sendableEvent(task: TaskRecord, delivery: TaskDelivery) {
  if (task.status === "done") return null;
  const event = queuedEvent(task, delivery);
  if (!event) return null;
  // Reopening can keep both the Owner and epoch. Only new events may be sent.
  const index = task.timeline.indexOf(event);
  return task.timeline.some((item, i) => i > index && item.kind === "done") ? null : event;
}

export function applyTaskReceipts(home: string, result: TerminalReceipt, members: readonly TaskDelivery[]) {
  const { id, context } = members[0];
  if (id !== result.id || context.target !== result.target) return;
  const receipt = result.status === "delivered"
    ? { deliveredAt: result.deliveredAt ?? new Date().toISOString(), deliveredTurn: result.deliveredTurn } : {};
  commitTask(home, context.ownerTaskId, task => {
    const events = new Set<TaskRecord["timeline"][number] | null>(members.map(item => queuedEvent(task, item)));
    if (events.has(null) || events.size !== members.length) return task;
    const deliveryIds = new Set(members.map(item => item.id));
    if (result.status === "delivered") invalidateTaskContext(home, result.target, task.id);
    const delivery = result.status === "delivered" || result.status === "unknown" ? result.status : "failed";
    const error = result.status === "delivered" ? undefined : `${result.status}: ${result.error}`;
    // A follow-up that recovered a resident Owner carries both event IDs in one envelope.
    const timeline: TaskRecord["timeline"] = task.timeline.map(item => events.has(item) || (
      item.kind === "owner" && item.action === "resumed" && item.epoch === task.ownerEpoch &&
      item.terminalId === result.target && item.deliveryId && deliveryIds.has(item.deliveryId) && item.delivery === "queued"
    ) ? { ...item, delivery, error, ...receipt } : item);
    return { ...task, timeline, updatedAt: new Date().toISOString() };
  });
}
