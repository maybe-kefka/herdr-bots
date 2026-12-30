import {
  backgroundCommand as background, buildAgentHcRunArgs as runArgs, type LaunchPlanOptions as CoreOptions,
} from "@herdr-bots/bots/runner";
import type { BoardBridge } from "../board/store/board-client.js";
import { bindRuntime } from "../config/runtime-entries.js";
import type { LaunchPlan } from "../types.js";

export { hcTerminalName, isChildAgentLaunch, isTopLevelLaunch } from "@herdr-bots/bots/runner";

export interface LaunchPlanOptions extends Omit<CoreOptions, "extension"> {
  board?: boolean;
  boardBridge?: BoardBridge;
  taskId?: string;
  taskDir?: string;
}

function taskLabels(plan: { taskId?: string }) {
  return plan.taskId ? { task: plan.taskId } : undefined;
}

export const backgroundCommand = bindRuntime((plan: LaunchPlan) =>
  background(plan, { parentId: plan.board.parent, extraLabels: taskLabels(plan) }));

export const buildAgentHcRunArgs = bindRuntime((
  fields: Parameters<typeof runArgs>[0] & { taskId?: string }, options: Parameters<typeof runArgs>[1],
) => runArgs(fields, { ...options, extraLabels: taskLabels(fields) }));
