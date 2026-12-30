import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { buildCliCommand, renderComposedPrompt } from "../dist/adapters/index.js";
import { buildAgyHookCommand, buildAgyHookConfig } from "../dist/adapters/agy.js";
import { materializeComposedPrompt } from "../dist/runner/prompt.js";
import { buildLaunchPlan, initBot, setupHome } from "../dist/runner/index.js";
import { PACKAGE_ROOT, resolveBotsPaths } from "../dist/workspace/paths.js";
import { getBot } from "../dist/workspace/registry.js";
import { writeRepoDoc } from "../dist/workspace/repo-docs.js";
import { initTeam } from "../dist/workspace/teams.js";

const HOOK_SCRIPT = join(PACKAGE_ROOT, "assets", "agy-hook.mjs");

function tempRoot(t: TestContext, prefix: string): string {
  const root = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

function cleanHookEnv(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of Object.keys(env)) {
    if (/^BOTS_/i.test(key) || key === "HERDR_BOTS_HOME" || /^HC_/i.test(key)) delete env[key];
  }
  return { ...env, ...extra };
}

function runHook(payload: unknown, options: { args?: string[]; cwd?: string; env?: NodeJS.ProcessEnv } = {}) {
  const input = typeof payload === "string" ? payload : JSON.stringify(payload);
  const res = spawnSync(process.execPath, [HOOK_SCRIPT, ...(options.args ?? [])], {
    input,
    encoding: "utf8",
    env: cleanHookEnv(options.env),
    cwd: options.cwd,
    timeout: 15000,
  });
  assert.equal(res.error, undefined);
  assert.equal(res.status, 0, res.stderr);
  assert.equal(res.stderr, "");
  return res.stdout.trim() ? JSON.parse(res.stdout) : null;
}

function writeSkill(root: string, name: string, description: string, body = "# " + name + "\n") {
  mkdirSync(root, { recursive: true });
  writeFileSync(join(root, "SKILL.md"), "---\nname: " + name + "\ndescription: " + description + "\n---\n" + body);
}

function writeContext(dir: string, overrides: Record<string, unknown> = {}) {
  const contextDir = join(dir, ".agents");
  mkdirSync(contextDir, { recursive: true });
  const contextPath = join(contextDir, "session-context.json");
  writeFileSync(contextPath, JSON.stringify({
    bot: "worker",
    role: "developer",
    team: "iteration",
    mode: "ro",
    spawn: "true",
    home: "/tmp/herdr-home",
    ...overrides,
  }, null, 2));
  return { contextDir, contextPath };
}

test("AGY plans native skill mirrors and hooks read-only, then materializes cleanly", async t => {
  const root = tempRoot(t, "hb-agy-native-");
  const home = join(root, "home");
  const repo = join(root, "repo");
  const outside = join(root, "outside-secret.txt");
  mkdirSync(home, { recursive: true });
  mkdirSync(repo, { recursive: true });
  writeFileSync(outside, "secret\n");
  setupHome({ homeDir: home, ignoreRepos: true });
  initBot("worker", { homeOpts: home, callerCwd: home, mode: "rw", spawn: true });
  const botDir = join(home, ".herdr-bots", "bots", "worker");
  writeFileSync(join(botDir, "AGENTS.md"), "# Worker\n");
  const alphaDir = join(botDir, "skills", "alpha");
  writeSkill(alphaDir, "alpha", "Bot alpha skill", "# Alpha\n");
  mkdirSync(join(alphaDir, "references"), { recursive: true });
  writeFileSync(join(alphaDir, "references", "guide.md"), "alpha guide\n");
  mkdirSync(join(alphaDir, "scripts"), { recursive: true });
  writeFileSync(join(alphaDir, "scripts", "run.sh"), "#!/bin/sh\necho alpha\n", { mode: 0o755 });
  mkdirSync(join(alphaDir, ".git"), { recursive: true });
  writeFileSync(join(alphaDir, ".git", "config"), "git-data\n");
  mkdirSync(join(alphaDir, "node_modules", "dep"), { recursive: true });
  writeFileSync(join(alphaDir, "node_modules", "dep", "index.js"), "dep\n");
  symlinkSync(outside, join(alphaDir, "escape.md"));
  writeRepoDoc({
    repo,
    file: "skills/alpha/SKILL.md",
    content: "---\nname: alpha\ndescription: Repo alpha shadow\n---\n# Repo Alpha\n",
    homeOpts: home,
  });
  writeRepoDoc({
    repo,
    file: "skills/repo-skill/SKILL.md",
    content: "---\nname: repo-skill\ndescription: Repo helper\n---\n# Repo\n",
    homeOpts: home,
  });
  writeSkill(join(repo, ".agents", "skills", "cwd-skill"), "cwd-skill", "Cwd helper", "# Cwd\n");
  mkdirSync(join(botDir, "tools"), { recursive: true });
  writeFileSync(join(botDir, "tools", "echo.mjs"),
    "export default { name: \"echo\", description: \"Echo helper\", mode: \"ro\", inputSchema: { type: \"object\" }, run: () => \"ok\" };\n");

  const plan = await buildLaunchPlan("worker", { homeOpts: home, cwd: repo, cli: "agy", board: false });
  const composed = plan.cliCommand.composedPrompt!;
  assert.ok(composed);
  assert.equal(composed.skills, undefined);
  assert.equal(composed.promptLayers?.length, 1, "under the byte limit keeps one prompt layer");
  const bundleDir = dirname(composed.outputPath);
  assert.equal(existsSync(join(bundleDir, ".agents")), false, "resolve must not write .agents");
  assert.equal(existsSync(join(bundleDir, "layers")), false, "resolve must not write layers");
  assert.equal(existsSync(join(bundleDir, "resources")), false, "resolve must not write resources");

  const rendered = renderComposedPrompt(composed);
  assert.ok(rendered.includes("<herdr_bots_context>"));
  assert.ok(rendered.includes("<session_rules source="));
  assert.ok(rendered.includes("<bot_instructions source="));
  assert.ok(rendered.includes("<available_tools>"));
  assert.ok(rendered.includes("<name>echo</name>"));
  assert.equal(rendered.includes("<available_skills>"), false);

  const copies = composed.resourceCopies ?? [];
  const alphaSkillCopy = copies.find(copy => copy.destination === join(bundleDir, ".agents", "skills", "alpha", "SKILL.md"));
  assert.ok(alphaSkillCopy);
  assert.equal(alphaSkillCopy.source, join(alphaDir, "SKILL.md"), "first visible skill wins duplicate names");
  assert.ok(copies.some(copy => copy.destination === join(bundleDir, ".agents", "skills", "alpha", "references", "guide.md")));
  assert.ok(copies.some(copy => copy.destination === join(bundleDir, ".agents", "skills", "alpha", "scripts", "run.sh")));
  assert.ok(copies.some(copy => copy.destination === join(bundleDir, ".agents", "skills", "bots-cli", "SKILL.md")));
  assert.ok(copies.some(copy => copy.destination === join(bundleDir, ".agents", "skills", "repo-skill", "SKILL.md")));
  assert.ok(copies.some(copy => copy.destination === join(bundleDir, ".agents", "skills", "cwd-skill", "SKILL.md")));
  assert.ok(copies.every(copy => !copy.destination.includes("node_modules")));
  assert.ok(copies.every(copy => !copy.destination.includes(".git")));
  assert.ok(copies.every(copy => !copy.destination.endsWith("escape.md")));
  assert.ok(copies.every(copy => !existsSync(copy.destination)), "resolve must not copy resources");
  const addedDirs = plan.cliCommand.args.flatMap((arg, index) => arg === "--add-dir" ? [plan.cliCommand.args[index + 1]] : []);
  assert.equal(addedDirs.filter(dir => dir === bundleDir).length, 1);
  assert.ok(addedDirs.every(dir => !dir.includes(join("layers", "layer-"))));

  mkdirSync(join(bundleDir, ".agents", "skills", "stale"), { recursive: true });
  writeFileSync(join(bundleDir, ".agents", "skills", "stale", "SKILL.md"), "stale\n");
  mkdirSync(join(bundleDir, "layers", "layer-9"), { recursive: true });
  writeFileSync(join(bundleDir, "layers", "layer-9", "AGENTS.md"), "stale layer\n");
  mkdirSync(join(bundleDir, "resources"), { recursive: true });
  writeFileSync(join(bundleDir, "resources", "stale.txt"), "stale resource\n");
  materializeComposedPrompt(composed);

  assert.equal(existsSync(join(bundleDir, ".agents", "skills", "stale", "SKILL.md")), false);
  assert.equal(existsSync(join(bundleDir, "layers", "layer-9", "AGENTS.md")), false);
  assert.equal(existsSync(join(bundleDir, "resources", "stale.txt")), false);
  const hookState = join(bundleDir, ".agents", "hook-state-test.json");
  writeFileSync(hookState, "{\"conversation\":true}\n");
  const inFlightTemp = join(bundleDir, ".agents", "session-context.json.00000000-0000-0000-0000-000000000000.tmp");
  writeFileSync(inFlightTemp, "in flight\n");
  materializeComposedPrompt(composed);
  assert.equal(existsSync(hookState), false, "stale hook state is pruned");
  assert.equal(readFileSync(inFlightTemp, "utf8"), "in flight\n", "concurrent atomic temp files are not pruned");
  rmSync(inFlightTemp, { force: true });
  assert.equal(readFileSync(join(bundleDir, "AGENTS.md"), "utf8"), rendered);
  assert.ok(readFileSync(join(bundleDir, ".agents", "skills", "alpha", "SKILL.md"), "utf8").includes("Bot alpha skill"));
  assert.equal(readFileSync(join(bundleDir, ".agents", "skills", "alpha", "references", "guide.md"), "utf8"), "alpha guide\n");
  assert.equal(readFileSync(join(bundleDir, ".agents", "skills", "alpha", "scripts", "run.sh"), "utf8"), "#!/bin/sh\necho alpha\n");
  if (process.platform !== "win32") {
    assert.ok((statSync(join(bundleDir, ".agents", "skills", "alpha", "scripts", "run.sh")).mode & 0o111) !== 0);
  }
  assert.equal(existsSync(join(bundleDir, ".agents", "skills", "alpha", "escape.md")), false);
  assert.equal(existsSync(join(bundleDir, ".agents", "skills", "alpha", ".git", "config")), false);
  assert.equal(existsSync(join(bundleDir, ".agents", "skills", "alpha", "node_modules", "dep", "index.js")), false);

  const hooks = JSON.parse(readFileSync(join(bundleDir, ".agents", "hooks.json"), "utf8"));
  assert.deepEqual(Object.keys(hooks), ["herdr-bots"]);
  const hook = hooks["herdr-bots"];
  assert.deepEqual(Object.keys(hook), ["SessionStart", "PreToolUse"]);
  assert.deepEqual(hook.SessionStart, hook.PreToolUse[0].hooks);
  assert.equal(hook.PreToolUse.length, 1);
  assert.equal(hook.PreToolUse[0].matcher, "invoke_subagent|define_subagent|run_workflow|swarm|run_command|ask_question|schedule|write_file|edit_file");
  assert.equal(hook.PreToolUse[0].hooks.length, 1);
  const hookCommand = hook.PreToolUse[0].hooks[0].command;
  assert.equal(typeof hookCommand, "string");
  assert.ok(hookCommand.includes("agy-hook.mjs"));
  assert.ok(hookCommand.includes("--context"));
  assert.ok(hookCommand.includes(join(bundleDir, ".agents", "session-context.json")));
  const sessionContext = JSON.parse(readFileSync(join(bundleDir, ".agents", "session-context.json"), "utf8"));
  assert.deepEqual(sessionContext, {
    bot: "worker",
    role: "worker",
    team: null,
    mode: "rw",
    spawn: "true",
    home,
  });
});

test("AGY delegates only cwd and same-checkout ancestor AGENTS.md to native discovery", async t => {
  const home = tempRoot(t, "hb-agy-native-rules-");
  mkdirSync(join(home, ".git"));
  setupHome({ homeDir: home });
  initBot("worker", { homeOpts: home, callerCwd: home });
  const botDir = getBot("worker", home).dir;
  const project = join(home, "project");
  const child = join(project, "child");
  mkdirSync(child, { recursive: true });
  writeFileSync(join(project, "AGENTS.md"), "PROJECT_RULES\n");
  writeFileSync(join(botDir, "AGENTS.md"), "BOT_RULES\n");
  writeFileSync(join(botDir, "AGENTS.local.md"), "LOCAL_RULES\n");
  const alias = join(home, "alias");
  symlinkSync(child, alias, "junction");
  const options = { homeOpts: home, cli: "agy", board: false };
  for (const cwd of [project, child, alias]) {
    const { cliCommand } = await buildLaunchPlan("worker", { ...options, cwd });
    const composed = cliCommand.composedPrompt!;
    assert.deepEqual(cliCommand.context.promptFiles.map(file => file.layer), ["session", "bot", "bot-memory"]);
    assert.deepEqual(composed.sources.map(file => file.layer), ["session", "bot", "bot-memory"]);
    assert.equal(cliCommand.inlineSessionRules, undefined);
    const content = composed.promptLayers![0].content;
    assert.equal(content, renderComposedPrompt(composed));
    assert.match(content, /<session_rules source=/);
    assert.match(content, /<bot_local_memory source=.*>\nLOCAL_RULES/);
    assert.match(content, /<bot_instructions source=.*>\nBOT_RULES/);
    assert.doesNotMatch(content, /PROJECT_RULES/);
  }

  writeFileSync(join(child, ".git"), "gitdir: ../worktree\n");
  for (const cwd of [child, home]) {
    const { cliCommand } = await buildLaunchPlan("worker", { ...options, cwd });
    assert.match(cliCommand.composedPrompt!.promptLayers![0].content, /<bot_instructions source=.*>\nBOT_RULES/);
  }
  await assert.rejects(buildLaunchPlan("worker", { ...options, cwd: botDir }), /internal \.herdr-bots directory/);
});

test("AGY filters native rules before splitting local, repo, team and role instructions", async t => {
  const home = tempRoot(t, "hb-agy-native-layers-");
  setupHome({ homeDir: home });
  initBot("writer", { homeOpts: home, callerCwd: home });
  initTeam(resolveBotsPaths(home), "crew", "writer", true);
  const botDir = getBot("writer", home).dir;
  rmSync(join(botDir, "AGENTS.md"), { force: true });
  const project = join(home, "project");
  mkdirSync(project, { recursive: true });
  writeFileSync(join(project, "AGENTS.md"), "NATIVE_BOT\n");
  writeFileSync(join(botDir, "AGENTS.local.md"), "LOCAL_BOT\n" + "m".repeat(11000));
  writeRepoDoc({ repo: home, content: "REPO_RULES\n" + "r".repeat(11000), homeOpts: home });
  const options = { homeOpts: home, team: "crew", repo: home, cli: "agy", board: false };
  const plan = await buildLaunchPlan("", { ...options, cwd: project });
  const composed = plan.cliCommand.composedPrompt!;
  assert.deepEqual(composed.sources.map(file => file.layer), ["session", "bot-memory", "repo", "team", "role"]);
  const layers = composed.promptLayers!;
  assert.ok(layers.length >= 2);
  materializeComposedPrompt(composed);
  const combined = layers.map(layer => readFileSync(layer.path, "utf8")).join("\n");
  assert.doesNotMatch(combined, /NATIVE_BOT|<bot_instructions/);
  for (const marker of ["<session_rules ", "LOCAL_BOT", "REPO_RULES", "<team_instructions ", "<role_instructions "]) {
    assert.equal(combined.split(marker).length, 2, marker);
  }

  const roleDir = dirname(composed.sources.find(file => file.layer === "role")!.path);
  writeFileSync(join(roleDir, "AGENTS.local.md"), "LOCAL_ROLE\n");
  const fromRole = await buildLaunchPlan("", { ...options, cwd: project });
  assert.ok(fromRole.cliCommand.composedPrompt!.sources.some(file => file.layer === "role-local"));
  materializeComposedPrompt(fromRole.cliCommand.composedPrompt!);
  const combinedRole = fromRole.cliCommand.composedPrompt!.promptLayers!
    .map(layer => readFileSync(layer.path, "utf8")).join("\n");
  assert.match(combinedRole, /LOCAL_ROLE/);
  await assert.rejects(buildLaunchPlan("", { ...options, cwd: roleDir }), /internal \.herdr-bots directory/);
});

test("AGY session inputs select distinct bundle paths and preserve sibling bundles", async t => {
  const root = tempRoot(t, "hb-agy-bundles-");
  const home = join(root, "home");
  const repo = join(root, "repo");
  mkdirSync(home, { recursive: true });
  mkdirSync(repo, { recursive: true });
  setupHome({ homeDir: home, ignoreRepos: true });
  initBot("worker", { homeOpts: home, callerCwd: home, mode: "rw", spawn: true });
  const botDir = join(home, ".herdr-bots", "bots", "worker");
  const rwPlan = await buildLaunchPlan("worker", { homeOpts: home, cwd: repo, cli: "agy", board: false });
  const roPlan = await buildLaunchPlan("worker", { homeOpts: home, cwd: repo, cli: "agy", mode: "ro", board: false });
  const rwComposed = rwPlan.cliCommand.composedPrompt!;
  const roComposed = roPlan.cliCommand.composedPrompt!;
  assert.notEqual(rwComposed.outputPath, roComposed.outputPath, "mode must select a distinct bundle");
  writeFileSync(join(botDir, "bot.jsonc"), JSON.stringify({ mode: "rw", spawn: false, includeBotsSkill: true }));
  const forbiddenPlan = await buildLaunchPlan("worker", { homeOpts: home, cwd: repo, cli: "agy", board: false });
  const forbiddenComposed = forbiddenPlan.cliCommand.composedPrompt!;
  assert.notEqual(forbiddenComposed.outputPath, rwComposed.outputPath, "spawn must select a distinct bundle");
  assert.notEqual(forbiddenComposed.outputPath, roComposed.outputPath);
  writeFileSync(join(botDir, "bot.jsonc"), JSON.stringify({ mode: "rw", spawn: true, includeBotsSkill: true }));
  const repeated = await buildLaunchPlan("worker", { homeOpts: home, cwd: repo, cli: "agy", board: false });
  assert.equal(repeated.cliCommand.composedPrompt!.outputPath, rwComposed.outputPath, "identical inputs stay deterministic");
  writeFileSync(join(botDir, "AGENTS.md"), "# Changed Worker Instructions\n");
  const changed = await buildLaunchPlan("worker", { homeOpts: home, cwd: repo, cli: "agy", board: false });
  assert.notEqual(changed.cliCommand.composedPrompt!.outputPath, rwComposed.outputPath, "source content must select a distinct bundle");

  materializeComposedPrompt(rwComposed);
  materializeComposedPrompt(roComposed);
  materializeComposedPrompt(forbiddenComposed);
  for (const composed of [rwComposed, roComposed, forbiddenComposed]) {
    assert.equal(existsSync(composed.outputPath), true);
    assert.equal(existsSync(join(dirname(composed.outputPath), ".agents", "session-context.json")), true);
  }
  const rwContext = JSON.parse(readFileSync(join(dirname(rwComposed.outputPath), ".agents", "session-context.json"), "utf8"));
  const roContext = JSON.parse(readFileSync(join(dirname(roComposed.outputPath), ".agents", "session-context.json"), "utf8"));
  const forbiddenContext = JSON.parse(readFileSync(join(dirname(forbiddenComposed.outputPath), ".agents", "session-context.json"), "utf8"));
  assert.equal(rwContext.mode, "rw");
  assert.equal(rwContext.spawn, "true");
  assert.equal(roContext.mode, "ro");
  assert.equal(roContext.spawn, "true");
  assert.equal(forbiddenContext.spawn, "false");
});

test("AGY context and hook recognize external-only dispatch and ignore legacy labels", async t => {
  const home = tempRoot(t, "hb-agy-spawn-");
  setupHome({ homeDir: home });
  initBot("worker", { homeOpts: home, callerCwd: home, spawn: false });
  writeFileSync(join(home, ".herdr-bots", "config.local.jsonc"), JSON.stringify({
    bots: { worker: { spawn: { global: ["helper"] } } },
  }));
  const plan = await buildLaunchPlan("worker", { homeOpts: home, cwd: home, cli: "agy", board: false });
  const prompt = plan.cliCommand.composedPrompt!;
  materializeComposedPrompt(prompt);
  const contextPath = join(dirname(prompt.outputPath), ".agents", "session-context.json");
  assert.equal(JSON.parse(readFileSync(contextPath, "utf8")).spawn, "allowlist");
  const call = { hookEventName: "PreToolUse", toolCall: { name: "swarm" } };
  const env = { BOTS_CURRENT_SPAWN: plan.childEnvVars.BOTS_CURRENT_SPAWN };
  assert.match(runHook(call, { env, cwd: home }).reason, /bots resolve/);
  for (const label of ["allowed", "forbidden"]) {
    const legacy = writeContext(join(home, label), { spawn: label });
    const args = ["--context", legacy.contextPath];
    const teamEnv = { BOTS_TEAM_SPAWN: label === "allowed" ? "" : "worker" };
    assert.match(runHook(call, { args, env: teamEnv }).reason, label === "allowed" ? /spawn=false/ : /bots resolve/);
  }
});

test("AGY normalizes Windows-reserved and case-colliding skill folder names", async t => {
  const root = tempRoot(t, "hb-agy-folders-");
  const home = join(root, "home");
  const repo = join(root, "repo");
  mkdirSync(home, { recursive: true });
  mkdirSync(repo, { recursive: true });
  setupHome({ homeDir: home, ignoreRepos: true });
  initBot("worker", { homeOpts: home, callerCwd: home, mode: "rw", spawn: true });
  const skillsRoot = join(home, ".herdr-bots", "bots", "worker", "skills");
  for (const [dir, name] of [
    ["dir-upper", "Foo"],
    ["dir-lower", "foo"],
    ["dir-reserved", "CON"],
    ["dir-trailing", "trail."],
  ]) {
    mkdirSync(join(skillsRoot, dir), { recursive: true });
    writeFileSync(join(skillsRoot, dir, "SKILL.md"), "---\nname: " + JSON.stringify(name) + "\ndescription: " + name + " skill\n---\n# " + name + "\n");
  }
  const plan = await buildLaunchPlan("worker", { homeOpts: home, cwd: repo, cli: "agy", board: false });
  const composed = plan.cliCommand.composedPrompt!;
  const bundleDir = dirname(composed.outputPath);
  const folders = new Set<string>();
  for (const copy of composed.resourceCopies ?? []) {
    if (!copy.destination.startsWith(join(bundleDir, ".agents", "skills"))) continue;
    const rest = copy.destination.slice(join(bundleDir, ".agents", "skills").length + 1);
    folders.add(rest.split(/[\\/]/)[0]);
  }
  const lower = [...folders].map(name => name.toLowerCase());
  assert.equal(new Set(lower).size, folders.size, "skill folders stay unique on case-insensitive filesystems");
  assert.ok(folders.size >= 4);
  for (const folder of folders) {
    assert.equal(folder.endsWith("."), false, "folder must not end with a dot");
    assert.equal(/^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(folder), false, "folder must not be a Windows device name");
  }
  assert.ok([...folders].some(name => /^foo-/i.test(name)), "case collision receives a stable suffix");
});

test("AGY splits prompts over 20 KB by section and preserves oversized single sections", async t => {
  const root = tempRoot(t, "hb-agy-layers-");
  const home = join(root, "home");
  const repo = join(root, "repo");
  mkdirSync(home, { recursive: true });
  mkdirSync(repo, { recursive: true });
  setupHome({ homeDir: home, ignoreRepos: true });
  initBot("writer", { homeOpts: home, callerCwd: home, mode: "rw" });
  const botDir = join(home, ".herdr-bots", "bots", "writer");
  writeFileSync(join(botDir, "AGENTS.md"), "BOT_START\n" + "a".repeat(9000) + "\nBOT_END\n");
  writeFileSync(join(botDir, "AGENTS.local.md"), "MEM_START\n" + "m".repeat(9000) + "\nMEM_END\n");
  writeRepoDoc({ repo, content: "REPO_START\n" + "r".repeat(9000) + "\nREPO_END\n", homeOpts: home });
  const plan = await buildLaunchPlan("writer", { homeOpts: home, cwd: repo, cli: "agy", board: false });
  const composed = plan.cliCommand.composedPrompt!;
  const bundleDir = dirname(composed.outputPath);
  const layers = composed.promptLayers ?? [];
  assert.ok(layers.length >= 2);
  assert.equal(layers[0].path, composed.outputPath);
  for (const layer of layers) {
    assert.ok(Buffer.byteLength(layer.content, "utf8") <= 20000, "every regular layer stays under 20 KB");
  }
  const combined = layers.map(layer => layer.content).join("\n");
  for (const marker of ["BOT_START", "BOT_END", "MEM_START", "MEM_END", "REPO_START", "REPO_END"]) {
    assert.ok(combined.includes(marker), "missing section marker " + marker);
  }
  for (const pair of [["BOT_START", "BOT_END"], ["MEM_START", "MEM_END"], ["REPO_START", "REPO_END"]]) {
    const owning = layers.filter(layer => layer.content.includes(pair[0]));
    assert.equal(owning.length, 1);
    assert.ok(owning[0].content.includes(pair[1]), "section must stay in one layer");
  }
  for (let index = 1; index < layers.length; index += 1) {
    const layerDir = join(bundleDir, "layers", "layer-" + index);
    assert.equal(layers[index].path, join(layerDir, "AGENTS.md"));
    const args = plan.cliCommand.args;
    assert.ok(args.some((arg, i) => arg === "--add-dir" && args[i + 1] === layerDir));
  }
  materializeComposedPrompt(composed);
  for (const layer of layers) {
    assert.equal(readFileSync(layer.path, "utf8"), layer.content);
  }

  writeFileSync(join(botDir, "AGENTS.md"), "OVERSIZE_START\n" + "x".repeat(24000) + "\nOVERSIZE_END\n");
  const bigPlan = await buildLaunchPlan("writer", { homeOpts: home, cwd: repo, cli: "agy", board: false });
  const bigComposed = bigPlan.cliCommand.composedPrompt!;
  const bigLayers = bigComposed.promptLayers ?? [];
  assert.ok(bigLayers.length >= 2);
  const oversized = bigLayers.find(layer => layer.content.includes("OVERSIZE_START"));
  assert.ok(oversized);
  assert.ok(oversized.content.includes("OVERSIZE_END"));
  assert.ok(oversized.content.includes("<bot_instructions"));
  assert.ok(oversized.content.includes("</bot_instructions>"));
  assert.ok(Buffer.byteLength(oversized.content, "utf8") > 20000, "oversized original section stays intact");
  assert.equal(oversized.content.includes("<session_rules"), false);
});

test("agy-hook.mjs ignores unrelated hook events without creating state", t => {
  const root = tempRoot(t, "hb-agy-hook-");
  const { contextDir, contextPath } = writeContext(root);
  const artifacts = join(root, "artifacts");
  for (const hookEventName of ["PreInvocation", "PostToolUse", "Unknown", undefined]) {
    const payload = {
      hookEventName, toolCall: { name: "swarm" }, conversationId: "test",
      invocationNum: 1, initialNumSteps: 35,
    };
    for (const artifactDirectoryPath of [artifacts, undefined]) {
      assert.deepEqual(runHook({ ...payload, artifactDirectoryPath }, { args: ["--context", contextPath] }), {});
    }
  }
  assert.equal(existsSync(artifacts), false);
  assert.deepEqual(readdirSync(contextDir), ["session-context.json"]);
});

test("agy-hook.mjs PreToolUse denies native agent tools and bare hc run coding CLIs", t => {
  const root = tempRoot(t, "hb-agy-guard-");
  const allowed = writeContext(join(root, "allowed"), { spawn: "true" });
  const forbidden = writeContext(join(root, "forbidden"), { spawn: "false" });
  for (const name of ["invoke_subagent", "define_subagent", "run_workflow", "swarm"]) {
    const allowedResult = runHook(
      { hookEventName: "PreToolUse", toolCall: { name, args: {} } },
      { args: ["--context", allowed.contextPath] }
    );
    assert.equal(allowedResult.decision, "deny");
    assert.match(allowedResult.reason, /bots resolve/);
    assert.match(allowedResult.reason, /bots run/);
    assert.match(allowedResult.reason, /bots team resolve/);
    assert.match(allowedResult.reason, /--bg --async/);
    const forbiddenResult = runHook(
      { hookEventName: "PreToolUse", toolCall: { name, args: {} } },
      { args: ["--context", forbidden.contextPath] }
    );
    assert.equal(forbiddenResult.decision, "deny");
    assert.match(forbiddenResult.reason, /spawn=false/);
    assert.match(forbiddenResult.reason, /cannot be bypassed/);
  }
  const nativeCall = { hookEventName: "PreToolUse", toolCall: { name: "swarm" } };
  const env = { BOTS_TEAM_SPAWN: "" };
  assert.match(runHook(nativeCall, { env, cwd: root }).reason, /spawn=false/);
  assert.match(runHook(nativeCall, { env, args: ["--context=" + allowed.contextPath] }).reason, /bots resolve/);
  const deniedCommands = [
    "hc run --bg -- pi --model test",
    "hc run -- agy --mode plan",
    "hc run -- codex exec hi",
    "cd /tmp && hc run --bg -- pi",
    "/usr/bin/hc run -- codex",
    "env FOO=1 hc run --bg -- agy",
    "hc run --bg -- ./pi",
    "hc run --bg -- pi bots",
    "hc run --bg pi",
    "hc run --cwd . pi --model x",
    "hc run --name probe --on local agy",
    "hc run --label a=b codex",
    "hc run --timeout 10 pi",
    "bash -c 'hc run --bg -- pi'",
    "sh -c \"hc run -- agy\"",
    "cmd /c hc run -- codex",
  ];
  for (const commandLine of deniedCommands) {
    const result = runHook(
      { hookEventName: "PreToolUse", toolCall: { name: "run_command", args: { CommandLine: commandLine } } },
      { args: ["--context", allowed.contextPath] }
    );
    assert.equal(result.decision, "deny", commandLine);
    assert.match(result.reason, /bots resolve/);
    assert.match(result.reason, /bots run/);
  }
  const allowedCommands = [
    "hc run --bg -- npm test",
    "bots run worker --cwd .",
    "node skills/herdr-bots/scripts/bots.mjs run worker",
    "hc run --bg -- node skills/herdr-bots/scripts/bots.mjs run worker",
    "hc run --bg -- npm test",
    "echo \"hc run --bg -- pi\"",
    "printf '%s' 'hc run -- agy'",
    "git commit -m \"avoid hc run -- codex\"",
    "rg -n \"hc run -- pi\" src",
    "hc run --bg -- bash -c 'npm test'",
    "hc run --bg npm test",
    "hc run reviewer 'task'",
    "hc run --help",
    "bash -c 'npm test'",
    "sh -c \"echo hc run -- pi\"",
  ];
  for (const commandLine of allowedCommands) {
    const result = runHook(
      { hookEventName: "PreToolUse", toolCall: { name: "run_command", args: { CommandLine: commandLine } } },
      { args: ["--context", allowed.contextPath] }
    );
    assert.deepEqual(result, {}, commandLine);
  }
  assert.deepEqual(runHook("{bad json", { args: ["--context", allowed.contextPath] }), {});
  assert.deepEqual(runHook({}, { args: ["--context", allowed.contextPath] }), {});
  assert.deepEqual(runHook(
    { hookEventName: "PreToolUse", toolCall: { name: "run_command", args: {} } },
    { args: ["--context", allowed.contextPath] }
  ), {});
  assert.deepEqual(runHook(
    { hookEventName: "PreToolUse", toolCall: { name: "run_command", args: { CommandLine: "" } } },
    { args: ["--context", allowed.contextPath] }
  ), {});
  assert.deepEqual(runHook(
    { hookEventName: "PreToolUse", toolCall: { name: "view_file", args: { path: "x" } } },
    { args: ["--context", allowed.contextPath] }
  ), {});
});

test("Codex disables multi_agent for every launch", async t => {
  const root = tempRoot(t, "hb-codex-spawn-");
  const home = join(root, "home");
  const repo = join(root, "repo");
  mkdirSync(home, { recursive: true });
  mkdirSync(repo, { recursive: true });
  setupHome({ homeDir: home, ignoreRepos: true });
  initBot("blocked", { homeOpts: home, callerCwd: home, spawn: false });
  initBot("open", { homeOpts: home, callerCwd: home, spawn: true });
  const launch = {
    cli: "codex", provider: null, model: null, thinking: null, fallback: [], matchedBy: "defaults", sourceFile: null,
  };
  const forbiddenCmd = await buildCliCommand(getBot("blocked", home), launch, { cwd: repo, homeOpts: home });
  const forbiddenAt = forbiddenCmd.args.indexOf("--disable");
  assert.ok(forbiddenAt >= 0);
  assert.equal(forbiddenCmd.args[forbiddenAt + 1], "multi_agent");
  const allowedCmd = await buildCliCommand(getBot("open", home), launch, { cwd: repo, homeOpts: home });
  const allowedAt = allowedCmd.args.indexOf("--disable");
  assert.ok(allowedAt >= 0, "spawn=true also disables native multi_agent");
  assert.equal(allowedCmd.args[allowedAt + 1], "multi_agent");
  assert.equal(allowedCmd.args.filter(arg => arg === "--disable").length, 1);

  initTeam(resolveBotsPaths(home), "crew", "open", true);
  const teamPlan = await buildLaunchPlan("", {
    homeOpts: home, team: "crew", cwd: repo, cli: "codex", board: false,
  });
  const teamArgs = teamPlan.cliCommand.args;
  const teamAt = teamArgs.indexOf("--disable");
  assert.ok(teamAt >= 0);
  assert.equal(teamArgs[teamAt + 1], "multi_agent");

  const fakeAllowedTeam = {
    team: "crew",
    role: "leader",
    bot: "blocked",
    mode: "rw" as const,
    spawn: ["child"],
    skills: [],
    tools: [],
    dir: home,
    runId: "12345678-1234-1234-1234-123456789abc",
    promptFiles: [],
    skillPaths: [],
  };
  const effectiveAllowed = await buildCliCommand(getBot("blocked", home), launch, {
    cwd: repo, homeOpts: home, team: fakeAllowedTeam,
  });
  const effectiveAt = effectiveAllowed.args.indexOf("--disable");
  assert.ok(effectiveAt >= 0, "allowed team role also disables native multi_agent");
  assert.equal(effectiveAllowed.args[effectiveAt + 1], "multi_agent");

  const posix = buildAgyHookCommand("/opt/node bin/node", "/tmp/skill dir/agy-hook.mjs", "/tmp/context dir/session-context.json", "linux");
  assert.ok(posix.includes("'/opt/node bin/node'"));
  assert.ok(posix.includes("'/tmp/skill dir/agy-hook.mjs'"));
  assert.ok(posix.includes("'/tmp/context dir/session-context.json'"));
  const winConfig = buildAgyHookConfig(
    "C:\\Program Files\\node.exe",
    "C:\\Users\\a b\\agy-hook.mjs",
    "C:\\Users\\a b\\session-context.json",
    "win32"
  );
  assert.equal(winConfig.command, "\"%AGY_HOOK_NODE%\" \"%AGY_HOOK_SCRIPT%\" --context \"%AGY_HOOK_CONTEXT%\"");
  assert.deepEqual(winConfig.env, {
    AGY_HOOK_NODE: "C:\\Program Files\\node.exe",
    AGY_HOOK_SCRIPT: "C:\\Users\\a b\\agy-hook.mjs",
    AGY_HOOK_CONTEXT: "C:\\Users\\a b\\session-context.json",
  });
  const windows = buildAgyHookCommand(
    "C:\\Program Files\\node.exe",
    "C:\\Users\\a b\\agy-hook.mjs",
    "C:\\Users\\a b\\session-context.json",
    "win32"
  );
  assert.equal(windows, winConfig.command);
  const posixSpecial = buildAgyHookCommand("/opt/node 100% &/node", "/tmp/a'b/agy-hook.mjs", "/tmp/c d/session-context.json", "linux");
  assert.ok(posixSpecial.includes("'/opt/node 100% &/node'"));
  assert.ok(posixSpecial.includes("'/tmp/a'\\''b/agy-hook.mjs'"));
  assert.ok(posixSpecial.includes("'/tmp/c d/session-context.json'"));
});

test("agy-hook.mjs blocks native ask, schedule, daemon commands and artifact writes with bots guidance", t => {
  const root = tempRoot(t, "hb-agy-native-boundaries-");
  const { contextPath } = writeContext(root, { spawn: "true" });
  const hook = (name: string, args: Record<string, unknown> = {}) => runHook(
    { hookEventName: "PreToolUse", toolCall: { name, args } },
    { args: ["--context", contextPath] }
  );

  const ask = hook("ask_question", { Question: "Proceed?" });
  assert.equal(ask.decision, "deny");
  assert.match(ask.reason, /bots ask/);
  assert.match(ask.reason, /\[BOARD_REPLY\]/);

  const schedule = hook("schedule", { Prompt: "later" });
  assert.equal(schedule.decision, "deny");
  assert.match(schedule.reason, /bots exec/);
  assert.match(schedule.reason, /bots ask/);

  const daemon = hook("run_command", { CommandLine: "npm run dev", IsDaemon: true });
  assert.equal(daemon.decision, "deny");
  assert.match(daemon.reason, /bots exec -- <cmd>/);
  for (const args of [
    { CommandLine: "npm run dev", IsDaemon: false },
    { CommandLine: "npm run dev", IsDaemon: "true" },
    { CommandLine: "npm run dev", IsDaemon: 1 },
    { CommandLine: "npm run dev" },
  ]) {
    assert.deepEqual(hook("run_command", args), {}, JSON.stringify(args));
  }

  for (const name of ["write_file", "edit_file"]) {
    const blocked = hook(name, { Path: "report.html", ArtifactMetadata: { mimeType: "text/html" } });
    assert.equal(blocked.decision, "deny", name);
    assert.match(blocked.reason, /bots artifact add/);
    assert.deepEqual(hook(name, { Path: "report.html", Content: "plain file" }), {}, name + " ordinary");
    assert.deepEqual(hook(name, { Path: "report.html", ArtifactMetadata: null }), {}, name + " null metadata");
  }
});

test("materializeComposedPrompt honors promptLayers for standalone file layouts", t => {
  const root = tempRoot(t, "hb-prompt-layers-");
  const outputPath = join(root, "composed-custom.md");
  const extraPath = join(root, "composed-extra.md");
  materializeComposedPrompt({
    outputPath,
    sources: [],
    promptLayers: [
      { path: outputPath, content: "PRIMARY_LAYER\n" },
      { path: extraPath, content: "EXTRA_LAYER\n" },
    ],
    generatedFiles: [{ path: join(root, "generated.json"), content: "{\"ok\":true}\n" }],
  });
  assert.equal(readFileSync(outputPath, "utf8"), "PRIMARY_LAYER\n");
  assert.equal(readFileSync(extraPath, "utf8"), "EXTRA_LAYER\n");
  assert.equal(readFileSync(join(root, "generated.json"), "utf8"), "{\"ok\":true}\n");
});
