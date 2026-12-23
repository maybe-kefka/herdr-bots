// src/adapters/agy.ts
import { createHash } from "node:crypto";
import { existsSync, readdirSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
function hasAgentsFile(dir) {
  return statSync(join(dir, "AGENTS.md"), { throwIfNoEntry: false })?.isFile() ?? false;
}
function isInside(parent, child) {
  const rel = relative(parent, child);
  return rel === "" || !rel.startsWith("..") && !isAbsolute(rel);
}
function mirrorLabel(target) {
  const prefix = basename(target).replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "dir";
  const hash = createHash("sha256").update(target).digest("hex").slice(0, 8);
  return `${prefix}-${hash}`;
}
function addAccessibleDir(directory, added, cwd, bundleDir, copies, seen, skip) {
  const target = resolve(directory);
  if (!existsSync(target) || !statSync(target).isDirectory()) return;
  if (isInside(cwd, target)) return;
  if (skip?.has(target)) return;
  if (seen.has(target)) return;
  seen.add(target);
  if (added.some((path) => path === target || isInside(path, target))) return;
  if (hasAgentsFile(target)) {
    let entries;
    try {
      entries = readdirSync(target, { withFileTypes: true });
    } catch {
      return;
    }
    const mirrorDir = bundleDir ? join(bundleDir, "resources", mirrorLabel(target)) : null;
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.name === ".git") continue;
      const childPath = join(target, entry.name);
      const info = statSync(childPath, { throwIfNoEntry: false });
      if (entry.isDirectory()) {
        addAccessibleDir(childPath, added, cwd, bundleDir, copies, seen, skip);
      } else if (mirrorDir && info?.isFile() && !["AGENTS.md", "AGENTS.local.md", "memory.local.md"].includes(entry.name)) {
        copies.push({ source: childPath, destination: join(mirrorDir, entry.name) });
      }
    }
    return;
  }
  added.push(target);
}
function addSkillRoot(directory, added, cwd, bundleDir, copies, seen) {
  const target = resolve(directory);
  if (!existsSync(target) || !statSync(target).isDirectory()) return;
  if (statSync(join(target, "SKILL.md"), { throwIfNoEntry: false })?.isFile()) {
    addAccessibleDir(target, added, cwd, bundleDir, copies, seen);
    return;
  }
  let children = [];
  try {
    children = readdirSync(target, { withFileTypes: true }).filter((entry) => entry.isDirectory() && entry.name !== ".git").map((entry) => join(target, entry.name));
  } catch {
    return;
  }
  if (children.length === 0) {
    addAccessibleDir(target, added, cwd, bundleDir, copies, seen);
    return;
  }
  for (const child of children) addAccessibleDir(child, added, cwd, bundleDir, copies, seen);
}
function build({ bot, launch, context, mode, cwd, trust, repoContext, team, planSinglePromptFile }) {
  const args = [];
  const notes = [];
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
  const bundleDir = promptPlan.path ? dirname(promptPlan.path) : null;
  const added = [];
  const copies = [];
  const seen = /* @__PURE__ */ new Set();
  if (bundleDir) added.push(bundleDir);
  const skillRoots = new Set(context.skillPaths.map((skillPath) => {
    const info = statSync(skillPath, { throwIfNoEntry: false });
    return resolve(info?.isFile() ? dirname(skillPath) : skillPath);
  }));
  for (const sourceDir of [bot.dir, team?.dir, repoContext?.exists ? repoContext.dir : null]) {
    if (sourceDir) addAccessibleDir(sourceDir, added, cwd, bundleDir, copies, seen, skillRoots);
  }
  for (const skillPath of context.skillPaths) {
    const info = statSync(skillPath, { throwIfNoEntry: false });
    const directory = info?.isFile() ? dirname(skillPath) : skillPath;
    addSkillRoot(directory, added, cwd, bundleDir, copies, seen);
  }
  for (const directory of added) {
    args.push("--add-dir", directory);
  }
  if (mode === "ro") {
    args.push("--mode", "plan");
  }
  const composed = promptPlan.composed ? { ...promptPlan.composed, ...copies.length ? { resourceCopies: copies } : {} } : null;
  return {
    args,
    composedPrompt: composed,
    notes,
    env: { AGY_CLI_DISABLE_AUTO_UPDATE: "true" }
  };
}
var agy_default = {
  name: "agy",
  binary: "agy",
  capabilities: ["model", "thinking", "prompt-file", "skill-index", "add-dir", "plan-mode", "project-trust-grant"],
  build
};
export {
  agy_default as default
};
