import { lstatSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import type { SkillIndexEntry } from "../types.js";
import { parseSkillFrontmatter } from "./skill-frontmatter.js";

export type SkillSource = "bots-cli" | "extension" | "role" | "team" | "bot" | "repo" | "cwd";

export interface SkillEntry extends SkillIndexEntry {
  source: SkillSource;
  root: string;
  files: string[];
}

export function hasSkillFile(directory: string): boolean {
  return statSync(join(directory, "SKILL.md"), { throwIfNoEntry: false })?.isFile() ?? false;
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

function readSkillEntry(file: string, directory: string, source: SkillSource): SkillEntry {
  const location = resolve(file);
  let frontmatter: Record<string, string> = {};
  try {
    frontmatter = parseSkillFrontmatter(readFileSync(location, "utf8"));
  } catch {
    // A readable SKILL.md was expected from discovery; keep the entry visible if parsing fails.
  }
  const fallback = basename(directory);
  const root = resolve(directory);
  return {
    name: frontmatter.name || fallback,
    description: frontmatter.description || fallback,
    location,
    source,
    root,
    files: listSkillFiles(root),
  };
}

/** Read every candidate skill under one selected path without cross-layer deduplication. */
export function scanSkillPath(path: string, source: SkillSource): SkillEntry[] {
  const entries: SkillEntry[] = [];
  const target = resolve(path);
  const info = statSync(target, { throwIfNoEntry: false });
  if (!info) return entries;
  if (info.isFile()) {
    if (basename(target) === "SKILL.md") entries.push(readSkillEntry(target, dirname(target), source));
    return entries;
  }
  if (!info.isDirectory()) return entries;
  if (hasSkillFile(target)) {
    entries.push(readSkillEntry(join(target, "SKILL.md"), target, source));
    return entries;
  }
  let children;
  try {
    children = readdirSync(target, { withFileTypes: true });
  } catch {
    return entries;
  }
  for (const child of children.sort((a, b) => a.name.localeCompare(b.name))) {
    if (!child.isDirectory()) continue;
    const directory = join(target, child.name);
    if (hasSkillFile(directory)) entries.push(readSkillEntry(join(directory, "SKILL.md"), directory, source));
  }
  return entries;
}

export function discoverSkillEntries(
  selected: Array<{ path: string; source: SkillSource }>,
): SkillEntry[] {
  const entries: SkillEntry[] = [];
  const seenNames = new Set<string>();
  for (const { path, source } of selected) {
    for (const entry of scanSkillPath(path, source)) {
      if (seenNames.has(entry.name)) continue;
      seenNames.add(entry.name);
      entries.push(entry);
    }
  }
  return entries;
}

/** Resolve selected paths to unique effective skills, omitting non-empty roots whose skills were all shadowed. */
export function resolveEffectiveSkills(
  selected: Array<{ path: string; source: SkillSource }>,
): { entries: SkillEntry[]; skillPaths: string[] } {
  const entries: SkillEntry[] = [];
  const skillPaths: string[] = [];
  const seenNames = new Set<string>();
  for (const { path, source } of selected) {
    const candidates = scanSkillPath(path, source);
    let keptAny = false;
    for (const entry of candidates) {
      if (seenNames.has(entry.name)) continue;
      seenNames.add(entry.name);
      entries.push(entry);
      keptAny = true;
    }
    if (candidates.length === 0 || keptAny) skillPaths.push(path);
  }
  return { entries, skillPaths };
}

export function discoverSkillsFromPaths(skillPaths: string[]): SkillEntry[] {
  return discoverSkillEntries(skillPaths.map((path) => ({ path, source: "bot" as const })));
}
