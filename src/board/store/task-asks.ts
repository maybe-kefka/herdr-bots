// Task-linked Ask: one board item shared by the task timeline and the global inbox.
import type { BoardField, BoardItem } from "./types.js";
import type { TaskRecord } from "../shared/tasks.js";
import {
  checkTaskPermission, currentTaskOwner, isTaskId, type TaskActor,
} from "../shared/tasks.js";
import { createBoardItem, saveBoardAnswers } from "./items.js";
import {
  appendTaskAskEvent, markTaskAskAnswered, readTask, readTaskOrNull, TaskStoreError,
} from "./tasks.js";

export interface TaskAskServiceContext {
  readonly home: string;
  readonly env?: NodeJS.ProcessEnv;
  readonly source?: "cli" | "board";
}

export interface CreateTaskAskEntryInput {
  readonly taskId: string;
  readonly title: string;
  readonly summary?: string;
  readonly scope?: string | null;
  readonly replyTo?: string | null;
  readonly fields?: readonly BoardField[];
  readonly files?: readonly string[];
  readonly artifacts?: readonly string[];
  readonly actor: TaskActor;
}

function askerMetadataEnv(base: NodeJS.ProcessEnv | undefined, name: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...(base ?? process.env), BOTS_CURRENT_BOT: name };
  delete env.BOTS_CURRENT_TEAM;
  delete env.BOTS_CURRENT_ROLE;
  delete env.BOTS_TEAM_RUN_ID;
  return env;
}

export function createTaskAskEntry(
  context: TaskAskServiceContext,
  input: CreateTaskAskEntryInput,
): { item: BoardItem; task: TaskRecord } {
  if (!isTaskId(input.taskId)) throw new TaskStoreError(`Invalid task id "${String(input.taskId)}"`, 400);
  const task = readTask(context.home, input.taskId);
  const decision = checkTaskPermission(task, input.actor, "ask");
  if (!decision.ok) {
    throw new TaskStoreError(decision.error ?? "Task ask permission denied", decision.code === "done" ? 409 : 403, decision.code);
  }
  const asker = decision.worker ?? currentTaskOwner(task);
  let item: BoardItem;
  try {
    item = createBoardItem({
      home: context.home,
      title: input.title,
      summary: input.summary ?? "",
      scope: input.scope ?? null,
      replyTo: input.replyTo?.trim() || asker.terminalId || null,
      taskId: task.id,
      fields: [...(input.fields ?? [])],
      files: [...(input.files ?? [])],
      ...(input.artifacts?.length ? { artifacts: [...input.artifacts] } : {}),
      cwd: context.home,
      env: askerMetadataEnv(context.env, asker.name),
    });
  } catch (error) {
    throw new TaskStoreError(error instanceof Error ? error.message : String(error), 400);
  }
  const updated = appendTaskAskEvent(context.home, task, item.id, item.home);
  return { item, task: updated };
}

export function answerBoardItemEntry(
  home: string,
  id: string,
  rawAnswers: unknown,
  options: { noSend?: boolean } = {},
): { item: BoardItem; task: TaskRecord | null } {
  const item = saveBoardAnswers(home, id, rawAnswers, options);
  if (!item.taskId) return { item, task: null };
  const task = readTaskOrNull(home, item.taskId);
  if (!task) return { item, task: null };
  return { item, task: markTaskAskAnswered(home, task, item.id) };
}
