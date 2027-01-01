import { randomUUID } from "node:crypto";
import { assertNever, type TaskRecord } from "@herdr-bots/protocol/tasks";
import {
  transportRootFromEnv, waitForTerminalDelivery, waitForTerminalDeliveryAsync,
} from "@herdr-bots/hc/delivery";
import { enqueueDelivery } from "../adapters/sqlite/queue.js";
import { commitTaskWithResultAsync, readTask, withTaskLocks } from "../adapters/storage.js";
import { publishDeliveries, queuedDelivery, settleOutgoing } from "../delivery/outbox.js";
import { digestDeliveryId } from "../task/context.js";
import { needsTaskDigest } from "../task/digest.js";
import { TaskStoreError } from "../model/errors.js";
import { targetId, withOwnerLock, type OwnerTarget, type TaskDeliveryContext } from "../task/receipts.js";
export {
  canDeliverTaskEvent, confirmTaskDelivery, infrastructureKind, inspectOwnerTarget, prepareFollowups,
} from "../delivery/owner.js";

type OwnerChange = {
  kind: "task"; task: TaskRecord;
} | {
  kind: "delivery"; deliveryId: string; context: TaskDeliveryContext; source: TaskRecord["source"];
};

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
  const transportRoot = transportRootFromEnv();
  const result = outcome.source === "board"
    ? await waitForTerminalDeliveryAsync(home, outcome.deliveryId, undefined, transportRoot)
    : waitForTerminalDelivery(home, outcome.deliveryId, undefined, transportRoot);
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
  home: string, expected: TaskRecord, plan: (current: TaskRecord) => OwnerPlan, { entry }: { entry: string },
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
  publishDeliveries(home, env, { target, until: deliveryId, entry });
  return { kind: "delivery", deliveryId, context, source: delivery.source ?? "cli" };
}
