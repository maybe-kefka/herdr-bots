// 任务 Worker 绑定与回报：记录派发任期、核对当前 Owner 权限并维护运行/结束事件。
import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import { isRecord } from "./types.js";
import { checkTaskPermission, resolveTaskActor } from "@herdr-bots/collab/permissions";
import {
  currentTaskOwner, type TaskRecord, type TaskReplyEvent, type TaskTraceNode,
  type TaskWorkerEvent, type TaskWorkerRole, type TaskWorkerStatus,
} from "@herdr-bots/protocol/tasks";
import { invalidateTaskContext, needsTaskDigest } from "./task-context.js";
import { observeRole } from "./task-trace.js";
import { withOwnerLock } from "./task-receipts.js";
import { assignWorker, newEventId, reconcileTaskWait, settleWorkerBlocks } from "@herdr-bots/collab/tasks";
import { TaskStoreError } from "@herdr-bots/collab/errors";
import { commitTask, commitTaskWithResult, readTask, readTaskOrNull } from "@herdr-bots/collab/storage";

function nowIso(): string {
  return new Date().toISOString();
}

function newWorkerId(): string {
  return `worker-${Date.now().toString(36)}-${randomBytes(3).toString("hex")}`;
}

export function taskStoreHomeFromEnv(env: NodeJS.ProcessEnv = process.env): string | null {
  const taskDir = env.BOTS_TASK_DIR?.trim();
  if (taskDir) return resolve(taskDir, "..", "..", "..", "..", "..");
  const home = env.HERDR_BOTS_HOME?.trim();
  if (home) return resolve(home);
  return null;
}

export interface TaskWorkerEnvContext {
  readonly home: string;
  readonly taskId: string;
  readonly terminalId: string;
}

export function taskWorkerContextFromEnv(
  terminalId: string | null | undefined,
  env: NodeJS.ProcessEnv = process.env,
): TaskWorkerEnvContext | null {
  const taskId = env.BOTS_TASK_ID?.trim();
  const id = terminalId?.trim();
  if (!taskId || !id) return null;
  const home = taskStoreHomeFromEnv(env);
  if (!home) return null;
  return { home, taskId, terminalId: id };
}

export interface TaskWorkerBinding {
  readonly task: TaskRecord;
  readonly worker: TaskWorkerRole;
}

export function inspectTaskWorker(context: TaskWorkerEnvContext | null): TaskWorkerBinding | null {
  if (!context) return null;
  let task: TaskRecord | null;
  try {
    task = readTaskOrNull(context.home, context.taskId);
  } catch {
    return null;
  }
  if (!task) return null;
  const worker = task.roles.find((role): role is TaskWorkerRole =>
    role.role === "worker" && role.terminalId === context.terminalId);
  return worker ? { task, worker } : null;
}

export function closeTaskWorker(context: TaskWorkerEnvContext, ownerTerminalId: string): void {
  const binding = inspectTaskWorker(context);
  if (binding?.worker.status !== "blocked" || binding.worker.reportToTerminalId !== ownerTerminalId) return;
  commitTask(context.home, context.taskId, task => {
    if (currentTaskOwner(task).terminalId !== ownerTerminalId || task.ownerEpoch !== binding.worker.ownerEpoch) return task;
    return settleWorkerBlocks(task, binding.worker.id);
  });
}

export interface AuthorizeWorkerDispatchInput {
  readonly home: string;
  readonly taskId: string;
  readonly hcTerminalId?: string | null;
  readonly agent?: boolean;
  readonly human?: boolean;
}

export interface AuthorizedWorkerDispatch {
  readonly task: TaskRecord;
  readonly ownerEpoch: number;
  readonly ownerTerminalId: string;
}

export function authorizeTaskWorkerDispatch(input: AuthorizeWorkerDispatchInput): AuthorizedWorkerDispatch {
  const task = readTask(input.home, input.taskId);
  const agent = input.agent === true;
  const actor = resolveTaskActor(task, {
    hcTerminalId: input.hcTerminalId ?? null,
    agent,
    human: input.human ?? !agent,
  });
  const decision = checkTaskPermission(task, actor, "dispatch");
  if (!decision.ok) {
    const status = decision.code === "done" ? 409 : 403;
    throw new TaskStoreError(decision.error ?? "Task worker dispatch denied", status, decision.code);
  }
  const owner = currentTaskOwner(task);
  const reportTo = owner.terminalId?.trim();
  if (!reportTo) {
    throw new TaskStoreError("Current task owner has no terminal to receive worker reports", 409, "owner_unavailable");
  }
  return { task, ownerEpoch: task.ownerEpoch, ownerTerminalId: reportTo };
}

export interface BindTaskWorkerInput {
  readonly node?: TaskTraceNode | null;
  readonly home: string;
  readonly taskId: string;
  readonly kind: "bot" | "team";
  readonly name: string;
  readonly workspace: string;
  readonly ownerEpoch: number;
  readonly terminalId: string | null;
  readonly reportToTerminalId: string;
}

export function bindTaskWorker(input: BindTaskWorkerInput): TaskRecord {
  return commitTask(input.home, input.taskId, task => bindWorker(task, input));
}

function bindWorker(task: TaskRecord, input: BindTaskWorkerInput): TaskRecord {
  if (input.ownerEpoch > task.ownerEpoch) {
    throw new TaskStoreError("Owner epoch is no longer current", 409, "stale_owner");
  }
  const reportToTerminalId = input.reportToTerminalId?.trim();
  if (!reportToTerminalId) {
    throw new TaskStoreError("Worker binding requires a starter report target", 400);
  }
  const now = nowIso();
  const stale = input.ownerEpoch !== task.ownerEpoch || currentTaskOwner(task).terminalId !== reportToTerminalId;
  const status: TaskWorkerStatus = stale ? "archived" : "running";
  const worker: TaskWorkerRole = {
    id: newWorkerId(),
    role: "worker",
    kind: input.kind,
    name: input.name,
    workspace: input.workspace,
    terminalId: input.terminalId,
    ownerEpoch: input.ownerEpoch,
    status,
    reportToTerminalId,
    assignedAt: now,
    ...(stale ? { endedAt: now } : {}),
  };
  const node = input.node;
  const observed = node && observeRole(task, worker, new Map([[node.terminalId, node]]));
  return assignWorker(task, observed?.role === "worker" ? observed : worker);
}

export interface WorkerReport {
  worker: TaskWorkerEnvContext;
  workerId: string;
  eventId?: string;
  ownerEpoch: number;
  outcome: "result" | "blocked";
  body: string;
}

export function isWorkerReport(report: unknown, from: unknown): report is WorkerReport {
  return isRecord(report) && isRecord(report.worker) && report.worker.terminalId === from &&
    typeof report.worker.home === "string" && typeof report.worker.taskId === "string" &&
    (report.eventId === undefined || typeof report.eventId === "string") &&
    typeof report.workerId === "string" && typeof report.ownerEpoch === "number" && typeof report.body === "string" &&
    (report.outcome === "blocked" || report.outcome === "result");
}

interface WorkerReplyContext extends TaskWorkerEnvContext {
  confirmation?: {
    workerId: string; ownerEpoch: number; starter: string; superseded: boolean;
    eventId?: string; digestId?: string; deliveredAt?: string; deliveredTurn?: number;
  };
}

export function confirmTaskWorkerReply(
  context: WorkerReplyContext, outcome: "result" | "blocked", text: string,
): Promise<TaskRecord | null> {
  if (context.confirmation) invalidateTaskContext(context.home, context.confirmation.starter, context.taskId);
  return withOwnerLock(context.home, context.taskId, () => recordTaskWorkerReply(context, outcome, text));
}

export function recordTaskWorkerReply(
  context: WorkerReplyContext | null,
  outcome: "result" | "blocked",
  text: string,
): TaskRecord | null {
  if (!context || !inspectTaskWorker(context)) return null;
  const { task: updated, value: accepted } = commitTaskWithResult(context.home, context.taskId, task => {
    const next = workerReply(task, context, { outcome, text });
    return { task: next ?? task, value: next !== null };
  });
  return accepted ? updated : null;
}

function workerReply(
  task: TaskRecord, context: WorkerReplyContext, { outcome, text }: { outcome: "result" | "blocked"; text: string },
): TaskRecord | null {
  const worker = task.roles.find((role): role is TaskWorkerRole =>
    role.role === "worker" && role.terminalId === context.terminalId);
  if (!worker) return null;
  const { confirmation } = context;
  if (confirmation && (worker.id !== confirmation.workerId || worker.ownerEpoch !== confirmation.ownerEpoch ||
    worker.reportToTerminalId !== confirmation.starter)) return null;
  if (task.status === "done") return null;
  if (worker.ownerEpoch !== task.ownerEpoch || worker.status === "archived") return null;
  if (confirmation?.eventId && task.timeline.some(event => event.id === confirmation.eventId)) return null;
  if (confirmation?.digestId && !needsTaskDigest(context.home, task, confirmation.starter)) return null;
  const body = text.trim();
  if (!body || body.length > 20000 || body.includes("\0")) {
    if (confirmation?.digestId) throw new TaskStoreError("Invalid Worker report, expected up to 20000 characters including references");
    return null;
  }
  const now = nowIso();
  const status: TaskWorkerStatus = outcome === "blocked" ? "blocked" : "completed";
  const roles = task.roles.map(role => role.role === "worker" && role.id === worker.id
    ? { ...role, status, endedAt: now }
    : role);
  const replyEvent: TaskReplyEvent = {
    id: confirmation?.eventId ?? newEventId(), taskId: task.id, at: now, kind: "reply",
    ...(confirmation?.digestId ? {
      terminalId: confirmation.starter, delivery: "queued", deliveryId: confirmation.digestId,
    } : confirmation?.deliveredAt ? {
      terminalId: confirmation.starter, delivery: "delivered", deliveredAt: confirmation.deliveredAt, deliveredTurn: confirmation.deliveredTurn,
    } : {}),
    outcome, text: body, epoch: worker.ownerEpoch, name: worker.name, workerId: worker.id,
  };
  // A later inbox belongs to another assignment. Keep its Worker and Task status untouched.
  if (confirmation?.superseded) return { ...task, timeline: [...task.timeline, replyEvent], updatedAt: now };
  const statusEvent: TaskWorkerEvent = {
    id: newEventId(), taskId: task.id, at: now, kind: "worker", action: "updated",
    workerId: worker.id, ownerEpoch: worker.ownerEpoch, name: worker.name,
    workspace: worker.workspace, status,
  };
  return reconcileTaskWait({ ...task, roles, timeline: [...task.timeline, replyEvent, statusEvent], updatedAt: now });
}
