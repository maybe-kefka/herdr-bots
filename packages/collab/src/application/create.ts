import { rmSync } from "node:fs";
import { boardTaskDir, sameBoardHome } from "../adapters/paths.js";
import { readTaskOrNull, withTaskLocks } from "../adapters/storage.js";
import {
  prepareTaskAttachments, removeUnreferencedTaskFiles, writeTaskAttachmentFiles, type TaskAttachmentUpload,
} from "../capabilities/files/attachments.js";
import { TaskStoreError } from "../model/errors.js";
import { resolveTaskHandler } from "../registry/handlers.js";
import { newTaskId, ownerLaunchFailure } from "../task/records.js";
import { launchTaskOwner, selectedResident } from "./launch.js";
import { planAssignment, validateDirectory, validateTaskCwd, type TaskServiceContext } from "./context.js";
import { changeTaskOwner, commitOwnerChange } from "./owner-change.js";
import { createTaskRecord } from "./records-impl.js";
import type { TaskHandlerSelection } from "@herdr-bots/protocol/task-handlers";
import type { TaskRecord } from "@herdr-bots/protocol/tasks";

export interface CreateTaskEntryInput extends TaskHandlerSelection {
  readonly title: string;
  readonly prompt?: string;
  readonly summary?: string;
  readonly scope?: string | null;
  readonly handler: string;
  readonly handlerWorkspace?: string | null;
  readonly originWorkspace?: string | null;
  readonly cwd?: string | null;
  readonly parentTaskId?: string | null;
  readonly files?: readonly string[];
  readonly artifacts?: readonly string[];
  readonly attachments?: readonly TaskAttachmentUpload[];
}

export async function createTaskEntry(
  context: TaskServiceContext,
  input: CreateTaskEntryInput,
): Promise<TaskRecord> {
  const catalog = context.catalog;
  if (typeof input.handler !== "string" || !input.handler.trim()) throw new TaskStoreError("Missing task handler", 400);
  const handler = resolveTaskHandler(catalog, input.handler, input.handlerWorkspace, context.ports.scanBots);
  const attachments = prepareTaskAttachments(input.attachments);
  const originWorkspace = validateDirectory(
    input.originWorkspace?.trim() || catalog.defaultWorkspace,
    "origin workspace",
  );
  const originKnown = sameBoardHome(originWorkspace, catalog.defaultWorkspace)
    || catalog.workspaces.some(workspace => sameBoardHome(workspace, originWorkspace));
  if (!originKnown) throw new TaskStoreError("Origin workspace is not registered", 403);
  const cwd = validateTaskCwd(input.cwd?.trim() || handler.workspace, [
    originWorkspace, handler.workspace, ...catalog.workspaces,
  ]);
  const selected = selectedResident(context, handler, { cwd, targetTerminalId: input.targetTerminalId }, context.ports);
  const taskId = newTaskId();
  const create = async () => {
    try {
      writeTaskAttachmentFiles(context.home, taskId, attachments);
      const ids = input.parentTaskId ? [input.parentTaskId, taskId] : [taskId];
      return await withTaskLocks(context.home, ids, held => createTaskRecord({
        home: context.home, id: taskId, title: input.title,
        prompt: input.prompt ?? "", summary: input.summary ?? "", scope: input.scope ?? null,
        workspace: originWorkspace, cwd,
        owner: { name: handler.name, workspace: handler.workspace, session: handler.session, terminalId: null },
        source: context.source ?? "cli", parentTaskId: input.parentTaskId ?? null,
        files: [...(input.files ?? []), ...attachments.map(attachment => attachment.storageName)],
        artifacts: input.artifacts ?? [],
      }, held));
    } catch (error) {
      removeUnreferencedTaskFiles(context.home, taskId, attachments.map(attachment => attachment.storageName));
      if (!readTaskOrNull(context.home, taskId)) {
        rmSync(boardTaskDir(context.home, taskId), { recursive: true, force: true });
      }
      throw error;
    }
  };
  return changeTaskOwner(context.home, { id: taskId, create }, async created => {
    const launch = await launchTaskOwner({
      home: context.home, env: context.env, executor: context.executor, hcEnabled: context.hcEnabled, boardUrl: context.boardUrl,
      task: created, skipReuse: input.startNew,
      eventId: created.timeline.find(event => event.kind === "owner" && event.action === "assigned")?.id,
      handler,
    }, context.ports, selected);
    const { terminalId, reused, watcher } = launch;
    return commitOwnerChange(context.home, created, current => {
      if (launch.ok && terminalId) {
        return planAssignment(context, current, { terminalId, reused, watcher, managed: launch.managed, node: launch.node });
      }
      return { task: ownerLaunchFailure(current, launch.error ?? "Task owner launch failed", handler.name) };
    }, { entry: context.ports.boardEntry() });
  });
}
