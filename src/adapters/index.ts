import { createHash } from "node:crypto";
import { existsSync, statSync } from "node:fs";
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
  ResolvedRoute,
} from "../types.js";
import { loadConfig, resolveSettings, type LocalSettings, type SkillSelection } from "../core/local-config.js";
import { resolveBotsPaths } from "../core/paths.js";
import { isInsideBotsHome } from "../core/repo-docs.js";
import { AdapterRegistry } from "../core/adapter-registry.js";

export interface AdapterBuildOptions {
  team?: import("../core/teams.js").TeamMember;
  settings?: LocalSettings;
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
  const promptFiles: PromptFileEntry[] = [];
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
  route: ResolvedRoute,
  options: AdapterBuildOptions = {}
): Promise<BuiltCliCommand> {
  const { home, metaDir } = resolveBotsPaths(options.homeOpts ?? bot.home);
  const { adapter } = await new AdapterRegistry(metaDir).load(route.cli);
  const cwd = options.cwd ?? bot.dir;
  const settings = options.settings ?? resolveSettings(loadConfig(home), bot, bot.name, cwd);
  const repoContext = options.repoContext ?? null;
  const context = composeContext({ bot, cwd, repoContext, settings, homeOpts: home });
  if (options.team) {
    context.promptFiles.push(...options.team.promptFiles);
    for (const path of options.team.skillPaths) addUnique(context.skillPaths, path);
  }
  const command = await adapter.build({
    team: options.team,
    bot: { ...bot, inheritCwdContext: settings.context?.cwd ?? bot.inheritCwdContext },
    route,
    mode: options.mode ?? bot.mode,
    cwd,
    repoContext,
    sessionsDir: options.sessionsDir ?? bot.sessionsDir,
    ephemeral: Boolean(options.ephemeral),
    context,
    planSinglePromptFile: () => planSinglePromptFile(bot, context.promptFiles, home),
  });
  if (!Array.isArray(command?.args) || !command.args.every((arg) => typeof arg === "string")) {
    throw new Error(`Adapter "${route.cli}" must return args: string[].`);
  }
  return {
    cmd: adapter.binary,
    args: command.args,
    needsSessionDir: Boolean(command.sessionsDir && !options.ephemeral),
    sessionsDir: command.sessionsDir ?? null,
    composedPrompt: command.composedPrompt ?? null,
    inlinePromptFiles: command.inlinePromptFiles ?? [],
    notes: command.notes ?? [],
    context,
  };
}
