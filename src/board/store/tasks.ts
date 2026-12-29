import { randomBytes } from "node:crypto";
import { chmodSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { TaskHandlerSession } from "../shared/task-handlers.js";
import {
  activeTaskWorkers, currentTaskOwner, isTaskId, TaskValidationError,
  type TaskOwnerEvent, type TaskOwnerRole, type TaskRecord, type TaskRole, type TaskStatus,
  type TaskTimelineEvent, type TaskWorkerRole,
} from "../shared/tasks.js";
import { validateTaskRecord } from "../shared/task-validation.js";
import {
  atomicWriteJson, boardPaths, boardTaskDir, boardTaskFile, boardTaskFilesDir, isDirectory, readJsonFile,
} from "./paths.js";

export class TaskStoreError extends Error {
  readonly statusCode: number;
  readonly code: string | undefined;
  readonly details: Record<string, unknown> | undefined;
  constructor(message: string, statusCode = 400, code?: string, details?: Record<string, unknown>) {
    super(message);
    this.name = "TaskStoreError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

function nowIso(): string {
  return new Date().toISOString();
}

export function newTaskId(): string {
  return `task-${Date.now().toString(36)}-${randomBytes(4).toString("hex")}`;
}

function newEventId(): string {
  return `ev-${Date.now().toString(36)}-${randomBytes(3).toString("hex")}`;
}

export function ensureTaskDir(home: string, id: string): string {
  if (!isTaskId(id)) throw new TaskStoreError(`Invalid task id "${id}"`, 400);
  const dir = boardTaskDir(home, id);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  mkdirSync(boardTaskFilesDir(home, id), { recursive: true, mode: 0o700 });
  if (process.platform !== "win32") {
    try {
      chmodSync(dir, 0o700);
      chmodSync(boardTaskFilesDir(home, id), 0o700);
    } catch { /* permissions best-effort */ }
  }
  return dir;
}

export function taskDirFor(home: string, id: string): string {
  return boardTaskDir(home, id);
}

export function readTaskOrNull(home: string, id: string): TaskRecord | null {
  if (!isTaskId(id)) return null;
  const raw = readJsonFile<unknown>(boardTaskFile(home, id));
  if (raw === null) return null;
  return validateTaskRecord(raw);
}

export function readTask(home: string, id: string): TaskRecord {
  if (!isTaskId(id)) throw new TaskStoreError(`Task not found: ${id}`, 404);
  const raw = readJsonFile<unknown>(boardTaskFile(home, id));
  if (raw === null) throw new TaskStoreError(`Task not found: ${id}`, 404);
  try {
    return validateTaskRecord(raw);
  } catch (error) {
    if (error instanceof TaskValidationError) throw new TaskStoreError(error.message, 400);
    throw error;
  }
}

export function listTasks(home: string): TaskRecord[] {
  const dir = boardPaths(home).tasksDir;
  if (!isDirectory(dir)) return [];
  const tasks: TaskRecord[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory() || !isTaskId(entry.name)) continue;
    try {
      const task = readTaskOrNull(home, entry.name);
      if (task) tasks.push(task);
    } catch {
      // Corrupt records never invalidate the rest of the task store.
    }
  }
  return tasks.sort((a, b) => (b.createdAt.localeCompare(a.createdAt)) || a.id.localeCompare(b.id));
}

export function writeTask(home: string, raw: unknown): TaskRecord {
  let task: TaskRecord;
  try {
    task = validateTaskRecord(raw);
  } catch (error) {
    if (error instanceof TaskValidationError) throw new TaskStoreError(error.message, error.statusCode);
    throw error;
  }
  ensureTaskDir(home, task.id);
  atomicWriteJson(boardTaskFile(home, task.id), task, 0o600);
  return task;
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
  readonly status: TaskStatus;
  readonly owner: TaskOwnerSeed;
  readonly route: "router" | "direct";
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

export function createTaskRecord(input: CreateTaskInput): TaskRecord {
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
    id: newEventId(), taskId: id, at: now, kind: "created", route: input.route, title, prompt,
  };
  const assignedEvent: TaskOwnerEvent = ownerEvent(id, "assigned", ownerRole, {
    terminalId: ownerRole.terminalId,
  });
  const record: TaskRecord = {
    id, title, prompt, summary, scope,
    workspace: input.workspace, cwd: input.cwd, status: input.status,
    ownerEpoch: 1, roles: [ownerRole], timeline: [createdEvent, assignedEvent],
    files: [...(input.files ?? [])], artifacts: [...(input.artifacts ?? [])],
    subtasks: [], parentTaskId: input.parentTaskId ?? null, source: input.source,
    createdAt: now, updatedAt: now,
  };
  return writeTask(input.home, record);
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
  return writeTask(home, withEvent(task, event));
}

export function appendTaskEvent(home: string, task: TaskRecord, event: TaskTimelineEvent): TaskRecord {
  return writeTask(home, { ...task, timeline: [...task.timeline, event], updatedAt: nowIso() });
}

export function addUserFollowup(task: TaskRecord, text: string, delivery: "delivered" | "resumed" | "queued" | "failed", error?: string): TaskRecord {
  const event: TaskTimelineEvent = {
    id: newEventId(), taskId: task.id, at: nowIso(), kind: "message", channel: "user", text,
    delivery, epoch: task.ownerEpoch, ...(error ? { error } : {}),
  };
  return { ...task, timeline: [...task.timeline, event], updatedAt: nowIso() };
}

export function reopenTaskRecord(task: TaskRecord): TaskRecord {
  if (task.status !== "done") return task;
  const { doneAt: _clearedDoneAt, ...rest } = task;
  return transitionStatus(rest, "working");
}

export function resumeOwnerRecord(
  task: TaskRecord, terminalId: string | null, options: { reused?: boolean; error?: string } = {},
): { task: TaskRecord; event: TaskOwnerEvent } {
  const owner = currentTaskOwner(task);
  const roles: TaskRole[] = task.roles.map(role => {
    if (role.role !== "owner" || !role.active) return role;
    return { ...role, terminalId, reused: options.reused === true ? true : undefined };
  });
  const event = ownerEvent(task.id, "resumed", owner, {
    terminalId, offline: true, reused: options.reused === true,
    ...(options.error ? { error: options.error } : {}),
  });
  return {
    task: { ...task, roles, timeline: [...task.timeline, event], updatedAt: nowIso() },
    event,
  };
}

export function appendOwnerLaunchFailure(
  home: string,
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
  return writeTask(home, appendTaskTimelinePure(task, event));
}

function appendTaskTimelinePure(task: TaskRecord, event: TaskTimelineEvent): TaskRecord {
  return { ...task, timeline: [...task.timeline, event], updatedAt: nowIso() };
}

export function attachOwnerTerminal(task: TaskRecord, terminalId: string, reused = false): TaskRecord {
  const roles: TaskRole[] = task.roles.map(role => {
    if (role.role !== "owner" || !role.active) return role;
    return { ...role, terminalId, ...(reused ? { reused: true } : {}) };
  });
  return { ...task, roles, updatedAt: nowIso() };
}

export interface HandoffOptions {
  readonly task: TaskRecord;
  readonly target: TaskOwnerSeed;
  readonly force?: boolean;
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
  const roles: TaskRole[] = [];
  const archivedEvents: TaskTimelineEvent[] = [];
  for (const role of task.roles) {
    if (role.role === "owner") {
      roles.push(role.active ? { ...role, active: false, endedAt: now } : role);
      continue;
    }
    if (role.role === "worker" && role.ownerEpoch === task.ownerEpoch && role.status === "running" && options.force) {
      roles.push({ ...role, status: "archived", endedAt: now });
      archivedEvents.push({
        id: newEventId(), taskId: task.id, at: now, kind: "worker", action: "archived",
        workerId: role.id, ownerEpoch: role.ownerEpoch, name: role.name, workspace: role.workspace,
        status: "archived",
      });
      continue;
    }
    roles.push(role);
  }
  const newOwner: TaskOwnerRole = {
    id: `owner-${nextEpoch}`, role: "owner", epoch: nextEpoch, name: target.name,
    workspace: target.workspace, session: target.session, terminalId: target.terminalId ?? null,
    active: true, assignedAt: now,
  };
  roles.push(newOwner);
  const handoffEvent: TaskOwnerEvent = {
    id: newEventId(), taskId: task.id, at: now, kind: "owner", action: "handoff",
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
  return transitionStatus(task, nextStatus, [...archivedEvents, handoffEvent, detachedEvent], {
    ownerEpoch: nextEpoch, roles,
  });
}

export interface ReplyInput {
  readonly home: string;
  readonly task: TaskRecord;
  readonly outcome: "result" | "blocked";
  readonly text: string;
  readonly actorName: string;
  readonly workerId?: string;
}

export function replyTaskRecord(input: ReplyInput): TaskRecord {
  const { task, outcome, home } = input;
  if (task.status === "done") throw new TaskStoreError("Task is already done", 409, "done");
  const text = input.text.trim();
  if (!text || text.length > 20000 || text.includes("\0")) throw new TaskStoreError("Invalid task reply", 400);
  const event: TaskTimelineEvent = {
    id: newEventId(), taskId: task.id, at: nowIso(), kind: "reply",
    outcome, text, epoch: task.ownerEpoch, name: input.actorName,
    ...(input.workerId ? { workerId: input.workerId } : {}),
  };
  const nextStatus: TaskStatus = outcome === "blocked" ? "waiting" : "working";
  const next = transitionStatus(task, nextStatus, [event]);
  return writeTask(home, next);
}

export function doneTaskRecord(input: {
  home: string; task: TaskRecord; text?: string; actorName: string;
}): TaskRecord {
  const { task, home } = input;
  if (task.status === "done") throw new TaskStoreError("Task is already done", 409, "done");
  const text = input.text?.trim();
  if (text && (text.length > 20000 || text.includes("\0"))) throw new TaskStoreError("Invalid task conclusion", 400);
  const event: TaskTimelineEvent = {
    id: newEventId(), taskId: task.id, at: nowIso(), kind: "done",
    epoch: task.ownerEpoch, name: input.actorName, ...(text ? { text } : {}),
  };
  const next = transitionStatus(task, "done", [event], { doneAt: nowIso() });
  return writeTask(home, next);
}

export function linkParentSubtask(
  home: string, parent: TaskRecord, child: TaskRecord,
): TaskRecord {
  const event: TaskTimelineEvent = {
    id: newEventId(), taskId: parent.id, at: nowIso(), kind: "subtask",
    childTaskId: child.id, title: child.title, workspace: child.workspace,
  };
  const next: TaskRecord = {
    ...parent,
    subtasks: parent.subtasks.includes(child.id) ? parent.subtasks : [...parent.subtasks, child.id],
    timeline: [...parent.timeline, event],
    updatedAt: nowIso(),
  };
  return writeTask(home, next);
}

export function recordTaskWorker(home: string, task: TaskRecord, worker: TaskWorkerRole): TaskRecord {
  if (task.status === "done") throw new TaskStoreError("Task is already done", 409, "done");
  const existing = task.roles.find(role => role.id === worker.id);
  if (existing) throw new TaskStoreError(`Worker already exists: ${worker.id}`, 409);
  if (worker.ownerEpoch !== task.ownerEpoch) {
    throw new TaskStoreError("Worker must bind to the current ownerEpoch", 409);
  }
  const event: TaskTimelineEvent = {
    id: newEventId(), taskId: task.id, at: nowIso(), kind: "worker", action: "assigned",
    workerId: worker.id, ownerEpoch: worker.ownerEpoch, name: worker.name,
    workspace: worker.workspace, status: worker.status,
  };
  return writeTask(home, {
    ...task, roles: [...task.roles, worker], timeline: [...task.timeline, event], updatedAt: nowIso(),
  });
}

export function appendTaskAskEvent(home: string, task: TaskRecord, itemId: string, itemHome?: string): TaskRecord {
  const event: TaskTimelineEvent = {
    id: newEventId(), taskId: task.id, at: nowIso(), kind: "ask", itemId, status: "open",
    previousStatus: task.status,
    ...(itemHome ? { home: itemHome } : {}),
  };
  return writeTask(home, transitionStatus(task, "waiting", [event]));
}

export function markTaskAskAnswered(home: string, task: TaskRecord, itemId: string): TaskRecord {
  let resumeStatus: TaskStatus | undefined;
  let changed = false;
  const timeline = task.timeline.map(event => {
    if (event.kind !== "ask" || event.itemId !== itemId) return event;
    if (event.previousStatus && event.previousStatus !== "waiting") resumeStatus = event.previousStatus;
    if (event.status === "answered") return event;
    changed = true;
    return { ...event, status: "answered" as const };
  });
  if (!changed) return task;
  const base: TaskRecord = { ...task, timeline, updatedAt: nowIso() };
  const hasOpenAsk = timeline.some(event => event.kind === "ask" && event.status !== "answered");
  const blockedWorker = task.roles.some(role =>
    role.role === "worker" && role.ownerEpoch === task.ownerEpoch && role.status === "blocked");
  if (task.status === "waiting" && !hasOpenAsk && !blockedWorker) {
    return writeTask(home, transitionStatus(base, resumeStatus ?? "working", []));
  }
  return writeTask(home, base);
}

export function taskStorePath(home: string, id: string): string {
  return boardTaskFile(home, id);
}

export function taskTaskFilesPath(home: string, id: string): string {
  return join(boardTaskDir(home, id), "files");
}

// Re-export helpers for callers avoiding an extra shared import in command modules.
export { activeTaskWorkers, currentTaskOwner, validateTaskRecord };
export { isTaskId, isTaskStatus, TaskValidationError } from "../shared/tasks.js";
export type {
  TaskActor, TaskOwnerRole, TaskRecord, TaskRole, TaskStatus, TaskTimelineEvent, TaskWorkerRole,
} from "../shared/tasks.js";
