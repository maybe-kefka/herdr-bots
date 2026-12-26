import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import type {
  BotDefinition,
  HomeInput,
  LocalSettings,
  RepoContext,
  SkillIndexEntry,
  TeamMember,
} from "../types.js";
import { isInsideBotsHome, isInsideDir, safeJoinInside } from "./repo-docs.js";
import { resolveBotsPaths } from "./paths.js";

export type SkillSource = "bots-cli" | "bot" | "repo" | "cwd" | "team";

export interface SkillEntry extends SkillIndexEntry {
  source: SkillSource;
  root: string;
  files: string[];
}

export interface ResolvedSkills {
  entries: SkillEntry[];
  skillPaths: string[];
  missingSkillPaths: string[];
}

export interface SkillReadResult {
  entry: SkillEntry;
  file: string;
  relative: string;
  content: string;
}

function isDir(targetPath: string): boolean {
  return existsSync(targetPath) && statSync(targetPath).isDirectory();
}

export function hasSkillFile(directory: string): boolean {
  return statSync(join(directory, "SKILL.md"), { throwIfNoEntry: false })?.isFile() ?? false;
}

export function parseSkillFrontmatter(text: string): Record<string, string> {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
  if (!match) return {};
  const fields: Record<string, string> = {};
  const lines = match[1].split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const kv = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(lines[i]);
    if (!kv) continue;
    const key = kv[1];
    let value = kv[2].trim();
    if (/^[>|][+-]?$/.test(value) || value === "") {
      const folded = value.startsWith(">");
      const parts: string[] = [];
      while (i + 1 < lines.length && /^\s+/.test(lines[i + 1])) {
        i++;
        const line = lines[i].trim();
        if (line) parts.push(line);
      }
      value = parts.join(folded || value === "" ? " " : "\n");
    } else if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    fields[key] = value.replace(/\s+/g, " ").trim();
  }
  return fields;
}

function listSkillFiles(root: string): string[] {
  const files: string[] = [];
  function walk(directory: string, prefix: string): void {
    let entries;
    try {
      entries = readdirSync(directory, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.name === ".git") continue;
      const child = join(directory, entry.name);
      const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name;
      const info = lstatSync(child, { throwIfNoEntry: false });
      if (!info) continue;
      if (info.isDirectory()) {
        walk(child, relativePath);
      } else if (info.isFile() || info.isSymbolicLink()) {
        files.push(relativePath);
      }
    }
  }
  walk(root, "");
  return files;
}

function discoverSkillEntries(
  selected: Array<{ path: string; source: SkillSource }>,
): SkillEntry[] {
  const entries: SkillEntry[] = [];
  const seen = new Set<string>();
  function addSkill(file: string, directory: string, source: SkillSource): void {
    const location = resolve(file);
    if (seen.has(location)) return;
    seen.add(location);
    let frontmatter: Record<string, string> = {};
    try {
      frontmatter = parseSkillFrontmatter(readFileSync(location, "utf8"));
    } catch {
      // A readable SKILL.md was expected from discovery; keep the entry visible if parsing fails.
    }
    const fallback = basename(directory);
    const root = resolve(directory);
    entries.push({
      name: frontmatter.name || fallback,
      description: frontmatter.description || fallback,
      location,
      source,
      root,
      files: listSkillFiles(root),
    });
  }
  for (const { path, source } of selected) {
    const target = resolve(path);
    const info = statSync(target, { throwIfNoEntry: false });
    if (!info) continue;
    if (info.isFile()) {
      if (basename(target) === "SKILL.md") addSkill(target, dirname(target), source);
      continue;
    }
    if (!info.isDirectory()) continue;
    if (hasSkillFile(target)) {
      addSkill(join(target, "SKILL.md"), target, source);
      continue;
    }
    let children;
    try {
      children = readdirSync(target, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const child of children.sort((a, b) => a.name.localeCompare(b.name))) {
      if (!child.isDirectory()) continue;
      const directory = join(target, child.name);
      if (hasSkillFile(directory)) addSkill(join(directory, "SKILL.md"), directory, source);
    }
  }
  return entries;
}

function addUniquePath(
  selected: Array<{ path: string; source: SkillSource }>,
  missing: string[],
  targetPath: string,
  source: SkillSource,
): void {
  if (!selected.some((item) => item.path === targetPath)) {
    selected.push({ path: targetPath, source });
  }
}

function addUniqueMissing(missing: string[], targetPath: string): void {
  if (!missing.includes(targetPath)) missing.push(targetPath);
}

function addSkills(
  selected: Array<{ path: string; source: SkillSource }>,
  missing: string[],
  roots: string[],
  selection: boolean | string[] | undefined,
  source: SkillSource,
): void {
  if (!selection) return;
  if (selection === true) {
    for (const root of roots) {
      if (existsSync(root)) addUniquePath(selected, missing, root, source);
      else addUniqueMissing(missing, root);
    }
    return;
  }
  const pending = new Set(selection);
  for (const root of roots) {
    if (pending.size === 0) break;
    const directory = basename(root) === "SKILL.md" ? dirname(root) : root;
    if (hasSkillFile(directory)) {
      if (pending.delete(basename(directory))) addUniquePath(selected, missing, root, source);
      continue;
    }
    for (const name of pending) {
      const dir = join(root, name);
      if (hasSkillFile(dir)) {
        addUniquePath(selected, missing, dir, source);
        pending.delete(name);
      }
    }
  }
  for (const name of pending) {
    addUniqueMissing(missing, roots.length ? join(roots[0], name) : name);
  }
}

export function resolveSkills({
  bot,
  cwd,
  repoContext = null,
  settings = {},
  team,
  homeOpts,
}: {
  bot: BotDefinition;
  cwd?: string;
  repoContext?: RepoContext | null;
  settings?: LocalSettings;
  team?: TeamMember | null;
  homeOpts?: HomeInput;
}): ResolvedSkills {
  const paths = resolveBotsPaths(homeOpts);
  const selected: Array<{ path: string; source: SkillSource }> = [];
  const missingSkillPaths: string[] = [];

  if (bot.includeBotsSkill && isDir(paths.botsCliSkillDir)) {
    addUniquePath(selected, missingSkillPaths, paths.botsCliSkillDir, "bots-cli");
  }

  addSkills(selected, missingSkillPaths, bot.skillPaths, settings.skills?.bot, "bot");

  if (repoContext && (repoContext.skillsDir || Array.isArray(settings.skills?.repo))) {
    const dir = repoContext.skillsDir ?? join(repoContext.dir, "skills");
    addSkills(selected, missingSkillPaths, [dir], settings.skills?.repo, "repo");
  }

  if (cwd) {
    const selection = settings.skills?.cwd ?? (bot.inheritCwdContext && !isInsideBotsHome(cwd, bot.home));
    const dir = join(cwd, ".agents", "skills");
    if (selection && (Array.isArray(selection) || isDir(dir))) {
      addSkills(selected, missingSkillPaths, [dir], selection, "cwd");
    }
  }

  if (team) {
    for (const skillPath of team.skillPaths) {
      addUniquePath(selected, missingSkillPaths, skillPath, "team");
    }
  }

  return {
    entries: discoverSkillEntries(selected),
    skillPaths: selected.map((item) => item.path),
    missingSkillPaths,
  };
}

function rejectUnsafeSubpath(subpath: string): void {
  if (typeof subpath !== "string" || !subpath.trim()) {
    throw new Error("Expected a non-empty relative file path.");
  }
  if (subpath.includes("\0")) throw new Error("Skill file path must not contain NUL.");
  if (isAbsolute(subpath) || /^[A-Za-z]:[\\/]/.test(subpath) || subpath.startsWith("\\")) {
    throw new Error(`Path must be relative, got absolute path: "${subpath}"`);
  }
  if (subpath.split(/[\\/]/).some((segment) => segment === "..")) {
    throw new Error(`Path escapes target directory: "${subpath}"`);
  }
}

export function readSkillFile(entries: SkillEntry[], name: string, subpath?: string): SkillReadResult {
  const entry = entries.find((item) => item.name === name);
  if (!entry) {
    const available = [...new Set(entries.map((item) => item.name))].sort().join(", ") || "(none)";
    throw new Error(`Unknown or filtered skill "${name}". Available skills: ${available}`);
  }
  const relative = subpath === undefined ? "SKILL.md" : subpath.trim();
  rejectUnsafeSubpath(relative);
  const target = safeJoinInside(entry.root, relative);
  let realRoot: string;
  let realTarget: string;
  try {
    realRoot = realpathSync(entry.root);
    realTarget = realpathSync(target);
  } catch {
    throw new Error(`Skill file not found: ${relative} in ${name}`);
  }
  if (!isInsideDir(realTarget, realRoot)) {
    throw new Error(`Path escapes skill directory: "${relative}" in ${name}`);
  }
  if (!statSync(realTarget).isFile()) {
    throw new Error(`Skill path is not a file: ${relative} in ${name}`);
  }
  return {
    entry,
    file: target,
    relative,
    content: readFileSync(realTarget, "utf8"),
  };
}

export function discoverSkillsFromPaths(skillPaths: string[]): SkillEntry[] {
  return discoverSkillEntries(skillPaths.map((path) => ({ path, source: "bot" as const })));
}
