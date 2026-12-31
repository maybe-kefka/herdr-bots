import { boardTaskDir, canonicalPath, sameBoardHome } from "@herdr-bots/collab/paths";
import type { TaskHandlerCatalogInput, TaskHandlerEntry, TaskHandlerSelection } from "@herdr-bots/protocol/task-handlers";
import { checkTaskPermission, resolveTaskActor } from "@herdr-bots/collab/permissions";
import {
  activeTaskWorkers, currentTaskOwner, taskOwners,
  type TaskActor, type TaskRecord, type TaskTraceNode,
} from "@herdr-bots/protocol/tasks";
import { hcGetTerminalAsync } from "@herdr-bots/hc/cli";
import { traceNode } from "./trace-session.js";
import { observeRole } from "./task-trace.js";
import { resolve } from "node:path";
import { rmSync, statSync } from "node:fs";
import { taskActorInputFromEnv } from "../workspace/agent-env.js";
import { assertSafeAgentCwd, isInsidePath } from "@herdr-bots/bots/workspace";
import { TaskStoreError } from "@herdr-bots/collab/errors";
import {
  addOwnerMessage, addUserFollowup, ownerLaunchFailure, applyTaskReply, attachOwnerTerminal, finishTask,
  newEventId, newTaskId, planHandoffTaskRecord, reopenTaskRecord, resumeOwnerRecord,
} from "@herdr-bots/collab/tasks";
import { createTaskRecord } from "./tasks.js";
import {
  prepareTaskAttachments, withFollowupAttachments, writeTaskAttachmentFiles, type TaskAttachmentUpload,
} from "./task-attachments.js";
import {
  launchTaskOwner as launchTarget, resolveTaskHandler, selectedResident, taskPromptText,
  type TaskLaunchExecutor,
} from "./task-launch.js";
import { commitTask, readTaskOrNull, withTaskLocks, type TaskLocks } from "./task-storage.js";
import { ownerReceipts, ownerTurn, ownerTurnAsync, withLaunchReceipt, type TaskResponseOptions } from "./task-ack.js";
import { withTaskPreview, type PreviewReader } from "./sqlite.js";
import { readTaskContext } from "./task-context.js";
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

export function inheritedTaskId(
  home: string, env: NodeJS.ProcessEnv, mode: "command" | "launch" | "standalone" = "command",
): string | undefined {
  const { hcTerminalId, agent } = taskActorInputFromEnv(env);
  return resolveTaskBinding(home, { taskId: env.BOTS_TASK_ID?.trim(), terminalId: agent ? hcTerminalId : null }, mode);
}

export function resolveTaskBinding(
  home: string, { taskId, terminalId }: { taskId?: string; terminalId: string | null },
  mode: "command" | "launch" | "standalone",
): string | undefined {
  // Only a resident selection opts a launch into Worker binding.
  const fallback = mode === "launch" ? undefined : taskId;
  if (!terminalId) return fallback;
  const bind = (preview?: PreviewReader) => {
    const task = taskId && readTaskOrNull(home, taskId, preview);
    if (task) {
      const owner = currentTaskOwner(task);
      if (owner.terminalId === terminalId && owner.session === "per-task") return fallback;
      if (activeTaskWorkers(task).some(worker => worker.terminalId === terminalId)) return fallback;
    }
    if (mode !== "standalone") {
      const context = readTaskContext(home, terminalId, preview ?? "implicit");
      if (context.state === "stale") throw new TaskStoreError("Stale task context. Run board task use <id> or pass --task-id <id>.", 409);
      if (context.state === "active") return context.taskId;
    }
    // A resident can still carry the first task's environment after handoff or recovery.
    const resident = task && (taskOwners(task).some(role => role.session === "resident" && role.terminalId === terminalId)
      || task.timeline.some(event => event.kind === "owner" && event.session === "resident" && event.terminalId === terminalId));
    return resident ? undefined : fallback;
  };
  return mode === "launch" ? withTaskPreview(home, bind) : bind();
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

async function launchTaskOwner(
  options: Parameters<typeof launchTarget>[0], selected?: ReturnType<typeof selectedResident>,
) {
  const result = selected ?? await launchTarget(options);
  // A second lookup could return a different launch at the selected address.
  if (result.reused) return { ...result, node: result.node ?? null };
  const raw = result.ok && result.terminalId && options.hcEnabled !== false
    ? await hcGetTerminalAsync(result.terminalId, { env: options.env, timeout: 2000 }).catch(() => null) : null;
  return { ...result, node: raw && traceNode(raw) };
}

function observeOwner(task: TaskRecord, node: TaskTraceNode | null) {
  if (!node) return task;
  const owner = currentTaskOwner(task);
  const next = owner.reused && node.taskId === null && !node.launchId
    ? { ...owner, trace: [] }
    : observeRole(task, owner, new Map([[node.terminalId, node]]));
  return next === owner ? task : { ...task, roles: task.roles.map(role => role === owner ? next : role) };
}

function planAssignment(
  context: TaskServiceContext, task: TaskRecord,
  launch: { terminalId: string; reused: boolean; managed?: boolean; watcher?: string | null; node: TaskTraceNode | null },
): OwnerPlan {
  const { terminalId, reused } = launch;
  const base = observeOwner(attachOwnerTerminal(task, terminalId, reused), launch.node);
  const timeline = base.timeline.map(event => {
    if (event.kind !== "owner") return event;
    if (event.action !== "assigned" && event.action !== "handoff") return event;
    if (event.epoch !== base.ownerEpoch) return event;
    return { ...event, terminalId, deliveryId: launch.watcher ?? undefined, ...(reused ? { reused: true } : {}) };
  });
  const assigned = { ...base, timeline };
  if (!reused) return { task: assigned };
  const event = timeline.find(item => item.kind === "owner" && item.epoch === base.ownerEpoch
    && (item.action === "assigned" || item.action === "handoff"));
  if (!event) throw new TaskStoreError("Missing task assignment", 409);
  return {
    task: assigned,
    delivery: {
      eventId: event.id, target: terminalId, managed: launch.managed, env: context.env ?? process.env, source: context.source,
      message: taskPromptText({ task: assigned, taskDir: boardTaskDir(context.home, task.id), eventId: event.id }),
    },
  };
}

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
  const selected = selectedResident(context, handler, { cwd, targetTerminalId: input.targetTerminalId });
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
        rmSync(boardTaskDir(context.home, taskId), { recursive: true, force: true });
      }
      throw error;
    }
  };
  return changeTaskOwner(context.home, { id: taskId, create }, async created => {
    const launch = await launchTaskOwner({
      ...context,
      task: created, skipReuse: input.startNew,
      eventId: created.timeline.find(event => event.kind === "owner" && event.action === "assigned")?.id,
      handler,
    }, selected);
    const { terminalId, reused, watcher } = launch;
    return commitOwnerChange(context.home, created, current => {
      if (launch.ok && terminalId) return planAssignment(context, current, { terminalId, reused, watcher, managed: launch.managed, node: launch.node });
      return { task: ownerLaunchFailure(current, launch.error ?? "Task owner launch failed", handler.name) };
    });
  });
}

export interface HandoffTaskEntryInput extends TaskHandlerSelection {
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
    const eventId = newEventId();
    planHandoffTaskRecord({ task: original, target: targetSeed, cwd: targetCwd, force, eventId });
    const selected = selectedResident(context, target, { cwd: targetCwd, targetTerminalId: input.targetTerminalId });
    const launch = await launchTaskOwner({
      ...context,
      task: original, skipReuse: input.startNew,
      handler: target,
      cwd: targetCwd,
      epoch: original.ownerEpoch + 1, eventId,
    }, selected);
    const { terminalId, reused, watcher } = launch;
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
        task: current, target: { ...targetSeed, terminalId }, cwd: targetCwd, force, eventId,
      });
      return planAssignment(context, next, { terminalId, reused, watcher, managed: launch.managed, node: launch.node });
    });
  });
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
      const eventId = newEventId();
      const resumeEventId = !inspection || inspection.status === "offline" ? newEventId() : undefined;
      const launch = resumeEventId
        ? await launchTaskOwner({
          ...context, task: reopenTaskRecord(task), handler: resolveOwnerHandler(context.catalog, owner),
          kind: "followup", message: prompt, eventId, resumeEventId,
        })
        : null;
      return commitOwnerChange(context.home, task, current => {
        assertPermission(current, input.actor, "followup");
        const active = reopenTaskRecord(current);
        const target = launch ? (launch.ok ? launch.terminalId : null) : owner.terminalId;
        if (inspection?.status === "failed" || !target) {
          const error = inspection?.status === "failed" ? inspection.error : launch?.error ?? "resume failed";
          const failed = addUserFollowup(active, message, { delivery: "failed", error, attachments, eventId });
          followupEventId = failed.eventId;
          return { task: launch ? ownerLaunchFailure(failed.task, error, owner.name) : failed.task };
        }
        const followup = addUserFollowup(active, message, {
          delivery: launch ? "resumed" : "queued", attachments, eventId, terminalId: target, deliveryId: launch?.watcher ?? undefined,
        });
        followupEventId = followup.eventId;
        const next = launch
          ? observeOwner(resumeOwnerRecord(followup.task, target, {
            reused: launch.reused, eventId: resumeEventId, deliveryId: launch.watcher ?? undefined,
          }).task, launch.node) : followup.task;
        if (launch && !launch.reused) return { task: next };
        return {
          task: next,
          delivery: {
            eventId: followup.eventId, resumeEventId, target, env, source: context.source,
            managed: launch?.managed ?? inspection?.managed,
            message: taskPromptText({
              task: next, taskDir: boardTaskDir(context.home, task.id), kind: "followup", message: prompt, eventId, resumeEventId,
            }),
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
    const eventId = newEventId();
    const launch = await launchTaskOwner({
      ...context,
      task, eventId,
      handler,
      skipReuse: true,
      kind: "task",
    });
    return commitOwnerChange(context.home, task, current => {
      assertPermission(current, input.actor, "followup");
      if (launch.ok && launch.terminalId) {
        return { task: observeOwner(resumeOwnerRecord(current, launch.terminalId, {
          reused: launch.reused, eventId, deliveryId: launch.watcher ?? undefined,
        }).task, launch.node) };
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
