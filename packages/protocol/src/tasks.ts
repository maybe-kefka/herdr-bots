// 任务协议共享类型与运行时校验（前后端与 CLI 共用，纯模块，无 Node IO）。
import type { TaskHandlerSession } from "./task-handlers.js";

export const TASKS_PATH = "/api/tasks";
export const TASK_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;

export type TaskStatus = "working" | "waiting" | "done";
export type TaskActivity =
  | "failed" | "offline" | "ask" | "worker" | "idle" | "working" | "other" | "shared" | "unknown";
export type TaskRoleKind = "owner" | "worker";
export type TaskEventKind =
  | "created" | "owner" | "message" | "reply" | "status" | "done"
  | "worker" | "subtask" | "ask" | "launch_failed";

export interface TaskTraceNode {
  readonly terminalId: string;
  readonly kind: "agent" | "job";
  readonly parent: string | null;
  readonly role: string | null;
  readonly scope: string | null;
  readonly name: string;
  readonly team: string | null;
  readonly runId: string | null;
  readonly parentRun: string | null;
  readonly taskId: string | null;
  readonly cwd: string | null;
  readonly home: string | null;
  readonly status: string;
  readonly endedAt: string | null;
  readonly createdMs: number | null;
  readonly cli: string | null;
  readonly launchId: string | null;
  readonly sessionDir: string | null;
}

export interface TaskRoleBase {
  readonly trace?: readonly TaskTraceNode[];
  readonly id: string;
  readonly role: TaskRoleKind;
  readonly name: string;
  readonly workspace: string;
  readonly terminalId: string | null;
  readonly assignedAt: string;
  readonly endedAt?: string;
}

export interface TaskOwnerRole extends TaskRoleBase {
  readonly role: "owner";
  readonly epoch: number;
  readonly session: TaskHandlerSession;
  readonly active: boolean;
  readonly reused?: boolean;
}

export type TaskWorkerStatus = "running" | "completed" | "blocked" | "archived";

export interface TaskWorkerRole extends TaskRoleBase {
  readonly role: "worker";
  readonly kind: "bot" | "team";
  readonly ownerEpoch: number;
  readonly status: TaskWorkerStatus;
  readonly reportToTerminalId?: string | null;
}

export type TaskRole = TaskOwnerRole | TaskWorkerRole;

// A resident owner can serve several tasks in the same terminal.
export function isTaskTerminalOutputVisible(role: TaskRole): boolean {
  return role.role === "worker" || role.session === "per-task";
}

export function assertNever(value: never, label = "value"): never {
  throw new Error(`Unexpected ${label}: ${JSON.stringify(value)}`);
}

export function assertTaskRoleNever(role: never): never {
  return assertNever(role, "task role");
}

export function assertTaskEventNever(event: never): never {
  return assertNever(event, "task event");
}

export interface TaskEventBase {
  readonly id: string;
  readonly taskId: string;
  readonly at: string;
  readonly kind: TaskEventKind;
}

export interface TaskCreatedEvent extends TaskEventBase {
  readonly kind: "created";
  readonly title: string;
  readonly prompt: string;
}

export type TaskOwnerEventAction = "assigned" | "handoff" | "resumed" | "detached";

interface TaskDeliveryFields {
  readonly delivery?: TaskDeliveryState;
  readonly deliveryId?: string;
  readonly deliveredAt?: string;
  readonly deliveredTurn?: number;
}

export interface TaskOwnerEvent extends TaskEventBase, TaskDeliveryFields {
  readonly kind: "owner";
  readonly action: TaskOwnerEventAction;
  readonly epoch: number;
  readonly name: string;
  readonly workspace: string;
  readonly session: TaskHandlerSession;
  readonly terminalId?: string | null;
  readonly previousEpoch?: number;
  readonly previousName?: string;
  readonly reused?: boolean;
  readonly offline?: boolean;
  readonly detached?: boolean;
  readonly error?: string;
}

export type TaskDeliveryState = "delivered" | "resumed" | "queued" | "failed" | "unknown";

export interface TaskMessageAttachment {
  readonly name: string;
  readonly storageName: string;
}

interface TaskAcknowledgement {
  readonly ackEventIds?: readonly string[];
}

export interface TaskMessageEvent extends TaskEventBase, TaskDeliveryFields, TaskAcknowledgement {
  readonly kind: "message";
  readonly channel: "user" | "owner" | "worker";
  readonly attachments?: readonly TaskMessageAttachment[];
  readonly name?: string;
  readonly text: string;
  readonly terminalId?: string;
  readonly epoch?: number;
  readonly workerId?: string;
  readonly error?: string;
}

export interface TaskReplyEvent extends TaskEventBase, TaskAcknowledgement, TaskDeliveryFields {
  readonly kind: "reply";
  readonly terminalId?: string;
  readonly outcome: "result" | "blocked";
  readonly text: string;
  readonly epoch: number;
  readonly name: string;
  readonly workerId?: string;
}

export interface TaskStatusEvent extends TaskEventBase {
  readonly kind: "status";
  readonly status: TaskStatus;
  readonly previous: TaskStatus;
}

export interface TaskDoneEvent extends TaskEventBase {
  readonly kind: "done";
  readonly text?: string;
  readonly epoch: number;
  readonly name: string;
}

export interface TaskWorkerEvent extends TaskEventBase {
  readonly kind: "worker";
  readonly action: "assigned" | "updated" | "archived";
  readonly workerId: string;
  readonly ownerEpoch: number;
  readonly name: string;
  readonly workspace: string;
  readonly status: TaskWorkerStatus;
}

export interface TaskSubtaskEvent extends TaskEventBase {
  readonly kind: "subtask";
  readonly childTaskId: string;
  readonly title: string;
  readonly workspace: string;
}

export interface TaskAskEvent extends TaskEventBase, TaskAcknowledgement {
  readonly kind: "ask";
  readonly itemId: string;
  readonly askerId?: string;
  readonly home?: string;
  readonly status?: "open" | "answered";
  readonly previousStatus?: TaskStatus;
}

export interface TaskLaunchFailedEvent extends TaskEventBase {
  readonly kind: "launch_failed";
  readonly message: string;
  readonly targetName?: string;
  readonly epoch?: number;
  readonly terminalId?: string | null;
  readonly exitCode?: number | null;
}

export type TaskTimelineEvent =
  | TaskCreatedEvent | TaskOwnerEvent | TaskMessageEvent | TaskReplyEvent
  | TaskStatusEvent | TaskDoneEvent | TaskWorkerEvent | TaskSubtaskEvent
  | TaskAskEvent | TaskLaunchFailedEvent;

export interface TaskRecord {
  readonly id: string;
  readonly title: string;
  readonly prompt: string;
  readonly summary: string;
  readonly scope: string | null;
  readonly workspace: string;
  readonly cwd: string;
  readonly status: TaskStatus;
  readonly ownerEpoch: number;
  readonly roles: readonly TaskRole[];
  readonly timeline: readonly TaskTimelineEvent[];
  readonly files: readonly string[];
  readonly artifacts: readonly string[];
  readonly subtasks: readonly string[];
  readonly parentTaskId: string | null;
  readonly source: "cli" | "board";
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly doneAt?: string;
}

export type TaskAction = "handoff" | "reply" | "done" | "followup" | "dispatch" | "ask";

export type TaskActor =
  | { readonly kind: "human"; readonly label?: string }
  | {
      readonly kind: "owner";
      readonly epoch: number;
      readonly name: string;
      readonly workspace: string;
      readonly terminalId: string | null;
    }
  | { readonly kind: "worker"; readonly workerId?: string; readonly name?: string; readonly terminalId: string | null }
  | { readonly kind: "stale-owner"; readonly epoch: number; readonly name: string; readonly terminalId: string | null }
  | { readonly kind: "unauthorized"; readonly terminalId: string | null };

export interface TaskPermissionDecision {
  readonly ok: boolean;
  readonly worker?: TaskWorkerRole;
  readonly code?: "forbidden" | "done";
  readonly error?: string;
}

export class TaskValidationError extends Error {
  readonly statusCode = 400;
  constructor(message: string) {
    super(message);
    this.name = "TaskValidationError";
  }
}

export function isTaskId(value: unknown): value is string {
  return typeof value === "string" && TASK_ID_PATTERN.test(value);
}

export function isTaskStatus(value: unknown): value is TaskStatus {
  return value === "working" || value === "waiting" || value === "done";
}

export function currentTaskOwner(task: TaskRecord): TaskOwnerRole {
  const owner = task.roles.find((role): role is TaskOwnerRole => role.role === "owner" && role.active);
  if (!owner) throw new TaskValidationError("task has no active owner");
  return owner;
}

export function taskOwners(task: TaskRecord): TaskOwnerRole[] {
  return task.roles.filter((role): role is TaskOwnerRole => role.role === "owner");
}

export function taskWorkers(task: TaskRecord): TaskWorkerRole[] {
  return task.roles.filter((role): role is TaskWorkerRole => role.role === "worker");
}

export function activeTaskWorkers(task: TaskRecord, epoch = task.ownerEpoch): TaskWorkerRole[] {
  return taskWorkers(task).filter(worker => worker.ownerEpoch === epoch && worker.status === "running");
}

export function activeTaskLaunchFailure(task: TaskRecord): TaskLaunchFailedEvent | null {
  if (task.status === "done") return null;
  for (let index = task.timeline.length - 1; index >= 0; index -= 1) {
    const event = task.timeline[index];
    if (event.kind === "done") return null;
    if (event.kind === "reply" && event.epoch === task.ownerEpoch) return null;
    if (event.kind === "owner" && event.epoch === task.ownerEpoch
      && (event.action === "assigned" || event.action === "handoff" || event.action === "resumed")) {
      return null;
    }
    if (event.kind === "launch_failed" && (event.epoch === undefined || event.epoch === task.ownerEpoch)) {
      return event;
    }
  }
  return null;
}

export interface TaskActorResolution {
  readonly hcTerminalId?: string | null;
  readonly agent?: boolean;
  readonly human?: boolean;
}

export function resolveTaskActor(task: TaskRecord, context: TaskActorResolution): TaskActor {
  if (context.human === true) return { kind: "human" };
  const terminalId = context.hcTerminalId?.trim() || null;
  const owner = currentTaskOwner(task);
  if (!terminalId) return { kind: "unauthorized", terminalId };
  if (owner.terminalId === terminalId) {
    return { kind: "owner", epoch: owner.epoch, name: owner.name, workspace: owner.workspace, terminalId };
  }
  const role = activeTaskWorkers(task).find(worker => worker.terminalId === terminalId)
    ?? task.roles.find(entry => entry.terminalId === terminalId);
  if (role?.role === "worker") {
    return { kind: "worker", workerId: role.id, name: role.name, terminalId };
  }
  if (role?.role === "owner") {
    return { kind: "stale-owner", epoch: role.epoch, name: role.name, terminalId };
  }
  return { kind: "unauthorized", terminalId };
}

export function checkTaskPermission(task: TaskRecord, actor: TaskActor, action: TaskAction): TaskPermissionDecision {
  if (action === "followup") {
    if (actor.kind !== "human") return { ok: false, code: "forbidden", error: "Only the user can send task follow-ups" };
    return { ok: true };
  }
  if (task.status === "done") return { ok: false, code: "done", error: "Task is already done" };
  if (action === "ask" && actor.kind === "human") {
    return { ok: false, code: "forbidden", error: "Only the current task owner or a running worker may create a task ask" };
  }
  if (actor.kind === "human") return { ok: true };
  if (actor.kind === "worker") {
    const worker = task.roles.find((role): role is TaskWorkerRole => role.role === "worker" && role.id === actor.workerId);
    if (worker && (worker.ownerEpoch !== task.ownerEpoch || worker.status === "archived")) {
      return { ok: false, code: "forbidden", error: `Worker binding for owner epoch ${worker.ownerEpoch} is no longer valid` };
    }
    if (action === "ask" && worker?.status === "running" && actor.terminalId && actor.terminalId === worker.terminalId) {
      return { ok: true, worker };
    }
    return { ok: false, code: "forbidden", error: "Worker cannot perform task owner actions; report [RESULT]/[BLOCKED] to your starter" };
  }
  if (actor.kind === "stale-owner") {
    return { ok: false, code: "forbidden", error: `Owner epoch ${actor.epoch} is no longer current` };
  }
  if (actor.kind === "unauthorized") {
    return { ok: false, code: "forbidden", error: "Terminal is not the current task owner" };
  }
  const owner = currentTaskOwner(task);
  if (actor.kind !== "owner" || actor.epoch !== task.ownerEpoch || owner.epoch !== actor.epoch) {
    return { ok: false, code: "forbidden", error: "Only the current owner may perform this action" };
  }
  if (owner.terminalId && actor.terminalId !== owner.terminalId) {
    return { ok: false, code: "forbidden", error: "HC_TERMINAL_ID does not match the current owner terminal" };
  }
  return { ok: true };
}
