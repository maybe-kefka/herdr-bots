// src/adapters/agy.ts
import { createHash } from "node:crypto";
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";

// src/tools/prompt.ts
function xmlEscape(value) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
function renderAvailableTools(tools) {
  if (tools.length === 0) return "";
  const entries = tools.map(
    (tool) => [
      "  <tool>",
      `    <name>${xmlEscape(tool.name)}</name>`,
      `    <mode>${xmlEscape(tool.mode)}</mode>`,
      `    <description>${xmlEscape(tool.description)}</description>`,
      "  </tool>"
    ].join("\n")
  );
  return [
    "<available_tools>",
    "Run `bots tools show <name>` for the full JSON Schema and `bots tools run <name>` to execute a tool when a task matches its description. Tools marked ro may run in any mode; rw tools require a writable session.",
    ...entries,
    "</available_tools>",
    ""
  ].join("\n");
}

// src/workspace/prompt-sections.ts
var PROMPT_SECTION_TAGS = {
  session: "session_rules",
  bot: "bot_instructions",
  "bot-memory": "bot_local_memory",
  repo: "repo_memory",
  team: "team_instructions",
  "team-local": "team_local_instructions",
  role: "role_instructions",
  "role-local": "role_local_instructions"
};
function xmlEscape2(value) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
function renderPromptSection(source, body) {
  const tag = PROMPT_SECTION_TAGS[source.layer];
  return `<${tag} source="${xmlEscape2(source.path)}">
${body}
</${tag}>`;
}

// src/workspace/skill-frontmatter.ts
function parseSkillFrontmatter(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
  if (!match) return {};
  const fields = {};
  const lines = match[1].split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const kv = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(lines[i]);
    if (!kv) continue;
    const key = kv[1];
    let value = kv[2].trim();
    if (/^[>|][+-]?$/.test(value) || value === "") {
      const folded = value.startsWith(">");
      const parts = [];
      while (i + 1 < lines.length && /^\s+/.test(lines[i + 1])) {
        i++;
        const line = lines[i].trim();
        if (line) parts.push(line);
      }
      value = parts.join(folded || value === "" ? " " : "\n");
    } else if (value.startsWith('"') && value.endsWith('"') || value.startsWith("'") && value.endsWith("'")) {
      value = value.slice(1, -1);
    }
    fields[key] = value.replace(/\s+/g, " ").trim();
  }
  return fields;
}

// src/adapters/agy.ts
var AGY_PROMPT_BYTE_LIMIT = 2e4;
var AGY_REMIND_STEPS = 35;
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
      if (entry.name === ".git" || entry.name === "node_modules") continue;
      const childPath = join(target, entry.name);
      const info = lstatSync(childPath, { throwIfNoEntry: false });
      if (!info) continue;
      if (info.isDirectory()) {
        addAccessibleDir(childPath, added, cwd, bundleDir, copies, seen, skip);
      } else if (mirrorDir && info.isFile() && !["AGENTS.md", "AGENTS.local.md", "memory.local.md"].includes(entry.name)) {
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
function safeSkillFolderName(name, root) {
  const candidate = name.trim();
  if (/^[A-Za-z0-9._-]+$/.test(candidate) && candidate !== "." && candidate !== "..") return candidate;
  const prefix = basename(root).replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^[.-]+|[.-]+$/g, "") || "skill";
  const hash = createHash("sha256").update(`${name}\0${root}`).digest("hex").slice(0, 8);
  return `${prefix}-${hash}`;
}
function addMirroredSkill(entry, destinationRoot, copies) {
  let realRoot;
  try {
    realRoot = realpathSync(entry.root);
  } catch {
    return;
  }
  const seenDirs = /* @__PURE__ */ new Set();
  function walk(directory, prefix) {
    let realDir;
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
        let realTarget;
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
function discoverMirrorEntries(skillPaths) {
  const entries = [];
  const seenRoots = /* @__PURE__ */ new Set();
  const addSkillDir = (directory) => {
    const root = resolve(directory);
    if (seenRoots.has(root)) return;
    const skillFile = join(root, "SKILL.md");
    if (!statSync(skillFile, { throwIfNoEntry: false })?.isFile()) return;
    seenRoots.add(root);
    let name = basename(root);
    try {
      const frontmatter = parseSkillFrontmatter(readFileSync(skillFile, "utf8"));
      if (frontmatter.name) name = frontmatter.name;
    } catch {
    }
    entries.push({ name, root });
  };
  for (const skillPath of skillPaths) {
    const target = resolve(skillPath);
    const info = statSync(target, { throwIfNoEntry: false });
    if (!info) continue;
    if (info.isFile()) {
      if (basename(target) === "SKILL.md") addSkillDir(dirname(target));
      continue;
    }
    if (!info.isDirectory()) continue;
    if (statSync(join(target, "SKILL.md"), { throwIfNoEntry: false })?.isFile()) {
      addSkillDir(target);
      continue;
    }
    try {
      for (const child of readdirSync(target, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
        if (child.isDirectory()) addSkillDir(join(target, child.name));
      }
    } catch {
    }
  }
  return entries;
}
function renderSectionBlock(source) {
  return renderPromptSection(source, readFileSync(source.path, "utf8").trim());
}
function splitAgyPrompt(plan, rendered, limit = AGY_PROMPT_BYTE_LIMIT) {
  if (Buffer.byteLength(rendered, "utf8") <= limit) return [rendered];
  const open = "<herdr_bots_context>\n";
  const close = "\n</herdr_bots_context>\n";
  const wrapped = (sections) => `${open}${sections.join("\n")}${close}`;
  const chunks = [];
  let current = [];
  const flush = () => {
    if (current.length === 0) return;
    chunks.push(wrapped(current));
    current = [];
  };
  for (const source of plan.sources) {
    const section = renderSectionBlock(source);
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
  if (plan.tools?.length) {
    const toolsBlock = renderAvailableTools(plan.tools);
    const last = chunks.at(-1);
    if (last && last.endsWith(close) && Buffer.byteLength(last + toolsBlock, "utf8") <= limit) {
      chunks[chunks.length - 1] = last + toolsBlock;
    } else {
      chunks.push(toolsBlock);
    }
  }
  return chunks;
}
function shellQuote(value) {
  if (/^[a-zA-Z0-9_./:=+-]+$/.test(value)) return value;
  return `'${value.replace(/'/g, "'\\''")}'`;
}
function buildAgyHookCommand(nodePath, scriptPath, contextPath, platform = process.platform) {
  if (platform === "win32") {
    return `"%AGY_HOOK_NODE%" "%AGY_HOOK_SCRIPT%" --context "%AGY_HOOK_CONTEXT%"`;
  }
  return [shellQuote(nodePath), shellQuote(scriptPath), "--context", shellQuote(contextPath)].join(" ");
}
function build({ bot, launch, context, mode, cwd, trust, repoContext, team, home, sessionsDir, assetsDir, boardEnabled, planSinglePromptFile, renderComposedPrompt }) {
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
  const effectiveSpawn = team ? team.spawn.length === 0 ? "forbidden" : "allowed" : bot.spawn;
  const sourceDigest = createHash("sha256");
  for (const file of context.promptFiles) {
    sourceDigest.update(file.layer).update("\0").update(file.path).update("\0");
    try {
      sourceDigest.update(readFileSync(file.path));
    } catch {
      sourceDigest.update("<missing>");
    }
    sourceDigest.update("\0");
  }
  const bundleKey = JSON.stringify({
    mode,
    role: team?.role ?? bot.role,
    team: team?.team ?? null,
    teamRunId: team?.runId ?? null,
    spawn: effectiveSpawn,
    botSpawn: bot.spawn,
    home,
    boardEnabled: Boolean(boardEnabled),
    hasTools: Boolean(context.tools?.length),
    stepInterval: AGY_REMIND_STEPS,
    nodePath: process.execPath,
    assetsDir,
    cwd,
    sessionsDir,
    repoRoot: repoContext?.repoRoot ?? null,
    repoDir: repoContext?.dir ?? null,
    skillPaths: context.skillPaths,
    skills: (context.skillEntries ?? []).map(({ name, root }) => [name, root]),
    sourceDigest: sourceDigest.digest("hex"),
    tools: context.tools ?? []
  });
  const promptPlan = planSinglePromptFile({ always: true, includeSkills: false, layout: "agy", bundleKey });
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
  const promptLayers = [];
  const generatedFiles = [];
  const hookEnv = {};
  if (promptPlan.composed && bundleDir) {
    const rendered = renderComposedPrompt(promptPlan.composed);
    const slices = splitAgyPrompt(promptPlan.composed, rendered, AGY_PROMPT_BYTE_LIMIT);
    promptLayers.push({ path: promptPlan.composed.outputPath, content: slices[0] });
    for (let index = 1; index < slices.length; index += 1) {
      const layerDir = join(bundleDir, "layers", `layer-${index}`);
      promptLayers.push({ path: join(layerDir, "AGENTS.md"), content: slices[index] });
      if (!added.includes(layerDir)) added.push(layerDir);
    }
    const mirroredNames = /* @__PURE__ */ new Set();
    const skillEntries = (context.skillEntries ?? []).map(({ name, root }) => ({ name, root }));
    const knownSkillRoots = new Set(skillEntries.map((entry) => resolve(entry.root)));
    for (const entry of discoverMirrorEntries(context.skillPaths)) {
      const root = resolve(entry.root);
      if (knownSkillRoots.has(root)) continue;
      knownSkillRoots.add(root);
      skillEntries.push(entry);
    }
    for (const entry of skillEntries) {
      if (mirroredNames.has(entry.name)) continue;
      mirroredNames.add(entry.name);
      const destinationRoot = join(bundleDir, ".agents", "skills", safeSkillFolderName(entry.name, entry.root));
      addMirroredSkill(entry, destinationRoot, copies);
    }
    const agentsDir = join(bundleDir, ".agents");
    const contextPath = join(agentsDir, "session-context.json");
    const hooksPath = join(agentsDir, "hooks.json");
    const hookScriptPath = join(assetsDir, "agy-hook.mjs");
    if (process.platform === "win32") {
      hookEnv.AGY_HOOK_NODE = process.execPath;
      hookEnv.AGY_HOOK_SCRIPT = hookScriptPath;
      hookEnv.AGY_HOOK_CONTEXT = contextPath;
    }
    const sessionContext = {
      bot: bot.name,
      role: team?.role ?? bot.role,
      team: team?.team ?? null,
      mode,
      spawn: effectiveSpawn,
      home,
      boardEnabled: Boolean(boardEnabled),
      hasTools: Boolean(context.tools?.length),
      stepInterval: AGY_REMIND_STEPS
    };
    const hookCommand = buildAgyHookCommand(process.execPath, hookScriptPath, contextPath);
    const hooksConfig = {
      "herdr-bots": {
        PreInvocation: [{ type: "command", command: hookCommand, timeout: 10 }],
        PreToolUse: [{
          matcher: "invoke_subagent|define_subagent|run_workflow|swarm|run_command",
          hooks: [{ type: "command", command: hookCommand, timeout: 10 }]
        }]
      }
    };
    generatedFiles.push(
      { path: contextPath, content: `${JSON.stringify(sessionContext, null, 2)}
` },
      { path: hooksPath, content: `${JSON.stringify(hooksConfig, null, 2)}
` }
    );
  }
  for (const directory of added) {
    args.push("--add-dir", directory);
  }
  if (mode === "ro") {
    args.push("--mode", "plan");
  }
  const composed = promptPlan.composed ? {
    ...promptPlan.composed,
    ...copies.length ? { resourceCopies: copies } : {},
    ...promptLayers.length ? { promptLayers } : {},
    ...generatedFiles.length ? { generatedFiles } : {}
  } : null;
  return {
    args,
    composedPrompt: composed,
    notes,
    env: { AGY_CLI_DISABLE_AUTO_UPDATE: "true", ...hookEnv }
  };
}
var agy_default = {
  name: "agy",
  binary: "agy",
  capabilities: ["model", "thinking", "prompt-file", "skills", "add-dir", "plan-mode", "project-trust-grant"],
  build
};
export {
  AGY_PROMPT_BYTE_LIMIT,
  AGY_REMIND_STEPS,
  buildAgyHookCommand,
  agy_default as default,
  splitAgyPrompt
};
