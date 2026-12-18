import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname } from "node:path";
import type { BotDefinition, HomeInput } from "../types.js";
import { parseJsonc } from "./jsonc.js";
import { isPersonalWorkspace, resolveBotsPaths } from "./paths.js";
import { getBot } from "./registry.js";
import { isInsideBotsHome, safeJoinInside } from "./repo-docs.js";

export function assertCanWriteTracked(
  callerCwd: string,
  homeOpts: HomeInput,
  actionDescription: string
): void {
  const paths = resolveBotsPaths(homeOpts);
  if (!isInsideBotsHome(callerCwd, paths.home)) {
    const boundary = isPersonalWorkspace(paths.home) ? paths.metaDir : paths.home;
    throw new Error(
      `Permission denied: ${actionDescription} modifies tracked files under "${boundary}" and is only allowed when invoked inside that workspace (current cwd: ${callerCwd}). ` +
        `From external workspaces, use "bots memory" or "bots repo" to update local memory.`
    );
  }
}

export function resolveMemoryFile(bot: BotDefinition, file?: string): string {
  if (file === undefined) return bot.memoryPath;
  if (!basename(file).includes(".local.")) {
    throw new Error(
      `Bot memory files must follow the "*.local.*" naming convention (got "${file}") so they stay ignored by .herdr-bots/.gitignore.`
    );
  }
  return safeJoinInside(bot.dir, file);
}

export function readBotMemory(
  botName: string,
  { file, homeOpts }: { file?: string; homeOpts?: HomeInput } = {}
) {
  const bot = getBot(botName, homeOpts);
  const targetFile = resolveMemoryFile(bot, file);
  if (!existsSync(targetFile)) {
    throw new Error(`Bot memory file not found: ${targetFile}`);
  }
  return {
    bot: bot.name,
    home: bot.home,
    file: targetFile,
    content: readFileSync(targetFile, "utf8"),
  };
}

export function writeBotMemory(
  botName: string,
  {
    file,
    content,
    append = false,
    homeOpts,
  }: { file?: string; content: string; append?: boolean; homeOpts?: HomeInput }
) {
  if (typeof content !== "string") {
    throw new Error("Missing content to write.");
  }
  const bot = getBot(botName, homeOpts);
  const targetFile = resolveMemoryFile(bot, file);
  mkdirSync(dirname(targetFile), { recursive: true });

  if (append && existsSync(targetFile)) {
    const existing = readFileSync(targetFile, "utf8");
    const sep = existing.length === 0 || existing.endsWith("\n") ? "" : "\n";
    writeFileSync(targetFile, `${existing}${sep}${content}`, "utf8");
  } else {
    writeFileSync(targetFile, content, "utf8");
  }

  return {
    bot: bot.name,
    home: bot.home,
    file: targetFile,
    append: Boolean(append),
  };
}

export function readBotDoc(
  botName: string,
  { file = "AGENTS.md", homeOpts }: { file?: string; homeOpts?: HomeInput } = {}
) {
  const bot = getBot(botName, homeOpts);
  const targetFile = safeJoinInside(bot.dir, file);
  if (!existsSync(targetFile)) {
    throw new Error(`Bot document not found: ${targetFile}`);
  }
  return {
    bot: bot.name,
    source: bot.source,
    home: bot.home,
    file: targetFile,
    content: readFileSync(targetFile, "utf8"),
  };
}

export function writeBotDoc(
  botName: string,
  {
    file = "AGENTS.md",
    content,
    append = false,
    callerCwd = process.cwd(),
    homeOpts,
  }: {
    file?: string;
    content: string;
    append?: boolean;
    callerCwd?: string;
    homeOpts?: HomeInput;
  }
) {
  if (typeof content !== "string") {
    throw new Error("Missing content to write.");
  }
  const bot = getBot(botName, homeOpts);

  if (bot.source === "shared") {
    assertCanWriteTracked(callerCwd, bot.home, `writing "${file}" in shared bot "${bot.name}"`);
  }

  const targetFile = safeJoinInside(bot.dir, file);
  const nextContent =
    append && existsSync(targetFile)
      ? (() => {
          const existing = readFileSync(targetFile, "utf8");
          const sep = existing.length === 0 || existing.endsWith("\n") ? "" : "\n";
          return `${existing}${sep}${content}`;
        })()
      : content;

  if (basename(targetFile) === "bot.jsonc") {
    const parsed = parseJsonc<unknown>(nextContent, targetFile);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("Invalid bot.jsonc content: expected a JSON object.");
    }
  }

  mkdirSync(dirname(targetFile), { recursive: true });
  writeFileSync(targetFile, nextContent, "utf8");

  return {
    bot: bot.name,
    source: bot.source,
    home: bot.home,
    file: targetFile,
    append: Boolean(append),
  };
}
