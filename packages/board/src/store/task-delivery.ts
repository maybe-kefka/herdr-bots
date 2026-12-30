import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { runtimeEntries } from "../config/runtime-entries.js";
import {
  inspectTerminal, submitTerminalDelivery, waitForTerminalDelivery, waitForTerminalDeliveryAsync, type TerminalReceipt,
} from "@herdr-bots/hc/delivery";
import { assertNever, currentTaskOwner, isTaskId, type TaskRecord } from "@herdr-bots/protocol/tasks";
import { commitTask, commitTaskWithResultAsync, withTaskLocks } from "./task-storage.js";
import { isRecord } from "./paths.js";
import { digestDeliveryId, invalidateTaskContext, needsTaskDigest } from "./task-context.js";
import { acquireFileLock } from "./file-lock.js";
import { readTask, readTaskOrNull, taskDirFor, taskStorePath, TaskStoreError } from "./tasks.js";

const OWNER_PROBE_TIMEOUT_MS = 2500;

export function infrastructureKind({ kind, labels }: Record<string, unknown>) {
  return kind === "board" || (isRecord(labels) && labels.kind === "board") ? "board" : undefined;
}

export function inspectOwnerTarget(target: string, options: { env?: NodeJS.ProcessEnv; hcEnabled?: boolean }) {
  if (options.hcEnabled === false) return { status: "failed", error: "hc is unavailable" } as const;
  const inspection = inspectTerminal(target, { env: options.env, timeout: OWNER_PROBE_TIMEOUT_MS, infrastructureKind });
  if (inspection.target !== target) return { status: "failed", error: "Owner terminal address changed" } as const;
  if (inspection.status !== "fatal") {
    const { labels } = inspection.terminal;
    return { status: "available", managed: isRecord(labels) && labels.kind === "agent" } as const;
  }
  if (inspection.reason === "missing" || inspection.reason === "exited") return { status: "offline" } as const;
  return { status: "failed", error: inspection.error } as const;
}

const OWNER_LOCK_TIMEOUT_MS = 45_000;
const OWNER_LOCK_RETRY_MS = 25;

type OwnerTarget = string | { id: string; create: () => Promise<TaskRecord> };

function targetId(target: OwnerTarget): string {
  return typeof target === "string" ? target : target.id;
}

// Keep competing launches exclusive while independent Task commits can still proceed.
export async function withOwnerLock<T>(home: string, target: OwnerTarget, change: (task: TaskRecord) => T | Promise<T>): Promise<T> {
  const taskId = targetId(target);
  if (!isTaskId(taskId)) throw new TaskStoreError(`Task not found: ${taskId}`, 404);
  const path = `${taskStorePath(home, taskId)}.owner.lock`;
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

export type OwnerChange =
  | { kind: "task"; task: TaskRecord }
  | { kind: "delivery"; deliveryId: string; context: TaskDeliveryContext; source: TaskRecord["source"] };

export async function changeTaskOwner(
  home: string, target: OwnerTarget, change: (task: TaskRecord) => Promise<OwnerChange>,
): Promise<TaskRecord> {
  const taskId = targetId(target);
  const outcome = await withOwnerLock(home, target, change);
  switch (outcome.kind) {
    case "task": return outcome.task;
    case "delivery": break;
    default: return assertNever(outcome, "owner change");
  }
  // Both the launch and the commit lock have been released before the receipt wait.
  const result = outcome.source === "board"
    ? await waitForTerminalDeliveryAsync(home, outcome.deliveryId)
    : waitForTerminalDelivery(home, outcome.deliveryId);
  // A lost holder has no callback. Settle that receipt without retrying the send.
  if (result.status === "unknown" || result.status === "retryable") {
    await confirmTaskDelivery(home, result, outcome.context);
  }
  return readTask(home, taskId);
}

export interface OwnerPlan {
  task: TaskRecord;
  delivery?: {
    eventId: string; resumeEventId?: string; target: string; message: string; managed?: boolean;
    env: NodeJS.ProcessEnv; source: TaskRecord["source"] | undefined;
  };
}

export async function commitOwnerChange(
  home: string, expected: TaskRecord, plan: (current: TaskRecord) => OwnerPlan,
): Promise<OwnerChange> {
  const deliveryId = randomUUID();
  const { task, value: delivery } = await commitTaskWithResultAsync(home, expected, current => {
    if (current.status === "done" && expected.status !== "done") {
      throw new TaskStoreError("Task is already done", 409, "done");
    }
    const next = plan(current);
    if (!next.delivery) return { task: next.task, value: undefined };
    const { eventId, resumeEventId, target, managed } = next.delivery;
    const digest = managed && needsTaskDigest(home, next.task, target);
    const id = digest ? digestDeliveryId(deliveryId) : deliveryId;
    const timeline = next.task.timeline.map(event =>
      (event.kind === "message" || event.kind === "owner") && (event.id === eventId || event.id === resumeEventId)
        ? { ...event, delivery: "queued" as const, deliveryId: id, terminalId: target } : event);
    return { task: { ...next.task, timeline }, value: digest ? undefined : next.delivery };
  });
  if (!delivery) return { kind: "task", task };
  const { eventId, target, message, env } = delivery;
  const context: TaskDeliveryContext = { ownerTaskId: task.id, eventId, ownerEpoch: task.ownerEpoch, target };
  const event = task.timeline.find(item => item.id === eventId);
  submitTerminalDelivery({
    home, id: deliveryId, entry: runtimeEntries().boardEntry, target, message, env, context, waitMs: 0,
    waitForReady: event?.kind === "message" && event.channel === "user",
  });
  return { kind: "delivery", deliveryId, context, source: delivery.source ?? "cli" };
}

interface TaskDelivery {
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

function sendableEvent(task: TaskRecord, delivery: TaskDelivery) {
  if (task.status === "done") return null;
  const event = queuedEvent(task, delivery);
  if (!event) return null;
  // Reopening can keep both the Owner and epoch. Only new events may be sent.
  const index = task.timeline.indexOf(event);
  return task.timeline.some((item, i) => i > index && item.kind === "done") ? null : event;
}

export function canDeliverTaskEvent(home: string, delivery: { id: string; target: string }, context: TaskDeliveryContext): boolean {
  const task = readTaskOrNull(home, context.ownerTaskId);
  return !!task && !!sendableEvent(task, { ...delivery, context });
}

export function prepareFollowups(home: string, queue: readonly (TaskDelivery & { message: string })[]) {
  if (queue.length < 2) return;
  const task = readTaskOrNull(home, queue[0].context.ownerTaskId);
  if (!task) return;
  const header = `[TASK_FOLLOWUP] | task=${task.id} | task_dir=${taskDirFor(home, task.id)} | `;
  const parts: string[] = [];
  for (const item of queue) {
    const event = sendableEvent(task, item);
    if (event?.kind !== "message" || !item.message.startsWith(`${header}event_id=${event.id} | `)) break;
    parts.push(item.message.slice(header.length));
  }
  if (parts.length < 2) return;
  const members = queue.slice(0, parts.length);
  return {
    count: members.length,
    message: `${header}batch_size=${members.length} | ${parts.join("\n\n")}`,
    confirm: (result: TerminalReceipt) => confirmTaskDeliveries(home, result, members),
  };
}

export function confirmTaskDelivery(home: string, result: TerminalReceipt, context: TaskDeliveryContext): Promise<void> {
  return confirmTaskDeliveries(home, result, [{ id: result.id, target: result.target, context }]);
}

async function confirmTaskDeliveries(home: string, result: TerminalReceipt, members: readonly TaskDelivery[]): Promise<void> {
  const { id, context } = members[0];
  if (id !== result.id || context.target !== result.target) return;
  const receipt = result.status === "delivered"
    ? { deliveredAt: result.deliveredAt ?? new Date().toISOString(), deliveredTurn: result.deliveredTurn } : {};
  await withTaskLocks(home, context.ownerTaskId, held => commitTask(home, context.ownerTaskId, task => {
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
  }, held));
}
