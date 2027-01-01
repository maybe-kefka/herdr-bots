// Task-linked Ask: one board item shared by the task timeline and the global inbox.
import type { BoardField, BoardItem } from "@herdr-bots/protocol/types";
import { currentTaskOwner, isTaskId, type TaskActor, type TaskRecord } from "@herdr-bots/protocol/tasks";
import { commitTaskWithResult, withTaskLocks, type TaskLocks } from "../adapters/storage.js";
import { createBoardItem, readBoardItem } from "../capabilities/asks/items.js";
import { checkTaskPermission } from "../task/permissions.js";
import { openTaskAsk } from "../task/records.js";
import { TaskStoreError } from "../model/errors.js";
import { ownerTurn, ownerTurnAsync, type Turn } from "../adapters/turn-probe.js";
import { withLaunchReceipt } from "../task/ack.js";
import { ownerReceipts } from "./task-ack-impl.js";
import { createCollaboration, taskCapabilities } from "./scoped.js";
import { taskCapabilityHooks } from "./task-hooks.js";

export { BoardFilePreviewError } from "../model/errors.js";
export {
  assertPreviewFileLimit, classifyPreviewFile,
  type BoardFilePreview, type BoardFilePreviewKind, type BoardFileRaw, type PreviewFileClassification,
} from "../adapters/ask-files.js";
export { readBoardFilePreview, readBoardFileRaw } from "../capabilities/asks/preview.js";
export { createBoardItem, listBoardItems, readBoardItem, writeBoardItem } from "../capabilities/asks/items.js";
export {
  queryBoardItems, type AskStatusFilter, type BoardItemPage, type BoardItemQuery,
} from "../adapters/sqlite/queries.js";
export { finishAnswer } from "../delivery/answer.js";
export {
  formatAnswerValue, formatBoardReply, queueAnswer, saveBoardAnswers,
} from "../capabilities/asks/answers.js";

interface TaskAskServiceContext {
  readonly home: string;
  readonly env?: NodeJS.ProcessEnv;
  readonly source?: "cli" | "board";
}

interface CreateTaskAskEntryInput {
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

export async function createTaskAskEntryAsync(context: TaskAskServiceContext, input: CreateTaskAskEntryInput) {
  const turn = await ownerTurnAsync(context, input);
  return withTaskLocks(context.home, input.taskId, held => createTaskAskEntry(context, input, { held, turn }));
}

export function createTaskAskEntry(
  context: TaskAskServiceContext,
  input: CreateTaskAskEntryInput,
  { held, turn = ownerTurn(context, input) }: {
    held?: TaskLocks;
    turn?: Turn;
  } = {},
): { item: BoardItem; task: TaskRecord } {
  if (!isTaskId(input.taskId)) throw new TaskStoreError(`Invalid task id "${String(input.taskId)}"`, 400);
  const { task, value: item } = commitTaskWithResult(context.home, input.taskId, current => {
    const { item, askerId } = createAskItem(context, input, current);
    const delivered = withLaunchReceipt(current, turn?.target, turn?.labels);
    const ackEventIds = input.actor.kind === "owner"
      ? ownerReceipts({ home: context.home, task: delivered, turn })
      : undefined;
    return { task: openTaskAsk(delivered, item.id, { home: item.home, askerId, ackEventIds }), value: item };
  }, held);
  return { item, task };
}

function createAskItem(
  context: TaskAskServiceContext, input: CreateTaskAskEntryInput, task: TaskRecord,
): { item: BoardItem; askerId: string } {
  const decision = checkTaskPermission(task, input.actor, "ask");
  if (!decision.ok) {
    throw new TaskStoreError(decision.error ?? "Task ask permission denied", decision.code === "done" ? 409 : 403, decision.code);
  }
  const asker = decision.worker ?? currentTaskOwner(task);
  try {
    const item = createBoardItem({
      home: context.home,
      title: input.title,
      summary: input.summary ?? "",
      scope: input.scope ?? null,
      replyTo: input.replyTo?.trim() || asker.terminalId || null,
      taskId: task.id,
      askerRoleId: asker.id,
      askedEpoch: task.ownerEpoch,
      fields: [...(input.fields ?? [])],
      files: [...(input.files ?? [])],
      ...(input.artifacts?.length ? { artifacts: [...input.artifacts] } : {}),
      cwd: context.home,
      env: askerMetadataEnv(context.env, asker.name),
    });
    return { item, askerId: asker.id };
  } catch (error) {
    if (error instanceof TaskStoreError) throw error;
    throw new TaskStoreError(error instanceof Error ? error.message : String(error), 400);
  }
}

export async function answerBoardItemEntryAsync(
  home: string, id: string, rawAnswers: unknown, options: { noSend?: boolean } = {},
) {
  const { taskId } = readBoardItem(home, id);
  return withTaskLocks(home, taskId ?? [], () => answerBoardItemEntry(home, id, rawAnswers, options));
}

export function answerBoardItemEntry(
  home: string,
  id: string,
  rawAnswers: unknown,
  options: { noSend?: boolean } = {},
): { item: BoardItem; task: TaskRecord | null } {
  const current = readBoardItem(home, id);
  if (current.assetScope.kind === "workspace") {
    return createCollaboration({ home }).workspace(current.assetScope.workspaceId).asks.answer(id, rawAnswers, options);
  }
  const capabilities = taskCapabilities({
    home, taskId: current.assetScope.taskId, actor: { kind: "human" },
    hooks: taskCapabilityHooks(home),
  });
  return capabilities.asks.answer(id, rawAnswers, options);
}
