import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import type {
  BotDefinition,
  BotMode,
  BuiltCliCommand,
  ComposedContext,
  ComposedPromptPlan,
  HomeInput,
  PromptFileEntry,
  RepoContext,
  ResolvedLaunch,
} from "../types.js";
import { loadConfig, resolveSettings, type LocalSettings, type SkillSelection } from "../core/local-config.js";
import { ASSETS_DIR, resolveBotsPaths } from "../core/paths.js";
import { isInsideBotsHome } from "../core/repo-docs.js";
import { resolveProjectTrust } from "../core/project-trust.js";
import { AdapterRegistry } from "../core/adapter-registry.js";

export const SESSION_RULES_PATH = join(ASSETS_DIR, "session-rules.md");

export function readSessionRules(): string {
  const rules = readFileSync(SESSION_RULES_PATH, "utf8").trim();
  if (!rules) throw new Error(`Empty session rules: ${SESSION_RULES_PATH}`);
  return rules;
}

export interface AdapterBuildOptions {
  hasTaskEnvelope?: boolean;
  team?: import("../core/teams.js").TeamMember;
  settings?: LocalSettings & { trustedRoots?: string[] };
  mode?: BotMode;
  cwd?: string;
  repoContext?: RepoContext | null;
  sessionsDir?: string;
  ephemeral?: boolean;
  homeOpts?: HomeInput;
}

function isDir(targetPath: string | null | undefined): targetPath is string {
  return Boolean(targetPath && existsSync(targetPath) && statSync(targetPath).isDirectory());
}

function addUnique(list: string[], item: string | null | undefined): void {
  if (item && !list.includes(item)) {
    list.push(item);
  }
}

function hasSkillFile(directory: string): boolean {
  return statSync(join(directory, "SKILL.md"), { throwIfNoEntry: false })?.isFile() ?? false;
}

function addSkills(
  paths: string[],
  missing: string[],
  roots: string[],
  selection: SkillSelection = true
): void {
  if (!selection) return;
  if (selection === true) {
    for (const root of roots) addUnique(existsSync(root) ? paths : missing, root);
    return;
  }

  // bot.jsonc 允许同时指定技能集合、单个技能目录和 SKILL.md 文件。
  const pending = new Set(selection);
  for (const root of roots) {
    if (pending.size === 0) break;
    const directory = basename(root) === "SKILL.md" ? dirname(root) : root;
    if (hasSkillFile(directory)) {
      if (pending.delete(basename(directory))) addUnique(paths, root);
      continue;
    }
    for (const name of pending) {
      const dir = join(root, name);
      if (hasSkillFile(dir)) {
        addUnique(paths, dir);
        pending.delete(name);
      }
    }
  }
  for (const name of pending) addUnique(missing, roots.length ? join(roots[0], name) : name);
}

export function composeContext({
  bot,
  cwd,
  repoContext = null,
  settings = {},
  homeOpts,
}: {
  bot: BotDefinition;
  cwd?: string;
  repoContext?: RepoContext | null;
  settings?: LocalSettings;
  homeOpts?: HomeInput;
}): ComposedContext {
  const paths = resolveBotsPaths(homeOpts);
  // 所有调用方共用当前 CLI 的规则，独立于工作区上下文筛选和技能发现。
  const promptFiles: PromptFileEntry[] = [
    { layer: "session", label: "Session rules", path: SESSION_RULES_PATH },
  ];
  const skillPaths: string[] = [];
  const missingSkillPaths: string[] = [];

  if (settings.context?.bot !== false && bot.agentsFile) {
    promptFiles.push({ layer: "bot", label: "Bot Persona", path: bot.agentsFile });
  }
  if (settings.context?.bot !== false && bot.memoryFile) {
    promptFiles.push({ layer: "bot-memory", label: "Bot Local Instructions", path: bot.memoryFile });
  }
  if (settings.context?.repo !== false && repoContext?.agentsFile) {
    promptFiles.push({
      layer: "repo",
      label: "Target Repo Local Memory (Secondary to Target Repo Docs)",
      path: repoContext.agentsFile,
    });
  }

  if (bot.includeBotsSkill && isDir(paths.botsCliSkillDir)) {
    addUnique(skillPaths, paths.botsCliSkillDir);
  }

  addSkills(skillPaths, missingSkillPaths, bot.skillPaths, settings.skills?.bot);
  if (repoContext && (repoContext.skillsDir || Array.isArray(settings.skills?.repo))) {
    const dir = repoContext.skillsDir ?? join(repoContext.dir, "skills");
    addSkills(skillPaths, missingSkillPaths, [dir], settings.skills?.repo);
  }

  if (cwd) {
    const selection = settings.skills?.cwd ?? (bot.inheritCwdContext && !isInsideBotsHome(cwd, bot.home));
    const dir = join(cwd, ".agents", "skills");
    if (selection && (Array.isArray(selection) || isDir(dir))) {
      addSkills(skillPaths, missingSkillPaths, [dir], selection);
    }
  }

  return { promptFiles, skillPaths, missingSkillPaths };
}

export function planSinglePromptFile(
  bot: BotDefinition,
  promptFiles: PromptFileEntry[],
  homeOpts?: HomeInput
): { path: string | null; composed: ComposedPromptPlan | null } {
  if (promptFiles.length === 0) {
    return { path: null, composed: null };
  }
  if (promptFiles.length === 1) {
    return { path: promptFiles[0].path, composed: null };
  }
  const paths = resolveBotsPaths(homeOpts);
  const hash = createHash("sha256")
    .update(promptFiles.map((f) => f.path).join("\n"))
    .digest("hex")
    .slice(0, 12);
  const outPath = join(paths.composedDir, `composed-${bot.name}-${hash}.md`);
  return {
    path: outPath,
    composed: {
      outputPath: outPath,
      sources: promptFiles,
    },
  };
}

export async function buildCliCommand(
  bot: BotDefinition,
  launch: ResolvedLaunch,
  options: AdapterBuildOptions = {}
): Promise<BuiltCliCommand> {
  const { home, metaDir } = resolveBotsPaths(options.homeOpts ?? bot.home);
  const { adapter } = await new AdapterRegistry(metaDir).load(launch.cli);
  const cwd = options.cwd ?? bot.dir;
  const settings = options.settings ?? resolveSettings(loadConfig(home), bot, bot.name, cwd);
  const repoContext = options.repoContext ?? null;
  const context = composeContext({ bot, cwd, repoContext, settings, homeOpts: home });
  if (options.team) {
    context.promptFiles.push(...options.team.promptFiles);
    for (const path of options.team.skillPaths) addUnique(context.skillPaths, path);
  }
  const trust = resolveProjectTrust(adapter, cwd, settings.trust, settings.trustedRoots);
  const sessionRules = readSessionRules();
  const hasTaskEnvelope = Boolean(options.hasTaskEnvelope);
  const command = await adapter.build({
    hasTaskEnvelope,
    sessionRules,
    trust: trust.effective,
    team: options.team,
    bot: { ...bot, inheritCwdContext: settings.context?.cwd ?? bot.inheritCwdContext },
    launch,
    mode: options.mode ?? bot.mode,
    cwd,
    repoContext,
    sessionsDir: options.sessionsDir ?? bot.sessionsDir,
    ephemeral: Boolean(options.ephemeral),
    context,
    planSinglePromptFile: () => planSinglePromptFile(bot, context.promptFiles, home),
  });
  if (!Array.isArray(command?.args) || !command.args.every((arg) => typeof arg === "string")) {
    throw new Error(`Adapter "${launch.cli}" must return args: string[].`);
  }
  // 优先使用原生指令通道。只有实际投递任务时才能用首条消息兜底。
  const composed = command.composedPrompt;
  const passesFile = (path: string) => command.args.some(arg => arg === path || arg.endsWith("=" + path));
  const carriesRules = passesFile(SESSION_RULES_PATH) || command.args.some(arg => arg.includes(sessionRules)) ||
    (composed?.sources.some(src => src.path === SESSION_RULES_PATH) && passesFile(composed.outputPath));
  if (!carriesRules && !hasTaskEnvelope) {
    throw new Error(`Adapter "${launch.cli}" must pass the session rules via prompt files or sessionRules for interactive launches. See the adapter guide.`);
  }
  return {
    trust,
    cmd: launch.command ?? adapter.binary,
    args: [...command.args, ...(launch.args ?? [])],
    needsSessionDir: Boolean(command.sessionsDir && !options.ephemeral),
    sessionsDir: command.sessionsDir ?? null,
    composedPrompt: command.composedPrompt ?? null,
    inlinePromptFiles: (command.inlinePromptFiles ?? []).filter(file => file.layer !== "session"),
    inlineSessionRules: carriesRules ? undefined : sessionRules,
    notes: [...(command.notes ?? []), ...(trust.warning ? [trust.warning] : [])],
    context,
  };
}
