import { randomUUID } from "node:crypto";
import { constants, copyFileSync, existsSync, lstatSync, readdirSync, statSync, unlinkSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import type { BotDefinition, BotMode, BotSource, BotsPaths, HomeInput, SpawnPolicy } from "../types.js";
import { readJsoncFile } from "./jsonc.js";
import { resolveBotsPaths } from "./paths.js";
import { isToolName, isToolPathEntry } from "./tool-names.js";
import { resolveControlledToolPath } from "./tool-paths.js";
import { parseTaskHandler } from "./task-handler.js";

const VALID_MODES = new Set<string>(["ro", "rw"]);
const VALID_SPAWN = new Set<string>(["allowed", "forbidden"]);
const BOT_NAME_RE = /^[a-z0-9][a-z0-9_-]*$/;

export function validateBotName(name: string): void {
  if (!BOT_NAME_RE.test(name)) {
    throw new Error(
      `Invalid bot name "${name}": use lowercase letters, digits, hyphens, or underscores.`
    );
  }
}

function isDir(targetPath: string): boolean {
  return existsSync(targetPath) && statSync(targetPath).isDirectory();
}

function isFile(targetPath: string): boolean {
  return existsSync(targetPath) && statSync(targetPath).isFile();
}

function resolveSkillPath(botDir: string, entry: string): string {
  return isAbsolute(entry) ? entry : resolve(botDir, entry);
}

export const LOCAL_INSTRUCTIONS = "AGENTS.local.md";
const LEGACY_MEMORY = "memory.local.md";

export function migrateBotInstructions(paths: BotsPaths) {
  const migrated: { from: string; to: string; backup: string }[] = [];
  for (const root of [paths.botsDir, paths.localBotsDir]) {
    if (!isDir(root)) continue;
    for (const entry of readdirSync(root, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
      const dir = join(root, entry.name);
      const from = join(dir, LEGACY_MEMORY);
      const to = join(dir, LOCAL_INSTRUCTIONS);
      if (!lstatSync(from, { throwIfNoEntry: false })?.isFile() || existsSync(to)) continue;
      const backup = join(paths.runtimeDir, `instructions-${entry.name}-${randomUUID()}.local.md`);
      copyFileSync(from, backup, constants.COPYFILE_EXCL);
      copyFileSync(from, to, constants.COPYFILE_EXCL);
      unlinkSync(from);
      migrated.push({ from, to, backup });
    }
  }
  return migrated;
}

export function loadBotFromDir(
  botDir: string,
  name: string,
  source: BotSource,
  paths: BotsPaths
): BotDefinition | null {
  const configFile = join(botDir, "bot.jsonc");
  const agentsFile = join(botDir, "AGENTS.md");
  const localSkillsDir = join(botDir, "skills");
  const local = join(botDir, LOCAL_INSTRUCTIONS);
  const legacy = join(botDir, LEGACY_MEMORY);
  const memoryFile = !existsSync(local) && isFile(legacy) ? legacy : local;

  const hasConfig = isFile(configFile);
  const hasAgents = isFile(agentsFile);
  const hasLocalSkills = isDir(localSkillsDir);

  if (!hasConfig && !hasAgents && !hasLocalSkills) {
    return null;
  }

  const raw = hasConfig ? readJsoncFile<Record<string, unknown>>(configFile) : {};
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new Error(`Invalid bot config (${configFile}): expected a JSON object.`);
  }

  const modeRaw = (raw.mode ?? "rw") as string;
  if (!VALID_MODES.has(modeRaw)) {
    throw new Error(`Invalid mode "${modeRaw}" in ${configFile}: expected "ro" or "rw".`);
  }

  const spawnRaw = (raw.spawn ?? "forbidden") as string;
  if (!VALID_SPAWN.has(spawnRaw)) {
    throw new Error(`Invalid spawn "${spawnRaw}" in ${configFile}: expected "allowed" or "forbidden".`);
  }

  const skillPaths: string[] = [];
  if (hasLocalSkills) {
    skillPaths.push(localSkillsDir);
  }
  if (Array.isArray(raw.skills)) {
    for (const entry of raw.skills) {
      if (typeof entry !== "string" || entry.trim() === "") {
        throw new Error(`Invalid skill entry in ${configFile}: expected non-empty string.`);
      }
      const abs = resolveSkillPath(botDir, entry);
      if (!skillPaths.includes(abs)) {
        skillPaths.push(abs);
      }
    }
  }

  if (raw.board !== undefined && typeof raw.board !== "boolean") {
    throw new Error(`Invalid board in ${configFile}: expected a boolean.`);
  }
  const taskHandler = parseTaskHandler(raw.taskHandler, `Invalid taskHandler in ${configFile}`);

  const piTools: string[] = [];
  const toolPaths: string[] = [];
  if (raw.tools !== undefined && raw.tools !== null) {
    if (!Array.isArray(raw.tools)) {
      throw new Error(`Invalid tools in ${configFile}: expected an array of tool names or paths.`);
    }
    for (const entry of raw.tools) {
      if (typeof entry !== "string" || !entry.trim() || entry !== entry.trim() || entry.includes("\0")) {
        throw new Error(`Invalid tools entry in ${configFile}: expected a non-empty string without NUL.`);
      }
      if (isToolPathEntry(entry)) {
        toolPaths.push(resolveControlledToolPath(botDir, entry, `Invalid tools entry in ${configFile}`));
      } else if (isToolName(entry)) {
        piTools.push(entry);
      } else {
        throw new Error(`Invalid tools entry "${entry}" in ${configFile}: use a tool name or a file/directory path.`);
      }
    }
  }
  if (raw.excludeTools !== undefined && !Array.isArray(raw.excludeTools)) {
    throw new Error(`Invalid excludeTools in ${configFile}: expected an array of tool names.`);
  }
  if (Array.isArray(raw.excludeTools) && raw.excludeTools.some((entry) => typeof entry !== "string" || !entry.trim())) {
    throw new Error(`Invalid excludeTools entry in ${configFile}: expected non-empty strings.`);
  }
  const excludeTools = Array.isArray(raw.excludeTools) ? (raw.excludeTools as string[]) : [];

  return {
    name,
    source,
    home: paths.home,
    dir: botDir,
    configFile: hasConfig ? configFile : null,
    agentsFile: hasAgents ? agentsFile : null,
    skillsDir: hasLocalSkills ? localSkillsDir : null,
    memoryPath: memoryFile,
    memoryFile: isFile(memoryFile) ? memoryFile : null,
    sessionsDir: join(paths.sessionsDir, name),
    description: typeof raw.description === "string" ? raw.description : "",
    role: typeof raw.role === "string" && raw.role.trim() ? raw.role.trim() : name,
    mode: modeRaw as BotMode,
    spawn: spawnRaw as SpawnPolicy,
    inheritCwdContext: raw.inheritCwdContext !== false,
    includeBotsSkill: raw.includeBotsSkill !== false,
    board: typeof raw.board === "boolean" ? raw.board : null,
    taskHandler,
    skillPaths,
    tools: piTools.length > 0 ? piTools : null,
    toolPaths,
    excludeTools,
  };
}

export interface BotLoadFailure {
  name: string;
  dir: string;
  error: Error;
}

function scanBotsRoot(
  dirPath: string,
  source: BotSource,
  paths: BotsPaths,
  resultMap: Map<string, BotDefinition>,
  failures: BotLoadFailure[]
): void {
  if (!isDir(dirPath)) return;

  for (const entry of readdirSync(dirPath, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    if (entry.name.startsWith(".")) continue;
    const botDir = join(dirPath, entry.name);
    try {
      const bot = loadBotFromDir(botDir, entry.name, source, paths);
      if (bot) {
        resultMap.set(entry.name, bot);
      }
    } catch (error) {
      failures.push({
        name: entry.name,
        dir: botDir,
        error: error instanceof Error ? error : new Error(String(error)),
      });
    }
  }
}

export function listBotsWithErrors(homeOpts?: HomeInput): {
  bots: BotDefinition[];
  failures: BotLoadFailure[];
} {
  const paths = resolveBotsPaths(homeOpts);
  const byName = new Map<string, BotDefinition>();
  const failures: BotLoadFailure[] = [];

  scanBotsRoot(paths.botsDir, "shared", paths, byName, failures);
  scanBotsRoot(paths.localBotsDir, "local", paths, byName, failures);

  return {
    bots: [...byName.values()].sort((a, b) => a.name.localeCompare(b.name)),
    failures: failures.sort((a, b) => a.name.localeCompare(b.name)),
  };
}

export function listBots(homeOpts?: HomeInput): BotDefinition[] {
  const { bots, failures } = listBotsWithErrors(homeOpts);
  if (failures.length > 0) throw failures[0].error;
  return bots;
}

export function getBot(name: string, homeOpts?: HomeInput): BotDefinition {
  const bots = listBots(homeOpts);
  const found = bots.find((b) => b.name === name);
  if (!found) {
    const available = bots.map((b) => b.name).join(", ") || "(none)";
    throw new Error(`Unknown bot "${name}". Available bots: ${available}`);
  }
  return found;
}
