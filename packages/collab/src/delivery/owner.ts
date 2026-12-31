import { isRecord } from "@herdr-bots/protocol/types";
import { boardTaskDir } from "../adapters/paths.js";
import { inspectTerminal, type TerminalReceipt } from "@herdr-bots/hc/delivery";
import { currentTaskOwner } from "@herdr-bots/protocol/tasks";
import { readTaskOrNull, withTaskLocks } from "../adapters/storage.js";
import { applyTaskReceipts, sendableEvent, type TaskDelivery, type TaskDeliveryContext } from "../task/receipts.js";
import { selectDeliveryBatch, type DeliveryCandidate } from "./batch.js";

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
