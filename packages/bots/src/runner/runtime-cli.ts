import { createHash } from "node:crypto";
import { readFileSync, realpathSync, statSync } from "node:fs";
import { delimiter, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { runtimeEntries } from "../config/runtime-entries.js";
import { HERDR_BOTS_DIR_NAME } from "../workspace/paths.js";

export interface RuntimeCliBinOptions {
  entryPath?: string;
  nodePath?: string;
  extraBinShims?: Readonly<Record<string, string>>;
}

function canonicalPath(target: string): string {
  try {
    return realpathSync(target);
  } catch {
    return resolve(target);
  }
}

function isInsideDir(target: string, baseDir: string): boolean {
  const rel = relative(canonicalPath(baseDir), canonicalPath(target));
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

// Pure filesystem check: the nearest `.git` ancestor decides whether the entry lives in a
// linked Git worktree (a regular `.git` file carrying a `gitdir:` pointer) or a normal checkout.
export function findLinkedWorktreeRoot(entryPath: string): string | null {
  let dir = dirname(resolve(entryPath));
  while (true) {
    const gitPath = join(dir, ".git");
    let stats: ReturnType<typeof statSync> | null = null;
    try {
      stats = statSync(gitPath);
    } catch {
      stats = null;
    }
    if (stats) {
      if (!stats.isFile()) return null;
      try {
        if (/^\s*gitdir:/m.test(readFileSync(gitPath, "utf8"))) return dir;
      } catch {
        /* unreadable .git pointer is not a linked worktree */
      }
      return null;
    }
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

export function runtimeCliShimKey(nodePath: string, cliPath: string): string {
  return createHash("sha256").update(`${nodePath}\0${cliPath}`).digest("hex").slice(0, 12);
}

/** The first directory goes on PATH. A second one publishes the standard entry for direct use. */
export function runtimeCliBinDirs(home: string, options: RuntimeCliBinOptions = {}): string[] {
  const rawEntry = options.entryPath ?? runtimeEntries().botsEntry;
  const nodePath = options.nodePath ?? process.execPath;
  const root = resolve(home);
  const runtimeDir = join(root, HERDR_BOTS_DIR_NAME, "runtime");
  const shims = Object.entries(options.extraBinShims ?? {});
  const worktreeRoot = findLinkedWorktreeRoot(rawEntry);
  if (worktreeRoot && !isInsideDir(root, worktreeRoot)) {
    const entry = shims.length ? JSON.stringify([rawEntry, shims.sort(([a], [b]) => a.localeCompare(b))]) : rawEntry;
    return [join(runtimeDir, "bin-alt", runtimeCliShimKey(nodePath, entry))];
  }
  // Keep plain sessions isolated even when an extension publishes commands later.
  const standard = join(runtimeDir, "bin");
  return shims.length ? [standard] : [join(runtimeDir, "bin-core"), standard];
}

export function runtimeCliBinDir(home: string, options: RuntimeCliBinOptions = {}): string {
  return runtimeCliBinDirs(home, options)[0];
}

export function runtimeCliPath(binDir: string, inherited: string): string {
  // Nested launches may switch workspaces, checkouts or extensions.
  const keep = inherited.split(delimiter).filter(entry => {
    if (!entry) return false;
    const path = resolve(entry).replaceAll("\\", "/");
    return !/\/\.herdr-bots\/runtime\/bin(?:-core|-alt\/[0-9a-f]{12})?$/i.test(path);
  });
  return [binDir, ...keep].join(delimiter);
}
