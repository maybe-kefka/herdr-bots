import { lstatSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import type { SkillIndexEntry } from "../types.js";
import { parseSkillFrontmatter } from "./skill-frontmatter.js";

export type SkillSource = "bots-cli" | "bot" | "repo" | "cwd" | "team";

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

export function discoverSkillEntries(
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

export function discoverSkillsFromPaths(skillPaths: string[]): SkillEntry[] {
  return discoverSkillEntries(skillPaths.map((path) => ({ path, source: "bot" as const })));
}
