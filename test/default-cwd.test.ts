import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { buildCliCommand } from "../dist/adapters/index.js";
import { buildLaunchPlan, initBot, setupHome } from "../dist/runner/index.js";
import { getBot } from "../dist/workspace/registry.js";
import { PACKAGE_ROOT, resolveBotsPaths } from "../dist/workspace/paths.js";
import { encodeRepoPath, resolveRepoContext } from "../dist/workspace/repo-docs.js";
import { initTeam } from "../dist/workspace/teams.js";

const SKILL_CLI = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "bots.mjs");

function baseEnv(overrides: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of Object.keys(env)) {
    if (/^BOTS_/i.test(key) || key === "HERDR_BOTS_HOME" || /^HC_/i.test(key)) delete env[key];
  }
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) delete env[key];
    else env[key] = value;
  }
  return env;
}

function tempRoot(t: TestContext, prefix = "hb-default-cwd-"): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

function cli(args: string[], options: { cwd: string; env?: NodeJS.ProcessEnv }) {
  return spawnSync(process.execPath, [SKILL_CLI, ...args], {
    cwd: options.cwd,
    env: options.env ?? baseEnv(),
    encoding: "utf8",
    timeout: 30000,
  });
}

function json(args: string[], options: { cwd: string; env?: NodeJS.ProcessEnv }) {
  const res = cli([...args, "--json"], options);
  assert.equal(res.status, 0, `${args.join(" ")}\n${res.stderr}\n${res.stdout}`);
  return JSON.parse(res.stdout);
}

function writeConfig(metaDir: string, value: unknown): void {
  writeFileSync(join(metaDir, "config.local.jsonc"), JSON.stringify(value));
}

function writeEchoTool(botDir: string): void {
  mkdirSync(join(botDir, "tools"), { recursive: true });
  writeFileSync(
    join(botDir, "tools", "echo.mjs"),
    "export default { name: \"echo\", description: \"Echo cwd\", mode: \"ro\", inputSchema: { type: \"object\" }, run: (_input, ctx) => ctx.cwd };\n",
  );
}

function writeSkill(dir: string, name: string, description: string): void {
  mkdirSync(join(dir, "skills", name), { recursive: true });
  writeFileSync(join(dir, "skills", name, "SKILL.md"), `---\nname: ${name}\ndescription: ${description}\n---\n# ${name}\n`);
}

function writeSmokeAdapter(metaDir: string, marker: string): void {
  const adapters = join(metaDir, "adapters");
  mkdirSync(adapters, { recursive: true });
  const script = `require('node:fs').writeFileSync(${JSON.stringify(marker)}, process.cwd())`;
  writeFileSync(join(adapters, "smoke.mjs"), `export default {
  name: "smoke", binary: process.execPath, capabilities: ["sessions"],
  build: ({ context, sessionsDir }) => ({
    args: ["-e", ${JSON.stringify(script)}, context.promptFiles[0].path],
    sessionsDir,
  }),
};\n`);
}

test("project root defaults to caller cwd and only non-session tools accept a bot directory override", t => {
  const root = tempRoot(t);
  const project = join(root, "project");
  mkdirSync(project);
  const { metaDir } = setupHome({ homeDir: project });
  const bot = initBot("worker", { homeOpts: project, callerCwd: project, mode: "rw" });
  writeEchoTool(bot.dir);
  const cwdSkill = join(project, ".agents", "skills", "cwd-skill");
  mkdirSync(cwdSkill, { recursive: true });
  writeFileSync(join(cwdSkill, "SKILL.md"), "---\nname: cwd-skill\ndescription: Cwd skill\n---\n# Cwd\n");
  const marker = join(root, "run-cwd.txt");
  writeSmokeAdapter(metaDir, marker);
  writeConfig(metaDir, { trustedRoots: [project], defaults: { launch: { cli: "smoke" } } });

  const plan = json(["resolve", "worker", "--no-board"], { cwd: project });
  assert.equal(plan.home, project);
  assert.equal(plan.cwd, project);
  assert.equal(plan.repoContext, null);
  assert.equal(plan.config.skills.cwd, false);
  assert.equal(plan.cliCommand.trust.matchedRoot, realpathSync.native(project));
  assert.ok(!plan.cliCommand.context.skillPaths.includes(join(project, ".agents", "skills")));
  assert.equal(plan.cliCommand.sessionsDir, join(project, ".herdr-bots", "runtime", "sessions", "worker"));

  const run = cli(["run", "worker", "--no-board"], { cwd: project });
  assert.equal(run.status, 0, run.stderr);
  assert.equal(readFileSync(marker, "utf8"), project);

  const tool = json(["tools", "run", "echo", "--bot", "worker", "--input", "{}"], { cwd: project });
  assert.equal(tool.data, project);

  const explicit = cli(["resolve", "worker", "--cwd", bot.dir, "--no-board"], { cwd: project });
  assert.equal(explicit.status, 1);
  assert.match(explicit.stderr, /internal \.herdr-bots directory/);
  const explicitRun = cli(["run", "worker", "--cwd", bot.dir, "--no-board"], { cwd: project });
  assert.equal(explicitRun.status, 1);
  assert.match(explicitRun.stderr, /internal \.herdr-bots directory/);
  const explicitTool = json(
    ["tools", "run", "echo", "--bot", "worker", "--cwd", bot.dir, "--input", "{}"],
    { cwd: project },
  );
  assert.equal(explicitTool.data, bot.dir);
});

test("target repository run/resolve and non-session skills/tools default to caller cwd with explicit override", t => {
  const root = tempRoot(t);
  const home = join(root, "workspace");
  const repo = join(root, "target repo");
  mkdirSync(home);
  mkdirSync(repo);
  const { metaDir } = setupHome({ homeDir: home });
  const bot = initBot("worker", { homeOpts: home, callerCwd: home, mode: "rw" });
  writeEchoTool(bot.dir);
  const marker = join(root, "run-cwd.txt");
  writeSmokeAdapter(metaDir, marker);
  writeConfig(metaDir, { trustedRoots: [repo], defaults: { launch: { cli: "smoke" } } });
  initTeam(resolveBotsPaths(home), "crew", "worker", true);

  const repoContext = resolveRepoContext({ cwd: repo, homeOpts: home })!;
  writeSkill(repoContext.dir, "repo-skill", "Repo skill");
  mkdirSync(join(repoContext.dir, "tools"), { recursive: true });
  writeFileSync(
    join(repoContext.dir, "tools", "repotool.mjs"),
    "export default { name: \"repotool\", description: \"Repo tool\", mode: \"ro\", inputSchema: { type: \"object\" }, run: () => \"repo\" };\n",
  );
  const cwdSkill = join(repo, ".agents", "skills", "cwd-skill");
  mkdirSync(cwdSkill, { recursive: true });
  writeFileSync(join(cwdSkill, "SKILL.md"), "---\nname: cwd-skill\ndescription: Cwd skill\n---\n# Cwd\n");

  const plan = json(["resolve", "worker", "--home", home, "--no-board"], { cwd: repo });
  assert.equal(plan.cwd, repo);
  assert.equal(plan.repoContext.dir, repoContext.dir);
  assert.equal(plan.repoContext.exists, true);
  assert.equal(plan.config.skills.cwd, true);
  assert.equal(plan.cliCommand.trust.matchedRoot, realpathSync.native(repo));
  assert.ok(plan.cliCommand.context.skillPaths.includes(join(repo, ".agents", "skills")));
  assert.ok(plan.cliCommand.context.skillPaths.includes(plan.repoContext.skillsDir));
  assert.equal(dirname(plan.cliCommand.sessionsDir), join(metaDir, "runtime", "sessions", "borrowed"));
  assert.ok(plan.cliCommand.sessionsDir.endsWith("--worker"));
  assert.equal(plan.childEnvVars.BOTS_CURRENT_REPO, repoContext.repoRoot);

  const run = cli(["run", "worker", "--home", home, "--no-board"], { cwd: repo });
  assert.equal(run.status, 0, run.stderr);
  assert.equal(readFileSync(marker, "utf8"), repo);

  const skills = json(["skills", "ls", "--bot", "worker", "--home", home], { cwd: repo });
  const skillNames = skills.map((skill: { name: string }) => skill.name);
  assert.ok(skillNames.includes("repo-skill"));
  assert.ok(skillNames.includes("cwd-skill"));
  const tools = json(["tools", "ls", "--bot", "worker", "--home", home], { cwd: repo });
  const toolNames = tools.map((tool: { name: string }) => tool.name);
  assert.ok(toolNames.includes("echo"));
  assert.ok(toolNames.includes("repotool"));
  const toolRun = json(["tools", "run", "echo", "--bot", "worker", "--home", home, "--input", "{}"], { cwd: repo });
  assert.equal(toolRun.data, repo);

  const teamPlan = json(["team", "resolve", "crew", "--home", home, "--no-board"], { cwd: repo });
  assert.equal(teamPlan.cwd, repo);
  assert.equal(teamPlan.cliCommand.sessionsDir, join(metaDir, "runtime", "sessions", "teams", "crew", teamPlan.team.runId, teamPlan.team.role));

  const override = cli(["resolve", "worker", "--home", home, "--cwd", bot.dir, "--no-board"], { cwd: repo });
  assert.equal(override.status, 1);
  assert.match(override.stderr, /internal \.herdr-bots directory/);
  const overrideSkills = json(["skills", "ls", "--bot", "worker", "--home", home, "--cwd", bot.dir], { cwd: repo });
  const overrideNames = overrideSkills.map((skill: { name: string }) => skill.name);
  assert.ok(!overrideNames.includes("cwd-skill"));
  assert.ok(!overrideNames.includes("repo-skill"));
  const overrideTool = json(
    ["tools", "run", "echo", "--bot", "worker", "--home", home, "--cwd", bot.dir, "--input", "{}"],
    { cwd: repo },
  );
  assert.equal(overrideTool.data, bot.dir);
});

test("personal workspace -g defaults to caller cwd with personal repoContext and cwd context", t => {
  const root = tempRoot(t);
  const user = join(root, "user home");
  const project = join(root, "project");
  mkdirSync(user);
  mkdirSync(project);
  const env = baseEnv({ HOME: user, USERPROFILE: user });
  assert.equal(cli(["setup", "-g", "--ignore-repos"], { cwd: project, env }).status, 0);
  const meta = join(user, ".herdr-bots");
  const init = cli(["init", "worker", "-g", "--mode", "rw"], { cwd: meta, env });
  assert.equal(init.status, 0, init.stderr);
  const botDir = join(meta, "bots", "worker");
  writeEchoTool(botDir);
  const marker = join(root, "run-cwd.txt");
  writeSmokeAdapter(meta, marker);
  writeConfig(meta, { trustedRoots: [project], defaults: { launch: { cli: "smoke" } } });
  const cwdSkill = join(project, ".agents", "skills", "cwd-skill");
  mkdirSync(cwdSkill, { recursive: true });
  writeFileSync(join(cwdSkill, "SKILL.md"), "---\nname: cwd-skill\ndescription: Cwd skill\n---\n# Cwd\n");
  const repoDir = join(meta, "repos", encodeRepoPath(project));
  writeSkill(repoDir, "repo-skill", "Repo skill");
  mkdirSync(join(repoDir, "tools"), { recursive: true });
  writeFileSync(
    join(repoDir, "tools", "repotool.mjs"),
    "export default { name: \"repotool\", description: \"Repo tool\", mode: \"ro\", inputSchema: { type: \"object\" }, run: () => \"repo\" };\n",
  );

  const plan = json(["resolve", "worker", "-g", "--no-board"], { cwd: project, env });
  assert.equal(plan.home, user);
  assert.equal(plan.botHome, user);
  assert.equal(plan.bot.dir, botDir);
  assert.equal(plan.cwd, project);
  assert.equal(plan.repoContext.dir, repoDir);
  assert.equal(plan.repoContext.exists, true);
  assert.equal(plan.config.skills.cwd, true);
  assert.equal(plan.cliCommand.trust.matchedRoot, realpathSync.native(project));
  assert.ok(plan.cliCommand.context.skillPaths.includes(join(project, ".agents", "skills")));
  assert.ok(plan.cliCommand.context.skillPaths.includes(join(repoDir, "skills")));
  assert.equal(plan.childEnvVars.BOTS_CURRENT_REPO, realpathSync.native(project));

  const run = cli(["run", "worker", "-g", "--no-board"], { cwd: project, env });
  assert.equal(run.status, 0, run.stderr);
  assert.equal(readFileSync(marker, "utf8"), project);

  const skills = json(["skills", "ls", "--bot", "worker", "-g"], { cwd: project, env });
  const skillNames = skills.map((skill: { name: string }) => skill.name);
  assert.ok(skillNames.includes("cwd-skill"));
  assert.ok(skillNames.includes("repo-skill"));
  const tools = json(["tools", "ls", "--bot", "worker", "-g"], { cwd: project, env });
  assert.ok(tools.some((tool: { name: string }) => tool.name === "repotool"));
  const toolRun = json(["tools", "run", "echo", "--bot", "worker", "-g", "--input", "{}"], { cwd: project, env });
  assert.equal(toolRun.data, project);

  const override = cli(["resolve", "worker", "-g", "--cwd", botDir, "--no-board"], { cwd: project, env });
  assert.equal(override.status, 1);
  assert.match(override.stderr, /internal \.herdr-bots directory/);
});

test("cross-repo peer defaults to caller cwd, repoContext, session root and cwd context", t => {
  const root = tempRoot(t);
  const caller = join(root, "caller workspace");
  const peer = join(root, "peer workspace");
  const repo = join(root, "repo");
  for (const dir of [caller, peer, repo]) mkdirSync(dir);
  const { metaDir: callerMeta } = setupHome({ homeDir: caller });
  const { metaDir: peerMeta } = setupHome({ homeDir: peer });
  initBot("worker", { homeOpts: caller, callerCwd: caller, mode: "rw" });
  const peerBot = initBot("worker", { homeOpts: peer, callerCwd: peer, mode: "rw" });
  writeEchoTool(peerBot.dir);
  writeSkill(peerBot.dir, "peer-skill", "Peer skill");
  writeFileSync(join(callerMeta, "peers.jsonc"), JSON.stringify({ peers: { partner: peer } }));
  const marker = join(root, "run-cwd.txt");
  writeSmokeAdapter(callerMeta, marker);
  writeConfig(callerMeta, { trustedRoots: [repo], defaults: { launch: { cli: "smoke" } } });
  const repoContext = resolveRepoContext({ cwd: repo, homeOpts: caller })!;
  writeSkill(repoContext.dir, "repo-skill", "Repo skill");
  mkdirSync(join(repoContext.dir, "tools"), { recursive: true });
  writeFileSync(
    join(repoContext.dir, "tools", "repotool.mjs"),
    "export default { name: \"repotool\", description: \"Repo tool\", mode: \"ro\", inputSchema: { type: \"object\" }, run: () => \"repo\" };\n",
  );
  const cwdSkill = join(repo, ".agents", "skills", "cwd-skill");
  mkdirSync(cwdSkill, { recursive: true });
  writeFileSync(join(cwdSkill, "SKILL.md"), "---\nname: cwd-skill\ndescription: Cwd skill\n---\n# Cwd\n");

  const plan = json(["resolve", "partner:worker", "--home", caller, "--no-board"], { cwd: repo });
  assert.equal(plan.isExternalPeer, true);
  assert.equal(plan.botHome, peer);
  assert.equal(plan.bot.dir, peerBot.dir);
  assert.equal(plan.cwd, repo);
  assert.equal(plan.repoContext.dir, repoContext.dir);
  assert.equal(plan.repoContext.exists, true);
  assert.equal(plan.config.skills.cwd, true);
  assert.equal(plan.cliCommand.trust.matchedRoot, realpathSync.native(repo));
  assert.ok(plan.cliCommand.context.skillPaths.includes(join(repo, ".agents", "skills")));
  assert.ok(plan.cliCommand.context.skillPaths.includes(plan.repoContext.skillsDir));
  assert.ok(plan.cliCommand.context.skillPaths.includes(join(peerBot.dir, "skills")));
  assert.equal(dirname(plan.cliCommand.sessionsDir), join(callerMeta, "runtime", "sessions", "borrowed"));
  assert.ok(!plan.cliCommand.sessionsDir.startsWith(peerMeta));

  const run = cli(["run", "partner:worker", "--home", caller, "--no-board"], { cwd: repo });
  assert.equal(run.status, 0, run.stderr);
  assert.equal(readFileSync(marker, "utf8"), repo);

  const skills = json(["skills", "ls", "--bot", "partner:worker", "--home", caller], { cwd: repo });
  const skillNames = skills.map((skill: { name: string }) => skill.name);
  assert.ok(skillNames.includes("peer-skill"));
  assert.ok(skillNames.includes("repo-skill"));
  assert.ok(skillNames.includes("cwd-skill"));
  const toolRun = json(
    ["tools", "run", "echo", "--bot", "partner:worker", "--home", caller, "--input", "{}"],
    { cwd: repo },
  );
  assert.equal(toolRun.data, repo);
  const tools = json(["tools", "ls", "--bot", "partner:worker", "--home", caller], { cwd: repo });
  const toolNames = tools.map((tool: { name: string }) => tool.name);
  assert.ok(toolNames.includes("echo"));
  assert.ok(toolNames.includes("repotool"));

  const override = cli(
    ["resolve", "partner:worker", "--home", caller, "--cwd", peerBot.dir, "--no-board"],
    { cwd: repo },
  );
  assert.equal(override.status, 1);
  assert.match(override.stderr, /internal \.herdr-bots directory/);
});

test("buildLaunchPlan and buildCliCommand without cwd use the caller directory instead of bot.dir", async t => {
  const root = tempRoot(t);
  const workspace = join(root, "workspace");
  const repo = join(root, "repo");
  mkdirSync(workspace);
  mkdirSync(repo);
  const { metaDir } = setupHome({ homeDir: workspace });
  initBot("worker", { homeOpts: workspace, callerCwd: workspace, mode: "rw" });
  const cwdSkill = join(repo, ".agents", "skills", "cwd-skill");
  mkdirSync(cwdSkill, { recursive: true });
  writeFileSync(join(cwdSkill, "SKILL.md"), "---\nname: cwd-skill\ndescription: Cwd skill\n---\n# Cwd\n");
  writeConfig(metaDir, { defaults: { launch: { cli: "codex" } } });
  const previous = process.cwd();
  process.chdir(repo);
  t.after(() => process.chdir(previous));

  const bot = getBot("worker", workspace);
  const launch = {
    cli: "codex", provider: null, model: null, thinking: null, fallback: [], matchedBy: "defaults", sourceFile: null,
  };
  const command = await buildCliCommand(bot, launch, { homeOpts: workspace, settings: { trust: "always" } });
  assert.ok(command.args.some(arg =>
    arg.includes(`projects={${JSON.stringify(realpathSync.native(repo))}={trust_level="trusted"}}`)));
  assert.ok(!command.args.some(arg =>
    arg.includes(`projects={${JSON.stringify(realpathSync.native(bot.dir))}`)));
  assert.ok(command.context.skillPaths.includes(join(repo, ".agents", "skills")));

  const plan = await buildLaunchPlan("worker", { homeOpts: workspace, board: false });
  assert.equal(plan.cwd, repo);
  assert.equal(plan.repoContext?.repoRoot, realpathSync.native(repo));
  assert.ok(plan.cliCommand.context.skillPaths.includes(join(repo, ".agents", "skills")));
});

test("--cwd help documents caller current directory defaults for run, resolve, skills and tools", t => {
  const root = tempRoot(t);
  for (const args of [
    ["resolve", "--help"],
    ["run", "--help"],
    ["team", "resolve", "--help"],
    ["skills", "ls", "--help"],
    ["tools", "ls", "--help"],
  ]) {
    const res = cli(args, { cwd: root });
    assert.equal(res.status, 0, `${args.join(" ")}\n${res.stderr}`);
    assert.match(res.stdout, /--cwd <dir>/, args.join(" "));
    assert.match(res.stdout, /current directory/i, `${args.join(" ")} missing caller directory default`);
    assert.doesNotMatch(res.stdout, /bot director(y|ies)/i, `${args.join(" ")} still mentions bot directory default`);
  }
});

test("borrowed Pi session paths follow real cwd and task boundaries without changing native subdirectories", async t => {
  const root = tempRoot(t);
  const home = join(root, "workspace");
  const other = join(root, "workspace-other");
  const nested = join(home, "project");
  const alias = join(home, "outside");
  setupHome({ homeDir: home });
  const sessionsDir = join(home, ".herdr-bots", "runtime", "sessions");
  initBot("worker", { homeOpts: home, callerCwd: home });
  mkdirSync(other);
  mkdirSync(nested);
  symlinkSync(other, alias, "junction");
  const sessions = async (cwd: string, taskId?: string) => {
    const plan = await buildLaunchPlan("worker", { homeOpts: home, cwd, taskId, board: false, cli: "pi" });
    const { args, sessionsDir } = plan.cliCommand;
    assert.equal(args[args.indexOf("--session-dir") + 1], sessionsDir);
    return sessionsDir!;
  };
  assert.equal(await sessions(nested), join(sessionsDir, "worker"));
  const external = await sessions(alias);
  assert.equal(dirname(external), join(sessionsDir, "borrowed"));
  assert.equal(await sessions(other), external);
  assert.notEqual(await sessions(root), external);
  const bound = await sessions(other, "task-1");
  assert.equal(dirname(bound), join(sessionsDir, "borrowed"));
  assert.notEqual(bound, await sessions(other, "task-2"));
  assert.notEqual(bound, await sessions(root, "task-1"));
});
