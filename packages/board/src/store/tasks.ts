import {
  addSubtask, answerTaskAsk, appendTimelineEvent, applyTaskReply, assignCurrentWorker,
  canRecordOwnerFailure, createTask, finishTask, openTaskAsk, ownerLaunchFailure,
  type CreateTaskInput, type ReplyInput,
} from "@herdr-bots/collab/tasks";
import type { TaskRecord, TaskTimelineEvent, TaskWorkerRole } from "@herdr-bots/protocol/tasks";
import { commitTask, commitTaskWithResult, insertTask, type TaskLocks } from "@herdr-bots/collab/storage";

export function createTaskRecord(input: CreateTaskInput & { home: string }, held?: TaskLocks): TaskRecord {
  const record = createTask(input);
  if (!record.parentTaskId) return insertTask(input.home, record, held);
  // A new child has no other links. Lock the existing parent first and publish only after validation.
  commitTask(input.home, record.parentTaskId, parent => {
    const next = addSubtask(parent, record);
    insertTask(input.home, record, held);
    return next;
  }, held);
  return record;
}

export function appendTaskTimeline(home: string, task: TaskRecord, event: TaskTimelineEvent): TaskRecord {
  return commitTask(home, task, current => appendTimelineEvent(current, event));
}

export function appendOwnerLaunchFailure(
  home: string, task: TaskRecord, message: string, targetName?: string,
  details: { terminalId?: string | null; exitCode?: number | null } = {}, held?: TaskLocks,
): TaskRecord | null {
  const { task: updated, value: recorded } = commitTaskWithResult(home, task, current => {
    if (!canRecordOwnerFailure(current, details.terminalId)) return { task: current, value: false };
    return { task: ownerLaunchFailure(current, message, targetName, details), value: true };
  }, held);
  return recorded ? updated : null;
}

export function replyTaskRecord(input: ReplyInput & { home: string; task: TaskRecord }): TaskRecord {
  return commitTask(input.home, input.task, task => applyTaskReply(task, input));
}

export function doneTaskRecord(input: {
  home: string; task: TaskRecord; text?: string; actorName: string;
}): TaskRecord {
  return commitTask(input.home, input.task, task => finishTask(task, input));
}

export function linkParentSubtask(
  home: string, parent: TaskRecord, child: TaskRecord,
): TaskRecord {
  return commitTask(home, parent, current => addSubtask(current, child));
}

export function recordTaskWorker(home: string, task: TaskRecord, worker: TaskWorkerRole): TaskRecord {
  return commitTask(home, task, current => assignCurrentWorker(current, worker));
}

export function appendTaskAskEvent(home: string, task: TaskRecord, itemId: string, itemHome?: string): TaskRecord {
  return commitTask(home, task, current => openTaskAsk(current, itemId, itemHome));
}

export function markTaskAskAnswered(home: string, task: TaskRecord, itemId: string): TaskRecord {
  return commitTask(home, task.id, current => answerTaskAsk(current, itemId));
}
