import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import type { BotDefinition, BotMode, BotsPaths, HomeInput, ParsedBotRef, RepoContext, TeamMember } from "../types.js";
import type { EffectiveSettings, LoadedConfig } from "../config/types.js";
import { loadConfig, resolveSettings } from "../config/local-config.js";
import { resolveBotsPaths } from "../workspace/paths.js";
import { parseBotRef } from "../workspace/peers.js";
import { getBot } from "../workspace/registry.js";
import { buildTeamMember, loadTeam } from "../workspace/teams.js";
import { resolveRepoContext } from "../workspace/repo-docs.js";
import { buildSubjectStack, type SubjectStack } from "../workspace/subjects.js";

export interface CapabilityIdentityOptions {
  bot?: string;
  team?: string;
  role?: string;
  mode?: BotMode;
  cwd?: string;
  repo?: string | null;
  noRepo?: boolean;
  homeOpts?: HomeInput;
  env?: NodeJS.ProcessEnv;
}

export interface CapabilityIdentity {
  paths: BotsPaths;
  config: LoadedConfig;
  settings: EffectiveSettings;
  bot: BotDefinition;
  ref: ParsedBotRef;
  team?: TeamMember;
  mode: BotMode;
  cwd: string;
  repoContext: RepoContext | null;
  stack: SubjectStack;
  inSession: boolean;
  env: NodeJS.ProcessEnv;
}

const RUN_ID = /^[a-f0-9-]{36}$/;

export function resolveCapabilityIdentity(options: CapabilityIdentityOptions = {}): CapabilityIdentity {
  const env = options.env ?? process.env;
  const paths = resolveBotsPaths(options.homeOpts);
  const config = loadConfig(paths.home);
  const callerCwd = process.cwd();
  const explicit = Boolean(options.bot || options.team || options.role);
  if (options.bot && (options.team || options.role)) {
    throw new Error("Choose either --bot or --team/--role.");
  }
  if (options.mode !== undefined && options.mode !== "ro" && options.mode !== "rw") {
    throw new Error("Expected --mode ro or rw.");
  }

  let team: TeamMember | undefined;
  let bot!: BotDefinition;
  let ref!: ParsedBotRef;
  let settingsRef: string | undefined;
  let inSession = false;

  function resolveTeam(teamName: string, roleName: string | undefined, runIdHint: string | undefined): void {
    const loaded = loadTeam(paths, teamName, config);
    const role = roleName ?? loaded.leader;
    if (!loaded.roles[role]) throw new Error(`Unknown role ${teamName}.${role}`);
    let runId = runIdHint;
    if (runId !== undefined && !RUN_ID.test(runId)) throw new Error("Invalid team run ID");
    if (runId === undefined) runId = randomUUID();
    team = buildTeamMember(loaded, role, runId);
    ref = parseBotRef(team.bot, { homeOpts: paths.home, callerCwd: paths.home });
    bot = getBot(ref.botName, ref.targetHome);
  }

  if (options.team || options.role) {
    const teamName = options.team ?? env.BOTS_CURRENT_TEAM;
    if (!teamName) throw new Error("Pass --team <team> with --role <role>.");
    resolveTeam(teamName, options.role ?? (options.team ? undefined : env.BOTS_CURRENT_ROLE), undefined);
  } else if (options.bot) {
    ref = parseBotRef(options.bot, { homeOpts: paths.home, callerCwd });
    bot = getBot(ref.botName, ref.targetHome);
  } else if (env.BOTS_CURRENT_TEAM) {
    inSession = true;
    resolveTeam(env.BOTS_CURRENT_TEAM, env.BOTS_CURRENT_ROLE, env.BOTS_TEAM_RUN_ID);
  } else if (env.BOTS_CURRENT_BOT) {
    inSession = true;
    ref = parseBotRef(env.BOTS_CURRENT_BOT, { homeOpts: paths.home, callerCwd });
    bot = getBot(ref.botName, ref.targetHome);
    settingsRef = env.BOTS_CURRENT_BOT_REF?.trim() || ref.raw;
  } else {
    throw new Error("No active bot or team session. Pass --bot <ref> or --team <team> --role <role>.");
  }

  if (!explicit && team !== undefined) inSession = true;
  const envMode = env.BOTS_CURRENT_MODE;
  // A launched read-only session is a process-wide ceiling even when identity flags are passed.
  const sessionMode = envMode === "ro" || envMode === "rw" ? envMode : undefined;
  let mode: BotMode;
  if (sessionMode === "ro") {
    if (options.mode === "rw") throw new Error("Cannot widen a read-only session.");
    mode = "ro";
  } else if (options.mode !== undefined) {
    if (team?.mode === "ro" && options.mode === "rw") throw new Error("Cannot widen a read-only role.");
    mode = options.mode;
  } else {
    mode = inSession && sessionMode ? (team?.mode === "ro" ? "ro" : sessionMode) : team?.mode ?? bot.mode;
  }

  let cwd: string;
  if (options.cwd !== undefined) cwd = resolve(options.cwd);
  else if (inSession || team) cwd = callerCwd;
  else cwd = bot.dir;

  let repoContext: RepoContext | null = null;
  const envNoRepo = env.BOTS_CURRENT_NO_REPO === "1" || env.BOTS_CURRENT_NO_REPO === "true";
  const noRepo = options.noRepo || (options.repo === undefined && envNoRepo);
  if (!noRepo) {
    const repoArg = options.repo !== undefined
      ? options.repo
      : inSession && env.BOTS_CURRENT_REPO
        ? env.BOTS_CURRENT_REPO
        : null;
    repoContext = resolveRepoContext({ cwd, repo: repoArg, homeOpts: paths.home });
    if (repoContext && !repoContext.exists && ref.isExternalPeer) {
      const peerContext = resolveRepoContext({
        cwd,
        repo: repoArg,
        homeOpts: resolveBotsPaths(ref.targetHome).home,
      });
      if (peerContext?.exists) repoContext = peerContext;
    }
  }

  const settings = resolveSettings(
    config,
    bot,
    settingsRef ?? ref.raw,
    cwd,
    team ? { team: team.team, role: team.role } : undefined,
  );

  const stack = buildSubjectStack({ bot, cwd, repoContext, settings, team });
  return {
    paths,
    config,
    settings,
    bot,
    ref,
    ...(team ? { team } : {}),
    mode,
    cwd,
    repoContext,
    stack,
    inSession,
    env,
  };
}
