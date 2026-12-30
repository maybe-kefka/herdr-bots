import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { LaunchPlan } from "../types.js";
import { runtimeEntries } from "../config/runtime-entries.js";
import { launchEnvironment, parentEnvironment } from "../config/launch-env.js";
import { runtimeCliBinDirs } from "./runtime-cli.js";
import { isRecordValue as isRecord } from "@herdr-bots/hc/parse";
import { hcGetDetail, incrementInboxSeq } from "./collab-terminal.js";
import { materializeComposedPrompt, materializeRuntimeCli, materializeSessionRules, materializeToolIndex, runChecked, launchSummary } from "./prompt.js";

export interface LaunchRuntime {
  isTTY?: boolean;
  beforeLaunch?(plan: LaunchPlan): void;
  /** Runs even if materialization or spawning fails after beforeLaunch returns. */
  afterLaunch?(plan: LaunchPlan): void;
  prepareChildEnv?(env: NodeJS.ProcessEnv): void;
  foreground?(env: NodeJS.ProcessEnv, interactive: boolean): number | undefined;
  terminalStarted?(ref: string, env: NodeJS.ProcessEnv): void;
  /** A null address means the caller must resolve the terminal name if needed. */
  backgroundReady?(address: string | null): void;
  receiptFields?(): object;
}

export function parseHcRunAddress(stdout: string): string | null {
  const lines = stdout.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const candidates = [...lines.reverse(), stdout];
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate) as Record<string, unknown>;
      if (isRecord(parsed) && typeof parsed.address === "string" && parsed.address) return parsed.address;
      if (isRecord(parsed) && typeof parsed.id === "string" && parsed.id) return parsed.id;
    } catch { /* try next line */ }
  }
  return null;
}

function hcRunArgsWithJson(args: string[]): string[] {
  if (args.includes("--json")) return [...args];
  const next = [...args];
  const bgIndex = next.indexOf("--bg");
  next.splice(bgIndex >= 0 ? bgIndex + 1 : next.length, 0, "--json");
  return next;
}

function launchJsonReceipt(options: {
  plan: LaunchPlan;
  target: string;
  watcher: string | null;
  extra?: object;
}) {
  const { plan, target, watcher, extra } = options;
  return {
    ok: true,
    target,
    watcher,
    name: plan.terminalName,
    ...launchSummary(plan),
    team: plan.team?.team ?? null,
    runId: plan.team?.runId ?? null,
    scope: (plan.watcher?.scope ?? plan.scope) || null,
    owner: (plan.watcher?.owner ?? plan.owner) || null,
    replyTo: plan.replyTo ?? null,
    ...extra,
    queuedAt: new Date().toISOString(),
  };
}

export function executeLaunchPlan(plan: LaunchPlan, jsonReceipt = false, runtime: LaunchRuntime = {}): number {
  if (jsonReceipt && !plan.bg) {
    throw new Error("A JSON launch receipt requires --bg: use --bg --json for an interactive terminal, or --bg --async with --task or --brief.");
  }
  if (jsonReceipt && plan.taskEnvelope && !plan.watcher) {
    throw new Error("A JSON launch receipt requires --bg --async with --task or --brief.");
  }
  if (process.env.BOTS_CURRENT_TEAM) {
    const sameRun = plan.team?.runId === process.env.BOTS_TEAM_RUN_ID;
    const childRun = Boolean(plan.team && plan.childEnvVars.BOTS_PARENT_TEAM_RUN_ID === process.env.BOTS_TEAM_RUN_ID);
    if (!plan.team || (!sameRun && !childRun)) {
      throw new Error("Team sessions may only dispatch allowed members with bots run --role <role> or child teams with bots team run <team>.");
    }
  }
  if (plan.cliCommand.trust.warning) console.error(`Warning: ${plan.cliCommand.trust.warning}`);
  runtime.beforeLaunch?.(plan);
  try {
    return launch(plan, jsonReceipt, runtime);
  } finally {
    runtime.afterLaunch?.(plan);
  }
}

function launch(plan: LaunchPlan, jsonReceipt: boolean, runtime: LaunchRuntime): number {
  const options = { entryPath: plan.botsEntry, extraBinShims: plan.extraBinShims };
  for (const dir of runtimeCliBinDirs(plan.home, options)) materializeRuntimeCli(dir, options);
  materializeSessionRules(plan);
  if (plan.cliCommand.needsSessionDir && plan.cliCommand.sessionsDir) {
    mkdirSync(plan.cliCommand.sessionsDir, { recursive: true });
  }
  if (plan.cliCommand.composedPrompt) {
    materializeComposedPrompt(plan.cliCommand.composedPrompt);
  }
  for (const toolIndex of plan.cliCommand.toolIndexFiles) {
    materializeToolIndex(toolIndex);
  }

  // Only a new session drops inherited harness state. The internal env launcher runs inside that session.
  const inherited = parentEnvironment();
  for (const key of Object.keys(inherited)) {
    if (/^(?:HERDR_)?BOTS_/i.test(key)) delete inherited[key];
  }
  const childEnv = { ...inherited, ...plan.childEnvVars };
  runtime.prepareChildEnv?.(childEnv);

  if (!plan.bg) {
    const interactive = runtime.isTTY ?? (Boolean(process.stdin.isTTY) && Boolean(process.stdout.isTTY));
    const status = runtime.foreground?.(childEnv, interactive);
    if (status !== undefined) return status;
    const res = spawnSync(plan.cliCommand.cmd, plan.cliCommand.args, {
      cwd: plan.cwd,
      env: plan.launch.envSource ? launchEnvironment(plan.launch.envSource, childEnv) : childEnv,
      stdio: "inherit",
    });
    if (res.error) throw new Error(`Failed to launch "${plan.cliCommand.cmd}": ${res.error.message}`);
    return res.status ?? 0;
  }

  if (plan.hcCommand && plan.watcher && plan.taskEnvelope) {
    // 只在前台登记两个终端。投递锁定本次返回的 ID，避免同名终端重启后误投。
    const launch = spawnSync("hc", plan.hcCommand.args, { env: childEnv, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
    if (launch.error) throw launch.error;
    if (launch.status !== 0) throw new Error(`Failed to launch ${plan.terminalName}. Check hc ls before retrying.`);
    const target = JSON.parse(launch.stdout).address;
    if (typeof target !== "string" || !target) throw new Error(`Missing hc terminal ID for ${plan.terminalName}`);
    runtime.terminalStarted?.(target, childEnv);
    const { name, labels, files, notifyOnFailure, blockedTimeout } = plan.watcher;
    const result = spawnSync("hc", [
      "run", "--bg", "--json", "--name", name,
      ...(files.length === 0 ? ["--rm"] : []),
      ...(notifyOnFailure ? ["--no-notify"] : []),
      ...[...labels, `target=${target}`].flatMap(label => ["--label", label]),
      "--", process.execPath, join(runtimeEntries().assetsRoot, "dispatch-watcher.mjs"), target, plan.taskEnvelope, notifyOnFailure ?? "-",
      `--blocked-timeout=${blockedTimeout}`, `--lock-home=${plan.home}`, ...files,
    ], { env: inherited, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
    if (result.error || result.status !== 0) {
      throw new Error(`Started ${target}, watcher launch failed. Inspect hc get ${target} and hc ls before retrying.`);
    }
    const watcher = JSON.parse(result.stdout).address;
    if (typeof watcher !== "string" || !watcher) {
      throw new Error(`Started ${target}, missing watcher ID. Inspect hc get ${target} and hc ls before retrying.`);
    }
    runtime.backgroundReady?.(target);
    const receipt = { target, watcher, delivery: "pending", files };
    console.log(JSON.stringify(jsonReceipt
      ? launchJsonReceipt({ plan, target, watcher, extra: { ...runtime.receiptFields?.(), delivery: "pending", files } })
      : receipt));
    return 0;
  }
  if (plan.hcCommand) {
    if (jsonReceipt) {
      const launch = spawnSync("hc", hcRunArgsWithJson(plan.hcCommand.args), {
        env: childEnv, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"],
      });
      if (launch.error) throw launch.error;
      if (launch.status !== 0) {
        throw new Error(`Failed to launch ${plan.terminalName}. Check hc ls before retrying.`);
      }
      const target = parseHcRunAddress(launch.stdout ?? "");
      if (!target) throw new Error(`Missing hc terminal ID for ${plan.terminalName}`);
      runtime.terminalStarted?.(target, childEnv);
      runtime.backgroundReady?.(target);
      console.log(JSON.stringify(launchJsonReceipt({ plan, target, watcher: null, extra: runtime.receiptFields?.() })));
      return 0;
    }
    runChecked(plan.hcCommand.cmd, plan.hcCommand.args, { env: childEnv });
    runtime.terminalStarted?.(plan.terminalName, childEnv);
    runtime.backgroundReady?.(null);
  }

  if (plan.taskEnvelope) {
    runChecked("hc", ["wait", plan.terminalName], { env: inherited });
    runChecked("hc", ["send", plan.terminalName, plan.taskEnvelope], { env: inherited });
    try {
      const delivered = hcGetDetail(plan.terminalName);
      if (!delivered) throw new Error(`terminal ${plan.terminalName} not found after delivery`);
      incrementInboxSeq(delivered.address, plan.home);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      console.error(`Warning: [TASK] delivered to ${plan.terminalName}, but updating bots.inbox_seq failed: ${reason}`);
    }
  }
  return 0;
}
