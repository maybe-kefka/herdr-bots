import { createHash } from "node:crypto";
import { join } from "node:path";
import type { BotMode, HomeInput, LaunchOverrides, LaunchPlan } from "../types.js";
import { formatSpawnPolicy } from "../workspace/spawn-policy.js";
import { isRecord } from "../board/store/index.js";
import { hcGetTerminal } from "../board/hc/cli.js";
import { PACKAGE_ROOT } from "../workspace/paths.js";

// hc 的终端 ID 以 t 和非零数字开头，后续字符使用 hc 的地址字母表。
const HC_ID = /^t[1-9][0-9bcdfghjkmnpqrstvwxyz]*$/;

export function hcTerminalName(generated: string, explicit?: string): string {
  const name = explicit ?? generated;
  if (/^[a-z0-9][a-z0-9._-]{0,31}$/.test(name) && !HC_ID.test(name)) return name;
  if (explicit !== undefined) {
    throw new Error(`Invalid hc --name ${JSON.stringify(name)}. Use 1-32 characters [a-z0-9._-], start with a letter or digit and avoid terminal IDs like t7.`);
  }
  // 保留原始名称的摘要，区分截断或替换后前缀相同的任务。
  const prefix = name.toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^[^a-z0-9]+/, "");
  const hash = createHash("sha256").update(name).digest("hex").slice(0, 8);
  return `${prefix.slice(0, 23) || "bot"}-${hash}`;
}

export interface LaunchPlanOptions extends LaunchOverrides {
  team?: string;
  role?: string;
  homeOpts?: HomeInput;
  callerCwd?: string;
  cwd?: string;
  repo?: string | null;
  noRepo?: boolean;
  bg?: boolean;
  asyncDelivery?: boolean;
  blockedTimeout?: number;
  watch?: string[];
  name?: string;
  scope?: string;
  brief?: string;
  task?: string;
  owner?: string;
  replyTo?: string;
  mode?: BotMode;
  fallbackIndex?: number | null;
  ephemeral?: boolean;
  board?: boolean;
  passthrough?: string[];
  env?: NodeJS.ProcessEnv;
  taskId?: string;
  taskDir?: string;
}

// 顶层 Bot 由用户或外部调度直接启动；Bot/Team 会话内派生的子代理必须保留原父 Agent 关系。
export function isChildAgentLaunch(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.BOTS_CURRENT_BOT || env.BOTS_CURRENT_TEAM || env.BOTS_CURRENT_ROLE) return true;
  const terminalId = env.HC_TERMINAL_ID;
  if (!terminalId || terminalId.includes("/")) return false;
  const detail = hcGetTerminal(terminalId, { env, timeout: 2500 });
  const labels = isRecord(detail?.labels) ? detail.labels : {};
  return labels.kind === "agent";
}

export function isTopLevelLaunch(env: NodeJS.ProcessEnv = process.env): boolean {
  return !isChildAgentLaunch(env);
}

type AgentHcFields = Pick<LaunchPlan, "home" | "bot" | "mode" | "team" | "cwd" | "childEnvVars" | "launch" | "cliCommand" | "spawnLabel"> & {
  scope?: string;
  owner?: string;
  replyTo?: string;
  taskId?: string;
  watcher?: LaunchPlan["watcher"];
};

export function buildAgentHcRunArgs(
  fields: AgentHcFields,
  options: { name?: string; json: boolean; parentId?: string | null },
): string[] {
  const { bot, mode, team, cwd, childEnvVars, cliCommand } = fields;
  const args = ["run", "--bg"];
  if (options.json) args.push("--json");
  if (options.name) args.push("--name", options.name);
  if (options.parentId) args.push("--parent", options.parentId, "--outlive-parent", "--no-notify");
  args.push(
    "--cwd", cwd,
    "--label", "kind=agent",
    "--label", `bots.launch_id=${cliCommand.launchId}`,
    "--label", `bots.cli=${fields.launch.cli}`,
    "--label", `bots.home=${fields.home}`,
    "--label", `bot=${bot.name}`,
    "--label", `role=${bot.role}`,
    "--label", `mode=${mode}`,
    "--label", `spawn=${fields.spawnLabel ?? formatSpawnPolicy(bot.spawn)}`,
  );
  if (team) args.push("--label", `team=${team.team}`, "--label", `run=${team.runId}`);
  if (childEnvVars.BOTS_PARENT_TEAM_RUN_ID) {
    args.push("--label", `parent_run=${childEnvVars.BOTS_PARENT_TEAM_RUN_ID}`);
  }
  if (fields.scope) args.push("--label", `scope=${fields.scope}`);
  if (fields.owner) args.push("--label", `owner=${fields.owner}`);
  if (fields.replyTo) args.push("--label", `reply_to=${fields.replyTo}`);
  if (fields.taskId) args.push("--label", `task=${fields.taskId}`);
  if (fields.watcher) args.push("--label", "delivery=pending");
  args.push("--");
  if (process.platform === "win32") {
    // Windows lacks env(1). Pass data as argv to avoid cmd.exe expansion.
    args.push(process.execPath, "-e", [
      "Object.assign(process.env, JSON.parse(process.argv[1]));",
      "const result = require('node:child_process').spawnSync(process.argv[2], process.argv.slice(3), {stdio:'inherit'});",
      "if (result.error) throw result.error;",
      "process.exitCode = result.status ?? 1;",
    ].join("\n"), "--", JSON.stringify(childEnvVars));
  } else {
    args.push("env", ...Object.entries(childEnvVars).map(([k, v]) => `${k}=${v}`));
  }
  if (fields.launch.envSource) {
    const entry = join(PACKAGE_ROOT, import.meta.url.endsWith(".mjs") ? "bots.mjs" : "dist/entry.js");
    args.push(process.execPath, entry, "--internal-launch-env", JSON.stringify(fields.launch.envSource));
  }
  args.push(cliCommand.cmd, ...cliCommand.args);
  return args;
}

export function insertParentFlags(args: string[], boardId: string): string[] {
  if (args.includes("--parent")) return args;
  const delimiterIndex = args.indexOf("--");
  const next = [...args];
  if (delimiterIndex === -1) next.push("--parent", boardId, "--outlive-parent", "--no-notify");
  else next.splice(delimiterIndex, 0, "--parent", boardId, "--outlive-parent", "--no-notify");
  return next;
}
