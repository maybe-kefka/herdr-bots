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
  TaskStoreError, addOwnerMessage, addUserFollowup, ownerLaunchFailure,
  applyTaskReply, attachOwnerTerminal, createTaskRecord, finishTask,
  newTaskId, planHandoffTaskRecord, readTaskOrNull, reopenTaskRecord,
  resumeOwnerRecord, taskDirFor,
} from "./tasks.js";
import {
  prepareTaskAttachments, withFollowupAttachments, writeTaskAttachmentFiles, type TaskAttachmentUpload,
} from "./task-attachments.js";
import {
  launchTaskOwner, resolveTaskHandler, taskPromptText,
  type TaskLaunchExecutor,
} from "./task-launch.js";
import { commitTask, withTaskLocks, type TaskLocks } from "./task-storage.js";
import { changeTaskOwner, commitOwnerChange, inspectOwnerTarget, type OwnerPlan } from "./task-delivery.js";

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

function planAssignment(
  context: TaskServiceContext, task: TaskRecord, launch: { terminalId: string; reused: boolean },
): OwnerPlan {
  const { terminalId, reused } = launch;
  const base = attachOwnerTerminal(task, terminalId, reused);
  const timeline = base.timeline.map(event => {
    if (event.kind !== "owner") return event;
    if (event.action !== "assigned" && event.action !== "handoff") return event;
    if (event.epoch !== base.ownerEpoch) return event;
    return { ...event, terminalId, ...(reused ? { reused: true } : {}) };
  });
  const assigned = { ...base, timeline };
  if (!reused) return { task: assigned };
  const event = timeline.find(item => item.kind === "owner" && item.epoch === base.ownerEpoch
    && (item.action === "assigned" || item.action === "handoff"));
  if (!event) throw new TaskStoreError("Missing task assignment", 409);
  return {
    task: assigned,
    delivery: {
      eventId: event.id, target: terminalId, env: context.env ?? process.env, source: context.source,
      message: taskPromptText(assigned, taskDirFor(context.home, task.id)),
    },
  };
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
      if (!readTaskOrNull(context.home, taskId)) {
        rmSync(taskDirFor(context.home, taskId), { recursive: true, force: true });
      }
      throw error;
    }
  };
  return changeTaskOwner(context.home, { id: taskId, create }, async created => {
    const launch = await launchTaskOwner({
      ...context,
      task: created,
      handler,
    });
    const { terminalId, reused } = launch;
    return commitOwnerChange(context.home, created, current => {
      if (launch.ok && terminalId) return planAssignment(context, current, { terminalId, reused });
      return { task: ownerLaunchFailure(current, launch.error ?? "Task owner launch failed", handler.name) };
    });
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
    const { terminalId, reused } = launch;
    if (!launch.ok || !terminalId) {
      const message = `Handoff launch failed: ${launch.error ?? "unknown error"}`;
      await commitOwnerChange(context.home, original, current => {
        assertPermission(current, input.actor, "handoff");
        return { task: ownerLaunchFailure(current, message, target.name) };
      });
      throw new TaskStoreError(message, 502, "launch_failed");
    }
    return commitOwnerChange(context.home, original, current => {
      assertPermission(current, input.actor, "handoff");
      const next = planHandoffTaskRecord({
        task: current, target: { ...targetSeed, terminalId }, cwd: targetCwd, force,
      });
      return planAssignment(context, next, { terminalId, reused });
    });
  });
}

export function replyTaskEntryAsync(context: TaskServiceContext, input: Parameters<typeof replyTaskEntry>[1]) {
  return withTaskLocks(context.home, input.taskId, held => replyTaskEntry(context, input, held));
}

export function replyTaskEntry(
  context: TaskServiceContext,
  input: { taskId: string; outcome: "message" | "result" | "blocked"; text: string; actor: TaskActor }, held?: TaskLocks,
): TaskRecord {
  return commitTask(context.home, input.taskId, task => {
    assertPermission(task, input.actor, "reply");
    if (input.outcome === "message") {
      if (input.actor.kind !== "owner") throw new TaskStoreError("Only the current owner may send messages", 403, "forbidden");
      return addOwnerMessage(task, input.text);
    }
    return applyTaskReply(task, { outcome: input.outcome, text: input.text, actorName: actorName(input.actor) });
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

export async function followupTaskEntry(
  context: TaskServiceContext,
  input: { taskId: string; message?: string; actor: TaskActor; attachments?: readonly TaskAttachmentUpload[] },
): Promise<TaskRecord & { followupEventId?: string }> {
  const env = context.env ?? process.env;
  let followupEventId: string | undefined;
  const updated = await changeTaskOwner(context.home, input.taskId, async task => {
    assertPermission(task, input.actor, "followup");
    const message = input.message?.trim() ?? "";
    const uploads = prepareTaskAttachments(input.attachments, "followup");
    if ((!message && !uploads.length) || message.length > MAX_FOLLOWUP_LENGTH || message.includes("\0")) {
      throw new TaskStoreError("Invalid follow-up message", 400);
    }
    const owner = currentTaskOwner(task);
    const inspection = owner.terminalId ? inspectOwnerTarget(owner.terminalId, context) : null;
    return withFollowupAttachments(context.home, task.id, message, uploads, async (attachments, prompt) => {
      const launch = !inspection || inspection.status === "offline"
        ? await launchTaskOwner({
          ...context, task: reopenTaskRecord(task), handler: resolveOwnerHandler(context.catalog, owner),
          kind: "followup", message: prompt,
        })
        : null;
      return commitOwnerChange(context.home, task, current => {
        assertPermission(current, input.actor, "followup");
        const active = reopenTaskRecord(current);
        const target = launch ? (launch.ok ? launch.terminalId : null) : owner.terminalId;
        if (inspection?.status === "failed" || !target) {
          const error = inspection?.status === "failed" ? inspection.error : launch?.error ?? "resume failed";
          const failed = addUserFollowup(active, message, { delivery: "failed", error, attachments });
          followupEventId = failed.eventId;
          return { task: launch ? ownerLaunchFailure(failed.task, error, owner.name) : failed.task };
        }
        const followup = addUserFollowup(active, message, { delivery: launch ? "resumed" : "queued", attachments });
        followupEventId = followup.eventId;
        const next = launch ? resumeOwnerRecord(followup.task, target, { reused: launch.reused }).task : followup.task;
        if (launch && !launch.reused) return { task: next };
        return {
          task: next,
          delivery: {
            eventId: followup.eventId, target, env, source: context.source,
            message: taskPromptText(next, taskDirFor(context.home, task.id), "followup", prompt),
          },
        };
      });
    });
  });
  // Concurrent attachment-only follow-ups have identical text. Identify this receipt without persisting extra fields.
  return input.attachments?.length ? { ...updated, followupEventId } : updated;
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
    return commitOwnerChange(context.home, task, current => {
      assertPermission(current, input.actor, "followup");
      if (launch.ok && launch.terminalId) {
        return { task: resumeOwnerRecord(current, launch.terminalId, { reused: launch.reused }).task };
      }
      return { task: ownerLaunchFailure(current, launch.error ?? "Task owner retry failed", owner.name) };
    });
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
