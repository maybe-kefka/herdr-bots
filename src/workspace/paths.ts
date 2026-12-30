import { existsSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import type { BotsPaths, HomeInput, HomeOptions, HomeResolutionSource } from "../types.js";

const MODULE_DIR = dirname(fileURLToPath(import.meta.url));

function isDir(p: string): boolean {
  return existsSync(p) && statSync(p).isDirectory();
}

/**
 * Locate bundled assets whether running from:
 *   1. Self-contained skill bundle: <skill>/scripts/bots.mjs  -> <skill>/scripts/assets/
 *   2. Standard compiled package:   <pkg>/dist/workspace/paths.js  -> <pkg>/assets/
 */
function resolveAssetsRoot(): { packageRoot: string; assetsDir: string } {
  const siblingAssets = resolve(MODULE_DIR, "assets");
  if (isDir(siblingAssets)) {
    return { packageRoot: MODULE_DIR, assetsDir: siblingAssets };
  }
  // Split bundles load shared modules from <skill>/scripts/chunks/, beside <skill>/scripts/assets/.
  const scriptsDir = resolve(MODULE_DIR, "..");
  const parentAssets = resolve(scriptsDir, "assets");
  if (basename(MODULE_DIR) === "chunks" && isDir(parentAssets)) {
    return { packageRoot: scriptsDir, assetsDir: parentAssets };
  }
  const repoRoot = resolve(MODULE_DIR, "..", "..");
  return { packageRoot: repoRoot, assetsDir: resolve(repoRoot, "assets") };
}

const RESOLVED_PACKAGE = resolveAssetsRoot();

export const PACKAGE_ROOT = RESOLVED_PACKAGE.packageRoot;
export const ASSETS_DIR = RESOLVED_PACKAGE.assetsDir;
export const SESSION_RULES_PATH = join(ASSETS_DIR, "session-rules.md");
export const TASK_RUNS_DIR_NAME = "task-runs";
export const HERDR_BOTS_DIR_NAME = ".herdr-bots";

export function expandTilde(inputPath: string): string {
  if (inputPath === "~") return homedir();
  if (inputPath.startsWith("~/") || inputPath.startsWith("~\\")) {
    return join(homedir(), inputPath.slice(2));
  }
  return inputPath;
}

export function normalizeHomePath(inputPath: string): string {
  const abs = resolve(expandTilde(inputPath));
  if (basename(abs) === HERDR_BOTS_DIR_NAME) {
    return dirname(abs);
  }
  return abs;
}

export function isBotsHomeCandidate(dir: string): boolean {
  return isDir(join(dir, HERDR_BOTS_DIR_NAME));
}

function canonicalOrResolve(targetPath: string): string {
  const abs = resolve(targetPath);
  try {
    return realpathSync(abs);
  } catch {
    return abs;
  }
}

export function isSamePath(a: string, b: string): boolean {
  return canonicalOrResolve(a) === canonicalOrResolve(b);
}

export function canonicalWorkspacePath(targetPath: string): string {
  return canonicalOrResolve(targetPath);
}

export function isPersonalWorkspace(home: string): boolean {
  return isSamePath(home, homedir());
}

export function personalWorkspaceMetaDir(): string {
  return resolve(homedir(), HERDR_BOTS_DIR_NAME);
}

export function isInsidePath(targetPath: string, baseDir: string): boolean {
  const rel = relative(canonicalOrResolve(baseDir), canonicalOrResolve(targetPath));
  return rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

export function findAncestorBotsHome(startDir: string): string | null {
  const start = resolve(startDir);
  let current = start;
  const personalMeta = personalWorkspaceMetaDir();
  while (true) {
    if (isBotsHomeCandidate(current)) {
      if (!isPersonalWorkspace(current) || isInsidePath(start, personalMeta)) {
        return current;
      }
    }
    const parent = dirname(current);
    if (parent === current) {
      return null;
    }
    current = parent;
  }
}

/**
 * Zero-global-state workspace resolution:
 *   1. Explicit --home / homeDir
 *   2. Process-scoped $HERDR_BOTS_HOME (propagated into spawned bots)
 *   3. Nearest ancestor of callerCwd containing `.herdr-bots/`
 */
export function findHomeDir({
  homeDir = null,
  callerCwd = process.cwd(),
}: HomeOptions = {}): { home: string; resolvedBy: HomeResolutionSource } | null {
  if (homeDir) {
    return { home: normalizeHomePath(homeDir), resolvedBy: "explicit" };
  }
  if (process.env.HERDR_BOTS_HOME && process.env.HERDR_BOTS_HOME.trim()) {
    return { home: normalizeHomePath(process.env.HERDR_BOTS_HOME.trim()), resolvedBy: "env" };
  }
  const ancestor = findAncestorBotsHome(callerCwd);
  if (ancestor) {
    return { home: ancestor, resolvedBy: "ancestor" };
  }
  return null;
}

export function resolveHomeDir(options: HomeOptions = {}): { home: string; resolvedBy: HomeResolutionSource } {
  const found = findHomeDir(options);
  if (found) return found;
  throw new Error(
    `No ${HERDR_BOTS_DIR_NAME}/ workspace found from "${resolve(options.callerCwd ?? process.cwd())}".\n` +
      `Run from inside a workspace initialized with "bots setup", pass "--home <dir>", use "-g/--global" for the personal workspace, or set $HERDR_BOTS_HOME.`
  );
}

export function resolveBotsPaths(options?: HomeInput): BotsPaths {
  const opts: HomeOptions = typeof options === "string" ? { homeDir: options } : (options ?? {});
  const { home, resolvedBy } = resolveHomeDir(opts);
  const metaDir = resolve(home, HERDR_BOTS_DIR_NAME);
  return {
    packageRoot: PACKAGE_ROOT,
    root: home,
    home,
    resolvedBy,
    metaDir,
    gitignoreFile: resolve(metaDir, ".gitignore"),
    botsDir: resolve(metaDir, "bots"),
    localBotsDir: resolve(metaDir, "bots.local"),
    repoDocsDir: resolve(metaDir, "repos"),
    peersFile: resolve(metaDir, "peers.jsonc"),
    localConfigFile: resolve(metaDir, "config.local.jsonc"),
    runtimeDir: resolve(metaDir, "runtime"),
    runtimeBinDir: resolve(metaDir, "runtime", "bin"),
    jobsDir: resolve(metaDir, "runtime", "jobs"),
    sessionsDir: resolve(metaDir, "runtime", "sessions"),
    composedDir: resolve(metaDir, "runtime", "composed"),
    botsCliSkillDir: resolve(ASSETS_DIR, "bots-cli"),
    templatesDir: resolve(ASSETS_DIR, "templates"),
  };
}

export function cliEntryPath(): string {
  if (import.meta.url.endsWith(".mjs")) return join(PACKAGE_ROOT, "bots.mjs");
  return join(PACKAGE_ROOT, "dist", "entry.js");
}

const INTERNAL_HERDR_BOTS_DIRS = new Set(["bots", "bots.local", "teams", "teams.local", "runtime"]);

function hitsInternalBotsPath(candidate: string): boolean {
  const segments = resolve(candidate).split(/[\\/]+/);
  for (let i = 0; i < segments.length - 1; i += 1) {
    if (segments[i] === HERDR_BOTS_DIR_NAME && INTERNAL_HERDR_BOTS_DIRS.has(segments[i + 1])) {
      return true;
    }
  }
  return false;
}

function canonicalAgentCwd(absolute: string): string {
  let ancestor = absolute;
  while (true) {
    try {
      return join(realpathSync(ancestor), relative(ancestor, absolute));
    } catch (error) {
      const parent = dirname(ancestor);
      if ((error as NodeJS.ErrnoException).code !== "ENOENT" || parent === ancestor) throw error;
      ancestor = parent;
    }
  }
}

function insideWorkspaceInternals(cwd: string, home: string): boolean {
  const meta = join(home, HERDR_BOTS_DIR_NAME);
  if (!existsSync(meta)) return false;
  const [child] = relative(realpathSync(meta), cwd).split(sep);
  return INTERNAL_HERDR_BOTS_DIRS.has(process.platform === "win32" ? child.toLowerCase() : child);
}

/** Reject an agent/task cwd inside a workspace .herdr-bots internal directory. */
export function assertSafeAgentCwd(cwd: string, homes: readonly string[] = []): void {
  const lexical = resolve(cwd);
  const canonical = canonicalAgentCwd(lexical);
  if (hitsInternalBotsPath(lexical) || hitsInternalBotsPath(canonical)
    || [...new Set(homes)].some(home => insideWorkspaceInternals(canonical, home))) {
    throw new Error(
      `Refusing cwd "${lexical}": it is inside an internal .herdr-bots directory. Use the workspace root or a project directory instead.`
    );
  }
}
