// Owner 派发 Worker 时的任务绑定：启动前校验当前 Owner，启动成功后落盘派发任期。
import { resolve } from "node:path";
import { findAncestorBotsHome, isAgentEnv } from "@herdr-bots/bots/workspace";
import { currentTaskOwner, isTaskId, type TaskRecord, type TaskTraceNode } from "@herdr-bots/protocol/tasks";
import { boardTaskDir } from "../adapters/paths.js";
import { previewTask } from "../adapters/storage.js";
import { observeRole } from "../execution/evidence.js";
import { authorizeTaskWorkerDispatch, bindTaskWorker } from "../task/reports.js";
import { taskStoreHomeFromEnv } from "../task/workers.js";
import { inheritedTaskId } from "./binding.js";

export interface TaskWorkerDispatch {
  readonly home: string;
  readonly taskId: string;
  readonly ownerEpoch: number;
  readonly kind: "bot" | "team";
  readonly name: string;
  readonly workspace: string;
  readonly reportToTerminalId: string;
}

export interface TaskWorkerDispatchPlan {
  readonly taskId?: string;
  readonly workerTaskHome?: string;
  readonly bg: boolean;
  readonly team?: { readonly team: string } | null;
  readonly home: string;
  readonly botHome: string;
  readonly bot: { readonly name: string };
}

export type TaskWorkerTraceObservation =
  | { readonly kind: "observed"; readonly node: TaskTraceNode }
  | { readonly kind: "unobserved" };

function taskActorInputFromEnv(env: NodeJS.ProcessEnv) {
  const agent = isAgentEnv(env) || Boolean(env.BOTS_TASK_ID);
  return { hcTerminalId: env.HC_TERMINAL_ID?.trim() || null, agent, human: !agent };
}

export function isTaskOwnerLaunch(env: NodeJS.ProcessEnv = process.env): boolean {
  // The internal launcher drops the caller's terminal and agent identity before bootstrap.
  return env.BOTS_TASK_LAUNCH_ROLE === "owner" && !env.HC_TERMINAL_ID && !isAgentEnv(env);
}

// --home can select the Worker workspace. A borrowed cwd alone cannot establish task ownership.
function callerOwnerHome(callerCwd: string, taskId: string, env: NodeJS.ProcessEnv): string | null {
  const { hcTerminalId } = taskActorInputFromEnv(env);
  if (!hcTerminalId) return null;
  const home = findAncestorBotsHome(callerCwd);
  const task = home && previewTask(home, taskId);
  return task && currentTaskOwner(task).terminalId === hcTerminalId ? home : null;
}

export function resolveLaunchTask(
  callerHome: string,
  options: { callerCwd: string; taskId?: string; taskDir?: string; hostHome: string | null },
  env: NodeJS.ProcessEnv,
) {
  const storeHome = taskStoreHomeFromEnv(env) ?? callerHome;
  const taskId = options.taskId?.trim() ?? inheritedTaskId(storeHome, env, taskActorInputFromEnv(env), "launch");
  if (taskId === undefined) return undefined;
  if (!isTaskId(taskId)) {
    throw new Error(`Invalid --task-id ${JSON.stringify(taskId)}.`);
  }
  if (isTaskOwnerLaunch(env)) {
    const dir = options.taskDir ?? (env.BOTS_TASK_DIR?.trim() || boardTaskDir(callerHome, taskId));
    return { taskId, taskDir: resolve(dir) };
  }
  // A resident Owner can use one store for several tasks in the same terminal.
  if (options.taskId === undefined) return { taskId, workerTaskHome: storeHome, taskDir: boardTaskDir(storeHome, taskId) };
  const candidates = new Set([storeHome, callerHome]);
  if (options.hostHome) candidates.add(options.hostHome);
  const workerTaskHome = [...candidates].find(home => previewTask(home, taskId))
    ?? callerOwnerHome(options.callerCwd, taskId, env) ?? storeHome;
  return { taskId, workerTaskHome, taskDir: boardTaskDir(workerTaskHome, taskId) };
}

export function prepareTaskWorkerDispatch(
  plan: TaskWorkerDispatchPlan,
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

export function recordTaskWorkerDispatch(
  dispatch: TaskWorkerDispatch,
  terminalId: string | null,
  observation: TaskWorkerTraceObservation,
): TaskRecord {
  const input = { ...dispatch, terminalId };
  if (observation.kind === "unobserved") return bindTaskWorker(input);
  const node = observation.node;
  return bindTaskWorker({
    ...input, node,
    observeRole: (task, role, observed) => observeRole(task, role, new Map([[observed.terminalId, observed]])),
  });
}
