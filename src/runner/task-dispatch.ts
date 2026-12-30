// Owner 派发 Worker 时的任务绑定：启动前校验当前 Owner，启动成功后落盘派发任期。
import { resolve } from "node:path";
import { taskActorInputFromEnv } from "../workspace/agent-env.js";
import type { LaunchPlan } from "../types.js";
import {
  authorizeTaskWorkerDispatch, bindTaskWorker, discoverBoardSync, inheritedTaskId, isTaskId, readTaskOrNull,
  taskDirFor, taskStoreHomeFromEnv, type TaskRecord,
} from "../board/store/index.js";

export interface TaskWorkerDispatch {
  readonly home: string;
  readonly taskId: string;
  readonly ownerEpoch: number;
  readonly kind: "bot" | "team";
  readonly name: string;
  readonly workspace: string;
  readonly reportToTerminalId: string;
}

export function isTaskOwnerLaunch(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.BOTS_TASK_LAUNCH_ROLE === "owner";
}

function resolveWorkerTaskStoreHome(callerHome: string, taskId: string, env: NodeJS.ProcessEnv): string {
  const candidates: string[] = [];
  const add = (dir: string | null | undefined) => {
    if (dir && !candidates.includes(dir)) candidates.push(dir);
  };
  add(taskStoreHomeFromEnv(env));
  add(callerHome);
  for (const candidate of candidates) {
    if (readTaskOrNull(candidate, taskId)) return candidate;
  }
  const board = discoverBoardSync(callerHome, { env });
  const hostHome = board.running && board.info ? board.info.home : null;
  if (hostHome && !candidates.includes(hostHome) && readTaskOrNull(hostHome, taskId)) {
    return hostHome;
  }
  return candidates[0] ?? callerHome;
}

export function resolveLaunchTask(
  callerHome: string,
  options: { taskId?: string; taskDir?: string },
  env: NodeJS.ProcessEnv,
) {
  const taskId = options.taskId?.trim() ?? inheritedTaskId(taskStoreHomeFromEnv(env) ?? callerHome, env, "launch");
  if (taskId === undefined) return undefined;
  if (!isTaskId(taskId)) {
    throw new Error(`Invalid --task-id ${JSON.stringify(taskId)}.`);
  }
  if (isTaskOwnerLaunch(env)) {
    const dir = options.taskDir ?? (env.BOTS_TASK_DIR?.trim() || taskDirFor(callerHome, taskId));
    return { taskId, taskDir: resolve(dir) };
  }
  // A resident Owner can use one store for several tasks in the same terminal.
  const workerTaskHome = resolveWorkerTaskStoreHome(callerHome, taskId, env);
  return { taskId, workerTaskHome, taskDir: taskDirFor(workerTaskHome, taskId) };
}

export function prepareTaskWorkerDispatch(
  plan: LaunchPlan,
  env: NodeJS.ProcessEnv = process.env,
): TaskWorkerDispatch | null {
  const { taskId, workerTaskHome: home } = plan;
  if (!taskId || (!home && isTaskOwnerLaunch(env))) return null;
  if (!plan.bg) throw new Error("--task-id worker binding requires --bg.");
  if (!home) throw new Error("Missing task store for worker dispatch.");
  const authorized = authorizeTaskWorkerDispatch({
    home,
    taskId,
    ...taskActorInputFromEnv(env),
  });
  return {
    home,
    taskId,
    ownerEpoch: authorized.ownerEpoch,
    kind: plan.team ? "team" : "bot",
    name: plan.team?.team ?? plan.bot.name,
    workspace: plan.team ? plan.home : plan.botHome,
    reportToTerminalId: authorized.ownerTerminalId,
  };
}

export function recordTaskWorkerDispatch(dispatch: TaskWorkerDispatch, terminalId: string | null): TaskRecord {
  return bindTaskWorker({ ...dispatch, terminalId });
}
