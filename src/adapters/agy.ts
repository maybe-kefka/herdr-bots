import { existsSync, readdirSync, realpathSync, statSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import type { AdapterBuildInput, AdapterCommand, AgentAdapter } from "../types.js";

function hasAgentsFile(dir: string): boolean {
  return statSync(join(dir, "AGENTS.md"), { throwIfNoEntry: false })?.isFile() ?? false;
}

function isInside(parent: string, child: string): boolean {
  const rel = relative(parent, child);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

function addAccessibleDir(directory: string, added: string[], cwd: string, skip?: Set<string>): void {
  const target = resolve(directory);
  if (!existsSync(target) || !statSync(target).isDirectory()) return;
  if (isInside(cwd, target)) return;
  if (skip?.has(target)) return;
  if (added.some((path) => path === target || isInside(path, target))) return;
  if (hasAgentsFile(target)) {
    // AGY automatically loads root AGENTS.md from every workspace folder. Only
    // enter children whose root has no AGENTS.md so composed instructions are not duplicated.
    let entries;
    try {
      entries = readdirSync(target, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (!entry.isDirectory() || entry.name === ".git") continue;
      addAccessibleDir(join(target, entry.name), added, cwd, skip);
    }
    return;
  }
  added.push(target);
}

function addSkillRoot(directory: string, added: string[], cwd: string): void {
  const target = resolve(directory);
  if (!existsSync(target) || !statSync(target).isDirectory()) return;
  if (statSync(join(target, "SKILL.md"), { throwIfNoEntry: false })?.isFile()) {
    addAccessibleDir(target, added, cwd);
    return;
  }
  let children: string[] = [];
  try {
    children = readdirSync(target, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && entry.name !== ".git")
      .map((entry) => join(target, entry.name));
  } catch {
    return;
  }
  if (children.length === 0) {
    addAccessibleDir(target, added, cwd);
    return;
  }
  for (const child of children) addAccessibleDir(child, added, cwd);
}

function build({ bot, launch, context, mode, cwd, trust, repoContext, team, planSinglePromptFile }: AdapterBuildInput): AdapterCommand {
  const args: string[] = [];
  const notes: string[] = [];

  if (launch.model) {
    args.push("--model", launch.model);
  }
  if (launch.thinking) {
    args.push("--effort", launch.thinking);
  }

  if (trust === "always") {
    args.push("--settings", JSON.stringify({ trustedWorkspaces: [realpathSync.native(cwd)] }));
  }

  const promptPlan = planSinglePromptFile({ always: true, includeSkills: true, layout: "agy" });
  const added: string[] = [];
  if (promptPlan.path) {
    const bundleDir = dirname(promptPlan.path);
    added.push(bundleDir);
  }
  const skillRoots = new Set(context.skillPaths.map((skillPath) => {
    const info = statSync(skillPath, { throwIfNoEntry: false });
    return resolve(info?.isFile() ? dirname(skillPath) : skillPath);
  }));
  for (const sourceDir of [bot.dir, team?.dir, repoContext?.exists ? repoContext.dir : null]) {
    if (sourceDir) addAccessibleDir(sourceDir, added, cwd, skillRoots);
  }
  for (const skillPath of context.skillPaths) {
    const info = statSync(skillPath, { throwIfNoEntry: false });
    const directory = info?.isFile() ? dirname(skillPath) : skillPath;
    addSkillRoot(directory, added, cwd);
  }
  for (const directory of added) {
    args.push("--add-dir", directory);
  }

  if (mode === "ro") {
    args.push("--mode", "plan");
  }

  return {
    args,
    composedPrompt: promptPlan.composed,
    notes,
    env: { AGY_CLI_DISABLE_AUTO_UPDATE: "true" },
  };
}

export default {
  name: "agy",
  binary: "agy",
  capabilities: ["model", "thinking", "prompt-file", "skill-index", "add-dir", "plan-mode", "project-trust-grant"],
  build,
} satisfies AgentAdapter;
