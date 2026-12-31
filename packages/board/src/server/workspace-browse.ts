import { existsSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, parse, resolve } from "node:path";
import { sameBoardHome } from "@herdr-bots/collab/paths";
import type {
  WorkspaceBrowseEntry, WorkspaceBrowsePayload, WorkspaceBrowseRoot,
} from "@herdr-bots/protocol/catalog";

const MAX_BROWSE_ENTRIES = 250;
const SKIP_CHILD_PROBE = new Set(["node_modules", ".git"]);

function isReadableDirectory(dir: string): boolean {
  try {
    return statSync(dir).isDirectory();
  } catch {
    return false;
  }
}

function hasSubdirectory(dir: string, includeHidden: boolean): boolean {
  if (SKIP_CHILD_PROBE.has(basename(dir))) return false;
  try {
    const entries = readdirSync(dir, { withFileTypes: true });
    let checked = 0;
    for (const entry of entries) {
      if (!includeHidden && entry.name.startsWith(".")) continue;
      if (entry.isDirectory()) return true;
      if (entry.isSymbolicLink() && isReadableDirectory(join(dir, entry.name))) return true;
      checked += 1;
      if (checked >= 80) break;
    }
  } catch {
    return false;
  }
  return false;
}

function buildQuickRoots(hostHome: string): WorkspaceBrowseRoot[] {
  const home = resolve(homedir());
  const hostParent = dirname(resolve(hostHome));
  const projectsDir = join(home, "projects");
  const fsRoot = parse(home).root || "/";
  const candidates: Array<{ label: string; path: string }> = [
    ...(hostParent && hostParent !== home ? [{ label: basename(hostParent) || hostParent, path: hostParent }] : []),
    { label: "~/projects", path: projectsDir },
    { label: "~", path: home },
    { label: fsRoot, path: fsRoot },
  ];
  const roots: WorkspaceBrowseRoot[] = [];
  for (const item of candidates) {
    const resolved = resolve(item.path);
    if (!isReadableDirectory(resolved)) continue;
    if (roots.some(existing => sameBoardHome(existing.path, resolved))) continue;
    roots.push({ label: item.label, path: resolved });
  }
  return roots;
}

function defaultBrowsePath(hostHome: string): string {
  const hostParent = dirname(resolve(hostHome));
  if (hostParent && isReadableDirectory(hostParent)) return hostParent;
  const home = resolve(homedir());
  if (isReadableDirectory(home)) return home;
  return resolve(hostHome);
}

export function browseWorkspaceDirectory(options: {
  rawPath?: string | null;
  includeHidden?: boolean;
  hostHome: string;
  workspaces: readonly string[];
}): WorkspaceBrowsePayload {
  const includeHidden = Boolean(options.includeHidden);
  let target: string;
  if (options.rawPath && options.rawPath.trim()) {
    const raw = options.rawPath.trim();
    if (raw.includes("\0")) {
      throw Object.assign(new Error("Invalid directory path"), { statusCode: 400 });
    }
    const expanded = raw === "~"
      ? homedir()
      : raw.startsWith("~/") || raw.startsWith("~\\")
        ? join(homedir(), raw.slice(2))
        : raw;
    target = resolve(expanded);
  } else {
    target = defaultBrowsePath(options.hostHome);
  }
  let stat;
  try {
    stat = statSync(target);
  } catch {
    throw Object.assign(new Error(`Directory not found: ${target}`), { statusCode: 404 });
  }
  if (!stat.isDirectory()) {
    throw Object.assign(new Error(`Path is not a directory: ${target}`), { statusCode: 400 });
  }
  let rawEntries;
  try {
    rawEntries = readdirSync(target, { withFileTypes: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw Object.assign(new Error(`Cannot read directory: ${message}`), { statusCode: 403 });
  }
  const dirs: Array<{ name: string; fullPath: string }> = [];
  for (const entry of rawEntries) {
    if (!includeHidden && entry.name.startsWith(".")) continue;
    const fullPath = join(target, entry.name);
    if (entry.isDirectory() || (entry.isSymbolicLink() && isReadableDirectory(fullPath))) {
      dirs.push({ name: entry.name, fullPath });
    }
  }
  dirs.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  const truncated = dirs.length > MAX_BROWSE_ENTRIES;
  const visible = truncated ? dirs.slice(0, MAX_BROWSE_ENTRIES) : dirs;
  const isRegistered = (candidate: string) => options.workspaces.some(ws => sameBoardHome(ws, candidate));
  const entries: WorkspaceBrowseEntry[] = visible.map(item => ({
    name: item.name,
    path: item.fullPath,
    hasHerdrBots: existsSync(join(item.fullPath, ".herdr-bots")),
    hasGit: existsSync(join(item.fullPath, ".git")),
    registered: isRegistered(item.fullPath),
    hasChildren: hasSubdirectory(item.fullPath, includeHidden),
  }));
  const parentDir = dirname(target);
  return {
    path: target,
    name: basename(target) || target,
    parent: parentDir && parentDir !== target ? parentDir : null,
    hasHerdrBots: existsSync(join(target, ".herdr-bots")),
    hasGit: existsSync(join(target, ".git")),
    registered: isRegistered(target),
    includeHidden,
    truncated,
    roots: buildQuickRoots(options.hostHome),
    entries,
  };
}
