import { commitTask, withTaskLocks, type TaskLocks } from "../adapters/storage.js";
import { ownerTurn, ownerTurnAsync } from "../adapters/turn-probe.js";
import { TaskStoreError } from "../model/errors.js";
import { withLaunchReceipt } from "../task/ack.js";
import { addOwnerMessage, applyTaskReply, finishTask } from "../task/records.js";
import type { TaskActor, TaskRecord } from "@herdr-bots/protocol/tasks";
import { ownerReceipts, type TaskResponseOptions } from "./task-ack-impl.js";
import { assertPermission, type TaskServiceContext } from "./context.js";

function actorName(actor: TaskActor): string {
  switch (actor.kind) {
    case "human": return actor.label ?? "user";
    case "owner": return actor.name;
    case "worker": return actor.name ?? actor.workerId ?? "worker";
    case "stale-owner": return actor.name;
    case "unauthorized": return "unauthorized";
  }
}

function parseAckEventIds(value: unknown): string[] | undefined {
  if (value === undefined) return;
  const invalid = () => new TaskStoreError("Expected ackEventIds to be a non-empty array of event IDs", 400);
  if (!Array.isArray(value) || !value.length) throw invalid();
  const ids: string[] = [];
  for (const id of value) {
    if (typeof id !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(id)) throw invalid();
    ids.push(id);
  }
  return ids;
}

export async function replyTaskEntryAsync(context: TaskServiceContext, input: Parameters<typeof replyTaskEntry>[1]) {
  const turn = await ownerTurnAsync(context, input);
  return withTaskLocks(context.home, input.taskId, held => replyTaskEntry(context, input, { held, turn }));
}

export function replyTaskEntry(
  context: TaskServiceContext,
  input: { taskId: string; outcome: "message" | "result" | "blocked"; text: string; actor: TaskActor; ackEventIds?: unknown },
  { held, turn = ownerTurn(context, input) }: TaskResponseOptions = {},
): TaskRecord {
  return commitTask(context.home, input.taskId, current => {
    assertPermission(current, input.actor, "reply");
    const task = withLaunchReceipt(current, turn?.target, turn?.labels);
    const ids = parseAckEventIds(input.ackEventIds);
    const ackEventIds = ownerReceipts({ home: context.home, task, turn, ids });
    if (input.outcome === "message") {
      if (input.actor.kind !== "owner") throw new TaskStoreError("Only the current owner may send messages", 403, "forbidden");
      return addOwnerMessage(task, input.text, ackEventIds);
    }
    return applyTaskReply(task, { ackEventIds, outcome: input.outcome, text: input.text, actorName: actorName(input.actor) });
  }, held);
}

export function doneTaskEntryAsync(context: TaskServiceContext, input: Parameters<typeof doneTaskEntry>[1]) {
  return withTaskLocks(context.home, input.taskId, held => doneTaskEntry(context, input, held));
}

export function doneTaskEntry(
  context: TaskServiceContext,
  input: { taskId: string; text?: string; actor: TaskActor }, held?: TaskLocks,
): TaskRecord {
  return commitTask(context.home, input.taskId, task => {
    assertPermission(task, input.actor, "done");
    return finishTask(task, { text: input.text, actorName: actorName(input.actor) });
  }, held);
}
