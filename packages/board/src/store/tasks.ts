import { randomBytes } from "node:crypto";
import { join } from "node:path";
import type { TaskHandlerSession } from "@herdr-bots/protocol/task-handlers";
import {
  activeTaskWorkers, currentTaskOwner, isTaskId,
  type TaskDeliveryState, type TaskMessageAttachment, type TaskOwnerEvent, type TaskOwnerRole, type TaskRecord, type TaskRole, type TaskStatus,
  type TaskTimelineEvent, type TaskWorkerRole,
} from "@herdr-bots/protocol/tasks";
import { validateTaskRecord } from "@herdr-bots/protocol/task-validation";
import { boardTaskDir, boardTaskFile } from "./paths.js";
import { commitTask, commitTaskWithResult, insertTask, TaskStoreError, type TaskLocks } from "./task-storage.js";
export { ensureTaskDir, listTasks, readTask, readTaskOrNull, TaskStoreError, taskDirFor, writeTask } from "./task-storage.js";

function nowIso(): string {
  return new Date().toISOString();
}

export function newTaskId(): string {
  return `task-${Date.now().toString(36)}-${randomBytes(4).toString("hex")}`;
}

export function newEventId(): string {
  return `ev-${Date.now().toString(36)}-${randomBytes(3).toString("hex")}`;
}

export interface TaskOwnerSeed {
  readonly name: string;
  readonly workspace: string;
  readonly session: TaskHandlerSession;
  readonly terminalId?: string | null;
}

export interface CreateTaskInput {
  readonly home: string;
  readonly id?: string;
  readonly title: string;
  readonly prompt?: string;
  readonly summary?: string;
  readonly scope?: string | null;
  readonly workspace: string;
  readonly cwd: string;
  readonly owner: TaskOwnerSeed;
  readonly source: "cli" | "board";
  readonly parentTaskId?: string | null;
  readonly files?: readonly string[];
  readonly artifacts?: readonly string[];
}

function ownerEvent(
  taskId: string, action: TaskOwnerEvent["action"], owner: Pick<TaskOwnerRole, "epoch" | "name" | "workspace" | "session">,
  extra: Partial<TaskOwnerEvent> = {},
): TaskOwnerEvent {
  return {
    id: newEventId(), taskId, at: nowIso(), kind: "owner", action,
    epoch: owner.epoch, name: owner.name, workspace: owner.workspace, session: owner.session,
    ...extra,
  };
}

export function createTaskRecord(input: CreateTaskInput, held?: TaskLocks): TaskRecord {
  const id = input.id ?? newTaskId();
  if (!isTaskId(id)) throw new TaskStoreError(`Invalid task id "${id}"`, 400);
  const now = nowIso();
  const title = input.title.trim();
  if (!title || title.length > 200 || title.includes("\0")) throw new TaskStoreError("Invalid task title", 400);
  const prompt = (input.prompt ?? "").trim();
  if (prompt.length > 20000 || prompt.includes("\0")) throw new TaskStoreError("Invalid task prompt", 400);
  const summary = (input.summary ?? "").trim();
  if (summary.length > 20000 || summary.includes("\0")) throw new TaskStoreError("Invalid task summary", 400);
  const scope = input.scope?.trim() || null;
  if (scope && !/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(scope)) throw new TaskStoreError("Invalid task scope", 400);
  const ownerRole: TaskOwnerRole = {
    id: "owner-1", role: "owner", epoch: 1, name: input.owner.name, workspace: input.owner.workspace,
    session: input.owner.session, terminalId: input.owner.terminalId ?? null, active: true, assignedAt: now,
  };
  const createdEvent: TaskTimelineEvent = {
    id: newEventId(), taskId: id, at: now, kind: "created", title, prompt,
  };
  const assignedEvent: TaskOwnerEvent = ownerEvent(id, "assigned", ownerRole, {
    terminalId: ownerRole.terminalId,
  });
  const record: TaskRecord = {
    id, title, prompt, summary, scope,
    workspace: input.workspace, cwd: input.cwd, status: "working",
    ownerEpoch: 1, roles: [ownerRole], timeline: [createdEvent, assignedEvent],
    files: [...(input.files ?? [])], artifacts: [...(input.artifacts ?? [])],
    subtasks: [], parentTaskId: input.parentTaskId ?? null, source: input.source,
    createdAt: now, updatedAt: now,
  };
  if (!record.parentTaskId) return insertTask(input.home, record, held);
  if (record.parentTaskId === id) throw new TaskStoreError("A task cannot be its own parent", 400);
  // A new child has no other links. Lock the existing parent first and publish only after validation.
  commitTask(input.home, record.parentTaskId, parent => {
    const next = addSubtask(parent, record);
    insertTask(input.home, record, held);
    return next;
  }, held);
  return record;
}

function withEvent(task: TaskRecord, event: TaskTimelineEvent, patch: Partial<TaskRecord> = {}): TaskRecord {
  return {
    ...task, ...patch,
    roles: patch.roles ?? task.roles,
    timeline: [...task.timeline, event],
    updatedAt: nowIso(),
  };
}

function statusEvent(task: TaskRecord, status: TaskStatus): TaskTimelineEvent | null {
  if (task.status === status) return null;
  return {
    id: newEventId(), taskId: task.id, at: nowIso(), kind: "status",
    status, previous: task.status,
  };
}

function transitionStatus(task: TaskRecord, status: TaskStatus, extraEvents: TaskTimelineEvent[] = [], patch: Partial<TaskRecord> = {}): TaskRecord {
  const statusChange = statusEvent(task, status);
  const events = [...extraEvents, ...(statusChange ? [statusChange] : [])];
  const next: TaskRecord = {
    ...task, ...patch, status, updatedAt: nowIso(),
    roles: patch.roles ?? task.roles,
    timeline: [...task.timeline, ...events],
  };
  return next;
}

export function appendTaskTimeline(home: string, task: TaskRecord, event: TaskTimelineEvent): TaskRecord {
  return commitTask(home, task, current =>
    current.timeline.some(item => item.id === event.id) ? current : withEvent(current, event));
}

export { appendTaskTimeline as appendTaskEvent };

export function addUserFollowup(
  task: TaskRecord, text: string,
  { delivery, error, attachments, eventId, terminalId, deliveryId }: {
    delivery: TaskDeliveryState; error?: string; attachments?: readonly TaskMessageAttachment[];
    eventId?: string; terminalId?: string; deliveryId?: string;
  },
): { task: TaskRecord; eventId: string } {
  const event: TaskTimelineEvent = {
    id: eventId ?? newEventId(), taskId: task.id, at: nowIso(), kind: "message", channel: "user", text, terminalId,
    delivery, deliveryId, epoch: task.ownerEpoch, ...(error ? { error } : {}),
    ...(attachments?.length ? { attachments } : {}),
  };
  return { task: withEvent(task, event), eventId: event.id };
}

export function reopenTaskRecord(task: TaskRecord): TaskRecord {
  if (task.status !== "done") return task;
  const { doneAt: _clearedDoneAt, ...rest } = task;
  return transitionStatus(archiveWorkerBlocks(rest), activeStatus(rest));
}

export function resumeOwnerRecord(
  task: TaskRecord, terminalId: string | null, options: { reused?: boolean; error?: string; eventId?: string; deliveryId?: string } = {},
): { task: TaskRecord; event: TaskOwnerEvent } {
  const active = terminalId && !options.error ? settleWorkerBlocks(task) : task;
  const owner = currentTaskOwner(active);
  const roles: TaskRole[] = active.roles.map(role => {
    if (role.role !== "owner" || !role.active) return role;
    return { ...role, terminalId, trace: undefined, reused: options.reused === true ? true : undefined };
  });
  const event = ownerEvent(task.id, "resumed", owner, {
    ...(options.eventId ? { id: options.eventId } : {}),
    terminalId, deliveryId: options.deliveryId, offline: true, reused: options.reused === true,
    ...(options.error ? { error: options.error } : {}),
  });
  return { task: withEvent(active, event, { roles }), event };
}

export function alreadyRecordedFailure(task: TaskRecord, epoch: number, terminalId: string): boolean {
  return task.timeline.some(event => {
    if (event.kind === "reply" && event.epoch === epoch) return true;
    if (event.kind !== "launch_failed") return false;
    if (event.epoch !== undefined && event.epoch !== epoch) return false;
    return !event.terminalId || event.terminalId === terminalId;
  });
}

export function appendOwnerLaunchFailure(
  home: string, task: TaskRecord, message: string, targetName?: string,
  details: { terminalId?: string | null; exitCode?: number | null } = {}, held?: TaskLocks,
): TaskRecord | null {
  const { task: updated, value: recorded } = commitTaskWithResult(home, task, current => {
    const terminal = details.terminalId;
    if (current.status === "done" || (terminal && (terminal !== currentTaskOwner(current).terminalId
      || alreadyRecordedFailure(current, current.ownerEpoch, terminal)))) {
      return { task: current, value: false };
    }
    return { task: ownerLaunchFailure(current, message, targetName, details), value: true };
  }, held);
  return recorded ? updated : null;
}

export function ownerLaunchFailure(
  task: TaskRecord,
  message: string,
  targetName?: string,
  details: { terminalId?: string | null; exitCode?: number | null } = {},
): TaskRecord {
  const event: TaskTimelineEvent = {
    id: newEventId(), taskId: task.id, at: nowIso(), kind: "launch_failed", message,
    ...(targetName ? { targetName } : {}),
    epoch: task.ownerEpoch,
    ...(details.terminalId !== undefined ? { terminalId: details.terminalId } : {}),
    ...(details.exitCode !== undefined ? { exitCode: details.exitCode } : {}),
  };
  return withEvent(task, event);
}

export function attachOwnerTerminal(task: TaskRecord, terminalId: string, reused = false): TaskRecord {
  const roles: TaskRole[] = task.roles.map(role => {
    if (role.role !== "owner" || !role.active) return role;
    return { ...role, terminalId, ...(reused ? { reused: true } : {}) };
  });
  return { ...task, roles, updatedAt: nowIso() };
}

export function archiveWorkers(task: TaskRecord, matches: (worker: TaskWorkerRole) => boolean): TaskRecord {
  const now = nowIso();
  const events: TaskTimelineEvent[] = [];
  const roles = task.roles.map((role): TaskRole => {
    if (role.role !== "worker" || role.ownerEpoch !== task.ownerEpoch || !matches(role)) return role;
    events.push({
      id: newEventId(), taskId: task.id, at: now, kind: "worker", action: "archived",
      workerId: role.id, ownerEpoch: role.ownerEpoch, name: role.name, workspace: role.workspace,
      status: "archived",
    });
    return { ...role, status: "archived", endedAt: role.endedAt ?? now };
  });
  return events.length ? { ...task, roles, timeline: [...task.timeline, ...events], updatedAt: now } : task;
}

function archiveWorkerBlocks(task: TaskRecord, workerId?: string): TaskRecord {
  return archiveWorkers(task, worker => worker.status === "blocked" && (workerId === undefined || worker.id === workerId));
}

export function settleWorkerBlocks(task: TaskRecord, workerId?: string): TaskRecord {
  if (task.status === "done") return task;
  const next = archiveWorkerBlocks(task, workerId);
  return next === task ? task : reconcileTaskWait(next);
}

export interface HandoffOptions {
  readonly task: TaskRecord;
  readonly target: TaskOwnerSeed;
  readonly cwd: string;
  readonly force?: boolean;
  readonly eventId?: string;
}

// Pure handoff transition: validate policy and compute the next record without writing it,
// so failed launches never displace the current owner or drop concurrent updates.
export function planHandoffTaskRecord(options: HandoffOptions): TaskRecord {
  const { task, target } = options;
  if (task.status === "done") throw new TaskStoreError("Task is already done", 409, "done");
  const running = activeTaskWorkers(task);
  if (running.length > 0 && !options.force) {
    const activeWorkers = running.map(worker => ({
      id: worker.id, name: worker.name, workspace: worker.workspace,
      terminalId: worker.terminalId, ownerEpoch: worker.ownerEpoch,
    }));
    throw new TaskStoreError(
      `Active worker(s) running: ${running.map(worker => worker.name).join(", ")}; pass --force to hand off anyway`,
      409, "active_workers", { activeWorkers },
    );
  }
  const now = nowIso();
  const current = currentTaskOwner(task);
  const nextEpoch = task.ownerEpoch + 1;
  const archived = archiveWorkers(task, worker => worker.status === "running" || worker.status === "blocked");
  const roles = archived.roles.map(role => role.role === "owner" && role.active
    ? { ...role, active: false, endedAt: now } : role);
  const newOwner: TaskOwnerRole = {
    id: `owner-${nextEpoch}`, role: "owner", epoch: nextEpoch, name: target.name,
    workspace: target.workspace, session: target.session, terminalId: target.terminalId ?? null,
    active: true, assignedAt: now,
  };
  roles.push(newOwner);
  const handoffEvent: TaskOwnerEvent = {
    id: options.eventId ?? newEventId(), taskId: task.id, at: now, kind: "owner", action: "handoff",
    epoch: nextEpoch, name: target.name, workspace: target.workspace, session: target.session,
    terminalId: newOwner.terminalId, previousEpoch: current.epoch, previousName: current.name,
    detached: true,
  };
  const detachedEvent: TaskOwnerEvent = {
    id: newEventId(), taskId: task.id, at: now, kind: "owner", action: "detached",
    epoch: current.epoch, name: current.name, workspace: current.workspace, session: current.session,
    terminalId: current.terminalId, previousEpoch: nextEpoch, previousName: target.name,
  };
  const nextStatus: TaskStatus = "working";
  return transitionStatus(archived, nextStatus, [handoffEvent, detachedEvent], {
    ownerEpoch: nextEpoch, roles, cwd: options.cwd,
  });
}

export interface ReplyInput {
  readonly home: string;
  readonly task: TaskRecord;
  readonly outcome: "result" | "blocked";
  readonly text: string;
  readonly actorName: string;
  readonly workerId?: string;
  readonly ackEventIds?: readonly string[];
}

export function replyTaskRecord(input: ReplyInput): TaskRecord {
  return commitTask(input.home, input.task, task => applyTaskReply(task, input));
}

function taskReplyText(task: TaskRecord, value: string): string {
  if (task.status === "done") throw new TaskStoreError("Task is already done", 409, "done");
  const text = value.trim();
  if (!text || text.length > 20000 || text.includes("\0")) throw new TaskStoreError("Invalid task reply", 400);
  return text;
}

export function addOwnerMessage(task: TaskRecord, message: string, ackEventIds: readonly string[] = []): TaskRecord {
  const text = taskReplyText(task, message);
  const { epoch, name, terminalId } = currentTaskOwner(task);
  if (!terminalId) throw new TaskStoreError("Missing owner terminal", 403, "forbidden");
  return withEvent(task, {
    id: newEventId(), taskId: task.id, at: nowIso(), kind: "message", channel: "owner",
    text, epoch, name, terminalId, ackEventIds,
  });
}

function currentTerm(task: TaskRecord) {
  const handoff = task.timeline.findIndex(event => event.kind === "owner" && event.epoch === task.ownerEpoch && event.action === "handoff");
  return task.timeline.slice(handoff + 1);
}

function activeStatus(task: TaskRecord): TaskStatus {
  const term = currentTerm(task);
  const hasOpenAsk = term.some(event => event.kind === "ask" && event.status !== "answered");
  if (hasOpenAsk) return "waiting";
  // A Worker report can follow an explicit escalation, including in pre-upgrade timelines.
  for (let index = term.length - 1; index >= 0; index--) {
    const event = term[index];
    if (event.kind === "done") break;
    if (event.kind === "reply" && !event.workerId && event.epoch === task.ownerEpoch) {
      return event.outcome === "blocked" ? "waiting" : "working";
    }
  }
  return "working";
}

export function reconcileTaskWait(task: TaskRecord): TaskRecord {
  if (task.status === "done") return task;
  const status = activeStatus(task);
  return status === task.status ? task : transitionStatus(task, status);
}

export function applyTaskReply(task: TaskRecord, input: Omit<ReplyInput, "task" | "home">): TaskRecord {
  const { outcome } = input;
  const text = taskReplyText(task, input.text);
  const event: TaskTimelineEvent = {
    id: newEventId(), taskId: task.id, at: nowIso(), kind: "reply",
    outcome, text, epoch: task.ownerEpoch, name: input.actorName,
    ...(input.workerId ? { workerId: input.workerId } : { ackEventIds: input.ackEventIds ?? [] }),
  };
  const next = withEvent(input.workerId ? task : archiveWorkerBlocks(task), event);
  return reconcileTaskWait(next);
}

export function doneTaskRecord(input: {
  home: string; task: TaskRecord; text?: string; actorName: string;
}): TaskRecord {
  return commitTask(input.home, input.task, task => finishTask(task, input));
}

export function finishTask(task: TaskRecord, input: { text?: string; actorName: string }): TaskRecord {
  if (task.status === "done") throw new TaskStoreError("Task is already done", 409, "done");
  const text = input.text?.trim();
  if (text && (text.length > 20000 || text.includes("\0"))) throw new TaskStoreError("Invalid task conclusion", 400);
  const event: TaskTimelineEvent = {
    id: newEventId(), taskId: task.id, at: nowIso(), kind: "done",
    epoch: task.ownerEpoch, name: input.actorName, ...(text ? { text } : {}),
  };
  return transitionStatus(task, "done", [event], { doneAt: nowIso() });
}

export function linkParentSubtask(
  home: string, parent: TaskRecord, child: TaskRecord,
): TaskRecord {
  return commitTask(home, parent, current => addSubtask(current, child));
}

function addSubtask(parent: TaskRecord, child: TaskRecord): TaskRecord {
  if (child.parentTaskId !== parent.id) throw new TaskStoreError("Child belongs to another parent", 409);
  if (parent.subtasks.includes(child.id)) return parent;
  if (parent.status === "done") throw new TaskStoreError("Parent task is already done", 409, "done");
  return withEvent(parent, {
    id: newEventId(), taskId: parent.id, at: nowIso(), kind: "subtask",
    childTaskId: child.id, title: child.title, workspace: child.workspace,
  }, { subtasks: [...parent.subtasks, child.id] });
}

export function recordTaskWorker(home: string, task: TaskRecord, worker: TaskWorkerRole): TaskRecord {
  return commitTask(home, task, current => {
    if (worker.ownerEpoch !== current.ownerEpoch || worker.reportToTerminalId !== currentTaskOwner(current).terminalId) {
      throw new TaskStoreError("Worker must bind to the current owner", 409);
    }
    return assignWorker(current, worker);
  });
}

export function assignWorker(task: TaskRecord, worker: TaskWorkerRole): TaskRecord {
  if (task.status === "done") throw new TaskStoreError("Task is already done", 409, "done");
  if (task.roles.some(role => role.id === worker.id)) throw new TaskStoreError(`Worker already exists: ${worker.id}`, 409);
  const active = worker.status === "running" && worker.ownerEpoch === task.ownerEpoch ? settleWorkerBlocks(task) : task;
  return withEvent(active, {
    id: newEventId(), taskId: task.id, at: nowIso(), kind: "worker", action: "assigned",
    workerId: worker.id, ownerEpoch: worker.ownerEpoch, name: worker.name,
    workspace: worker.workspace, status: worker.status,
  }, { roles: [...active.roles, worker] });
}

export function appendTaskAskEvent(home: string, task: TaskRecord, itemId: string, itemHome?: string): TaskRecord {
  return commitTask(home, task, current => openTaskAsk(current, itemId, itemHome));
}

export function openTaskAsk(
  task: TaskRecord, itemId: string, source?: string | { home: string; askerId: string; ackEventIds?: readonly string[] },
): TaskRecord {
  if (task.status === "done") throw new TaskStoreError("Task is already done", 409, "done");
  if (task.timeline.some(event => event.kind === "ask" && event.itemId === itemId)) return task;
  const byOwner = typeof source === "object" && source.askerId === currentTaskOwner(task).id;
  const event: TaskTimelineEvent = {
    id: newEventId(), taskId: task.id, at: nowIso(), kind: "ask", itemId, status: "open",
    previousStatus: task.status,
    ...(typeof source === "string" ? { home: source } : source),
    ...(byOwner ? { ackEventIds: source.ackEventIds ?? [] } : {}),
  };
  return transitionStatus(byOwner ? archiveWorkerBlocks(task) : task, "waiting", [event]);
}

export function markTaskAskAnswered(home: string, task: TaskRecord, itemId: string): TaskRecord {
  return commitTask(home, task.id, current => answerTaskAsk(current, itemId));
}

export function answerTaskAsk(task: TaskRecord, itemId: string): TaskRecord {
  let changed = false;
  const timeline = task.timeline.map(event => {
    if (event.kind !== "ask" || event.itemId !== itemId) return event;
    if (event.status === "answered") return event;
    changed = true;
    return { ...event, status: "answered" as const };
  });
  if (!changed) return task;
  const base: TaskRecord = { ...task, timeline, updatedAt: nowIso() };
  // An older Ask can still be answered in the inbox, but only this term's Asks can resume it.
  if (!currentTerm(base).some(event => event.kind === "ask" && event.itemId === itemId)) return base;
  return reconcileTaskWait(base);
}

export function taskStorePath(home: string, id: string): string {
  return boardTaskFile(home, id);
}

export function taskTaskFilesPath(home: string, id: string): string {
  return join(boardTaskDir(home, id), "files");
}

// Re-export helpers for callers avoiding an extra shared import in command modules.
export { activeTaskWorkers, currentTaskOwner, validateTaskRecord };
export { isTaskId, isTaskStatus, TaskValidationError } from "@herdr-bots/protocol/tasks";
export type {
  TaskActor, TaskOwnerRole, TaskRecord, TaskRole, TaskStatus, TaskTimelineEvent, TaskWorkerRole,
} from "@herdr-bots/protocol/tasks";
