// runner 领域公共入口：启动规划、执行、初始化与诊断。
export { shellQuote, formatCommand } from "./shell.js";
export { setupHome } from "./setup.js";
export { isChildAgentLaunch, isTopLevelLaunch, type LaunchPlanOptions } from "./agent-args.js";
export { buildLaunchPlan } from "./plan.js";
export { materializeComposedPrompt, materializeRuntimeCli, launchSummary } from "./prompt.js";
export { executeLaunchPlan, type LaunchRuntime } from "./exec.js";
export { initBot } from "./init.js";
export { runDoctor } from "./doctor.js";
