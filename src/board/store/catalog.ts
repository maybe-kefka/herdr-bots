import { execFile } from "node:child_process";
import { readdirSync, realpathSync, statSync } from "node:fs";
import type { Dirent } from "node:fs";
import { isAbsolute, join, relative } from "node:path";
import { loadConfig } from "../../config/local-config.js";
import { cliEntryPath } from "../../workspace/paths.js";
import { SPAWN_TEAM_REF_RE } from "../../workspace/spawn-policy.js";
import { parseTaskHandler } from "../../workspace/task-handler.js";
import { canonicalPath, isRecord } from "./paths.js";

export { cliEntryPath } from "../../workspace/paths.js";

import type {
  WorkspaceCatalogBot, WorkspaceCatalogIssue, WorkspaceCatalogPayload, WorkspaceCatalogTeam,
  WorkspaceCatalogTeamRole,
} from "../shared/catalog.js";

export type {
  WorkspaceCatalogBot, WorkspaceCatalogIssue, WorkspaceCatalogPayload, WorkspaceCatalogTeam,
  WorkspaceCatalogTeamRole,
} from "../shared/catalog.js";

export type CatalogBotMode = "ro" | "rw";
export type CatalogBotSource = "shared" | "local";
export type CatalogSpawnPolicy = "allowed" | "forbidden";
export type WorkspaceCatalog = WorkspaceCatalogPayload;

export interface BoardCatalogCommand {
  readonly args: readonly string[];
  readonly home: string;
  readonly cwd: string;
  readonly env: NodeJS.ProcessEnv;
  readonly timeoutMs: number;
}

export interface BoardCatalogCommandResult {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
  readonly error?: string;
}

export type BoardCatalogExecutor = (
  command: BoardCatalogCommand,
) => BoardCatalogCommandResult | Promise<BoardCatalogCommandResult>;

const CATALOG_TIMEOUT_MS = 8000;
const IDENTIFIER = /^[a-z0-9][a-z0-9_-]*$/;

export function catalogCliEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const result: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) continue;
    if (/^(?:BOTS_|HC_|HERDR_BOTS_)/i.test(key)) continue;
    result[key] = value;
  }
  return result;
}

export const defaultCatalogExecutor: BoardCatalogExecutor = (command) => {
  return new Promise<BoardCatalogCommandResult>((resolvePromise) => {
    execFile(process.execPath, [cliEntryPath(), ...command.args], {
      cwd: command.cwd,
      env: command.env,
      timeout: command.timeoutMs,
      encoding: "utf8",
      maxBuffer: 4 * 1024 * 1024,
      shell: false,
      windowsHide: true,
    }, (error, stdout, stderr) => {
      const numericCode = error && typeof error.code === "number" ? error.code : null;
      resolvePromise({
        status: error ? numericCode : 0,
        stdout: typeof stdout === "string" ? stdout : "",
        stderr: typeof stderr === "string" ? stderr : "",
        ...(error && numericCode === null ? { error: error.message } : {}),
      });
    });
  });
};

function parseBot(raw: unknown): WorkspaceCatalogBot | null {
  if (!isRecord(raw)) return null;
  const { name, description, mode, source, spawn } = raw;
  if (typeof name !== "string" || !IDENTIFIER.test(name)) return null;
  if (mode !== "ro" && mode !== "rw") return null;
  if (source !== "shared" && source !== "local") return null;
  if (typeof spawn !== "string") return null;
  const spawnPolicy = spawn === "forbidden" || spawn === "false"
    ? "forbidden"
    : spawn === "allowed" || spawn === "true" || spawn === "self" || spawn === "global" || spawn === "allowlist"
      ? "allowed"
      : null;
  if (!spawnPolicy) return null;
  let taskHandler;
  try {
    taskHandler = parseTaskHandler(raw.taskHandler, "taskHandler");
  } catch {
    return null;
  }
  return {
    name,
    description: typeof description === "string" ? description : "",
    mode,
    source,
    spawn: spawnPolicy,
    ...(taskHandler ? { taskHandler } : {}),
  };
}

function parseTeamRoles(raw: unknown): WorkspaceCatalogTeamRole[] | null {
  if (!isRecord(raw)) return null;
  const roles: WorkspaceCatalogTeamRole[] = [];
  for (const [name, value] of Object.entries(raw)) {
    if (!IDENTIFIER.test(name) || !isRecord(value)) continue;
    const { bot, mode, spawn } = value;
    if (typeof bot !== "string" || !bot.trim() || bot.includes("\0")) continue;
    if (mode !== "ro" && mode !== "rw") continue;
    if (!Array.isArray(spawn) || spawn.some(entry =>
      typeof entry !== "string" || (!IDENTIFIER.test(entry) && !SPAWN_TEAM_REF_RE.test(entry))
    )) continue;
    roles.push({ name, bot: bot.trim(), mode, spawn: [...spawn] });
  }
  roles.sort((a, b) => a.name.localeCompare(b.name));
  return roles;
}

function parseTeam(raw: unknown): WorkspaceCatalogTeam | null {
  if (!isRecord(raw)) return null;
  const { name, description, leader, roles: rawRoles } = raw;
  if (typeof name !== "string" || !IDENTIFIER.test(name)) return null;
  if (typeof leader !== "string" || !IDENTIFIER.test(leader)) return null;
  const roles = parseTeamRoles(rawRoles);
  if (!roles || !roles.some(role => role.name === leader)) return null;
  return {
    name,
    description: typeof description === "string" ? description : "",
    leader,
    roles,
  };
}

function parseJsonList(stdout: string): unknown[] {
  const parsed: unknown = JSON.parse(stdout);
  if (!Array.isArray(parsed)) throw new Error("expected a JSON array");
  return parsed;
}

function parseBots(stdout: string): WorkspaceCatalogBot[] {
  return parseJsonList(stdout)
    .map(parseBot)
    .filter((bot): bot is WorkspaceCatalogBot => bot !== null)
    .sort((a, b) => a.name.localeCompare(b.name));
}

function parseTeams(stdout: string): WorkspaceCatalogTeam[] {
  return parseJsonList(stdout)
    .map(parseTeam)
    .filter((team): team is WorkspaceCatalogTeam => team !== null)
    .sort((a, b) => a.name.localeCompare(b.name));
}

function issueMessage(source: WorkspaceCatalogIssue["source"], error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  const firstLine = raw.replace(/\s+/g, " ").trim().slice(0, 200);
  return firstLine ? `${source}: ${firstLine}` : `${source}: unavailable`;
}

function isStrictlyInside(root: string, candidate: string): boolean {
  const rel = relative(root, candidate);
  return rel !== "" && !rel.startsWith("..") && !isAbsolute(rel);
}

export function listControlledWorktrees(home: string): string[] {
  const root = canonicalPath(home);
  const result = [home];
  const seen = new Set([root]);
  const lexicalWorktrees = join(home, ".worktrees");
  let realWorktrees: string;
  try {
    realWorktrees = realpathSync(lexicalWorktrees);
  } catch {
    return result;
  }
  if (!isStrictlyInside(root, realWorktrees)) return result;
  try {
    if (!statSync(realWorktrees).isDirectory()) return result;
  } catch {
    return result;
  }
  let entries: Dirent[];
  try {
    entries = readdirSync(realWorktrees, { withFileTypes: true });
  } catch {
    return result;
  }
  const names: string[] = [];
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const candidate = join(lexicalWorktrees, entry.name);
    let real: string;
    try {
      real = realpathSync(candidate);
    } catch {
      continue;
    }
    if (!isStrictlyInside(root, real) || seen.has(real)) continue;
    try {
      if (!statSync(real).isDirectory()) continue;
    } catch {
      continue;
    }
    seen.add(real);
    names.push(entry.name);
  }
  names.sort((a, b) => a.localeCompare(b));
  return [...result, ...names.map(name => join(lexicalWorktrees, name))];
}

export async function collectWorkspaceCatalog(
  home: string,
  options: { env?: NodeJS.ProcessEnv; executor?: BoardCatalogExecutor; timeoutMs?: number } = {},
): Promise<WorkspaceCatalog> {
  const executor = options.executor ?? defaultCatalogExecutor;
  const env = catalogCliEnv(options.env ?? process.env);
  const timeoutMs = options.timeoutMs ?? CATALOG_TIMEOUT_MS;
  const issues: WorkspaceCatalogIssue[] = [];

  const loadList = async <T>(
    source: WorkspaceCatalogIssue["source"],
    args: string[],
    parse: (stdout: string) => T[],
  ): Promise<T[]> => {
    try {
      const result = await executor({ args, home, cwd: home, env, timeoutMs });
      if (result.error || result.status !== 0) throw new Error(`command failed (${result.status ?? "error"})`);
      return parse(result.stdout);
    } catch (error) {
      issues.push({ source, message: issueMessage(source, error) });
      return [];
    }
  };

  const [bots, teams] = await Promise.all([
    loadList("bots", ["ls", "--json", "--home", home], parseBots),
    loadList("teams", ["team", "ls", "--json", "--home", home], parseTeams),
  ]);

  let launches: string[] = [];
  try {
    launches = [...loadConfig(home).namedLaunches.keys()].sort((a, b) => a.localeCompare(b));
  } catch (error) {
    issues.push({ source: "launches", message: issueMessage("launches", error) });
  }

  return {
    home,
    bots,
    teams,
    launches,
    worktrees: listControlledWorktrees(home),
    ...(issues.length ? { issues } : {}),
  };
}
