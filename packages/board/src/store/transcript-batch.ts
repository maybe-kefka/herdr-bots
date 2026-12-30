import type { TaskOwnerRole, TaskRecord, TaskTimelineEvent } from "@herdr-bots/protocol/tasks";
import { validItem } from "./command-response.js";
import { isRecord } from "./paths.js";
import { readDeliveryBatch, readRecord } from "./sqlite.js";
import { isWorkerReport } from "./task-workers.js";

export type ResidentEvent = Extract<TaskTimelineEvent, { kind: "message" | "owner" | "reply" }>;

export interface ResidentContext {
  home?: string;
  task: TaskRecord;
  role: TaskOwnerRole;
}

function verifiedAnswer({ home, task, role }: ResidentContext, id: string, data: Record<string, unknown>) {
  if (!home || data.taskId !== task.id || data.ownerEpoch !== role.epoch || !isRecord(data.context)) return false;
  const { askId } = data.context;
  const matches = task.timeline.filter(event => event.id === data.eventId || (event.kind === "ask" && event.itemId === askId));
  const ask = matches[0];
  if (matches.length !== 1 || ask.kind !== "ask" || ask.status !== "answered" || ask.taskId !== task.id
    || ask.id !== data.eventId || ask.itemId !== askId || ask.askerId !== role.id) return false;
  const item = readRecord(home, "items", ask.itemId);
  return validItem(item) && item.id === ask.itemId && item.taskId === task.id && item.status === "answered"
    && item.delivery.id === id && item.delivery.target === role.terminalId && item.delivery.status === "delivered";
}

function verifiedWorker({ home, task, role }: ResidentContext, context: Record<string, unknown>, event?: ResidentEvent) {
  if (event?.kind !== "reply" || !isWorkerReport(context.report, context.from)) return false;
  const { worker, workerId, eventId, ownerEpoch, outcome, body } = context.report;
  const binding = task.roles.find(item => item.id === workerId);
  return eventId === event.id && ownerEpoch === role.epoch && worker.taskId === task.id && worker.home === home
    && binding?.role === "worker" && binding.terminalId === worker.terminalId && event.workerId === workerId
    && event.terminalId === role.terminalId && event.delivery === "delivered" && event.outcome === outcome && event.text === body;
}

// The receipt identifies the whole send, including collapsed reminders. Never split user text into parts.
export function verifiedBatch(resident: ResidentContext, events: ReadonlyMap<string, ResidentEvent>, text: string) {
  const { task, role, home } = resident;
  const batch = home && readDeliveryBatch(home, text);
  if (!batch || batch.taskId !== task.id || batch.ownerEpoch !== role.epoch || batch.target !== role.terminalId) return false;
  return batch.members.every(({ id, data }) => {
    if (!isRecord(data) || !isRecord(data.context)) return false;
    const { context } = data;
    if (data.kind === "ask") return verifiedAnswer(resident, id, data);
    if (data.kind === "worker") return verifiedWorker(resident, context, events.get(id));
    if (context.ownerEpoch !== role.epoch || typeof context.eventId !== "string") return false;
    const event = events.get(context.eventId);
    if (!event || event.terminalId !== role.terminalId) return false;
    if (context.kind === "nudge") return context.taskId === task.id;
    return data.kind === "task" && context.ownerTaskId === task.id && context.target === role.terminalId
      && (event.kind === "message" || event.kind === "owner") && event.delivery === "delivered" && event.deliveryId === id;
  });
}
