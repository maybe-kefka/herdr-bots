// Owner 派发 Worker 时的任务绑定：启动前校验当前 Owner，启动成功后落盘派发任期。
import type { LaunchPlan } from "../types.js";
import {
  authorizeTaskWorkerDispatch, bindTaskWorker, taskStoreHomeFromEnv, type TaskRecord,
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

export function prepareTaskWorkerDispatch(
  plan: LaunchPlan,
  env: NodeJS.ProcessEnv = process.env,
): TaskWorkerDispatch | null {
  const taskId = plan.taskId?.trim();
  if (!taskId || isTaskOwnerLaunch(env)) return null;
  if (!plan.bg) throw new Error("--task-id worker binding requires --bg.");
  const agent = Boolean(
    env.BOTS_CURRENT_BOT || env.BOTS_CURRENT_TEAM || env.BOTS_CURRENT_ROLE ||
    env.BOTS_TASK_ID || env.BOTS_TEAM_RUN_ID,
  );
  const home = taskStoreHomeFromEnv(env) ?? plan.home;
  const authorized = authorizeTaskWorkerDispatch({
    home,
    taskId,
    hcTerminalId: env.HC_TERMINAL_ID ?? null,
    agent,
    human: !agent,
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
