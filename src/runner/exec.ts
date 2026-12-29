import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { LaunchPlan } from "../types.js";
import { ASSETS_DIR } from "../workspace/paths.js";
import { launchEnvironment, parentEnvironment } from "../config/launch-env.js";
import { runtimeCliBinDir } from "./runtime-cli.js";
import { hcAvailable } from "../board/hc/cli.js";
import { ensureBoardRunningSync } from "../board/lifecycle/index.js";
import { spawnBoardLinkTerminal, terminateBoardLinkTerminal, type BoardLinkSpawnResult } from "../board/lifecycle/board-link.js";
import { insertParentFlags } from "./agent-args.js";
import { taskDirFor } from "../board/store/index.js";
import { prepareTaskWorkerDispatch, recordTaskWorkerDispatch } from "./task-dispatch.js";
import { hcGetDetail, incrementInboxSeq } from "./collab-hc.js";
import { materializeComposedPrompt, materializeRuntimeCli, materializeSessionRules, materializeToolIndex, runChecked, launchSummary } from "./prompt.js";
import {
  acquireForegroundBoardLease, acquireManagedBoardLease, executeForegroundAttach, parseHcRunAddress,
  refreshHcBackgroundEnv, releaseForegroundBoardLease,
} from "./mount.js";

export interface LaunchRuntime {
  isTTY?: boolean;
  env?: NodeJS.ProcessEnv;
}

function hcRunArgsWithJson(args: string[]): string[] {
  if (args.includes("--json")) return [...args];
  const next = [...args];
  const bgIndex = next.indexOf("--bg");
  next.splice(bgIndex >= 0 ? bgIndex + 1 : next.length, 0, "--json");
  return next;
}

function launchJsonReceipt(plan: LaunchPlan, target: string, watcher: string | null, extra: Record<string, unknown> = {}) {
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
  const runtimeEnv = runtime.env ?? process.env;
  if (jsonReceipt && !plan.bg) {
    throw new Error("A JSON launch receipt requires --bg: use --bg --json for an interactive terminal, or --bg --async with --task or --brief.");
  }
  if (jsonReceipt && plan.taskEnvelope && !plan.watcher) {
    throw new Error("A JSON launch receipt requires --bg --async with --task or --brief.");
  }
  const workerDispatch = prepareTaskWorkerDispatch(plan, runtimeEnv);
  if (workerDispatch) {
    plan.childEnvVars.BOTS_TASK_DIR = taskDirFor(workerDispatch.home, workerDispatch.taskId);
    if (plan.hcCommand) {
      plan.hcCommand.args = refreshHcBackgroundEnv(plan.hcCommand.args, plan.childEnvVars);
    }
  }
  if (process.env.BOTS_CURRENT_TEAM) {
    const sameRun = plan.team?.runId === process.env.BOTS_TEAM_RUN_ID;
    const childRun = Boolean(plan.team && plan.childEnvVars.BOTS_PARENT_TEAM_RUN_ID === process.env.BOTS_TEAM_RUN_ID);
    if (!plan.team || (!sameRun && !childRun)) {
      throw new Error("Team sessions may only dispatch allowed members with bots run --role <role> or child teams with bots team run <team>.");
    }
  }
  if (plan.cliCommand.trust.warning) console.error(`Warning: ${plan.cliCommand.trust.warning}`);
  if (plan.board.enabled) {
    const running = ensureBoardRunningSync({
      home: plan.home,
      settings: {
        host: plan.board.host,
        port: plan.board.port,
        publicUrl: plan.board.publicUrl,
      },
      env: runtimeEnv,
      autoManaged: true,
    });
    const boardTerminal = running.hcTerminal ?? plan.board.hcTerminal ?? null;
    const keepAgentMount = !plan.topLevel || plan.board.mount === "agent";
    const mount = keepAgentMount
      ? (plan.board.mount ?? (plan.topLevel ? null : "agent"))
      : (boardTerminal ? "board" as const : null);
    const parent = mount === "board"
      ? boardTerminal
      : mount === "agent" ? (plan.board.parent ?? process.env.HC_TERMINAL_ID ?? null) : null;
    plan.board = {
      ...plan.board,
      action: "reuse",
      running: true,
      url: running.url,
      hostHome: running.hostHome,
      host: running.host,
      port: running.port,
      publicUrl: running.publicUrl,
      pid: running.pid ?? undefined,
      hcTerminal: boardTerminal,
      source: running.source ?? plan.board.source,
      mount,
      parent,
    };
    if (running.url) plan.childEnvVars.BOTS_BOARD_URL = running.url;
    if (plan.hcCommand) {
      if (plan.boardMount && boardTerminal) plan.hcCommand.args = insertParentFlags(plan.hcCommand.args, boardTerminal);
      plan.hcCommand.args = refreshHcBackgroundEnv(plan.hcCommand.args, plan.childEnvVars);
    }
  }
  materializeRuntimeCli(runtimeCliBinDir(plan.home));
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

  const childEnv = {
    ...parentEnvironment(),
    ...plan.childEnvVars,
  };
  delete childEnv.BOTS_TASK_LAUNCH_ROLE;

  if (!plan.bg) {
    const interactive = runtime.isTTY ?? (Boolean(process.stdin.isTTY) && Boolean(process.stdout.isTTY));
    if (plan.topLevel && plan.board.enabled && plan.board.mount === "board" && plan.board.hcTerminal && interactive && hcAvailable({ env: childEnv })) {
      return executeForegroundAttach(plan, childEnv);
    }
    let link: BoardLinkSpawnResult | null = null;
    const linkPlan = plan.topLevel && plan.board.enabled ? plan.board.link ?? null : null;
    if (linkPlan && plan.board.hostHome && plan.board.running && plan.board.url && hcAvailable({ env: childEnv })) {
      link = spawnBoardLinkTerminal({
        tabId: linkPlan.parent,
        home: plan.home,
        hostHome: plan.board.hostHome,
        boardUrl: plan.board.url,
        bot: plan.bot.name,
        sessionId: randomUUID(),
        env: childEnv,
      });
    }
    const leaseId = link ? null : acquireForegroundBoardLease(plan);
    try {
      const res = spawnSync(plan.cliCommand.cmd, plan.cliCommand.args, {
        cwd: plan.cwd,
        env: plan.launch.envSource ? launchEnvironment(plan.launch.envSource, childEnv) : childEnv,
        stdio: "inherit",
      });
      if (res.error) {
        throw new Error(`Failed to launch "${plan.cliCommand.cmd}": ${res.error.message}`);
      }
      return res.status ?? 0;
    } finally {
      if (link) terminateBoardLinkTerminal(link, { env: childEnv });
      else releaseForegroundBoardLease(plan, leaseId);
    }
  }

  if (plan.hcCommand && plan.watcher && plan.taskEnvelope) {
    // 只在前台登记两个终端。投递锁定本次返回的 ID，避免同名终端重启后误投。
    const launch = spawnSync("hc", plan.hcCommand.args, { env: childEnv, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
    if (launch.error) throw launch.error;
    if (launch.status !== 0) throw new Error(`Failed to launch ${plan.terminalName}. Check hc ls before retrying.`);
    const target = JSON.parse(launch.stdout).address;
    if (typeof target !== "string" || !target) throw new Error(`Missing hc terminal ID for ${plan.terminalName}`);
    acquireManagedBoardLease(plan, target, childEnv);
    const { name, labels, files, notifyOnFailure, blockedTimeout } = plan.watcher;
    const result = spawnSync("hc", [
      "run", "--bg", "--json", "--name", name,
      ...(files.length === 0 ? ["--rm"] : []),
      ...(notifyOnFailure ? ["--no-notify"] : []),
      ...[...labels, `target=${target}`].flatMap(label => ["--label", label]),
      "--", process.execPath, join(ASSETS_DIR, "dispatch-watcher.mjs"), target, plan.taskEnvelope, notifyOnFailure ?? "-",
      `--blocked-timeout=${blockedTimeout}`, `--lock-home=${plan.home}`, ...files,
    ], { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
    if (result.error || result.status !== 0) {
      throw new Error(`Started ${target}, watcher launch failed. Inspect hc get ${target} and hc ls before retrying.`);
    }
    const watcher = JSON.parse(result.stdout).address;
    if (typeof watcher !== "string" || !watcher) {
      throw new Error(`Started ${target}, missing watcher ID. Inspect hc get ${target} and hc ls before retrying.`);
    }
    if (workerDispatch) recordTaskWorkerDispatch(workerDispatch, target);
    const receipt = { target, watcher, delivery: "pending", files };
    console.log(JSON.stringify(jsonReceipt
      ? launchJsonReceipt(plan, target, watcher, { delivery: "pending", files })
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
      acquireManagedBoardLease(plan, target, childEnv);
      if (workerDispatch) recordTaskWorkerDispatch(workerDispatch, target);
      console.log(JSON.stringify(launchJsonReceipt(plan, target, null)));
      return 0;
    }
    runChecked(plan.hcCommand.cmd, plan.hcCommand.args, { env: childEnv });
    acquireManagedBoardLease(plan, plan.terminalName, childEnv);
    if (workerDispatch) {
      const detail = hcGetDetail(plan.terminalName);
      recordTaskWorkerDispatch(workerDispatch, detail?.address ?? null);
    }
  }

  if (plan.taskEnvelope) {
    runChecked("hc", ["wait", plan.terminalName]);
    runChecked("hc", ["send", plan.terminalName, plan.taskEnvelope]);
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
