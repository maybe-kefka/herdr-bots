// 任务 Worker 绑定与回报：记录派发任期、核对当前 Owner 权限并维护运行/结束事件。
import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import { isRecord } from "@herdr-bots/protocol/types";
import {
  currentTaskOwner, type TaskRecord, type TaskRole, type TaskTraceNode, type TaskWorkerRole, type TaskWorkerStatus,
} from "@herdr-bots/protocol/tasks";
import { TaskStoreError } from "../model/errors.js";

export function nowIso(): string {
  return new Date().toISOString();
}

export function newWorkerId(): string {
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

export function findWorker(task: TaskRecord, terminalId: string): TaskWorkerRole | undefined {
  return task.roles.find((role): role is TaskWorkerRole =>
    role.role === "worker" && role.terminalId === terminalId);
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

interface BindTaskWorkerBaseInput {
  readonly home: string;
  readonly taskId: string;
  readonly kind: "bot" | "team";
  readonly name: string;
  readonly workspace: string;
  readonly ownerEpoch: number;
  readonly terminalId: string | null;
  readonly reportToTerminalId: string;
}

export type BindTaskWorkerInput = BindTaskWorkerBaseInput & (
  | { readonly node: TaskTraceNode; readonly observeRole: (task: TaskRecord, role: TaskWorkerRole, node: TaskTraceNode) => TaskRole }
  | { readonly node?: null | undefined; readonly observeRole?: never }
);

export function buildWorker(task: TaskRecord, input: BindTaskWorkerInput, id: string, now: string): TaskWorkerRole {
  if (input.ownerEpoch > task.ownerEpoch) {
    throw new TaskStoreError("Owner epoch is no longer current", 409, "stale_owner");
  }
  const reportToTerminalId = input.reportToTerminalId?.trim();
  if (!reportToTerminalId) {
    throw new TaskStoreError("Worker binding requires a starter report target", 400);
  }
  const stale = input.ownerEpoch !== task.ownerEpoch || currentTaskOwner(task).terminalId !== reportToTerminalId;
  const status: TaskWorkerStatus = stale ? "archived" : "running";
  return {
    id,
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
