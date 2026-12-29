import type { TaskHandlerCatalogInput, TaskHandlerEntry } from "../shared/task-handlers.js";
import {
  checkTaskPermission, resolveTaskActor, type TaskActor, type TaskRecord,
} from "../shared/tasks.js";
import { resolve } from "node:path";
import { rmSync, statSync } from "node:fs";
import { canonicalPath, sameBoardHome } from "./paths.js";
import { taskActorInputFromEnv } from "../../workspace/agent-env.js";
import { assertSafeAgentCwd, isInsidePath } from "../../workspace/paths.js";
import {
  TaskStoreError, addUserFollowup, appendOwnerLaunchFailure,
  attachOwnerTerminal, createTaskRecord, currentTaskOwner as storeCurrentOwner, doneTaskRecord,
  linkParentSubtask, newTaskId, planHandoffTaskRecord, readTask, readTaskOrNull, reopenTaskRecord, replyTaskRecord,
  resumeOwnerRecord, taskDirFor, writeTask,
} from "./tasks.js";
import {
  prepareTaskAttachments, writeTaskAttachmentFiles, type TaskAttachmentUpload,
} from "./task-attachments.js";
import {
  launchTaskOwner, resolveTaskHandler, sendTaskTerminalMessage,
  taskTerminalLive, type TaskLaunchExecutor,
} from "./task-launch.js";

export interface TaskServiceContext {
  readonly home: string;
  readonly catalog: TaskHandlerCatalogInput;
  readonly env?: NodeJS.ProcessEnv;
  readonly executor?: TaskLaunchExecutor;
  readonly hcEnabled?: boolean;
  readonly boardUrl?: string | null;
  readonly source?: "cli" | "board";
}

export function inheritedTaskId(home: string, env: NodeJS.ProcessEnv): string | undefined {
  const taskId = env.BOTS_TASK_ID?.trim();
  const { hcTerminalId: terminalId } = taskActorInputFromEnv(env);
  if (!taskId || !terminalId) return taskId;
  // A resident keeps the first task's environment even after handing it off.
  const task = readTaskOrNull(home, taskId);
  const resident = task?.roles.some(role =>
    role.role === "owner" && role.session === "resident" && role.terminalId === terminalId);
  return resident ? undefined : taskId;
}

export function taskActorFromEnv(
  task: TaskRecord,
  options: { env?: NodeJS.ProcessEnv; human?: boolean } = {},
): TaskActor {
  const input = taskActorInputFromEnv(options.env ?? process.env);
  return resolveTaskActor(task, { ...input, human: options.human ?? input.human });
}

function actorName(actor: TaskActor): string {
  switch (actor.kind) {
    case "human": return actor.label ?? "user";
    case "owner": return actor.name;
    case "worker": return actor.name ?? actor.workerId ?? "worker";
    case "stale-owner": return actor.name;
    case "unauthorized": return "unauthorized";
  }
}

function assertPermission(task: TaskRecord, actor: TaskActor, action: "handoff" | "reply" | "done" | "followup"): void {
  const decision = checkTaskPermission(task, actor, action);
  if (!decision.ok) {
    const status = decision.code === "done" ? 409 : 403;
    throw new TaskStoreError(decision.error ?? "Task permission denied", status, decision.code);
  }
}

function validateDirectory(raw: string, label: string): string {
  const value = raw.trim();
  if (!value || value.includes("\0")) throw new TaskStoreError(`Invalid ${label}`, 400);
  const resolved = resolve(value);
  try {
    if (!statSync(resolved).isDirectory()) throw new TaskStoreError(`${label} is not a directory: ${resolved}`, 400);
  } catch (error) {
    if (error instanceof TaskStoreError) throw error;
    throw new TaskStoreError(`${label} not found: ${resolved}`, 400);
  }
  return resolved;
}

function assertTaskCwdSafe(cwd: string, roots: readonly string[]): void {
  try {
    assertSafeAgentCwd(cwd, roots);
  } catch (error) {
    throw new TaskStoreError(error instanceof Error ? error.message : String(error), 400);
  }
}

function validateTaskCwd(raw: string, roots: readonly string[]): string {
  const cwd = validateDirectory(raw, "task cwd");
  assertTaskCwdSafe(cwd, roots);
  const real = canonicalPath(cwd);
  if (!roots.some(root => isInsidePath(real, root))) {
    throw new TaskStoreError("Task cwd escapes registered workspaces", 403);
  }
  return real;
}

function updateOwnerTerminal(
  task: TaskRecord, terminalId: string, reused: boolean,
): TaskRecord {
  const base = attachOwnerTerminal(task, terminalId, reused);
  const timeline = base.timeline.map(event => {
    if (event.kind !== "owner") return event;
    if (event.action !== "assigned" && event.action !== "handoff" && event.action !== "resumed") return event;
    if (event.epoch !== base.ownerEpoch) return event;
    return { ...event, terminalId, ...(reused ? { reused: true } : {}) };
  });
  return { ...base, timeline };
}

export interface CreateTaskEntryInput {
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
  const env = context.env ?? process.env;
  if (typeof input.handler !== "string" || !input.handler.trim()) throw new TaskStoreError("Missing task handler", 400);
  const handler = resolveTaskHandler(catalog, input.handler, input.handlerWorkspace);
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
  let parentTask: TaskRecord | null = null;
  if (input.parentTaskId) {
    parentTask = readTask(context.home, input.parentTaskId);
    if (parentTask.status === "done") throw new TaskStoreError("Parent task is already done", 409, "done");
  }
  const taskId = newTaskId();
  const task = createTaskRecord({
    home: context.home,
    id: taskId,
    title: input.title,
    prompt: input.prompt ?? "",
    summary: input.summary ?? "",
    scope: input.scope ?? null,
    workspace: originWorkspace,
    cwd,
    owner: { name: handler.name, workspace: handler.workspace, session: handler.session, terminalId: null },
    source: context.source ?? "cli",
    parentTaskId: input.parentTaskId ?? null,
    files: [...(input.files ?? []), ...attachments.map(attachment => attachment.storageName)],
    artifacts: input.artifacts ?? [],
  });
  try {
    writeTaskAttachmentFiles(context.home, task.id, attachments);
  } catch (error) {
    rmSync(taskDirFor(context.home, task.id), { recursive: true, force: true });
    throw error;
  }
  if (parentTask) linkParentSubtask(context.home, parentTask, task);
  const launch = await launchTaskOwner({
    home: context.home,
    task,
    handler,
    env,
    executor: context.executor,
    hcEnabled: context.hcEnabled,
    boardUrl: context.boardUrl,
  });
  if (launch.ok && launch.terminalId) {
    writeTask(context.home, updateOwnerTerminal(task, launch.terminalId, launch.reused));
  } else {
    appendOwnerLaunchFailure(context.home, task, launch.error ?? "Task owner launch failed", handler.name);
  }
  return readTask(context.home, task.id);
}

export interface HandoffTaskEntryInput {
  readonly taskId: string;
  readonly target: string;
  readonly targetWorkspace?: string | null;
  readonly cwd?: string | null;
  readonly force?: boolean;
  readonly actor: TaskActor;
}

export async function handoffTaskEntry(
  context: TaskServiceContext,
  input: HandoffTaskEntryInput,
): Promise<TaskRecord> {
  const env = context.env ?? process.env;
  const original = readTask(context.home, input.taskId);
  assertPermission(original, input.actor, "handoff");
  const target = resolveTaskHandler(context.catalog, input.target, input.targetWorkspace);
  const targetSeed = {
    name: target.name, workspace: target.workspace, session: target.session, terminalId: null,
  };
  const force = input.force === true;
  // Validate the handoff policy before spawning anything; no persisted ownership changes yet.
  const roots = [original.workspace, target.workspace, ...context.catalog.workspaces];
  let targetCwd: string;
  if (input.cwd == null) {
    targetCwd = sameBoardHome(original.cwd, original.workspace) ? target.workspace : original.cwd;
    assertTaskCwdSafe(targetCwd, roots);
  } else {
    targetCwd = validateTaskCwd(input.cwd, roots);
  }
  planHandoffTaskRecord({ task: original, target: targetSeed, cwd: targetCwd, force });
  const launch = await launchTaskOwner({
    home: context.home,
    task: original,
    handler: target,
    cwd: targetCwd,
    epoch: original.ownerEpoch + 1,
    env,
    executor: context.executor,
    hcEnabled: context.hcEnabled,
    boardUrl: context.boardUrl,
  });
  if (!launch.ok || !launch.terminalId) {
    const errorMessage = launch.error ?? "unknown error";
    const current = readTask(context.home, original.id);
    appendOwnerLaunchFailure(context.home, current, `Handoff launch failed: ${errorMessage}`, target.name);
    throw new TaskStoreError(`Handoff launch failed: ${errorMessage}`, 502, "launch_failed");
  }
  const current = readTask(context.home, original.id);
  const next = planHandoffTaskRecord({
    task: current,
    target: { ...targetSeed, terminalId: launch.terminalId },
    cwd: targetCwd,
    force,
  });
  writeTask(context.home, updateOwnerTerminal(next, launch.terminalId, launch.reused));
  return readTask(context.home, original.id);
}

export function replyTaskEntry(
  context: TaskServiceContext,
  input: { taskId: string; outcome: "result" | "blocked"; text: string; actor: TaskActor },
): TaskRecord {
  const task = readTask(context.home, input.taskId);
  assertPermission(task, input.actor, "reply");
  const name = actorName(input.actor);
  return replyTaskRecord({
    home: context.home,
    task,
    outcome: input.outcome,
    text: input.text,
    actorName: name,
  });
}

export function doneTaskEntry(
  context: TaskServiceContext,
  input: { taskId: string; text?: string; actor: TaskActor },
): TaskRecord {
  const task = readTask(context.home, input.taskId);
  assertPermission(task, input.actor, "done");
  const name = actorName(input.actor);
  return doneTaskRecord({ home: context.home, task, text: input.text, actorName: name });
}

export async function followupTaskEntry(
  context: TaskServiceContext,
  input: { taskId: string; message: string; actor: TaskActor },
): Promise<TaskRecord> {
  const env = context.env ?? process.env;
  const task = readTask(context.home, input.taskId);
  assertPermission(task, input.actor, "followup");
  const message = input.message.trim();
  if (!message || message.length > 10000 || message.includes("\0")) {
    throw new TaskStoreError("Invalid follow-up message", 400);
  }
  const activeTask = task.status === "done" ? reopenTaskRecord(task) : task;
  const owner = storeCurrentOwner(activeTask);
  if (context.hcEnabled !== false && taskTerminalLive(owner.terminalId, env)) {
    const prompt = `[TASK_FOLLOWUP] task=${activeTask.id} | task_dir=${taskDirFor(context.home, activeTask.id)} | ${message}`;
    const sent = sendTaskTerminalMessage(owner.terminalId!, prompt, env);
    if (sent.ok) {
      return writeTask(context.home, addUserFollowup(activeTask, message, "delivered"));
    }
  }
  const handler = resolveOwnerHandler(context.catalog, owner);
  const launch = await launchTaskOwner({
    home: context.home,
    task: activeTask,
    handler,
    env,
    executor: context.executor,
    hcEnabled: context.hcEnabled,
    boardUrl: context.boardUrl,
    kind: "followup",
    message,
  });
  if (launch.ok && launch.terminalId) {
    const withFollowup = addUserFollowup(activeTask, message, "resumed");
    const resumed = resumeOwnerRecord(withFollowup, launch.terminalId, { reused: launch.reused });
    return writeTask(context.home, resumed.task);
  }
  const failed = addUserFollowup(activeTask, message, "failed", launch.error ?? "resume failed");
  appendOwnerLaunchFailure(context.home, failed, launch.error ?? "Task owner relaunch failed", owner.name);
  return readTask(context.home, activeTask.id);
}

export async function retryTaskOwnerEntry(
  context: TaskServiceContext,
  input: { taskId: string; actor: TaskActor },
): Promise<TaskRecord> {
  const env = context.env ?? process.env;
  const task = readTask(context.home, input.taskId);
  assertPermission(task, input.actor, "followup");
  const owner = storeCurrentOwner(task);
  const handler = resolveOwnerHandler(context.catalog, owner);
  const launch = await launchTaskOwner({
    home: context.home,
    task,
    handler,
    env,
    executor: context.executor,
    hcEnabled: context.hcEnabled,
    skipReuse: true,
    boardUrl: context.boardUrl,
    kind: "task",
  });
  if (launch.ok && launch.terminalId) {
    const resumed = resumeOwnerRecord(task, launch.terminalId, { reused: launch.reused });
    return writeTask(context.home, resumed.task);
  }
  appendOwnerLaunchFailure(context.home, task, launch.error ?? "Task owner retry failed", owner.name);
  return readTask(context.home, task.id);
}

function resolveOwnerHandler(
  catalog: TaskHandlerCatalogInput,
  owner: { name: string; workspace: string; session: TaskHandlerEntry["session"] },
): Pick<TaskHandlerEntry, "name" | "workspace" | "session"> {
  try {
    const found = resolveTaskHandler(catalog, owner.name, owner.workspace);
    return found;
  } catch {
    return { name: owner.name, workspace: owner.workspace, session: owner.session };
  }
}
