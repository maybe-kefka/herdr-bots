import { createHash } from "node:crypto";
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import type {
  AdapterBuildInput,
  AdapterCommand,
  AgentAdapter,
  ComposedPromptPlan,
  GeneratedFile,
  PromptFileEntry,
  PromptLayerFile,
  ResourceCopy,
  SkillListing,
} from "../types.js";
import { renderAvailableTools } from "../tools/prompt.js";
import { formatSpawnPolicy } from "../workspace/spawn-policy.js";
import {
  COMPOSED_CONTEXT_CLOSE, readPromptSection, renderComposedContext, renderSkillsSection,
} from "../workspace/prompt-sections.js";
import { discoverSkillsFromPaths } from "../workspace/skill-discovery.js";
import { agyObservability } from "./agy/observability.js";

export const AGY_PROMPT_BYTE_LIMIT = 20_000;

function hasAgentsFile(dir: string): boolean {
  return statSync(join(dir, "AGENTS.md"), { throwIfNoEntry: false })?.isFile() ?? false;
}

function bundleSources(cwd: string, files: PromptFileEntry[]): PromptFileEntry[] {
  // AGY discovers rules in the physical checkout. Saved repo memory can point
  // at another directory, including the main checkout of a linked worktree.
  const native = new Set<string>();
  try {
    let dir = realpathSync.native(cwd);
    for (;;) {
      if (hasAgentsFile(dir)) native.add(realpathSync.native(join(dir, "AGENTS.md")));
      const parent = dirname(dir);
      if (parent === dir || existsSync(join(dir, ".git"))) break;
      dir = parent;
    }
  } catch {
    // Keep sources whose native coverage cannot be confirmed.
    return files;
  }
  return files.filter(({ path }) => {
    if (basename(path) !== "AGENTS.md") return true;
    try {
      return !native.has(realpathSync.native(path));
    } catch {
      return true;
    }
  });
}

function isInside(parent: string, child: string): boolean {
  const rel = relative(parent, child);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

function mirrorLabel(target: string): string {
  const prefix = basename(target).replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "dir";
  const hash = createHash("sha256").update(target).digest("hex").slice(0, 8);
  return `${prefix}-${hash}`;
}

function addAccessibleDir(
  directory: string,
  added: string[],
  cwd: string,
  bundleDir: string | null,
  copies: ResourceCopy[],
  seen: Set<string>,
  skip?: Set<string>
): void {
  const target = resolve(directory);
  if (!existsSync(target) || !statSync(target).isDirectory()) return;
  if (isInside(cwd, target)) return;
  if (skip?.has(target)) return;
  if (seen.has(target)) return;
  seen.add(target);
  if (added.some((path) => path === target || isInside(path, target))) return;
  if (hasAgentsFile(target)) {
    // AGY automatically loads root AGENTS.md from every workspace folder. Mirror
    // root-level auxiliary files into the composed bundle and expose child
    // directories as workspace folders so instructions are not duplicated while
    // files and scripts stay reachable.
    let entries;
    try {
      entries = readdirSync(target, { withFileTypes: true });
    } catch {
      return;
    }
    const mirrorDir = bundleDir ? join(bundleDir, "resources", mirrorLabel(target)) : null;
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.name === ".git" || entry.name === "node_modules") continue;
      const childPath = join(target, entry.name);
      const info = lstatSync(childPath, { throwIfNoEntry: false });
      if (!info) continue;
      if (info.isDirectory()) {
        addAccessibleDir(childPath, added, cwd, bundleDir, copies, seen, skip);
      } else if (
        mirrorDir && info.isFile() &&
        !["AGENTS.md", "AGENTS.local.md", "memory.local.md"].includes(entry.name)
      ) {
        copies.push({ source: childPath, destination: join(mirrorDir, entry.name) });
      }
    }
    return;
  }
  added.push(target);
}

function addSkillRoot(directory: string, added: string[], cwd: string, bundleDir: string | null, copies: ResourceCopy[], seen: Set<string>): void {
  const target = resolve(directory);
  if (!existsSync(target) || !statSync(target).isDirectory()) return;
  if (statSync(join(target, "SKILL.md"), { throwIfNoEntry: false })?.isFile()) {
    addAccessibleDir(target, added, cwd, bundleDir, copies, seen);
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
    addAccessibleDir(target, added, cwd, bundleDir, copies, seen);
    return;
  }
  for (const child of children) addAccessibleDir(child, added, cwd, bundleDir, copies, seen);
}

const WINDOWS_RESERVED_SKILL_NAME = /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i;

function isWindowsReservedSkillName(name: string): boolean {
  return WINDOWS_RESERVED_SKILL_NAME.test(name.split(".")[0]);
}

function fallbackSkillFolderName(name: string, root: string): string {
  const slug = name.trim().replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^[.-]+|[.-]+$/g, "");
  const safeSlug = slug && slug !== "." && slug !== ".." && !isWindowsReservedSkillName(slug) ? slug : "skill";
  const rootSlug = basename(root).replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^[.-]+|[.-]+$/g, "");
  const prefix = rootSlug && rootSlug !== "." && rootSlug !== ".." && !isWindowsReservedSkillName(rootSlug) ? rootSlug : safeSlug;
  const hash = createHash("sha256").update(`${name}\0${root}`).digest("hex").slice(0, 8);
  return `${prefix}-${hash}`;
}

function safeSkillFolderName(name: string, root: string, used: Set<string>): string {
  const candidate = name.trim();
  const direct = /^[A-Za-z0-9._-]+$/.test(candidate) &&
    candidate !== "." && candidate !== ".." &&
    !candidate.endsWith(".") && !candidate.endsWith(" ") &&
    !isWindowsReservedSkillName(candidate);
  let folder = direct ? candidate : fallbackSkillFolderName(name, root);
  const baseName = folder.replace(/[. ]+$/g, "");
  let collision = 0;
  while (used.has(folder.toLowerCase())) {
    const hash = createHash("sha256")
      .update(`${name}\0${root}\0${collision}`)
      .digest("hex")
      .slice(0, collision === 0 ? 8 : 12);
    folder = `${baseName}-${hash}`;
    collision += 1;
  }
  used.add(folder.toLowerCase());
  return folder;
}

function addMirroredSkill(entry: Pick<SkillListing, "name" | "root">, destinationRoot: string, copies: ResourceCopy[]): void {
  let realRoot: string;
  try {
    realRoot = realpathSync(entry.root);
  } catch {
    return;
  }
  const seenDirs = new Set<string>();
  function walk(directory: string, prefix: string): void {
    let realDir: string;
    try {
      realDir = realpathSync(directory);
    } catch {
      return;
    }
    if (!isInside(realRoot, realDir) || seenDirs.has(realDir)) return;
    seenDirs.add(realDir);
    let entries;
    try {
      entries = readdirSync(directory, { withFileTypes: true });
    } catch {
      return;
    }
    for (const item of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (item.name === ".git" || item.name === "node_modules") continue;
      const child = join(directory, item.name);
      const rel = prefix ? join(prefix, item.name) : item.name;
      const info = lstatSync(child, { throwIfNoEntry: false });
      if (!info) continue;
      if (info.isSymbolicLink()) {
        let realTarget: string;
        try {
          realTarget = realpathSync(child);
        } catch {
          continue;
        }
        if (!isInside(realRoot, realTarget)) continue;
        const targetInfo = statSync(realTarget, { throwIfNoEntry: false });
        if (!targetInfo) continue;
        if (targetInfo.isDirectory()) walk(child, rel);
        else if (targetInfo.isFile()) copies.push({ source: realTarget, destination: join(destinationRoot, rel) });
        continue;
      }
      if (info.isDirectory()) walk(child, rel);
      else if (info.isFile()) copies.push({ source: child, destination: join(destinationRoot, rel) });
    }
  }
  walk(entry.root, "");
}

/** Split an AGY composed prompt at complete section boundaries when it exceeds the safe single-file byte limit. */
export function splitAgyPrompt(plan: ComposedPromptPlan, rendered: string, limit = AGY_PROMPT_BYTE_LIMIT): string[] {
  if (Buffer.byteLength(rendered, "utf8") <= limit) return [rendered];
  const close = COMPOSED_CONTEXT_CLOSE;
  const wrapped = (sections: string[]) => renderComposedContext(sections);
  const chunks: string[] = [];
  let current: string[] = [];
  const flush = () => {
    if (current.length === 0) return;
    chunks.push(wrapped(current));
    current = [];
  };
  for (const source of plan.sources) {
    const section = readPromptSection(source);
    if (Buffer.byteLength(wrapped([...current, section]), "utf8") <= limit) {
      current.push(section);
      continue;
    }
    flush();
    if (Buffer.byteLength(wrapped([section]), "utf8") <= limit) {
      current.push(section);
    } else {
      chunks.push(section);
    }
  }
  flush();
  const extraBlocks: string[] = [];
  if (plan.skills !== undefined) extraBlocks.push(renderSkillsSection(plan.skills));
  if (plan.tools?.length) extraBlocks.push(renderAvailableTools(plan.tools));
  for (const block of extraBlocks) {
    const last = chunks.at(-1);
    if (last && last.endsWith(close) && Buffer.byteLength(last + block, "utf8") <= limit) {
      chunks[chunks.length - 1] = last + block;
    } else {
      chunks.push(block);
    }
  }
  return chunks;
}

function shellQuote(value: string): string {
  if (/^[a-zA-Z0-9_./:=+-]+$/.test(value)) return value;
  return `'${value.replace(/'/g, "'\\''")}'`;
}

export function buildAgyHookConfig(
  nodePath: string,
  scriptPath: string,
  contextPath: string,
  platform: NodeJS.Platform = process.platform
): { command: string; env: Record<string, string> } {
  if (platform === "win32") {
    // Pass paths through inherited environment variables so cmd.exe metacharacters
    // and %VAR% tokens inside paths are not re-expanded by the hook command line.
    return {
      command: `"%AGY_HOOK_NODE%" "%AGY_HOOK_SCRIPT%" --context "%AGY_HOOK_CONTEXT%"`,
      env: { AGY_HOOK_NODE: nodePath, AGY_HOOK_SCRIPT: scriptPath, AGY_HOOK_CONTEXT: contextPath },
    };
  }
  return {
    command: [shellQuote(nodePath), shellQuote(scriptPath), "--context", shellQuote(contextPath)].join(" "),
    env: {},
  };
}

export function buildAgyHookCommand(
  nodePath: string,
  scriptPath: string,
  contextPath: string,
  platform: NodeJS.Platform = process.platform
): string {
  return buildAgyHookConfig(nodePath, scriptPath, contextPath, platform).command;
}

function build({ launchId, bot, spawnLabel, launch, context, mode, cwd, trust, repoContext, team, home, assetsDir, planSinglePromptFile, renderComposedPrompt }: AdapterBuildInput): AdapterCommand {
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

  const effectiveSpawn = team ? (team.spawn.length === 0 ? "false" : "allowlist") : spawnLabel ?? formatSpawnPolicy(bot.spawn);
  const sources = bundleSources(cwd, context.promptFiles);
  const sourceDigest = createHash("sha256");
  for (const file of sources) {
    sourceDigest.update(file.layer).update("\0").update(file.path).update("\0");
    try {
      sourceDigest.update(file.kind === "memory" ? file.rendered : readFileSync(file.path));
    } catch {
      sourceDigest.update("<missing>");
    }
    sourceDigest.update("\0");
  }
  const boardEnabled =
    (context.skillEntries ?? []).some((entry) => entry.name === "board-cli") ||
    context.skillPaths.some((skillPath) =>
      basename(skillPath) === "board-cli" || basename(dirname(skillPath)) === "board-cli");
  const sessionContext = {
    bot: bot.name,
    role: team?.role ?? bot.role,
    team: team?.team ?? null,
    mode,
    spawn: effectiveSpawn,
    home,
    boardEnabled,
  };
  const bundleKey = JSON.stringify({
    ...sessionContext,
    nodePath: process.execPath,
    assetsDir,
    cwd,
    repoRoot: repoContext?.repoRoot ?? null,
    repoDir: repoContext?.dir ?? null,
    skillPaths: context.skillPaths,
    skills: (context.skillEntries ?? []).map(({ name, root }) => [name, root]),
    sourceDigest: sourceDigest.digest("hex"),
    tools: context.tools ?? [],
  });
  const promptPlan = planSinglePromptFile({ always: true, includeSkills: false, layout: "agy", bundleKey });
  if (promptPlan.composed) promptPlan.composed.sources = sources;
  const bundleDir = promptPlan.path ? dirname(promptPlan.path) : null;
  const added: string[] = [];
  const copies: ResourceCopy[] = [];
  const seen = new Set<string>();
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

  const promptLayers: PromptLayerFile[] = [];
  const generatedFiles: GeneratedFile[] = [];
  const hookEnv: Record<string, string> = {};
  if (promptPlan.composed && bundleDir) {
    const rendered = renderComposedPrompt(promptPlan.composed);
    const slices = splitAgyPrompt(promptPlan.composed, rendered, AGY_PROMPT_BYTE_LIMIT);
    promptLayers.push({ path: promptPlan.composed.outputPath, content: slices[0] });
    for (let index = 1; index < slices.length; index += 1) {
      const layerDir = join(bundleDir, "layers", `layer-${index}`);
      promptLayers.push({ path: join(layerDir, "AGENTS.md"), content: slices[index] });
      if (!added.includes(layerDir)) added.push(layerDir);
    }

    const mirroredNames = new Set<string>();
    const usedSkillFolders = new Set<string>();
    const skillEntries = context.skillEntries?.length ? context.skillEntries : discoverSkillsFromPaths(context.skillPaths);
    for (const entry of skillEntries) {
      if (mirroredNames.has(entry.name)) continue;
      mirroredNames.add(entry.name);
      const folderName = safeSkillFolderName(entry.name, entry.root, usedSkillFolders);
      const destinationRoot = join(bundleDir, ".agents", "skills", folderName);
      addMirroredSkill(entry, destinationRoot, copies);
    }

    const agentsDir = join(bundleDir, ".agents");
    const contextPath = join(agentsDir, "session-context.json");
    const hooksPath = join(agentsDir, "hooks.json");
    const hookScriptPath = join(assetsDir, "agy-hook.mjs");
    const hookConfig = buildAgyHookConfig(process.execPath, hookScriptPath, contextPath);
    Object.assign(hookEnv, hookConfig.env);
    const handlers = [{ type: "command", command: hookConfig.command, timeout: 10 }];
    const hooksConfig = {
      "herdr-bots": {
        SessionStart: handlers,
        PreToolUse: [{
          matcher: "invoke_subagent|define_subagent|run_workflow|swarm|run_command|manage_task|ask_question|schedule|write_file|edit_file",
          hooks: handlers,
        }],
      },
    };
    const pluginDir = join(agentsDir, "plugins", "herdr-bots-exec");
    const pluginConfig = { name: "herdr-bots-exec" };
    const mcpConfig = {
      mcpServers: {
        "herdr-bots-exec": {
          command: process.execPath,
          args: [join(assetsDir, "agy-exec-mcp.mjs"), "--context", contextPath],
        },
      },
    };
    generatedFiles.push(
      { path: contextPath, content: `${JSON.stringify(sessionContext, null, 2)}\n` },
      { path: hooksPath, content: `${JSON.stringify(hooksConfig, null, 2)}\n` },
      { path: join(pluginDir, "plugin.json"), content: `${JSON.stringify(pluginConfig, null, 2)}\n` },
      { path: join(pluginDir, "mcp_config.json"), content: `${JSON.stringify(mcpConfig, null, 2)}\n` },
    );
  }

  for (const directory of added) {
    args.push("--add-dir", directory);
  }

  if (mode === "ro") {
    args.push("--mode", "plan");
  }

  const composed = promptPlan.composed
    ? {
        ...promptPlan.composed,
        ...(copies.length ? { resourceCopies: copies } : {}),
        ...(promptLayers.length ? { promptLayers } : {}),
        ...(generatedFiles.length ? { generatedFiles } : {}),
      }
    : null;
  return {
    args,
    composedPrompt: composed,
    notes,
    env: { AGY_CLI_DISABLE_AUTO_UPDATE: "true", AGY_HOOK_LAUNCH_ID: launchId, ...hookEnv },
  };
}

export default {
  name: "agy",
  binary: "agy",
  capabilities: ["model", "thinking", "prompt-file", "skills", "add-dir", "plan-mode", "project-trust-grant", "session-observability"],
  observability: agyObservability,
  build,
} satisfies AgentAdapter;
