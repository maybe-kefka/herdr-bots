import { createHash, randomUUID } from "node:crypto";
import { existsSync, statSync } from "node:fs";
import { delimiter, dirname, join, resolve } from "node:path";
import type { LaunchPlan } from "../types.js";
import { buildCliCommand } from "../adapters/index.js";
import { loadConfig, resolveSettings } from "../config/local-config.js";
import { assertSafeAgentCwd, canonicalWorkspacePath, isInsidePath, resolveBotsPaths } from "../workspace/paths.js";
import { looksLikePath, parseBotRef } from "../workspace/peers.js";
import { getBot } from "../workspace/registry.js";
import { resolveMember } from "../workspace/teams.js";
import { formatEffectiveSpawnLabel, isEffectiveSpawnDisabled, serializeEffectiveSpawnPolicy } from "../workspace/spawn-policy.js";
import { resolveRepoContext } from "../workspace/repo-docs.js";
import { resolveLaunch } from "../config/launch.js";
import { resolveBoardSettings } from "../config/board-config.js";
import { validatePassthroughArgs } from "../config/passthrough.js";
import { runtimeCliBinDir } from "./runtime-cli.js";
import { baseUrlFor, boardTaskDir, detectHerdrTabId } from "../board/store/index.js";
import { hcAvailable } from "../board/hc/cli.js";
import { boardPlanState } from "../board/lifecycle/index.js";
import { buildAgentHcRunArgs, hcTerminalName, isTopLevelLaunch, type LaunchPlanOptions } from "./agent-args.js";
import { sessionProfile, serializeSessionProfile } from "../workspace/session-profile.js";
import { isTaskOwnerLaunch } from "./task-dispatch.js";
import { enforceStandaloneSpawn } from "./spawn-guard.js";

export async function buildLaunchPlan(rawBotRef: string, options: LaunchPlanOptions = {}): Promise<LaunchPlan> {
  const callerCwd = options.callerCwd ?? process.cwd();
  const env = options.env ?? process.env;
  if (options.replyTo !== undefined) {
    if (!options.bg) throw new Error("--reply-to requires --bg.");
    if (!options.replyTo || options.replyTo.includes("/") || /\s/.test(options.replyTo)) {
      throw new Error("--reply-to expects a local terminal address or name without '/' or spaces.");
    }
  }
  const isTeam = options.team !== undefined || options.role !== undefined;
  if (isTeam && rawBotRef) throw new Error("Choose either a bot reference or a team role.");
  const teamPaths = isTeam ? resolveBotsPaths(options.homeOpts) : undefined;
  const teamConfig = teamPaths && loadConfig(teamPaths.home);
  const team = teamPaths && teamConfig
    ? resolveMember(teamPaths, teamConfig, options.team, options.role, env)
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
    bot.role = team.role;
  }
  const mode = options.mode ?? team?.mode ?? bot.mode;
  const cwd = options.cwd ? resolve(options.cwd) : callerCwd;
  assertSafeAgentCwd(cwd, [callerPaths.home, botPaths.home]);

  const activeTeam = env.BOTS_CURRENT_TEAM;
  const activeBot = env.BOTS_CURRENT_BOT;
  const targetLabel = team ? `team ${team.team} (role ${team.role})` : `bot ${bot.name}`;
  if (activeTeam && !team) {
    throw new Error(
      `Team ${activeTeam}: roles may only dispatch allowed children with bots run --role <role> or child teams with bots team run <team>; direct bot launches are not allowed.`
    );
  }
  if ((activeBot || activeTeam) && env.BOTS_CURRENT_MODE === "ro" && mode === "rw") {
    throw new Error(`Read-only session cannot spawn read-write ${targetLabel}. Pass --mode ro or choose a read-only target.`);
  }
  if (!activeTeam && activeBot) {
    enforceStandaloneSpawn({
      env,
      callerHome: callerPaths.home,
      targetHome: team ? teamPaths!.home : ref.targetHome,
      targetKey: team ? `team:${team.team}` : bot.name,
      targetLabel,
    });
  }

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
  const taskId = options.taskId?.trim() || undefined;
  if (taskId !== undefined && !/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(taskId)) {
    throw new Error(`Invalid --task-id ${JSON.stringify(taskId)}.`);
  }
  const explicitTaskDir = options.taskDir ?? ((env.BOTS_TASK_DIR ?? "").trim() || undefined);
  const taskDir = taskId !== undefined
    ? resolve(explicitTaskDir ?? boardTaskDir(callerPaths.home, taskId))
    : undefined;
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

  let sessionsDir = bot.sessionsDir;
  if (team) {
    sessionsDir = join(callerPaths.sessionsDir, "teams", team.team, team.runId, team.role);
  } else if (!isInsidePath(cwd, botPaths.home)) {
    const identity = [canonicalWorkspacePath(botPaths.home), canonicalWorkspacePath(cwd), taskId];
    const key = createHash("sha256").update(JSON.stringify(identity)).digest("hex").slice(0, 24);
    sessionsDir = join(callerPaths.sessionsDir, "borrowed", `${key}--${bot.name}`);
  } else if (ref.isExternalPeer) {
    const peer = (ref.peerLabel ?? "peer").replace(/[^a-zA-Z0-9_-]+/g, "_");
    sessionsDir = join(callerPaths.sessionsDir, `${peer}--${bot.name}`);
  }

  const hasTaskEnvelope = Boolean(options.bg && (options.brief || options.task));
  const owner = options.owner ?? env.HC_TERMINAL_ID;
  const ownerLaunch = isTaskOwnerLaunch(env);
  const spawnLabel = team ? (team.spawn.length ? "allowlist" : "false") : formatEffectiveSpawnLabel(settings.spawn);
  const profile = sessionProfile({
    delegated: !topLevel || Boolean(options.replyTo || (hasTaskEnvelope && owner && !ownerLaunch)),
    ownerSession: ownerLaunch ? bot.taskHandler?.session ?? "per-task" : undefined,
    taskId, mode, spawnLabel, canSpawn: !isEffectiveSpawnDisabled(settings.spawn),
    team, boardEnabled: board.enabled, cli: launch.cli,
  });
  const cliCommand = await buildCliCommand(bot, launch, {
    sessionProfile: profile,
    hasTaskEnvelope,
    team,
    settings,
    mode,
    cwd,
    repoContext,
    sessionsDir,
    ephemeral: Boolean(options.ephemeral),
    homeOpts: callerPaths.home,
    boardEnabled: board.enabled,
  });
  if (passthrough.length > 0) cliCommand.args = [...cliCommand.args, ...passthrough];

  // Nested launches inherit this directory already. Keep the selected shim dir first, exactly once.
  const runtimeBinDir = runtimeCliBinDir(callerPaths.home);
  const inheritedPath = (env.PATH ?? process.env.PATH ?? "").split(delimiter).filter(Boolean);
  const shimDirs = new Set([runtimeBinDir, callerPaths.runtimeBinDir]);
  const pathPeer = Boolean(ref.isExternalPeer && ref.peerLabel && looksLikePath(ref.peerLabel));
  const currentSpawnValue = team
    ? JSON.stringify({ team: team.team, role: team.role, spawn: team.spawn })
    : serializeEffectiveSpawnPolicy(settings.spawn);
  const teamEnvVars: Record<string, string> = {};
  if (team) {
    const isChildTeam = Boolean(options.team && env.BOTS_CURRENT_TEAM);
    const isInheritedRole = Boolean(!options.team && env.BOTS_CURRENT_TEAM);
    const targetEntry = `${canonicalWorkspacePath(teamPaths!.home)}::${team.team}`;
    const existingChain = (env.BOTS_TEAM_CHAIN ?? "").split(",").map(entry => entry.trim()).filter(Boolean);
    let chain: string[];
    if (isChildTeam) {
      const base = existingChain.length > 0
        ? existingChain
        : [`${canonicalWorkspacePath(env.HERDR_BOTS_HOME ?? teamPaths!.home)}::${env.BOTS_CURRENT_TEAM}`];
      chain = [...base, targetEntry];
      if (env.BOTS_TEAM_RUN_ID) teamEnvVars.BOTS_PARENT_TEAM_RUN_ID = env.BOTS_TEAM_RUN_ID;
    } else if (isInheritedRole) {
      chain = existingChain.length > 0 ? [...existingChain] : [targetEntry];
      if (!chain.includes(targetEntry)) chain.push(targetEntry);
    } else {
      chain = [targetEntry];
    }
    teamEnvVars.BOTS_TEAM_CHAIN = chain.join(",");
  }
  const childEnvVars: Record<string, string> = {
    ...cliCommand.env,
    PATH: [runtimeBinDir, ...inheritedPath.filter((p) => !shimDirs.has(p))].join(delimiter),
    HERDR_BOTS_HOME: callerPaths.home,
    ...(board.enabled ? { BOTS_BOARD_URL: board.url ?? baseUrlFor(board.host, board.port, board.publicUrl) } : {}),
    ...(taskId ? { BOTS_TASK_ID: taskId, BOTS_TASK_DIR: taskDir! } : {}),
    BOTS_CURRENT_BOT: pathPeer ? `${ref.targetHome}:${bot.name}` : ref.isExternalPeer ? ref.raw : bot.name,
    BOTS_CURRENT_BOT_REF: ref.raw,
    BOTS_SESSION_PROFILE: serializeSessionProfile(profile),
    BOTS_CURRENT_MODE: mode,
    BOTS_CURRENT_SPAWN: currentSpawnValue,
    ...(team ? {
      BOTS_CURRENT_TEAM: team.team,
      BOTS_CURRENT_ROLE: team.role,
      BOTS_TEAM_DIR: team.dir,
      BOTS_TEAM_RUN_ID: team.runId,
      BOTS_TEAM_SPAWN: team.spawn.join(","),
      ...teamEnvVars,
    } : {}),
    BOTS_CURRENT_REPO: repoContext?.repoRoot ?? "",
    BOTS_CURRENT_NO_REPO: options.noRepo ? "1" : "0",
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
      if (taskId) labels.push(`task=${taskId}`);
      if (options.scope) labels.push(`scope=${options.scope}`);
      if (team) labels.push(`team=${team.team}`, `run=${team.runId}`);
      // 直接回报的 Agent 由其负责人交付。投递成功不占用父会话，只上报异常。
      const notifyOnFailure = !files.length && owner === env.HC_TERMINAL_ID ? owner : undefined;
      watcher = { name: `watch-${randomUUID().slice(0, 12)}`, blockedTimeout, files, labels, notifyOnFailure, owner, scope: options.scope };
    }

    if (hasTaskEnvelope) {
      const parts: string[] = [];
      if (options.scope) parts.push(`scope=${options.scope}`);
      if (taskId) parts.push(`task_id=${taskId}`, `task_dir=${taskDir!}`);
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
      const replyTarget = options.replyTo ?? owner;
      if (replyTarget) {
        parts.push(`reply="hc send ${replyTarget}"`);
      }
      taskEnvelope = `[TASK] ${parts.join(" | ")}`;
    }
  }

  const plan: LaunchPlan = {
    sessionProfile: profile,
    sessionRulesPath: cliCommand.context.promptFiles[0].path,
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
    spawnLabel,
    topLevel,
    boardMount: board.enabled && topLevel && board.mount === "board",
    tools: cliCommand.tools,
    skills: cliCommand.context.skillEntries ?? [],
    ...(options.scope ? { scope: options.scope } : {}),
    ...(owner ? { owner } : {}),
    ...(options.replyTo ? { replyTo: options.replyTo } : {}),
    ...(taskId ? { taskId } : {}),
    ...(taskDir ? { taskDir } : {}),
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
