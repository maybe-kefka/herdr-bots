import type { TaskHandlerCatalogInput, TaskHandlerEntry } from "../shared/task-handlers.js";
import {
  activeTaskWorkers, checkTaskPermission, currentTaskOwner, resolveTaskActor, taskOwners, type TaskActor, type TaskRecord,
} from "../shared/tasks.js";
import { resolve } from "node:path";
import { rmSync, statSync } from "node:fs";
import { canonicalPath, sameBoardHome } from "./paths.js";
import { taskActorInputFromEnv } from "../../workspace/agent-env.js";
import { assertSafeAgentCwd, isInsidePath } from "../../workspace/paths.js";
import {
  TaskStoreError, addUserFollowup, appendOwnerLaunchFailure,
  attachOwnerTerminal, createTaskRecord, doneTaskRecord,
  linkParentSubtask, newTaskId, planHandoffTaskRecord, readTask, readTaskOrNull, reopenTaskRecord, replyTaskRecord,
  resumeOwnerRecord, taskDirFor, writeTask,
} from "./tasks.js";
import {
  prepareTaskAttachments, writeTaskAttachmentFiles, type TaskAttachmentUpload,
} from "./task-attachments.js";
import {
  launchTaskOwner, resolveTaskHandler, taskPromptText,
  type TaskLaunchExecutor,
} from "./task-launch.js";
import { changeTaskOwner, deliverTaskEvent, inspectOwnerTarget, readSameOwner, type OwnerChange } from "./task-delivery.js";

const MAX_FOLLOWUP_LENGTH = 10_000;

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
  const task = readTaskOrNull(home, taskId);
  if (!task) return taskId;
  const owner = currentTaskOwner(task);
  if (owner.terminalId === terminalId) return owner.session === "resident" ? undefined : taskId;
  if (activeTaskWorkers(task).some(worker => worker.terminalId === terminalId)) return taskId;
  // After handoff a resident can still carry its first task's environment.
  const formerResident = taskOwners(task).some(role =>
    !role.active && role.session === "resident" && role.terminalId === terminalId);
  return formerResident ? undefined : taskId;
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

function persistAssignment(
  context: TaskServiceContext, task: TaskRecord, launch: { terminalId: string; reused: boolean },
): OwnerChange {
  const { terminalId, reused } = launch;
  const base = attachOwnerTerminal(task, terminalId, reused);
  const timeline = base.timeline.map(event => {
    if (event.kind !== "owner") return event;
    if (event.action !== "assigned" && event.action !== "handoff") return event;
    if (event.epoch !== base.ownerEpoch) return event;
    return { ...event, terminalId, ...(reused ? { reused: true } : {}) };
  });
  const assigned = { ...base, timeline };
  if (!reused) return { kind: "task", task: writeTask(context.home, assigned) };
  const event = timeline.find(item => item.kind === "owner" && item.epoch === base.ownerEpoch
    && (item.action === "assigned" || item.action === "handoff"));
  if (!event) throw new TaskStoreError("Missing task assignment", 409);
  return deliverTaskEvent({
    home: context.home, source: context.source, task: assigned, eventId: event.id, target: terminalId,
    message: taskPromptText(assigned, taskDirFor(context.home, task.id)), env: context.env ?? process.env,
  });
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
  return changeTaskOwner(context.home, task.id, async created => {
    const launch = await launchTaskOwner({
      ...context,
      task: created,
      handler,
    });
    const current = readSameOwner(context.home, created);
    if (launch.ok && launch.terminalId) {
      return persistAssignment(context, current, { terminalId: launch.terminalId, reused: launch.reused });
    }
    return {
      kind: "task", task: appendOwnerLaunchFailure(context.home, current, launch.error ?? "Task owner launch failed", handler.name),
    };
  });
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
  return changeTaskOwner(context.home, input.taskId, async original => {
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
      const previousOwner = currentTaskOwner(original);
      targetCwd = sameBoardHome(original.cwd, previousOwner.workspace) ? target.workspace : original.cwd;
      assertTaskCwdSafe(targetCwd, roots);
    } else {
      targetCwd = validateTaskCwd(input.cwd, roots);
    }
    planHandoffTaskRecord({ task: original, target: targetSeed, cwd: targetCwd, force });
    const launch = await launchTaskOwner({
      ...context,
      task: original,
      handler: target,
      cwd: targetCwd,
      epoch: original.ownerEpoch + 1,
    });
    const current = readSameOwner(context.home, original);
    if (!launch.ok || !launch.terminalId) {
      const errorMessage = launch.error ?? "unknown error";
      appendOwnerLaunchFailure(context.home, current, `Handoff launch failed: ${errorMessage}`, target.name);
      throw new TaskStoreError(`Handoff launch failed: ${errorMessage}`, 502, "launch_failed");
    }
    const next = planHandoffTaskRecord({
      task: current,
      target: { ...targetSeed, terminalId: launch.terminalId },
      cwd: targetCwd,
      force,
    });
    return persistAssignment(context, next, { terminalId: launch.terminalId, reused: launch.reused });
  });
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
  return changeTaskOwner(context.home, input.taskId, async task => {
    assertPermission(task, input.actor, "followup");
    const message = input.message.trim();
    if (!message || message.length > MAX_FOLLOWUP_LENGTH || message.includes("\0")) {
      throw new TaskStoreError("Invalid follow-up message", 400);
    }
    const activeTask = reopenTaskRecord(task);
    const owner = currentTaskOwner(activeTask);
    const inspection = owner.terminalId ? inspectOwnerTarget(owner.terminalId, context) : null;
    if (inspection?.status === "failed") {
      const failed = addUserFollowup(activeTask, message, { delivery: "failed", error: inspection.error });
      return { kind: "task", task: writeTask(context.home, failed.task) };
    }
    if (owner.terminalId && inspection?.status === "available") {
      const prompt = taskPromptText(activeTask, taskDirFor(context.home, task.id), "followup", message);
      const queued = addUserFollowup(activeTask, message, { delivery: "queued" });
      return deliverTaskEvent({
        home: context.home, source: context.source, ...queued,
        target: owner.terminalId, message: prompt, env,
      });
    }
    const handler = resolveOwnerHandler(context.catalog, owner);
    const launch = await launchTaskOwner({
      ...context,
      task: activeTask,
      handler,
      kind: "followup",
      message,
    });
    const current = reopenTaskRecord(readSameOwner(context.home, task));
    if (launch.ok && launch.terminalId) {
      const followup = addUserFollowup(current, message, { delivery: "resumed" });
      const resumed = resumeOwnerRecord(followup.task, launch.terminalId, { reused: launch.reused });
      if (launch.reused) {
        return deliverTaskEvent({
          home: context.home, source: context.source, task: resumed.task, eventId: followup.eventId, target: launch.terminalId,
          message: taskPromptText(resumed.task, taskDirFor(context.home, task.id), "followup", message), env,
        });
      }
      return { kind: "task", task: writeTask(context.home, resumed.task) };
    }
    const failed = addUserFollowup(current, message, { delivery: "failed", error: launch.error ?? "resume failed" });
    return {
      kind: "task", task: appendOwnerLaunchFailure(context.home, failed.task, launch.error ?? "Task owner relaunch failed", owner.name),
    };
  });
}

export async function retryTaskOwnerEntry(
  context: TaskServiceContext,
  input: { taskId: string; actor: TaskActor },
): Promise<TaskRecord> {
  return changeTaskOwner(context.home, input.taskId, async task => {
    assertPermission(task, input.actor, "followup");
    const owner = currentTaskOwner(task);
    if (owner.terminalId && inspectOwnerTarget(owner.terminalId, context).status !== "offline") {
      throw new TaskStoreError("Retry requires a confirmed offline Owner", 409);
    }
    const handler = resolveOwnerHandler(context.catalog, owner);
    const launch = await launchTaskOwner({
      ...context,
      task,
      handler,
      skipReuse: true,
      kind: "task",
    });
    const current = readSameOwner(context.home, task);
    if (launch.ok && launch.terminalId) {
      const resumed = resumeOwnerRecord(current, launch.terminalId, { reused: launch.reused });
      return { kind: "task", task: writeTask(context.home, resumed.task) };
    }
    return {
      kind: "task", task: appendOwnerLaunchFailure(context.home, current, launch.error ?? "Task owner retry failed", owner.name),
    };
  });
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
