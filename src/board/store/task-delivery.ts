import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { cliEntryPath } from "../../workspace/paths.js";
import {
  inspectTerminal, submitTerminalDelivery, waitForTerminalDelivery, waitForTerminalDeliveryAsync, type TerminalReceipt,
} from "../hc/terminal-delivery.js";
import { assertNever, currentTaskOwner, isTaskId, type TaskRecord } from "../shared/tasks.js";
import { acquireFileLock } from "./file-lock.js";
import { readTask, readTaskOrNull, taskStorePath, TaskStoreError, writeTask } from "./tasks.js";

const OWNER_PROBE_TIMEOUT_MS = 2500;

export function inspectOwnerTarget(target: string, options: { env?: NodeJS.ProcessEnv; hcEnabled?: boolean }) {
  if (options.hcEnabled === false) return { status: "failed", error: "hc is unavailable" } as const;
  const inspection = inspectTerminal(target, { env: options.env, timeout: OWNER_PROBE_TIMEOUT_MS });
  if (inspection.target !== target) return { status: "failed", error: "Owner terminal address changed" } as const;
  if (inspection.status !== "fatal") return { status: "available" } as const;
  if (inspection.reason === "missing" || inspection.reason === "exited") return { status: "offline" } as const;
  return { status: "failed", error: inspection.error } as const;
}

const OWNER_LOCK_TIMEOUT_MS = 45_000;
const OWNER_LOCK_RETRY_MS = 25;

// Serialize owner selection, launch and Timeline changes across Board, CLI and detached holders.
export async function withOwnerLock<T>(home: string, taskId: string, change: (task: TaskRecord) => T | Promise<T>): Promise<T> {
  if (!isTaskId(taskId)) throw new TaskStoreError(`Task not found: ${taskId}`, 404);
  const path = `${taskStorePath(home, taskId)}.owner.lock`;
  const deadline = Date.now() + OWNER_LOCK_TIMEOUT_MS;
  for (;;) {
    const release = acquireFileLock(path);
    if (release) {
      try { return await change(readTask(home, taskId)); }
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
  home: string, taskId: string, change: (task: TaskRecord) => Promise<OwnerChange>,
): Promise<TaskRecord> {
  const outcome = await withOwnerLock(home, taskId, change);
  switch (outcome.kind) {
    case "task": return outcome.task;
    case "delivery": break;
    default: return assertNever(outcome, "owner change");
  }
  // Release the lock before waiting for the holder, which takes it to confirm the event.
  const result = outcome.source === "board"
    ? await waitForTerminalDeliveryAsync(home, outcome.deliveryId)
    : waitForTerminalDelivery(home, outcome.deliveryId);
  // A lost holder has no callback. Settle that receipt without retrying the send.
  if (result.status === "unknown" || result.status === "retryable") {
    await confirmTaskDelivery(home, result, outcome.context);
  }
  return readTask(home, taskId);
}

export function readSameOwner(home: string, expected: TaskRecord): TaskRecord {
  const current = readTask(home, expected.id);
  if (current.ownerEpoch !== expected.ownerEpoch || currentTaskOwner(current).terminalId !== currentTaskOwner(expected).terminalId) {
    throw new TaskStoreError("Task owner changed during launch", 409);
  }
  return current;
}

export function deliverTaskEvent(options: {
  home: string;
  task: TaskRecord;
  eventId: string;
  target: string;
  message: string;
  env: NodeJS.ProcessEnv;
  source: TaskRecord["source"] | undefined;
}): OwnerChange {
  const { home, task, eventId, target, message, env } = options;
  const deliveryId = randomUUID();
  const timeline = task.timeline.map(event => (event.kind === "message" || event.kind === "owner") && event.id === eventId
    ? { ...event, delivery: "queued" as const, deliveryId, terminalId: target } : event);
  writeTask(home, { ...task, timeline });
  const context: TaskDeliveryContext = { ownerTaskId: task.id, eventId, ownerEpoch: task.ownerEpoch, target };
  submitTerminalDelivery({ home, id: deliveryId, entry: cliEntryPath(), target, message, env, context, waitMs: 0 });
  return { kind: "delivery", deliveryId, context, source: options.source ?? "cli" };
}

function pendingEvent(task: TaskRecord, delivery: { id: string; target: string }, context: TaskDeliveryContext) {
  if (task.ownerEpoch !== context.ownerEpoch || currentTaskOwner(task).terminalId !== delivery.target
    || context.target !== delivery.target) return null;
  const event = task.timeline.find(item => item.id === context.eventId);
  if ((event?.kind !== "message" && event?.kind !== "owner") || event.epoch !== task.ownerEpoch
    || event.terminalId !== delivery.target || event.delivery !== "queued" || event.deliveryId !== delivery.id) return null;
  return event;
}

export function canDeliverTaskEvent(home: string, delivery: { id: string; target: string }, context: TaskDeliveryContext): boolean {
  const task = readTaskOrNull(home, context.ownerTaskId);
  return !!task && !!pendingEvent(task, delivery, context);
}

export async function confirmTaskDelivery(home: string, result: TerminalReceipt, context: TaskDeliveryContext): Promise<void> {
  if (context.target !== result.target) return;
  await withOwnerLock(home, context.ownerTaskId, task => {
    const event = pendingEvent(task, result, context);
    if (!event) return;
    const update = result.status === "delivered" ? { delivery: "delivered" as const }
      : { delivery: "failed" as const, error: `${result.status}: ${result.error}` };
    const timeline = task.timeline.map(item => item === event ? { ...event, ...update } : item);
    writeTask(home, { ...task, timeline, updatedAt: new Date().toISOString() });
  });
}
