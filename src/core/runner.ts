import { createHash, randomUUID } from "node:crypto";
import {
  chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync,
  writeFileSync,
} from "node:fs";
import { spawnSync, type SpawnSyncOptions } from "node:child_process";
import { basename, delimiter, dirname, join, resolve } from "node:path";
import type {
  BotMode,
  ComposedPromptPlan,
  DoctorCheck,
  DoctorReport,
  HomeInput,
  LaunchOverrides,
  LaunchPlan,
  SpawnPolicy,
} from "../types.js";
import { buildCliCommand, readSessionRules, renderComposedPrompt, SESSION_RULES_PATH } from "../adapters/index.js";
import { AdapterRegistry } from "./adapter-registry.js";
import { assertCanWriteTracked } from "./docs-store.js";
import { ASSETS_DIR, PACKAGE_ROOT, isPersonalWorkspace, resolveBotsPaths } from "./paths.js";
import { canonicalDirectory, projectTrustSupport } from "./project-trust.js";
import { loadConfig, resolveSettings, trustedRoots } from "./local-config.js";
import { loadTeam, resolveMember, teamNames } from "./teams.js";
import { loadPeers, parseBotRef } from "./peers.js";
import { getBot, listBots, migrateBotInstructions, validateBotName } from "./registry.js";
import { listRepoDocs, resolveRepoContext } from "./repo-docs.js";
import { launchEnvironment, parentEnvironment } from "./launch-env.js";
import { configuredCommands, resolveLaunch } from "./launch.js";
import { launcherFiles, WINDOWS_LAUNCHER_HELPER } from "./launchers.js";
import { runtimeCliBinDir } from "./runtime-cli.js";
import { baseUrlFor, BOARD_TERMINAL_NAME, detectHerdrTabId, hcAvailable, hcGetTerminal, hcRun, isRecord } from "./board.js";
import { resolveBoardSettings } from "./board-config.js";
import {
  acquireBoardSessionSync, boardPlanState, ensureBoardRunningSync, releaseBoardSessionSync,
} from "./board-service.js";
import { spawnBoardLinkTerminal, terminateBoardLinkTerminal, type BoardLinkSpawnResult } from "./board-link.js";
import { validatePassthroughArgs } from "./passthrough.js";

export function shellQuote(arg: string): string {
  if (/^[a-zA-Z0-9_./:=+-]+$/.test(arg)) return arg;
  return `'${arg.replace(/'/g, "'\\''")}'`;
}

export function formatCommand(cmd: string, args: string[]): string {
  return [cmd, ...args].map(shellQuote).join(" ");
}

export function setupHome({
  homeDir,
  extendsConfig = null,
  migrate = false,
  ignoreRepos = false,
  withConsole = false,
  withCoordinator = false,
}: {
  homeDir?: string;
  extendsConfig?: string | null;
  migrate?: boolean;
  ignoreRepos?: boolean;
  withConsole?: boolean;
  withCoordinator?: boolean;
} = {}) {
  const paths = resolveBotsPaths({ homeDir: homeDir ?? process.cwd() });
  const targetHome = paths.home;

  mkdirSync(paths.botsDir, { recursive: true });
  mkdirSync(paths.runtimeDir, { recursive: true });

  const requiredIgnoreLines = ["bin/", "runtime/", "bots.local/", "teams.local/", "*.local.*"];
  if (ignoreRepos) {
    requiredIgnoreLines.push("repos/");
  }

  let updatedGitignore = false;
  const existingIgnore = existsSync(paths.gitignoreFile)
    ? readFileSync(paths.gitignoreFile, "utf8")
    : "";
  const existingLines = new Set(existingIgnore.split(/\r?\n/).map((l) => l.trim()));
  const toAppend = requiredIgnoreLines.filter((line) => !existingLines.has(line));
  if (toAppend.length > 0) {
    const sep = existingIgnore.length === 0 || existingIgnore.endsWith("\n") ? "" : "\n";
    writeFileSync(paths.gitignoreFile, `${existingIgnore}${sep}${toAppend.join("\n")}\n`, "utf8");
    updatedGitignore = true;
  }

  cpSync(join(ASSETS_DIR, "schemas"), join(paths.runtimeDir, "schemas"), { recursive: true });
  const createdLocalConfig = !existsSync(paths.localConfigFile);
  if (createdLocalConfig) {
    const binding = extendsConfig
      ? `"extends": ${JSON.stringify(extendsConfig)}`
      : '"defaults": { "launch": { "cli": "pi" } }';
    const config = `{\n  "$schema": "./runtime/schemas/config.schema.json",\n  ${binding}\n}\n`;
    writeFileSync(paths.localConfigFile, config, { flag: "wx", mode: 0o600 });
  }

  function scaffold(name: "console" | "coordinator"): boolean {
    if (existsSync(join(paths.botsDir, name))) return false;
    initBot(name, {
      homeOpts: targetHome,
      callerCwd: isPersonalWorkspace(targetHome) ? paths.metaDir : targetHome,
      template: name,
    });
    return true;
  }

  const createdConsole = withConsole && scaffold("console");
  const createdCoordinator = withCoordinator && scaffold("coordinator");

  return {
    home: targetHome,
    metaDir: paths.metaDir,
    botsDir: paths.botsDir,
    gitignoreFile: paths.gitignoreFile,
    migratedInstructions: migrate ? migrateBotInstructions(paths) : [],
    localConfigFile: paths.localConfigFile,
    createdLocalConfig,
    ...(withConsole ? { createdConsole } : {}),
    createdCoordinator,
    updatedGitignore,
  };
}

// hc 的终端 ID 以 t 和非零数字开头，后续字符使用 hc 的地址字母表。
const HC_ID = /^t[1-9][0-9bcdfghjkmnpqrstvwxyz]*$/;

function hcTerminalName(generated: string, explicit?: string): string {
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
  mode?: BotMode;
  fallbackIndex?: number | null;
  ephemeral?: boolean;
  board?: boolean;
  passthrough?: string[];
  env?: NodeJS.ProcessEnv;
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

type AgentHcFields = Pick<LaunchPlan, "bot" | "mode" | "team" | "cwd" | "childEnvVars" | "launch" | "cliCommand"> & {
  scope?: string;
  owner?: string;
  watcher?: LaunchPlan["watcher"];
};

function buildAgentHcRunArgs(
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
    "--label", `bot=${bot.name}`,
    "--label", `role=${bot.role}`,
    "--label", `mode=${mode}`,
    "--label", `spawn=${bot.spawn}`,
  );
  if (team) args.push("--label", `team=${team.team}`, "--label", `run=${team.runId}`);
  if (fields.scope) args.push("--label", `scope=${fields.scope}`);
  if (fields.owner) args.push("--label", `owner=${fields.owner}`);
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

function insertParentFlags(args: string[], boardId: string): string[] {
  if (args.includes("--parent")) return args;
  const delimiterIndex = args.indexOf("--");
  const next = [...args];
  if (delimiterIndex === -1) next.push("--parent", boardId, "--outlive-parent", "--no-notify");
  else next.splice(delimiterIndex, 0, "--parent", boardId, "--outlive-parent", "--no-notify");
  return next;
}

export async function buildLaunchPlan(rawBotRef: string, options: LaunchPlanOptions = {}): Promise<LaunchPlan> {
  const callerCwd = options.callerCwd ?? process.cwd();
  const isTeam = options.team !== undefined || options.role !== undefined;
  if (isTeam && rawBotRef) throw new Error("Choose either a bot reference or a team role.");
  const teamPaths = isTeam ? resolveBotsPaths(options.homeOpts) : undefined;
  const teamConfig = teamPaths && loadConfig(teamPaths.home);
  const team = teamPaths && teamConfig
    ? resolveMember(teamPaths, teamConfig, options.team, options.role)
    : undefined;
  const ref = parseBotRef(team?.bot ?? rawBotRef, {
    homeOpts: options.homeOpts, callerCwd: teamPaths?.home ?? callerCwd,
  });
  const callerPaths = teamPaths ?? resolveBotsPaths(ref.callerHome);
  const botPaths = resolveBotsPaths(ref.targetHome);
  const bot = getBot(ref.botName, botPaths.home);
  if (options.mode !== undefined && !["ro", "rw"].includes(options.mode)) throw new Error("Expected --mode ro or rw");
  if (team) {
    if (team.mode === "ro" && options.mode === "rw") throw new Error("Cannot widen a read-only role");
    bot.spawn = team.spawn.length ? "allowed" : "forbidden";
    bot.role = team.role;
  }
  const mode = options.mode ?? team?.mode ?? bot.mode;
  const cwd = options.cwd ? resolve(options.cwd) : team ? callerCwd : bot.dir;

  let repoContext = resolveRepoContext({
    cwd,
    repo: options.repo ?? null,
    noRepo: Boolean(options.noRepo),
    homeOpts: callerPaths.home,
  });
  if (repoContext && !repoContext.exists && ref.isExternalPeer) {
    const peerRepoContext = resolveRepoContext({
      cwd,
      repo: options.repo ?? null,
      noRepo: Boolean(options.noRepo),
      homeOpts: botPaths.home,
    });
    if (peerRepoContext?.exists) {
      repoContext = peerRepoContext;
    }
  }

  const config = teamConfig ?? loadConfig(callerPaths.home);
  const settings = resolveSettings(config, bot, ref.raw, cwd, team);
  const env = options.env ?? process.env;
  const topLevel = isTopLevelLaunch(env);
  let boardEnabled: boolean;
  let boardReason: NonNullable<LaunchPlan["board"]["reason"]>;
  if (options.board === false) {
    boardEnabled = false;
    boardReason = "--no-board";
  } else if (options.board === true) {
    boardEnabled = true;
    boardReason = "--board";
  } else if (settings.board === false) {
    boardEnabled = false;
    boardReason = "config";
  } else if (settings.board === true) {
    boardEnabled = true;
    boardReason = "config";
  } else if (hcAvailable({ env })) {
    boardEnabled = true;
    boardReason = "default";
  } else {
    boardEnabled = false;
    boardReason = "hc-unavailable";
  }
  const herdrTab = boardEnabled && topLevel && detectHerdrTabId(env) !== null;
  const boardSettings = resolveBoardSettings({
    config, env, home: callerPaths.home, resolveHost: boardEnabled,
  });
  const board = await boardPlanState({
    home: callerPaths.home,
    enabled: boardEnabled,
    sources: settings.sources.board ?? null,
    settings: boardSettings,
    topLevel,
    bg: Boolean(options.bg),
    reason: boardReason,
    herdrTab,
    env,
  });
  const launch = resolveLaunch(config, {
    role: team,
    botRef: ref.raw,
    overrides: options,
    fallbackIndex: options.fallbackIndex,
  });
  const passthrough = options.passthrough ?? [];
  validatePassthroughArgs(launch.cli, passthrough, { ephemeral: Boolean(options.ephemeral) });

  const sessionsDir = team
    ? join(callerPaths.sessionsDir, "teams", team.team, team.runId, team.role)
    : ref.isExternalPeer
      ? join(callerPaths.sessionsDir, `${(ref.peerLabel ?? "peer").replace(/[^a-zA-Z0-9_-]+/g, "_")}--${bot.name}`)
      : bot.sessionsDir;

  const hasTaskEnvelope = Boolean(options.bg && (options.brief || options.task));
  const cliCommand = await buildCliCommand(bot, launch, {
    hasTaskEnvelope,
    team,
    settings,
    mode,
    cwd,
    repoContext,
    sessionsDir,
    ephemeral: Boolean(options.ephemeral),
    homeOpts: callerPaths.home,
  });
  if (passthrough.length > 0) cliCommand.args = [...cliCommand.args, ...passthrough];

  // Nested launches inherit this directory already. Keep the selected shim dir first, exactly once.
  const runtimeBinDir = runtimeCliBinDir(callerPaths.home);
  const inheritedPath = (env.PATH ?? process.env.PATH ?? "").split(delimiter).filter(Boolean);
  const shimDirs = new Set([runtimeBinDir, callerPaths.runtimeBinDir]);
  const childEnvVars: Record<string, string> = {
    ...cliCommand.env,
    PATH: [runtimeBinDir, ...inheritedPath.filter((p) => !shimDirs.has(p))].join(delimiter),
    HERDR_BOTS_HOME: callerPaths.home,
    ...(board.enabled ? { BOTS_BOARD_URL: board.url ?? baseUrlFor(board.host, board.port, board.publicUrl) } : {}),
    BOTS_CURRENT_BOT: ref.isExternalPeer && team && ref.peerLabel?.startsWith(".")
      ? `${ref.targetHome}:${bot.name}` : ref.isExternalPeer ? ref.raw : bot.name,
    ...(team ? {
      BOTS_CURRENT_TEAM: team.team,
      BOTS_CURRENT_ROLE: team.role,
      BOTS_TEAM_DIR: team.dir,
      BOTS_TEAM_RUN_ID: team.runId,
      BOTS_TEAM_SPAWN: team.spawn.join(","),
    } : {}),
    ...(repoContext ? { BOTS_CURRENT_REPO: repoContext.repoRoot } : {}),
  };

  const generatedName = team ? `${team.role}-${team.runId.slice(0, 8)}`
    : options.scope ? `${bot.name}-${options.scope}` : `bot-${bot.name}`;
  const terminalName = hcTerminalName(generatedName, options.name);

  let taskEnvelope: string | null = null;
  let watcher: LaunchPlan["watcher"];
  const blockedTimeout = options.blockedTimeout ?? 300;
  if (options.blockedTimeout !== undefined && !options.asyncDelivery) throw new Error("--blocked-timeout requires --async.");
  if (!Number.isInteger(blockedTimeout) || blockedTimeout < 1 || blockedTimeout > 86400) {
    throw new Error("--blocked-timeout must be an integer from 1 to 86400 seconds.");
  }
  if (options.watch?.length && !options.asyncDelivery) throw new Error("--watch requires --async.");
  if (options.asyncDelivery && (!options.bg || !(options.brief || options.task))) {
    throw new Error("--async requires --bg and --brief or --task.");
  }

  const owner = options.owner ?? env.HC_TERMINAL_ID;
  if (options.bg) {
    if (options.asyncDelivery) {
      const files = [...new Set((options.watch ?? []).map(file => resolve(callerCwd, file)))];
      for (const file of files) {
        if (existsSync(file)) throw new Error(`Watch file already exists: ${file}. Use a fresh handoff path.`);
        if (!statSync(dirname(file), { throwIfNoEntry: false })?.isDirectory()) {
          throw new Error(`Missing watch directory: ${dirname(file)}`);
        }
      }
      const labels = ["kind=watcher"];
      if (owner) labels.push(`owner=${owner}`);
      if (options.scope) labels.push(`scope=${options.scope}`);
      if (team) labels.push(`team=${team.team}`, `run=${team.runId}`);
      // 直接回报的 Agent 由其负责人交付。投递成功不占用父会话，只上报异常。
      const notifyOnFailure = !files.length && owner === env.HC_TERMINAL_ID ? owner : undefined;
      watcher = { name: `watch-${randomUUID().slice(0, 12)}`, blockedTimeout, files, labels, notifyOnFailure, owner, scope: options.scope };
    }

    if (hasTaskEnvelope) {
      const parts: string[] = [];
      if (options.scope) parts.push(`scope=${options.scope}`);
      if (cliCommand.inlineSessionRules) {
        parts.push(`Session rules: ${cliCommand.inlineSessionRules.replace(/\s+/g, " ")}`);
      }
      for (const pf of cliCommand.inlinePromptFiles) {
        const key =
          pf.layer === "bot" ? "persona" : pf.layer === "repo" ? "repo_memory" : pf.layer === "bot-memory" ? "bot_memory" : pf.layer;
        parts.push(`${key}=${pf.path}`);
      }
      parts.push(options.task || `Run ${bot.name} task`);
      if (options.brief) {
        parts.push(`ref=${resolve(options.brief)}`);
      }
      if (owner) {
        parts.push(`reply="hc send ${owner}"`);
      }
      taskEnvelope = `[TASK] ${parts.join(" | ")}`;
    }
  }

  const plan: LaunchPlan = {
    home: callerPaths.home,
    team,
    config: settings,
    botHome: botPaths.home,
    peerLabel: ref.peerLabel,
    isExternalPeer: ref.isExternalPeer,
    bot,
    launch,
    mode,
    cwd,
    repoContext,
    childEnvVars,
    bg: Boolean(options.bg),
    terminalName,
    cliCommand,
    hcCommand: null,
    taskEnvelope,
    watcher,
    board,
    topLevel,
    boardMount: board.enabled && topLevel && board.mount === "board",
    ...(options.scope ? { scope: options.scope } : {}),
    ...(owner ? { owner } : {}),
  };
  if (options.bg) {
    const existingBoardId = board.enabled && topLevel && board.mount === "board" ? (board.hcTerminal ?? null) : null;
    const tabParentId = board.enabled && topLevel && board.mount === "agent" ? (board.parent ?? null) : null;
    plan.hcCommand = {
      cmd: "hc",
      args: buildAgentHcRunArgs(plan, {
        name: terminalName,
        json: Boolean(options.asyncDelivery),
        parentId: existingBoardId ?? tabParentId,
      }),
    };
  }

  return plan;
}

export function materializeComposedPrompt(composed: ComposedPromptPlan): void {
  const bundleDir = dirname(composed.outputPath);
  mkdirSync(bundleDir, { recursive: true });
  writeFileSync(composed.outputPath, renderComposedPrompt(composed), "utf8");
  if (basename(composed.outputPath) === "AGENTS.md") {
    rmSync(join(bundleDir, "resources"), { recursive: true, force: true });
  }
  for (const copy of composed.resourceCopies ?? []) {
    mkdirSync(dirname(copy.destination), { recursive: true });
    const temp = `${copy.destination}.${randomUUID()}.tmp`;
    try {
      copyFileSync(copy.source, temp);
      if (process.platform !== "win32") {
        chmodSync(temp, (statSync(copy.source).mode & 0o777) | 0o600);
      }
      rmSync(copy.destination, { force: true });
      renameSync(temp, copy.destination);
    } finally {
      rmSync(temp, { force: true });
    }
  }
}

function runChecked(cmd: string, args: string[], opts: SpawnSyncOptions = {}): void {
  const res = spawnSync(cmd, args, { stdio: "inherit", ...opts });
  if (res.error) {
    throw new Error(`Failed to execute "${cmd}": ${res.error.message}`);
  }
  if (typeof res.status === "number" && res.status !== 0) {
    throw new Error(`Command exited with code ${res.status}: ${formatCommand(cmd, args)}`);
  }
}

export function materializeRuntimeCli(
  binDir: string,
  options: { platform?: NodeJS.Platform; nodePath?: string; entryPath?: string } = {},
): string[] {
  // Resolve the install symlink and pin Node even when hc uses a different PATH.
  const platform = options.platform ?? process.platform;
  const nodePath = options.nodePath ?? process.execPath;
  const entry = options.entryPath ?? realpathSync(process.argv[1]);
  const generated = launcherFiles(platform, nodePath, entry);
  // Publish the marker-tolerant helper before the launchers it serves so a refresh never pairs new launchers with an old exact-marker helper.
  const files = platform === "win32"
    ? [...generated].sort((a, b) => Number(b.name === WINDOWS_LAUNCHER_HELPER) - Number(a.name === WINDOWS_LAUNCHER_HELPER))
    : generated;
  mkdirSync(binDir, { recursive: true });
  const written: string[] = [];
  for (const file of files) {
    const dest = join(binDir, file.name);
    // Publish each generated file atomically; the helper-first order keeps concurrent refreshes usable.
    const temp = `${dest}.${randomUUID()}.tmp`;
    try {
      writeFileSync(temp, file.content, { mode: 0o755, flag: "wx" });
      renameSync(temp, dest);
    } finally {
      rmSync(temp, { force: true });
    }
    written.push(dest);
  }
  return written;
}

// 仅投影调度与核验所需字段，完整预览还包含环境、提示词和本地配置。
export function launchSummary(plan: LaunchPlan) {
  const { cli, provider, model, thinking } = plan.launch;
  return {
    bot: plan.team?.bot ?? plan.childEnvVars.BOTS_CURRENT_BOT,
    role: plan.bot.role,
    mode: plan.mode,
    cwd: plan.cwd,
    trust: plan.cliCommand.trust.effective,
    launch: { cli, provider, model, thinking },
    board: plan.board,
  };
}

function refreshHcBackgroundEnv(args: string[], childEnvVars: Record<string, string>): string[] {
  const next = [...args];
  const delimiterIndex = next.indexOf("--");
  if (delimiterIndex === -1) return next;
  if (next[delimiterIndex + 1] === "env") {
    const start = delimiterIndex + 2;
    let end = start;
    while (end < next.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(next[end])) end++;
    const entries = Object.entries(childEnvVars).map(([key, value]) => `${key}=${value}`);
    next.splice(start, end - start, ...entries);
  } else if (process.platform === "win32") {
    const payloadMarker = next.indexOf("--", delimiterIndex + 1);
    if (payloadMarker !== -1 && payloadMarker + 1 < next.length) {
      next[payloadMarker + 1] = JSON.stringify(childEnvVars);
    }
  }
  return next;
}

export interface LaunchRuntime {
  isTTY?: boolean;
  env?: NodeJS.ProcessEnv;
}

function parseHcRunAddress(stdout: string): string | null {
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

function terminalExitCode(detail: Record<string, unknown> | null): number | null {
  if (!detail) return null;
  const raw = detail.exit_code ?? detail.exitCode;
  return typeof raw === "number" ? raw : null;
}

function readHcTerminalText(id: string, env: NodeJS.ProcessEnv): string {
  const res = hcRun(["read", id, "--lines", "200"], { env, timeout: 8000 });
  const raw = res.stdout ?? "";
  if (res.error || res.status !== 0) return `${raw}${res.stderr ?? ""}`.trim();
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (typeof parsed.text === "string") return parsed.text;
  } catch { /* plain output */ }
  return raw;
}

function writeTerminalReadOutput(id: string, childEnv: NodeJS.ProcessEnv): void {
  const output = readHcTerminalText(id, childEnv);
  if (output) process.stdout.write(output.endsWith("\n") ? output : `${output}\n`);
}

function acquireForegroundBoardLease(plan: LaunchPlan): string | null {
  if (!plan.board.enabled || !plan.board.hostHome) return null;
  const sessionId = randomUUID();
  acquireBoardSessionSync(plan.board.hostHome, {
    sessionId,
    pid: process.pid,
    home: plan.home,
    bot: plan.bot.name,
  });
  return sessionId;
}

function releaseForegroundBoardLease(plan: LaunchPlan, sessionId: string | null): void {
  if (!sessionId || !plan.board.hostHome) return;
  releaseBoardSessionSync(plan.board.hostHome, sessionId);
}

function acquireManagedBoardLease(
  plan: LaunchPlan,
  terminalRef: string,
  env: NodeJS.ProcessEnv,
  detail?: Record<string, unknown> | null,
): void {
  if (!plan.board.enabled || !plan.board.hostHome) return;
  const raw = detail === undefined ? hcGetTerminal(terminalRef, { env, timeout: 4000 }) : detail;
  const hcTerminal = typeof raw?.address === "string" && raw.address ? raw.address : terminalRef;
  const pid = typeof raw?.pid === "number" && Number.isInteger(raw.pid) && raw.pid > 0 ? raw.pid : undefined;
  acquireBoardSessionSync(plan.board.hostHome, {
    sessionId: randomUUID(),
    ...(pid !== undefined ? { pid } : {}),
    hcTerminal,
    home: plan.home,
    bot: plan.bot.name,
  });
}

function executeForegroundAttach(plan: LaunchPlan, childEnv: NodeJS.ProcessEnv): number {
  const boardId = plan.board.hcTerminal;
  if (!boardId) throw new Error("Board terminal ID is unavailable for foreground attach.");
  const args = buildAgentHcRunArgs(plan, { name: plan.terminalName, json: true, parentId: boardId });
  const launch = spawnSync("hc", args, { env: childEnv, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
  if (launch.error) throw launch.error;
  if (launch.status !== 0) {
    throw new Error(`Failed to launch ${plan.terminalName}. Check hc ls before retrying.`);
  }
  const id = parseHcRunAddress(launch.stdout ?? "");
  if (!id) throw new Error(`Missing hc terminal ID for ${plan.terminalName}`);

  const before = hcGetTerminal(id, { env: childEnv, timeout: 4000 });
  acquireManagedBoardLease(plan, id, childEnv, before);
  if (!before || before.state !== "live") {
    writeTerminalReadOutput(id, childEnv);
    return terminalExitCode(before) ?? 1;
  }

  const attached = spawnSync("hc", ["attach", "--history", "200", id], { env: childEnv, stdio: "inherit" });
  if (attached.error) throw attached.error;
  const attachStatus = typeof attached.status === "number" ? attached.status : 1;

  const after = hcGetTerminal(id, { env: childEnv, timeout: 4000 });
  if (after && after.state === "live") {
    if (attachStatus !== 0) return attachStatus;
    process.stdout.write(`Detached from ${plan.bot.name} (${id}). Reattach with: hc attach ${id}\n`);
    return 0;
  }
  // 终端在预检后、attach 期间退出（或 attach 后发现已退出）：输出真实记录并返回真实退出码。
  writeTerminalReadOutput(id, childEnv);
  const exitCode = terminalExitCode(after);
  if (exitCode !== null) return exitCode;
  if (attachStatus !== 0) return attachStatus;
  return after ? 0 : 1;
}

export function executeLaunchPlan(plan: LaunchPlan, jsonReceipt = false, runtime: LaunchRuntime = {}): number {
  const runtimeEnv = runtime.env ?? process.env;
  if (jsonReceipt && !plan.watcher) throw new Error("A JSON launch receipt requires --bg --async with --task or --brief.");
  if (process.env.BOTS_CURRENT_TEAM && (!plan.team || plan.team.runId !== process.env.BOTS_TEAM_RUN_ID)) {
    throw new Error("Team sessions may only dispatch allowed members with bots run --role <role>.");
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
  if (plan.cliCommand.needsSessionDir && plan.cliCommand.sessionsDir) {
    mkdirSync(plan.cliCommand.sessionsDir, { recursive: true });
  }
  if (plan.cliCommand.composedPrompt) {
    materializeComposedPrompt(plan.cliCommand.composedPrompt);
  }

  const childEnv = {
    ...parentEnvironment(),
    ...plan.childEnvVars,
  };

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
      ...(notifyOnFailure ? ["--no-notify"] : []),
      ...[...labels, `target=${target}`].flatMap(label => ["--label", label]),
      "--", process.execPath, join(ASSETS_DIR, "dispatch-watcher.mjs"), target, plan.taskEnvelope, notifyOnFailure ?? "-",
      `--blocked-timeout=${blockedTimeout}`, ...files,
    ], { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
    if (result.error || result.status !== 0) {
      throw new Error(`Started ${target}, watcher launch failed. Inspect hc get ${target} and hc ls before retrying.`);
    }
    const watcher = JSON.parse(result.stdout).address;
    if (typeof watcher !== "string" || !watcher) {
      throw new Error(`Started ${target}, missing watcher ID. Inspect hc get ${target} and hc ls before retrying.`);
    }
    const receipt = { target, watcher, delivery: "pending", files };
    console.log(JSON.stringify(jsonReceipt ? {
      ...receipt,
      ...launchSummary(plan),
      team: plan.team?.team ?? null,
      runId: plan.team?.runId ?? null,
      scope: plan.watcher.scope || null,
      owner: plan.watcher.owner || null,
      queuedAt: new Date().toISOString(),
    } : receipt));
    return 0;
  }
  if (plan.hcCommand) {
    runChecked(plan.hcCommand.cmd, plan.hcCommand.args, { env: childEnv });
    acquireManagedBoardLease(plan, plan.terminalName, childEnv);
  }

  if (plan.taskEnvelope) {
    runChecked("hc", ["wait", plan.terminalName]);
    runChecked("hc", ["send", plan.terminalName, plan.taskEnvelope]);
  }
  return 0;
}

export function initBot(
  name: string,
  options: {
    homeOpts?: HomeInput;
    local?: boolean;
    template?: string;
    mode?: BotMode;
    spawn?: SpawnPolicy;
    description?: string;
    callerCwd?: string;
  } = {}
) {
  validateBotName(name);
  const paths = resolveBotsPaths(options.homeOpts);

  if (!options.local) {
    const callerCwd = options.callerCwd ?? process.cwd();
    assertCanWriteTracked(callerCwd, paths.home, `creating shared bot "${name}"`);
  }

  const baseDir = options.local ? paths.localBotsDir : paths.botsDir;
  const botDir = join(baseDir, name);

  if (existsSync(botDir)) {
    throw new Error(`Bot directory already exists: ${botDir}`);
  }

  if (options.template) {
    const templateDir = join(paths.templatesDir, options.template);
    if (!existsSync(templateDir)) {
      throw new Error(
        `Unknown bot template "${options.template}" (looked in ${paths.templatesDir}). Available templates: console, coordinator`
      );
    }
    mkdirSync(join(botDir, "skills"), { recursive: true });
    cpSync(templateDir, botDir, { recursive: true });
    return { name, dir: botDir, local: Boolean(options.local), template: options.template };
  }

  const mode = options.mode ?? "rw";
  const spawn = options.spawn ?? "forbidden";
  const description = options.description ?? `${name} bot`;

  mkdirSync(join(botDir, "skills"), { recursive: true });

  const configContent = `{
  "$schema": "../../runtime/schemas/bot.schema.json",
  "description": ${JSON.stringify(description)},
  "mode": ${JSON.stringify(mode)},
  "spawn": ${JSON.stringify(spawn)},
  "inheritCwdContext": true,
  // Extra shared skill paths (relative to this bot directory or absolute)
  "skills": []
}
`;

  const agentsContent = `# ${name}

${description}.

## Boundaries

- Operate within the assigned working directory and mode (\`${mode}\`).
- When durable repository or role lessons emerge, record them with \`bots\` (run \`bots --skill\` for syntax).
`;

  writeFileSync(join(botDir, "bot.jsonc"), configContent, "utf8");
  writeFileSync(join(botDir, "AGENTS.md"), agentsContent, "utf8");

  return { name, dir: botDir, local: Boolean(options.local), template: null };
}

function commandExists(cmd: string): string | null {
  const res = spawnSync(process.platform === "win32" ? "where.exe" : "which", [cmd], { encoding: "utf8" });
  return res.status === 0 ? res.stdout.trim() : null;
}

export async function runDoctor(homeOpts?: HomeInput): Promise<DoctorReport> {
  const paths = resolveBotsPaths(homeOpts);
  const checks: DoctorCheck[] = [];

  checks.push({
    name: "home",
    ok: existsSync(paths.metaDir),
    detail: `${paths.home} (resolved by: ${paths.resolvedBy})`,
  });

  checks.push({
    name: "gitignore",
    ok: existsSync(paths.gitignoreFile),
    detail: existsSync(paths.gitignoreFile)
      ? paths.gitignoreFile
      : `missing ${paths.gitignoreFile} (run "bots setup")`,
  });

  try {
    readSessionRules();
    checks.push({ name: "session-rules", ok: true, detail: SESSION_RULES_PATH });
  } catch (error) {
    checks.push({ name: "session-rules", ok: false, detail: String(error) });
  }

  const hcPath = commandExists("hc");
  checks.push({
    name: "hc",
    ok: Boolean(hcPath),
    detail: hcPath ?? "not found in PATH",
  });

  checks.push({
    name: "bots-cli-skill",
    ok: existsSync(join(paths.botsCliSkillDir, "SKILL.md")),
    detail: paths.botsCliSkillDir,
  });

  let configured = new Map<string, Set<string | undefined>>();
  try {
    const config = loadConfig(homeOpts);
    configured = configuredCommands(config);
    for (const root of trustedRoots(config).paths) {
      const canonical = canonicalDirectory(root);
      checks.push({ name: "trustedRoot", ok: !!canonical, detail: canonical ?? `Not an accessible directory: ${root}` });
    }
    checks.push({
      name: "config",
      ok: config.layers.length > 0,
      detail: config.layers.length ? config.layers.map(layer => layer.file).join(" -> ") : `missing ${config.file} (run "bots setup")`,
    });
    checks.push({
      name: "launch",
      ok: configured.size > 0,
      detail: `default: ${config.launches.get("defaults")?.cli ?? "none"}, ${config.launches.size} launch settings`,
    });
    try {
      const board = resolveBoardSettings({ config, env: process.env });
      checks.push({
        name: "board",
        ok: true,
        detail: `${board.host}:${board.port}${board.publicUrl ? ` (${board.publicUrl})` : ""}`,
      });
    } catch (err) {
      checks.push({
        name: "board",
        ok: false,
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  } catch (err) {
    checks.push({ name: "config", ok: false, detail: err instanceof Error ? err.message : String(err) });
  }

  const registry = new AdapterRegistry(paths.metaDir);
  for (const cli of new Set([...registry.names, ...configured.keys()])) {
    const name = `cli:${cli}`;
    try {
      const { adapter, source } = await registry.load(cli);
      const required = configured.has(cli);
      if (required) {
        checks.push({
          name: `trust:${cli}`, ok: true,
          detail: {
            full: "Per-launch project trust (always, never)",
            grant: "Per-launch project trust (always only). Cannot enforce trust=never.",
            native: "Native trust only. Automatic trust may prompt, trust=never is unsupported.",
          }[projectTrustSupport(adapter)],
        });
      }
      for (const override of configured.get(cli) ?? [undefined]) {
        const binary = override ?? adapter.binary;
        const found = adapter.probe ? await adapter.probe(binary) : commandExists(binary);
        checks.push({
          name,
          ok: Boolean(found) || !required,
          detail: `${source} (${binary}): ${found || (required ? "not found" : "not installed, unused")}`,
        });
      }
    } catch (err) {
      checks.push({ name, ok: false, detail: err instanceof Error ? err.message : String(err) });
    }
  }

  const bots = listBots(homeOpts);
  for (const bot of bots) {
    const legacy = join(bot.dir, "memory.local.md");
    if (existsSync(legacy)) {
      checks.push({ name: `instructions:${bot.name}`, ok: true, detail: bot.memoryFile === legacy
        ? "Using memory.local.md. Run bots setup --migrate to rename it."
        : "AGENTS.local.md takes precedence. Check memory.local.md for any remaining notes." });
    }
    const missingSkills = bot.skillPaths.filter((p) => !existsSync(p));
    checks.push({
      name: `bot:${bot.name}`,
      ok: missingSkills.length === 0,
      detail:
        missingSkills.length === 0
          ? `${bot.source} (${bot.mode})`
          : `missing skills: ${missingSkills.join(", ")}`,
    });
  }

  for (const name of teamNames(paths)) {
    try {
      const team = loadTeam(paths, name);
      checks.push({ name: `team:${name}`, ok: true, detail: `${team.source}, leader=${team.leader}, ${Object.keys(team.roles).length} roles` });
    } catch (err) {
      checks.push({ name: `team:${name}`, ok: false, detail: err instanceof Error ? err.message : String(err) });
    }
  }

  try {
    const peers = loadPeers(homeOpts);
    for (const [alias, target] of Object.entries(peers)) {
      const hasMeta = existsSync(join(target, ".herdr-bots"));
      checks.push({
        name: `peer:${alias}`,
        ok: hasMeta,
        detail: hasMeta ? target : `${target} (missing .herdr-bots/)`,
      });
    }
  } catch (err) {
    checks.push({ name: "peers", ok: false, detail: err instanceof Error ? err.message : String(err) });
  }

  const repoDocs = listRepoDocs(homeOpts);
  checks.push({
    name: "repos",
    ok: true,
    detail: `${repoDocs.length} repo memory entries`,
  });

  return {
    ok: checks.every((c) => c.ok),
    packageRoot: paths.packageRoot,
    home: paths.home,
    homeResolvedBy: paths.resolvedBy,
    checks,
  };
}
