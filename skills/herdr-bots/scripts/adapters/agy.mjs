// src/adapters/agy.ts
import { createHash } from "node:crypto";
import { existsSync, lstatSync as lstatSync2, readdirSync as readdirSync2, readFileSync as readFileSync2, realpathSync, statSync as statSync2 } from "node:fs";
import { basename as basename2, dirname as dirname2, isAbsolute, join as join2, relative, resolve as resolve2 } from "node:path";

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
var COMPOSED_CONTEXT_OPEN = "<herdr_bots_context>\n";
var COMPOSED_CONTEXT_CLOSE = "\n</herdr_bots_context>\n";
function renderComposedContext(sections) {
  return `${COMPOSED_CONTEXT_OPEN}${sections.join("\n")}${COMPOSED_CONTEXT_CLOSE}`;
}
function renderPromptSection(source, body) {
  const tag = PROMPT_SECTION_TAGS[source.layer];
  return `<${tag} source="${xmlEscape2(source.path)}">
${body}
</${tag}>`;
}
function renderSkillsSection(skills) {
  const entries = skills.map(
    (skill) => [
      "  <skill>",
      `    <name>${xmlEscape2(skill.name)}</name>`,
      `    <description>${xmlEscape2(skill.description)}</description>`,
      `    <location>${xmlEscape2(skill.location)}</location>`,
      "  </skill>"
    ].join("\n")
  );
  return [
    "<available_skills>",
    "Read a skill's SKILL.md only when a task matches its description; use `bots skills read <name>` and load skills progressively instead of loading every file up front.",
    ...entries,
    "</available_skills>",
    ""
  ].join("\n");
}

// src/workspace/skill-discovery.ts
import { lstatSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";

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

// src/workspace/skill-discovery.ts
function hasSkillFile(directory) {
  return statSync(join(directory, "SKILL.md"), { throwIfNoEntry: false })?.isFile() ?? false;
}
function listSkillFiles(root) {
  const files = [];
  function walk(directory, prefix) {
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
function discoverSkillEntries(selected) {
  const entries = [];
  const seen = /* @__PURE__ */ new Set();
  function addSkill(file, directory, source) {
    const location = resolve(file);
    if (seen.has(location)) return;
    seen.add(location);
    let frontmatter = {};
    try {
      frontmatter = parseSkillFrontmatter(readFileSync(location, "utf8"));
    } catch {
    }
    const fallback = basename(directory);
    const root = resolve(directory);
    entries.push({
      name: frontmatter.name || fallback,
      description: frontmatter.description || fallback,
      location,
      source,
      root,
      files: listSkillFiles(root)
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
function discoverSkillsFromPaths(skillPaths) {
  return discoverSkillEntries(skillPaths.map((path) => ({ path, source: "bot" })));
}

// src/adapters/agy.ts
var AGY_PROMPT_BYTE_LIMIT = 2e4;
var AGY_REMIND_STEPS = 35;
function hasAgentsFile(dir) {
  return statSync2(join2(dir, "AGENTS.md"), { throwIfNoEntry: false })?.isFile() ?? false;
}
function isInside(parent, child) {
  const rel = relative(parent, child);
  return rel === "" || !rel.startsWith("..") && !isAbsolute(rel);
}
function mirrorLabel(target) {
  const prefix = basename2(target).replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "dir";
  const hash = createHash("sha256").update(target).digest("hex").slice(0, 8);
  return `${prefix}-${hash}`;
}
function addAccessibleDir(directory, added, cwd, bundleDir, copies, seen, skip) {
  const target = resolve2(directory);
  if (!existsSync(target) || !statSync2(target).isDirectory()) return;
  if (isInside(cwd, target)) return;
  if (skip?.has(target)) return;
  if (seen.has(target)) return;
  seen.add(target);
  if (added.some((path) => path === target || isInside(path, target))) return;
  if (hasAgentsFile(target)) {
    let entries;
    try {
      entries = readdirSync2(target, { withFileTypes: true });
    } catch {
      return;
    }
    const mirrorDir = bundleDir ? join2(bundleDir, "resources", mirrorLabel(target)) : null;
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.name === ".git" || entry.name === "node_modules") continue;
      const childPath = join2(target, entry.name);
      const info = lstatSync2(childPath, { throwIfNoEntry: false });
      if (!info) continue;
      if (info.isDirectory()) {
        addAccessibleDir(childPath, added, cwd, bundleDir, copies, seen, skip);
      } else if (mirrorDir && info.isFile() && !["AGENTS.md", "AGENTS.local.md", "memory.local.md"].includes(entry.name)) {
        copies.push({ source: childPath, destination: join2(mirrorDir, entry.name) });
      }
    }
    return;
  }
  added.push(target);
}
function addSkillRoot(directory, added, cwd, bundleDir, copies, seen) {
  const target = resolve2(directory);
  if (!existsSync(target) || !statSync2(target).isDirectory()) return;
  if (statSync2(join2(target, "SKILL.md"), { throwIfNoEntry: false })?.isFile()) {
    addAccessibleDir(target, added, cwd, bundleDir, copies, seen);
    return;
  }
  let children = [];
  try {
    children = readdirSync2(target, { withFileTypes: true }).filter((entry) => entry.isDirectory() && entry.name !== ".git").map((entry) => join2(target, entry.name));
  } catch {
    return;
  }
  if (children.length === 0) {
    addAccessibleDir(target, added, cwd, bundleDir, copies, seen);
    return;
  }
  for (const child of children) addAccessibleDir(child, added, cwd, bundleDir, copies, seen);
}
var WINDOWS_RESERVED_SKILL_NAME = /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i;
function isWindowsReservedSkillName(name) {
  return WINDOWS_RESERVED_SKILL_NAME.test(name.split(".")[0]);
}
function fallbackSkillFolderName(name, root) {
  const slug = name.trim().replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^[.-]+|[.-]+$/g, "");
  const safeSlug = slug && slug !== "." && slug !== ".." && !isWindowsReservedSkillName(slug) ? slug : "skill";
  const rootSlug = basename2(root).replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^[.-]+|[.-]+$/g, "");
  const prefix = rootSlug && rootSlug !== "." && rootSlug !== ".." && !isWindowsReservedSkillName(rootSlug) ? rootSlug : safeSlug;
  const hash = createHash("sha256").update(`${name}\0${root}`).digest("hex").slice(0, 8);
  return `${prefix}-${hash}`;
}
function safeSkillFolderName(name, root, used) {
  const candidate = name.trim();
  const direct = /^[A-Za-z0-9._-]+$/.test(candidate) && candidate !== "." && candidate !== ".." && !candidate.endsWith(".") && !candidate.endsWith(" ") && !isWindowsReservedSkillName(candidate);
  let folder = direct ? candidate : fallbackSkillFolderName(name, root);
  const baseName = folder.replace(/[. ]+$/g, "");
  let collision = 0;
  while (used.has(folder.toLowerCase())) {
    const hash = createHash("sha256").update(`${name}\0${root}\0${collision}`).digest("hex").slice(0, collision === 0 ? 8 : 12);
    folder = `${baseName}-${hash}`;
    collision += 1;
  }
  used.add(folder.toLowerCase());
  return folder;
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
      entries = readdirSync2(directory, { withFileTypes: true });
    } catch {
      return;
    }
    for (const item of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (item.name === ".git" || item.name === "node_modules") continue;
      const child = join2(directory, item.name);
      const rel = prefix ? join2(prefix, item.name) : item.name;
      const info = lstatSync2(child, { throwIfNoEntry: false });
      if (!info) continue;
      if (info.isSymbolicLink()) {
        let realTarget;
        try {
          realTarget = realpathSync(child);
        } catch {
          continue;
        }
        if (!isInside(realRoot, realTarget)) continue;
        const targetInfo = statSync2(realTarget, { throwIfNoEntry: false });
        if (!targetInfo) continue;
        if (targetInfo.isDirectory()) walk(child, rel);
        else if (targetInfo.isFile()) copies.push({ source: realTarget, destination: join2(destinationRoot, rel) });
        continue;
      }
      if (info.isDirectory()) walk(child, rel);
      else if (info.isFile()) copies.push({ source: child, destination: join2(destinationRoot, rel) });
    }
  }
  walk(entry.root, "");
}
function renderSectionBlock(source) {
  return renderPromptSection(source, readFileSync2(source.path, "utf8").trim());
}
function splitAgyPrompt(plan, rendered, limit = AGY_PROMPT_BYTE_LIMIT) {
  if (Buffer.byteLength(rendered, "utf8") <= limit) return [rendered];
  const close = COMPOSED_CONTEXT_CLOSE;
  const wrapped = (sections) => renderComposedContext(sections);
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
  const extraBlocks = [];
  if (plan.skills !== void 0) extraBlocks.push(renderSkillsSection(plan.skills));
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
function shellQuote(value) {
  if (/^[a-zA-Z0-9_./:=+-]+$/.test(value)) return value;
  return `'${value.replace(/'/g, "'\\''")}'`;
}
function buildAgyHookConfig(nodePath, scriptPath, contextPath, platform = process.platform) {
  if (platform === "win32") {
    return {
      command: `"%AGY_HOOK_NODE%" "%AGY_HOOK_SCRIPT%" --context "%AGY_HOOK_CONTEXT%"`,
      env: { AGY_HOOK_NODE: nodePath, AGY_HOOK_SCRIPT: scriptPath, AGY_HOOK_CONTEXT: contextPath }
    };
  }
  return {
    command: [shellQuote(nodePath), shellQuote(scriptPath), "--context", shellQuote(contextPath)].join(" "),
    env: {}
  };
}
function buildAgyHookCommand(nodePath, scriptPath, contextPath, platform = process.platform) {
  return buildAgyHookConfig(nodePath, scriptPath, contextPath, platform).command;
}
function build({ bot, launch, context, mode, cwd, trust, repoContext, team, home, assetsDir, boardEnabled, planSinglePromptFile, renderComposedPrompt }) {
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
      sourceDigest.update(readFileSync2(file.path));
    } catch {
      sourceDigest.update("<missing>");
    }
    sourceDigest.update("\0");
  }
  const bundleKey = JSON.stringify({
    mode,
    role: team?.role ?? bot.role,
    team: team?.team ?? null,
    spawn: effectiveSpawn,
    botSpawn: bot.spawn,
    home,
    boardEnabled: Boolean(boardEnabled),
    hasTools: Boolean(context.tools?.length),
    stepInterval: AGY_REMIND_STEPS,
    nodePath: process.execPath,
    assetsDir,
    cwd,
    repoRoot: repoContext?.repoRoot ?? null,
    repoDir: repoContext?.dir ?? null,
    skillPaths: context.skillPaths,
    skills: (context.skillEntries ?? []).map(({ name, root }) => [name, root]),
    sourceDigest: sourceDigest.digest("hex"),
    tools: context.tools ?? []
  });
  const promptPlan = planSinglePromptFile({ always: true, includeSkills: false, layout: "agy", bundleKey });
  const bundleDir = promptPlan.path ? dirname2(promptPlan.path) : null;
  const added = [];
  const copies = [];
  const seen = /* @__PURE__ */ new Set();
  if (bundleDir) added.push(bundleDir);
  const skillRoots = new Set(context.skillPaths.map((skillPath) => {
    const info = statSync2(skillPath, { throwIfNoEntry: false });
    return resolve2(info?.isFile() ? dirname2(skillPath) : skillPath);
  }));
  for (const sourceDir of [bot.dir, team?.dir, repoContext?.exists ? repoContext.dir : null]) {
    if (sourceDir) addAccessibleDir(sourceDir, added, cwd, bundleDir, copies, seen, skillRoots);
  }
  for (const skillPath of context.skillPaths) {
    const info = statSync2(skillPath, { throwIfNoEntry: false });
    const directory = info?.isFile() ? dirname2(skillPath) : skillPath;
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
      const layerDir = join2(bundleDir, "layers", `layer-${index}`);
      promptLayers.push({ path: join2(layerDir, "AGENTS.md"), content: slices[index] });
      if (!added.includes(layerDir)) added.push(layerDir);
    }
    const mirroredNames = /* @__PURE__ */ new Set();
    const usedSkillFolders = /* @__PURE__ */ new Set();
    const skillEntries = context.skillEntries?.length ? context.skillEntries : discoverSkillsFromPaths(context.skillPaths);
    for (const entry of skillEntries) {
      if (mirroredNames.has(entry.name)) continue;
      mirroredNames.add(entry.name);
      const folderName = safeSkillFolderName(entry.name, entry.root, usedSkillFolders);
      const destinationRoot = join2(bundleDir, ".agents", "skills", folderName);
      addMirroredSkill(entry, destinationRoot, copies);
    }
    const agentsDir = join2(bundleDir, ".agents");
    const contextPath = join2(agentsDir, "session-context.json");
    const hooksPath = join2(agentsDir, "hooks.json");
    const hookScriptPath = join2(assetsDir, "agy-hook.mjs");
    const hookConfig = buildAgyHookConfig(process.execPath, hookScriptPath, contextPath);
    Object.assign(hookEnv, hookConfig.env);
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
    const hookCommand = hookConfig.command;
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
  buildAgyHookConfig,
  agy_default as default,
  splitAgyPrompt
};
