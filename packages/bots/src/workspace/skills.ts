import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, isAbsolute, join } from "node:path";
import type {
  BotDefinition,
  HomeInput,
  SettingsInput,
  RepoContext,
  TeamMember,
} from "../types.js";
import { isInsideBotsHome, isInsideDir, safeJoinInside } from "./repo-docs.js";
import { resolveBotsPaths } from "./paths.js";
import { hasSkillFile, resolveEffectiveSkills, type SkillEntry, type SkillSource } from "./skill-discovery.js";
import {
  buildContextSubjectStack,
  skillSourceSpec,
  type SkillSourceSpec,
  type ContextSubject,
  type ContextSubjectStack,
} from "./context-subjects.js";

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

export interface ResolveSkillsFromStackOptions {
  cwd?: string;
  settings?: SettingsInput;
  includeBotsSkill: boolean;
  extraSkillDirs?: readonly string[];
  inheritCwdContext: boolean;
  homeOpts?: HomeInput;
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

function addSkillSpec(
  selected: Array<{ path: string; source: SkillSource }>,
  missing: string[],
  spec: SkillSourceSpec,
  source: SkillSource,
): void {
  if (spec.mode === "select") {
    addSkills(selected, missing, [spec.dir], [...spec.names], source);
    return;
  }
  addSkills(selected, missing, [...spec.roots], spec.filter, source);
}

function addContextSubjectSkills(
  selected: Array<{ path: string; source: SkillSource }>,
  missing: string[],
  subject: ContextSubject,
  source: SkillSource,
  rootDir?: string,
): void {
  addSkillSpec(selected, missing, skillSourceSpec(subject, rootDir), source);
}

export function resolveSkillsFromStack(
  stack: ContextSubjectStack,
  options: ResolveSkillsFromStackOptions,
): ResolvedSkills {
  const settings = options.settings ?? {};
  const paths = resolveBotsPaths(options.homeOpts);
  const selected: Array<{ path: string; source: SkillSource }> = [];
  const missingSkillPaths: string[] = [];

  if (options.includeBotsSkill && isDir(paths.botsCliSkillDir)) {
    addUniquePath(selected, missingSkillPaths, paths.botsCliSkillDir, "bots-cli");
  }

  for (const dir of options.extraSkillDirs ?? []) {
    if (!isAbsolute(dir) || dir.includes("\0") || !hasSkillFile(dir)) {
      throw new Error(`Invalid launch skill directory: ${dir}. Expected an absolute directory containing SKILL.md.`);
    }
    addUniquePath(selected, missingSkillPaths, dir, "extension");
  }

  // First effective name wins: built-in, extension, role, team, bot, repo, cwd.
  if (stack.mode === "team") {
    addContextSubjectSkills(selected, missingSkillPaths, stack.role, "role", stack.role.dir);
    addContextSubjectSkills(selected, missingSkillPaths, stack.team, "team");
  }
  addContextSubjectSkills(selected, missingSkillPaths, stack.bot, "bot");
  if (stack.repo) addContextSubjectSkills(selected, missingSkillPaths, stack.repo, "repo");

  if (options.cwd) {
    const selection = settings.skills?.cwd ??
      (options.inheritCwdContext && !isInsideBotsHome(options.cwd, options.homeOpts));
    const dir = join(options.cwd, ".agents", "skills");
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
  settings?: SettingsInput;
  team?: TeamMember | null;
  homeOpts?: HomeInput;
}): ResolvedSkills {
  const stack = buildContextSubjectStack({ bot, repoContext, settings, team });
  return resolveSkillsFromStack(stack, {
    cwd,
    settings,
    includeBotsSkill: bot.includeBotsSkill,
    inheritCwdContext: bot.inheritCwdContext,
    homeOpts,
  });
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
