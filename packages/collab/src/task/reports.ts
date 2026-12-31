// 任务 Worker 绑定与回报：记录派发任期、核对当前 Owner 权限并维护运行/结束事件。
import { checkTaskPermission, resolveTaskActor } from "./permissions.js";
import { currentTaskOwner, type TaskReplyEvent, type TaskRecord, type TaskWorkerEvent, type TaskWorkerStatus } from "@herdr-bots/protocol/tasks";
import { assignWorker, newEventId, reconcileTaskWait, settleWorkerBlocks } from "./records.js";
import { TaskStoreError } from "../model/errors.js";
import { commitTask, commitTaskWithResult, readTask, readTaskOrNull } from "../adapters/storage.js";
import {
  buildWorker, findWorker, newWorkerId, nowIso,
  type AuthorizeWorkerDispatchInput, type AuthorizedWorkerDispatch, type BindTaskWorkerInput,
  type TaskWorkerBinding, type TaskWorkerEnvContext,
} from "./workers.js";
import { invalidateTaskContext, needsTaskDigest } from "./digest.js";
import { withOwnerLock } from "./receipts.js";

export function inspectTaskWorker(context: TaskWorkerEnvContext | null): TaskWorkerBinding | null {
  if (!context) return null;
  let task: TaskRecord | null;
  try {
    task = readTaskOrNull(context.home, context.taskId);
  } catch {
    return null;
  }
  if (!task) return null;
  const worker = findWorker(task, context.terminalId);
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

export function bindTaskWorker(input: BindTaskWorkerInput): TaskRecord {
  return commitTask(input.home, input.taskId, task => bindWorker(task, input));
}

function bindWorker(task: TaskRecord, input: BindTaskWorkerInput): TaskRecord {
  const worker = buildWorker(task, input, newWorkerId(), nowIso());
  const observed = input.node ? input.observeRole(task, worker, input.node) : null;
  return assignWorker(task, observed?.role === "worker" ? observed : worker);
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
  const worker = findWorker(task, context.terminalId);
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
