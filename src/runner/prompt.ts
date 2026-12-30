import { launchSummary as summary, materializeRuntimeCli as materialize } from "@herdr-bots/bots/runner";
import { bindRuntime } from "../config/runtime-entries.js";
import type { LaunchPlan } from "../types.js";

export { materializeComposedPrompt, materializeSessionRules, materializeToolIndex, runChecked } from "@herdr-bots/bots/runner";
export const materializeRuntimeCli = bindRuntime(materialize);

export function launchSummary(plan: LaunchPlan) {
  return { ...summary(plan), board: plan.board };
}
