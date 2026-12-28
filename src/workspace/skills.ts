import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, isAbsolute, join } from "node:path";
import type {
  BotDefinition,
  HomeInput,
  LocalSettings,
  RepoContext,
  TeamMember,
} from "../types.js";
import { isInsideBotsHome, isInsideDir, safeJoinInside } from "./repo-docs.js";
import { resolveBotsPaths } from "./paths.js";
import { hasSkillFile, resolveEffectiveSkills, type SkillEntry, type SkillSource } from "./skill-discovery.js";

export { discoverSkillsFromPaths } from "./skill-discovery.js";
export { parseSkillFrontmatter } from "./skill-frontmatter.js";
export { hasSkillFile };
export type { SkillEntry, SkillSource };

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

  if (team) {
    const roleSkillPaths = team.roleSkillPaths ?? (team.roleSkills ?? [])
      .map((skill) => join(team.dir, "roles", team.role, "skills", skill));
    const rolePaths = new Set(roleSkillPaths);
    for (const skillPath of roleSkillPaths) {
      addUniquePath(selected, missingSkillPaths, skillPath, "role");
    }
    for (const skillPath of team.skillPaths) {
      if (!rolePaths.has(skillPath)) addUniquePath(selected, missingSkillPaths, skillPath, "team");
    }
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

  const effective = resolveEffectiveSkills(selected);
  return {
    entries: effective.entries,
    skillPaths: effective.skillPaths,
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

