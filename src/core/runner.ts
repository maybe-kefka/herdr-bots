import { randomUUID } from "node:crypto";
import {
  copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync,
} from "node:fs";
import { spawnSync, type SpawnSyncOptions } from "node:child_process";
import { delimiter, dirname, join, resolve } from "node:path";
import type {
  BotMode,
  ComposedPromptPlan,
  DoctorCheck,
  DoctorReport,
  HomeInput,
  LaunchPlan,
  SpawnPolicy,
} from "../types.js";
import { buildCliCommand } from "../adapters/index.js";
import { AdapterRegistry } from "./adapter-registry.js";
import { assertCanWriteTracked } from "./docs-store.js";
import { ASSETS_DIR, resolveBotsPaths } from "./paths.js";
import { loadConfig, migrateConfig, resolveSettings } from "./local-config.js";
import { loadPeers, parseBotRef } from "./peers.js";
import { getBot, listBots, validateBotName } from "./registry.js";
import { listRepoDocs, resolveRepoContext } from "./repo-docs.js";
import { configuredClis, loadModelRouting, resolveRoute } from "./routing.js";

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
  withCoordinator = false,
}: {
  homeDir?: string;
  extendsConfig?: string | null;
  migrate?: boolean;
  ignoreRepos?: boolean;
  withCoordinator?: boolean;
} = {}) {
  const paths = resolveBotsPaths({ homeDir: homeDir ?? process.cwd() });
  const targetHome = paths.home;
  if (migrate && extendsConfig) throw new Error("Choose either --migrate or --extends.");

  mkdirSync(paths.botsDir, { recursive: true });
  mkdirSync(paths.runtimeDir, { recursive: true });

  const requiredIgnoreLines = ["routing.jsonc", "bin/", "runtime/", "bots.local/", "*.local.*"];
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

  const legacySchema = join(ASSETS_DIR, "schemas", "routing.schema.json");
  const hasLegacyRouting = existsSync(paths.routingFile) || existsSync(join(paths.metaDir, "routing.example.jsonc"));
  cpSync(join(ASSETS_DIR, "schemas"), join(paths.runtimeDir, "schemas"), {
    recursive: true,
    filter: (source) => source !== legacySchema || hasLegacyRouting,
  });
  const createdLocalConfig = !existsSync(paths.localConfigFile);
  const backupFile = migrate ? migrateConfig(paths) : null;
  const createdExample = !existsSync(paths.configExampleFile);
  if (createdExample) copyFileSync(paths.packageConfigExample, paths.configExampleFile);

  if (!existsSync(paths.localConfigFile)) {
    const parent = extendsConfig ?? (existsSync(paths.routingFile) ? undefined : "./config.example.jsonc");
    const config = { $schema: "./runtime/schemas/config.schema.json", extends: parent };
    writeFileSync(paths.localConfigFile, JSON.stringify(config, null, 2) + "\n", { flag: "wx", mode: 0o600 });
  }

  let createdCoordinator = false;
  if (withCoordinator) {
    const coordDir = join(paths.botsDir, "coordinator");
    if (!existsSync(coordDir)) {
      initBot("coordinator", {
        homeOpts: targetHome,
        callerCwd: targetHome,
        template: "coordinator",
      });
      createdCoordinator = true;
    }
  }

  return {
    home: targetHome,
    metaDir: paths.metaDir,
    botsDir: paths.botsDir,
    gitignoreFile: paths.gitignoreFile,
    configExampleFile: paths.configExampleFile,
    backupFile,
    localConfigFile: paths.localConfigFile,
    createdLocalConfig,
    createdExample,
    createdCoordinator,
    updatedGitignore,
  };
}

export interface LaunchPlanOptions {
  homeOpts?: HomeInput;
  callerCwd?: string;
  cwd?: string;
  repo?: string | null;
  noRepo?: boolean;
  bg?: boolean;
  name?: string;
  scope?: string;
  brief?: string;
  task?: string;
  owner?: string;
  mode?: BotMode;
  taskType?: string;
  cli?: string;
  provider?: string;
  model?: string;
  thinking?: string;
  fallbackIndex?: number | null;
  ephemeral?: boolean;
}

export async function buildLaunchPlan(rawBotRef: string, options: LaunchPlanOptions = {}): Promise<LaunchPlan> {
  const callerCwd = options.callerCwd ?? process.cwd();
  const ref = parseBotRef(rawBotRef, { homeOpts: options.homeOpts, callerCwd });
  const callerPaths = resolveBotsPaths(ref.callerHome);
  const botPaths = resolveBotsPaths(ref.targetHome);
  const bot = getBot(ref.botName, botPaths.home);
  const mode = options.mode ?? bot.mode;
  const cwd = options.cwd ? resolve(options.cwd) : bot.dir;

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

  const config = loadConfig(callerPaths.home);
  const settings = resolveSettings(config, bot, ref.raw, cwd);
  const route = resolveRoute({
    config,
    botRef: ref.raw,
    botName: bot.name,
    taskType: options.taskType ?? bot.taskType,
    overrides: {
      cli: options.cli,
      provider: options.provider,
      model: options.model,
      thinking: options.thinking,
    },
    fallbackIndex: options.fallbackIndex ?? null,
    homeOpts: callerPaths.home,
    fallbackHomeOpts: ref.isExternalPeer ? botPaths.home : null,
  });

  const sessionsDir = ref.isExternalPeer
    ? join(
        callerPaths.sessionsDir,
        `${(ref.peerLabel ?? "peer").replace(/[^a-zA-Z0-9_-]+/g, "_")}--${bot.name}`
      )
    : bot.sessionsDir;

  const cliCommand = await buildCliCommand(bot, route, {
    settings,
    mode,
    cwd,
    repoContext,
    sessionsDir,
    ephemeral: Boolean(options.ephemeral),
    homeOpts: callerPaths.home,
  });

  // Nested launches inherit this directory already. Keep it first, exactly once.
  const inheritedPath = process.env.PATH ? process.env.PATH.split(delimiter) : [];
  const childEnvVars: Record<string, string> = {
    PATH: [callerPaths.runtimeBinDir, ...inheritedPath.filter((p) => p !== callerPaths.runtimeBinDir)].join(delimiter),
    HERDR_BOTS_HOME: callerPaths.home,
    BOTS_CURRENT_BOT: ref.isExternalPeer ? ref.raw : bot.name,
    ...(repoContext ? { BOTS_CURRENT_REPO: repoContext.repoRoot } : {}),
  };

  const terminalName =
    options.name ?? (options.scope ? `${bot.name}-${options.scope}` : `bot-${bot.name}`);

  let hcCommand: { cmd: string; args: string[] } | null = null;
  let taskEnvelope: string | null = null;

  if (options.bg) {
    const hcArgs = [
      "run",
      "--bg",
      "--name",
      terminalName,
      "--cwd",
      cwd,
      "--label",
      "kind=agent",
      "--label",
      `bot=${bot.name}`,
      "--label",
      `role=${bot.role}`,
      "--label",
      `mode=${mode}`,
      "--label",
      `spawn=${bot.spawn}`,
    ];

    if (options.scope) {
      hcArgs.push("--label", `scope=${options.scope}`);
    }
    const owner = options.owner ?? process.env.HC_TERMINAL_ID;
    if (owner) {
      hcArgs.push("--label", `owner=${owner}`);
    }

    hcArgs.push("--");
    if (process.platform === "win32") {
      // Windows lacks env(1). Pass data as argv to avoid cmd.exe expansion.
      hcArgs.push(process.execPath, "-e", [
        "Object.assign(process.env, JSON.parse(process.argv[1]));",
        "const result = require('node:child_process').spawnSync(process.argv[2], process.argv.slice(3), {stdio:'inherit'});",
        "if (result.error) throw result.error;",
        "process.exitCode = result.status ?? 1;",
      ].join("\n"), "--", JSON.stringify(childEnvVars));
    } else {
      hcArgs.push("env", ...Object.entries(childEnvVars).map(([k, v]) => `${k}=${v}`));
    }
    hcArgs.push(cliCommand.cmd, ...cliCommand.args);
    hcCommand = { cmd: "hc", args: hcArgs };

    if (options.brief || options.task) {
      const parts: string[] = [];
      if (options.scope) parts.push(`scope=${options.scope}`);
      for (const pf of cliCommand.inlinePromptFiles) {
        const key =
          pf.layer === "bot" ? "persona" : pf.layer === "repo" ? "repo_memory" : "bot_memory";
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

  return {
    home: callerPaths.home,
    config: settings,
    botHome: botPaths.home,
    peerLabel: ref.peerLabel,
    isExternalPeer: ref.isExternalPeer,
    bot,
    route,
    mode,
    cwd,
    repoContext,
    childEnvVars,
    bg: Boolean(options.bg),
    terminalName,
    cliCommand,
    hcCommand,
    taskEnvelope,
  };
}

function materializeComposedPrompt(composed: ComposedPromptPlan): void {
  mkdirSync(dirname(composed.outputPath), { recursive: true });
  const sections = composed.sources.map((src) => {
    const body = readFileSync(src.path, "utf8").trim();
    return `<!-- source: ${src.path} -->\n## ${src.label}\n\n${body}`;
  });
  writeFileSync(composed.outputPath, `${sections.join("\n\n---\n\n")}\n`, "utf8");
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

function materializeRuntimeCli(binDir: string): void {
  // Resolve the install symlink and pin Node even when hc uses a different PATH.
  const entry = realpathSync(process.argv[1]);
  const windows = process.platform === "win32";
  const cmdQuote = (s: string) => `"${s.replaceAll("%", "%%")}"`;
  const script = windows
    ? `@${cmdQuote(process.execPath)} ${cmdQuote(entry)} %*\r\n`
    : `#!/bin/sh\nexec ${shellQuote(process.execPath)} ${shellQuote(entry)} "$@"\n`;
  mkdirSync(binDir, { recursive: true });
  const dest = join(binDir, windows ? "bots.cmd" : "bots");
  // Publish atomically so concurrent agents never read a partial script.
  const temp = `${dest}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temp, script, { mode: 0o755, flag: "wx" });
    renameSync(temp, dest);
  } finally {
    rmSync(temp, { force: true });
  }
}

export function executeLaunchPlan(plan: LaunchPlan): number {
  materializeRuntimeCli(resolveBotsPaths(plan.home).runtimeBinDir);
  if (plan.cliCommand.needsSessionDir && plan.cliCommand.sessionsDir) {
    mkdirSync(plan.cliCommand.sessionsDir, { recursive: true });
  }
  if (plan.cliCommand.composedPrompt) {
    materializeComposedPrompt(plan.cliCommand.composedPrompt);
  }

  const childEnv = {
    ...process.env,
    ...plan.childEnvVars,
  };

  if (!plan.bg) {
    const res = spawnSync(plan.cliCommand.cmd, plan.cliCommand.args, {
      cwd: plan.cwd,
      env: childEnv,
      stdio: "inherit",
    });
    if (res.error) {
      throw new Error(`Failed to launch "${plan.cliCommand.cmd}": ${res.error.message}`);
    }
    return res.status ?? 0;
  }

  if (plan.hcCommand) {
    runChecked(plan.hcCommand.cmd, plan.hcCommand.args, { env: childEnv });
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
    taskType?: string;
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
        `Unknown bot template "${options.template}" (looked in ${paths.templatesDir}). Available templates: coordinator`
      );
    }
    mkdirSync(join(botDir, "skills"), { recursive: true });
    cpSync(templateDir, botDir, { recursive: true });
    return { name, dir: botDir, local: Boolean(options.local), template: options.template };
  }

  const taskType = options.taskType ?? "work";
  const mode = options.mode ?? "rw";
  const spawn = options.spawn ?? "forbidden";
  const description = options.description ?? `${name} bot`;

  mkdirSync(join(botDir, "skills"), { recursive: true });

  const configContent = `{
  "$schema": "../../runtime/schemas/bot.schema.json",
  "description": ${JSON.stringify(description)},
  "taskType": ${JSON.stringify(taskType)},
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

  let configured = new Set<string>();
  try {
    const config = loadConfig(homeOpts);
    const routing = loadModelRouting(homeOpts, config);
    configured = configuredClis(routing);
    const legacy = config.legacy === "active" || config.legacyDefaults;
    checks.push({
      name: "config",
      ok: config.layers.length > 0,
      detail: config.layers.length ? routing.chain.join(" -> ") : `missing ${config.file} (run "bots setup")`,
    });
    if (legacy || config.legacy === "ignored") {
      checks.push({
        name: "migration",
        ok: true,
        detail: legacy ? "Legacy configuration in use. Run bots setup --migrate." :
          "Both configurations exist. Automatic routing.jsonc loading is ignored in favor of config.local.jsonc.",
      });
    }
    checks.push({
      name: "routing",
      ok: configured.size > 0,
      detail: `${Object.keys(routing.routes).length} task routes, ${Object.keys(routing.bots).length} bot routes`,
    });
  } catch (err) {
    checks.push({ name: "config", ok: false, detail: err instanceof Error ? err.message : String(err) });
  }

  const registry = new AdapterRegistry(paths.metaDir);
  for (const cli of new Set([...registry.names, ...configured])) {
    const name = `cli:${cli}`;
    try {
      const { adapter, source } = await registry.load(cli);
      const found = adapter.probe ? await adapter.probe(adapter.binary) : commandExists(adapter.binary);
      const required = configured.has(cli);
      checks.push({
        name,
        ok: Boolean(found) || !required,
        detail: `${source} (${adapter.binary}): ${found || (required ? "not found" : "not installed, unused")}`,
      });
    } catch (err) {
      checks.push({ name, ok: false, detail: err instanceof Error ? err.message : String(err) });
    }
  }

  const bots = listBots(homeOpts);
  for (const bot of bots) {
    const missingSkills = bot.skillPaths.filter((p) => !existsSync(p));
    checks.push({
      name: `bot:${bot.name}`,
      ok: missingSkills.length === 0,
      detail:
        missingSkills.length === 0
          ? `${bot.source} (${bot.taskType}, ${bot.mode})`
          : `missing skills: ${missingSkills.join(", ")}`,
    });
  }

  const peers = loadPeers(homeOpts);
  for (const [alias, target] of Object.entries(peers)) {
    const hasMeta = existsSync(join(target, ".herdr-bots"));
    checks.push({
      name: `peer:${alias}`,
      ok: hasMeta,
      detail: hasMeta ? target : `${target} (missing .herdr-bots/)`,
    });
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
