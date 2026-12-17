import { createHash } from "node:crypto";
import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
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
import { resolveBotsPaths } from "../core/paths.js";
import { isInsideBotsHome } from "../core/repo-docs.js";
import { AdapterRegistry } from "../core/adapter-registry.js";

export interface AdapterBuildOptions {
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

export function composeContext({
  bot,
  cwd,
  repoContext = null,
  homeOpts,
}: {
  bot: BotDefinition;
  cwd?: string;
  repoContext?: RepoContext | null;
  homeOpts?: HomeInput;
}): ComposedContext {
  const paths = resolveBotsPaths(homeOpts);
  const promptFiles: PromptFileEntry[] = [];
  const skillPaths: string[] = [];
  const missingSkillPaths: string[] = [];

  if (bot.agentsFile) {
    promptFiles.push({ layer: "bot", label: "Bot Persona", path: bot.agentsFile });
  }
  if (bot.memoryFile) {
    promptFiles.push({ layer: "bot-memory", label: "Bot Local Memory", path: bot.memoryFile });
  }
  if (repoContext?.agentsFile) {
    promptFiles.push({
      layer: "repo",
      label: "Target Repo Local Memory (Secondary to Target Repo Docs)",
      path: repoContext.agentsFile,
    });
  }

  if (bot.includeBotsSkill && isDir(paths.botsCliSkillDir)) {
    addUnique(skillPaths, paths.botsCliSkillDir);
  }

  for (const skillPath of bot.skillPaths) {
    if (existsSync(skillPath)) {
      addUnique(skillPaths, skillPath);
    } else {
      missingSkillPaths.push(skillPath);
    }
  }

  if (repoContext?.skillsDir && isDir(repoContext.skillsDir)) {
    addUnique(skillPaths, repoContext.skillsDir);
  }

  if (bot.inheritCwdContext && cwd && !isInsideBotsHome(cwd, bot.home)) {
    const cwdSkillsDir = join(cwd, ".agents", "skills");
    if (isDir(cwdSkillsDir)) {
      addUnique(skillPaths, cwdSkillsDir);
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
  const repoContext = options.repoContext ?? null;
  const context = composeContext({ bot, cwd, repoContext, homeOpts: home });
  const command = await adapter.build({
    bot,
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
