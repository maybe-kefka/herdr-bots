import { randomUUID } from "node:crypto";
import { isRecord } from "./types.js";
import { boardTaskDir } from "@herdr-bots/collab/paths";
import {
  applyTaskReceipts, sendableEvent, targetId, withOwnerLock, type OwnerTarget, type TaskDelivery, type TaskDeliveryContext,
} from "./task-receipts.js";
export { withOwnerLock, type TaskDeliveryContext };
import { enqueueDelivery } from "@herdr-bots/collab/queue";
import { commitTaskWithResultAsync, readTask, readTaskOrNull, withTaskLocks } from "@herdr-bots/collab/storage";
import { publishDeliveries, queuedDelivery, settleOutgoing } from "./outbox.js";
import {
  inspectTerminal, waitForTerminalDelivery, waitForTerminalDeliveryAsync, type TerminalReceipt,
} from "@herdr-bots/hc/delivery";
import { assertNever, currentTaskOwner, type TaskRecord } from "@herdr-bots/protocol/tasks";
import { digestDeliveryId, needsTaskDigest } from "./task-context.js";
import { TaskStoreError } from "@herdr-bots/collab/errors";
import { selectDeliveryBatch, type DeliveryCandidate } from "@herdr-bots/collab/delivery";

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
  // A dead pre-send holder can be resumed under the same attempt ID.
  if (result.status === "unknown") {
    await withTaskLocks(home, taskId, () => {
      const row = queuedDelivery(home, result.id);
      if (row) settleOutgoing(home, row, result);
    });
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
    const context = { ownerTaskId: next.task.id, ownerEpoch: next.task.ownerEpoch, eventId, target };
    enqueueDelivery(home, id, { kind: "task", target, context, managed, message: next.delivery.message });
    const timeline = next.task.timeline.map(event =>
      (event.kind === "message" || event.kind === "owner") && (event.id === eventId || event.id === resumeEventId)
        ? { ...event, delivery: "queued" as const, deliveryId: id, terminalId: target } : event);
    return { task: { ...next.task, timeline }, value: digest ? undefined : next.delivery };
  });
  if (!delivery) return { kind: "task", task };
  const { eventId, target, env } = delivery;
  const context: TaskDeliveryContext = { ownerTaskId: task.id, eventId, ownerEpoch: task.ownerEpoch, target };
  publishDeliveries(home, env, { target, until: deliveryId });
  return { kind: "delivery", deliveryId, context, source: delivery.source ?? "cli" };
}

export function canDeliverTaskEvent(home: string, delivery: { id: string; target: string }, context: TaskDeliveryContext): boolean {
  const task = readTaskOrNull(home, context.ownerTaskId);
  return !!task && !!sendableEvent(task, { ...delivery, context });
}

export function prepareFollowups(home: string, queue: readonly (TaskDelivery & { message: string })[]) {
  if (queue.length < 2) return;
  const task = readTaskOrNull(home, queue[0].context.ownerTaskId);
  if (!task) return;
  const taskDir = boardTaskDir(home, task.id);
  // The legacy holder only receives direct deliveries. Digest inputs use a separate queue.
  const current = { ...task, target: currentTaskOwner(task).terminalId, active: true, pending: true };
  const candidates: DeliveryCandidate[] = [];
  for (const item of queue) {
    const event = sendableEvent(task, item);
    if (event?.kind !== "message") break;
    candidates.push({
      ...item, taskId: task.id, ownerEpoch: item.context.ownerEpoch, eventId: event.id,
      kind: "TASK_FOLLOWUP", taskDir, status: "queued", current,
    });
  }
  const batch = selectDeliveryBatch(candidates);
  if (batch?.kind !== "send" || batch.count < 2) return;
  const members = queue.slice(0, batch.count);
  return {
    count: batch.count, message: batch.message,
    confirm: (result: TerminalReceipt) => confirmTaskDeliveries(home, result, members),
  };
}

export function confirmTaskDelivery(home: string, result: TerminalReceipt, context: TaskDeliveryContext): Promise<void> {
  return confirmTaskDeliveries(home, result, [{ id: result.id, target: result.target, context }]);
}

async function confirmTaskDeliveries(home: string, result: TerminalReceipt, members: readonly TaskDelivery[]): Promise<void> {
  await withTaskLocks(home, members[0].context.ownerTaskId, () => applyTaskReceipts(home, result, members));
}
