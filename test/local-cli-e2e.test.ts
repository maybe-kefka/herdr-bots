import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  copyFileSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync,
  rmSync, symlinkSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { PACKAGE_ROOT, encodeRepoPath } from "@herdr-bots/bots/workspace";

const skillSource = join(PACKAGE_ROOT, "skills", "herdr-bots");
const hcProbe = spawnSync(process.platform === "win32" ? "where" : "which", ["hc"], { encoding: "utf8" });
const hc = hcProbe.status === 0 ? hcProbe.stdout?.trim().split(/\r?\n/)[0] : "";
const version = JSON.parse(readFileSync(join(PACKAGE_ROOT, "package.json"), "utf8")).version;

function sandbox(t: TestContext) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "hb-cli-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const user = join(root, "user");
  const home = join(root, "project's workspace");
  const meta = join(home, ".herdr-bots");
  const skill = join(home, ".agents", "skills", "herdr-bots");
  mkdirSync(user);
  mkdirSync(home, { recursive: true });
  cpSync(skillSource, skill, { recursive: true });
  assert.equal(existsSync(join(skill, "node_modules")), false);
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: user, USERPROFILE: user };
  delete env.HERDR_BOTS_HOME;
  for (const key of Object.keys(env)) if (key.startsWith("BOTS_")) delete env[key];
  const entry = join(skill, "scripts", "bots.mjs");
  function runSkill(args: string[], options: { cwd?: string; env?: NodeJS.ProcessEnv } = {}) {
    return spawnSync(process.execPath, [entry, ...args], {
      cwd: options.cwd ?? home, env: options.env ?? env, encoding: "utf8", timeout: 30000,
    });
  }
  function bots(args: string[], options: { cwd?: string; env?: NodeJS.ProcessEnv } = {}) {
    return runSkill(args, options);
  }
  function json(args: string[], options: { cwd?: string; env?: NodeJS.ProcessEnv } = {}) {
    const result = runSkill([...args, "--json"], options);
    assert.equal(result.status, 0, `${args.join(" ")}\n${result.stderr}\n${result.stdout}`);
    return JSON.parse(result.stdout);
  }
  return { root, user, home, meta, skill, entry, env, runSkill, bots, json };
}

test("direct Node packaged Skill runs with zero project install and preserves host and legacy files", t => {
  const { root, user, home, meta, skill, entry, runSkill, json } = sandbox(t);
  const manifest = join(home, "package.json");
  const lockfile = join(home, "package-lock.json");
  const rootIgnore = join(home, ".gitignore");
  const manifestText = JSON.stringify({ name: "host-project", scripts: { bots: "echo trap" } }, null, 2);
  writeFileSync(manifest, manifestText);
  writeFileSync(lockfile, "lock\n");
  writeFileSync(rootIgnore, "custom-ignore\n");
  const versionResult = runSkill(["--version"], { cwd: root });
  assert.equal(versionResult.status, 0, versionResult.stderr);
  assert.equal(versionResult.stdout.trim(), version);
  const first = json(["setup", "--ignore-repos"], { cwd: home });
  assert.equal(first.home, home);
  assert.equal(first.metaDir, meta);
  assert.equal(existsSync(join(meta, ".gitignore")), true);
  assert.equal(existsSync(join(meta, "config.local.jsonc")), true);
  assert.equal(existsSync(join(meta, "bin")), false, "setup must not create a project bin");
  assert.equal(existsSync(join(home, "node_modules")), false);
  assert.equal(existsSync(join(user, ".local", "bin")), false);
  assert.equal(existsSync(join(user, ".local", "share", "herdr-bots", "global")), false);

  // Existing legacy project entries, config and user files survive repeated setup unchanged.
  const legacyBin = join(meta, "bin");
  mkdirSync(legacyBin, { recursive: true });
  const legacyLauncher = join(legacyBin, "bots");
  symlinkSync(entry, legacyLauncher);
  const legacyManifest = join(legacyBin, ".herdr-bots-install.json");
  writeFileSync(legacyManifest, '{"product":"herdr-bots","legacy":true}\n');
  const customConfig = join(meta, "config.local.jsonc");
  const configText = "{ // user config\n }\n";
  writeFileSync(customConfig, configText);
  const userFile = join(meta, "bots", "user-note.txt");
  mkdirSync(join(meta, "bots"), { recursive: true });
  writeFileSync(userFile, "keep\n");
  const entriesBefore = readFileSync(join(meta, ".gitignore"), "utf8");
  const second = json(["setup", "--ignore-repos"], { cwd: home });
  assert.equal(second.createdLocalConfig, false);
  assert.equal(lstatSync(legacyLauncher).isSymbolicLink(), true);
  assert.equal(readFileSync(legacyManifest, "utf8"), '{"product":"herdr-bots","legacy":true}\n');
  assert.equal(readFileSync(customConfig, "utf8"), configText);
  assert.equal(readFileSync(userFile, "utf8"), "keep\n");
  assert.equal(readFileSync(join(meta, ".gitignore"), "utf8"), entriesBefore);
  assert.equal(readFileSync(manifest, "utf8"), manifestText);
  assert.equal(readFileSync(lockfile, "utf8"), "lock\n");
  assert.equal(readFileSync(rootIgnore, "utf8"), "custom-ignore\n");
  assert.deepEqual(readdirSync(legacyBin).sort(), [".herdr-bots-install.json", "bots"]);
  assert.equal(existsSync(join(skill, "package.json")), true);
  assert.equal(runSkill(["ls", "--json"], { cwd: home }).status, 0);
});

test("direct Node works when the complete Skill lives in a Chinese, space and percent path", t => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "hb-cli-tricky-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const trickySkill = join(root, "中文 100% %pair%", "skill dir", "herdr-bots");
  mkdirSync(join(root, "中文 100% %pair%", "skill dir"), { recursive: true });
  cpSync(skillSource, trickySkill, { recursive: true });
  const project = join(root, "中文 project 100% %pair%");
  mkdirSync(project, { recursive: true });
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: join(root, "home"), USERPROFILE: join(root, "home"), pair: "expanded" };
  mkdirSync(join(root, "home"));
  delete env.HERDR_BOTS_HOME;
  const run = (args: string[]) => spawnSync(process.execPath, [join(trickySkill, "scripts", "bots.mjs"), ...args], {
    cwd: project, env, encoding: "utf8", timeout: 30000,
  });
  const ver = run(["--version"]);
  assert.equal(ver.status, 0, ver.stderr);
  assert.equal(ver.stdout.trim(), version);
  const setup = run(["setup", "--ignore-repos", "--json"]);
  assert.equal(setup.status, 0, setup.stderr);
  assert.equal(JSON.parse(setup.stdout).home, project);
  assert.equal(existsSync(join(project, ".herdr-bots", "config.local.jsonc")), true);
  assert.equal(existsSync(join(project, ".herdr-bots", "bin")), false);
  const skillText = run(["--skill"]).stdout;
  assert.ok(skillText.includes("node .agents/skills/herdr-bots/scripts/bots.mjs"));
});

function smokeWorkspace(t: TestContext) {
  const { root, home, meta, skill, entry, env, runSkill } = sandbox(t);
  const tools = join(home, "tools");
  mkdirSync(tools);
  for (const tool of ["which", "git"]) {
    symlinkSync(execFileSync("which", [tool], { encoding: "utf8" }).trim(), join(tools, tool));
  }
  if (hc) symlinkSync(hc, join(tools, "hc"));
  env.PATH = tools;
  const options = { cwd: home, env, encoding: "utf8" as const, timeout: 30000 };
  function bots(...args: string[]) {
    return execFileSync(process.execPath, [entry, ...args], options);
  }
  bots("setup", "--with-coordinator", "--ignore-repos");
  bots("init", "helper");
  const adapters = join(meta, "adapters");
  mkdirSync(adapters);
  const fixture = join(home, "agent.mjs");
  copyFileSync(join(PACKAGE_ROOT, "test/fixtures/local-cli-agent.mjs"), fixture);
  writeFileSync(join(adapters, "smoke.mjs"), `export default {
    name: "smoke", binary: process.execPath, capabilities: [],
    build: ({ bot, cwd, context }) => ({ args: [${JSON.stringify(fixture)}, bot.home, bot.name, cwd, "${version}", context.promptFiles[0].path] })
  }`);
  writeFileSync(join(meta, "config.local.jsonc"), JSON.stringify({
    bots: { implementer: { launch: { cli: "smoke" } }, coordinator: { launch: { cli: "smoke" } }, helper: { launch: { cli: "smoke" } } },
  }));
  const target = join(root, "target");
  const git = (...args: string[]) => execFileSync("git", ["-C", target, ...args], options);
  mkdirSync(target);
  git("init", "-q");
  const repoMemory = join(meta, "repos", encodeRepoPath(target), "AGENTS.md");
  return { root, home, meta, skill, entry, bots, target, git, repoMemory, options, runSkill };
}

test("setup keeps script discovery in the agent guide and leaves host scripts untouched", t => {
  const { home, skill, env, entry } = sandbox(t);
  const manifest = join(home, "package.json");
  const marker = join(home, "script-ran");
  const trap = `node -e "require('node:fs').writeFileSync('script-ran','ran')"`;
  const original = JSON.stringify({
    packageManager: "npm@10.0.0",
    scripts: { bots: trap, prebots: trap, setup: trap, other: "node .agents/skills/herdr-bots/scripts/bots.mjs" },
  }, null, 4);
  writeFileSync(manifest, original);
  const options = { cwd: home, env, encoding: "utf8" as const, timeout: 5000, input: "" };
  const cli = (...args: string[]) => execFileSync(process.execPath, [entry, ...args], options);
  const legacy = JSON.parse(cli("setup", "--with-coordinator", "--json"));
  assert.equal(legacy.createdCoordinator, true);
  assert.equal("createdConsole" in legacy, false);
  assert.equal("createdImplementer" in legacy, false);
  assert.equal("scripts" in legacy, false);
  assert.doesNotMatch(cli("setup", "--with-implementer"), /package\.json|\[y\/n\]/i);
  const removedFlag = spawnSync(process.execPath, [entry, "setup", "--with-console"], { cwd: home, env, encoding: "utf8" });
  assert.equal(removedFlag.status, 1);
  assert.match(removedFlag.stderr, /unknown option/);
  assert.equal(readFileSync(manifest, "utf8"), original);
  assert.equal(existsSync(marker), false);
  rmSync(manifest);
  const bare = JSON.parse(cli("setup", "--json"));
  assert.deepEqual(Object.keys(bare), Object.keys(legacy));
  assert.equal(existsSync(manifest), false);
  const guide = readFileSync(join(skill, "references/install-and-setup.md"), "utf8");
  const entryText = readFileSync(join(skill, "SKILL.md"), "utf8");
  assert.match(entryText, /references\/install-and-setup\.md/);
  assert.match(entryText, /explicit consent/);
  assert.match(entryText, /scripts\/bots\.mjs setup .*--with-implementer/);
  for (const text of [guide, cli("--skill")]) {
    for (const term of ["package.json", "scripts", "explicit consent", "npm run bots -- run implementer --cwd .", "--with-implementer"]) {
      assert.ok(text.includes(term), term);
    }
  }
  for (const tool of ["pnpm", "yarn", "bun"]) assert.ok(guide.includes(tool + " run bots run implementer"));
});

test("implementer setup is independent, preserves existing bots and isolates Pi sessions", t => {
  const { home, meta, skill, env, entry } = sandbox(t);
  const global = join(env.HOME!, ".local", "bin", "bots");
  const options = { cwd: home, env, encoding: "utf8" as const, timeout: 10000 };
  const bots = (...args: string[]) => execFileSync(process.execPath, [entry, ...args], options);
  const setup = (...args: string[]) => JSON.parse(bots("setup", ...args, "--json"));
  const preview = (bot: string, ...args: string[]) => JSON.parse(bots("resolve", bot, "--json", ...args));
  assert.match(bots(), /Usage: bots/);
  assert.equal(existsSync(join(meta, "runtime")), false);
  setup();
  const missing = spawnSync(process.execPath, [entry, "resolve", "implementer", "--json"], options);
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /Unknown bot "implementer"/);
  for (const shortcut of ["console", "coord", "coordinator"]) {
    const rejected = spawnSync(process.execPath, [entry, shortcut, "--resolve"], options);
    assert.equal(rejected.status, 1, shortcut);
    assert.match(rejected.stderr, /unknown option|too many arguments/);
  }
  assert.equal(setup("--with-implementer").createdImplementer, true);
  assert.equal(existsSync(join(meta, "bots/coordinator")), false);
  const both = setup("--with-implementer", "--with-coordinator");
  assert.equal(both.createdImplementer, false);
  assert.equal(both.createdCoordinator, true);
  const config = join(meta, "config.local.jsonc");
  const launch = { cli: "pi", model: "test-model", thinking: "high" };
  const settings = JSON.stringify({ bots: { implementer: { launch }, coordinator: { launch } } });
  writeFileSync(config, settings);
  const history = join(meta, "runtime/sessions/coordinator");
  mkdirSync(history, { recursive: true });
  writeFileSync(join(history, "old.jsonl"), "history");
  const legacy = join(meta, "bots/coordinator/memory.local.md");
  writeFileSync(legacy, "private");
  for (const name of ["implementer", "coordinator"]) {
    const plan = preview(name, "--cwd", home);
    assert.equal(plan.cwd, home);
    assert.equal(plan.bot.name, name);
    assert.equal(plan.childEnvVars.BOTS_CURRENT_BOT, name);
    assert.equal(plan.launch.matchedBy, "bots." + name);
    assert.equal(plan.launch.model, launch.model);
    assert.equal(plan.launch.thinking, launch.thinking);
    assert.equal(plan.bot.spawn, name === "coordinator" ? "self" : false);
    const dir = join(meta, "runtime/sessions", name);
    assert.equal(plan.cliCommand.sessionsDir, dir);
    const args = plan.cliCommand.args;
    assert.equal(args[args.indexOf("--session-dir") + 1], dir);
    assert.equal(args.includes(legacy), name === "coordinator");
    assert.ok(args.includes(join(meta, "bots", name, "AGENTS.md")));
  }
  assert.equal(existsSync(join(meta, "runtime/sessions/implementer")), false);
  assert.equal(existsSync(join(meta, "runtime/bin")), false);
  assert.equal(existsSync(global), false);
  const dir = join(meta, "bots/implementer");
  assert.equal(existsSync(join(dir, "AGENTS.local.md")), false);
  for (const file of ["AGENTS.md", "bot.jsonc"]) {
    assert.equal(readFileSync(join(dir, file), "utf8"),
      readFileSync(join(PACKAGE_ROOT, "assets/templates/implementer", file), "utf8"));
  }
  const custom = { "AGENTS.md": "custom", "AGENTS.local.md": "personal", "bot.jsonc": '{"spawn":false}' };
  for (const [file, value] of Object.entries(custom)) writeFileSync(join(dir, file), value);
  setup("--with-coordinator", "--with-implementer");
  for (const [file, value] of Object.entries(custom)) assert.equal(readFileSync(join(dir, file), "utf8"), value);
  assert.equal(readFileSync(config, "utf8"), settings);
  assert.equal(readFileSync(legacy, "utf8"), "private");
  assert.equal(readFileSync(join(history, "old.jsonl"), "utf8"), "history");
  assert.equal(preview("implementer", "--cwd", home).bot.spawn, false);
});

test("implementer launches with the caller CLI and dispatch plans address its direct owner", t => {
  const { home, meta, bots, target, options } = smokeWorkspace(t);
  assert.equal(existsSync(join(meta, "bots/implementer")), false);
  bots("setup", "--with-implementer");
  options.env.HC_TERMINAL_ID = "t123";
  for (const name of ["helper", "coordinator"]) {
    const plan = JSON.parse(bots("resolve", name, "--cwd", target, "--bg", "--async",
      "--task", "Check revision", "--scope", "verify", "--json"));
    assert.match(plan.taskEnvelope, /reply="hc send t123"/);
    assert.ok(plan.hcCommand.args.includes("owner=t123"));
    assert.equal(existsSync(plan.sessionRulesPath), false);
    const rules = plan.cliCommand.context.promptFiles[0].rendered;
    for (const marker of ["bots reply --result", "bots reply --blocked", "[BLOCKED]"]) assert.ok(rules.includes(marker), marker);
    assert.equal(rules.includes("bots run"), plan.sessionProfile.canSpawn);
  }
  bots("run", "implementer", "--cwd", target);
  assert.equal(readFileSync(join(home, "implementer.done"), "utf8"), target);
});

test("implementer and inspector templates separate execution from read-only review", () => {
  const templates = join(PACKAGE_ROOT, "skills/herdr-bots/scripts/assets/templates");
  const implementer = readFileSync(join(templates, "implementer/AGENTS.md"), "utf8");
  const inspector = readFileSync(join(templates, "inspector/AGENTS.md"), "utf8");
  assert.match(implementer, /current state.*workspace rules/i);
  assert.match(implementer, /write boundary.*preserve/i);
  assert.match(implementer, /smallest complete deliverable.*brief/i);
  assert.match(implementer, /agreed checks.*outputs.*changed files.*results.*limits/i);
  assert.doesNotMatch(implementer, /TDD|test-driven|typecheck|build|repository/i);
  assert.match(inspector, /read-only/i);
  assert.match(inspector, /files, data, behavior and deliverables.*criteria/i);
  assert.match(inspector, /facts.*assumptions/i);
  assert.match(inspector, /exact locations.*evidence/i);
  assert.match(inspector, /verdict.*gaps.*limits/i);
  assert.doesNotMatch(inspector, /review code|symbols|repository/i);
  assert.doesNotMatch(implementer, /\bL[0-3]\b/);
  const projectImplementer = readFileSync(join(PACKAGE_ROOT, ".herdr-bots/bots/implementer/AGENTS.md"), "utf8");
  assert.equal(projectImplementer, implementer);
});

test("coordinator setup installs workflow guidance and preserves workspace and personal instructions", t => {
  const { home, meta, bots } = smokeWorkspace(t);
  const shared = join(meta, "bots/coordinator/AGENTS.md");
  const personal = join(meta, "bots/coordinator/AGENTS.local.md");
  const template = readFileSync(join(PACKAGE_ROOT, "assets/templates/coordinator/AGENTS.md"), "utf8");
  assert.equal(readFileSync(shared, "utf8"), template);
  const project = readFileSync(join(PACKAGE_ROOT, ".herdr-bots/bots/coordinator/AGENTS.md"), "utf8");
  assert.equal(project, template);
  assert.match(template, /independently.*team leader/i);
  assert.match(template, /scope.*acceptance.*stop/i);
  assert.match(template, /one writer per shared target/i);
  assert.match(template, /delegate.*authoriz/i);
  assert.match(template, /verify.*deliverables[\s\S]*after acceptance.*close.*terminals/i);
  assert.doesNotMatch(template, /worktree|repository|\bL[0-3]\b|--bg --async/i);
  // 预览直接委托给项目协调器的任务。
  const task = "Merge the accepted revision into main, verify the remote SHA and stop on divergence.";
  const handoff = JSON.parse(bots("resolve", "coordinator", "--cli", "pi", "--bg", "--async",
    "--scope", "merge-check", "--task", task, "--reply-to", "t123", "--json"));
  assert.ok(handoff.taskEnvelope.startsWith("[TASK] scope=merge-check | " + task));
  assert.deepEqual(handoff.watcher.files, []);
  assert.equal(handoff.team, undefined);
  assert.ok(handoff.cliCommand.args.includes(shared));
  const delegated = handoff.cliCommand.context.promptFiles[0].rendered;
  for (const marker of ["--bg --async", "bots run", "bots reply --result", "bots reply --blocked"]) {
    assert.ok(delegated.includes(marker), marker);
  }
  const manual = bots("--skill", "--all");
  for (const marker of ["--rm", "bots close", "bots send", "[RESULT]"]) assert.ok(manual.includes(marker), marker);
  assert.equal(existsSync(personal), false);
  writeFileSync(shared, "Custom workspace workflow");
  writeFileSync(personal, "Private preference");
  bots("setup", "--with-coordinator");
  const plan = JSON.parse(bots("resolve", "coordinator", "--cwd", home, "--json"));
  const [session, ...subjects] = plan.cliCommand.context.promptFiles;
  assert.match(session.rendered, /<session_context>/);
  assert.doesNotMatch(session.rendered, /board (?:ask|inbox)|\[BOARD_REPLY\]/);
  for (const marker of ["bots skills ls", "bots tools ls", "bots tools show"]) {
    assert.ok(session.rendered.includes(marker), marker);
  }
  assert.equal(existsSync(session.path), false);
  assert.deepEqual(subjects.map(({ path }: { path: string }) => readFileSync(path, "utf8")),
    ["Custom workspace workflow", "Private preference"]);
  assert.doesNotMatch(template + project, /hc wait|hc run --bg|polling|轮询/);
});

test("local coord and its child use the caller's CLI and canonical memory in an external worktree", (t) => {
  const { root, home, meta, entry, bots, target, git, repoMemory } = smokeWorkspace(t);
  git("-c", "user.name=Smoke", "-c", "user.email=smoke@example.invalid", "commit", "--allow-empty", "-qm", "init");
  const worktree = join(root, "linked worktree");
  git("worktree", "add", "-q", "--detach", worktree);
  const runtime = join(meta, "runtime", "bin");
  const sessionBin = join(meta, "runtime", "bin-core");
  const tracked = join(meta, "bots", "coordinator", "AGENTS.md");
  const original = readFileSync(tracked, "utf8");
  for (const args of [["resolve", "coordinator"], ["resolve", "helper", "--bg"]]) {
    const plan = JSON.parse(bots(...args, "--cwd", worktree, "--json"));
    const path = plan.childEnvVars.PATH.split(delimiter);
    assert.equal(plan.botsEntry, entry);
    assert.equal(path[0], sessionBin);
    assert.equal(path.includes(runtime), false);
    assert.equal(existsSync(sessionBin), false);
    assert.equal(existsSync(runtime), false);
  }
  bots("run", "coordinator", "--cwd", worktree);
  assert.equal(existsSync(join(runtime, "bots")), true);
  assert.equal(readFileSync(join(runtime, "bots"), "utf8"), readFileSync(join(sessionBin, "bots"), "utf8"));
  for (const name of ["coordinator", "helper"]) {
    assert.equal(readFileSync(join(home, `${name}.done`), "utf8"), target);
  }
  assert.equal(readFileSync(repoMemory, "utf8"), "repo memory from coordinator");
  assert.equal(existsSync(join(meta, "repos", encodeRepoPath(worktree))), false);
  assert.equal(readFileSync(join(meta, "bots/coordinator/AGENTS.local.md"), "utf8"), "coordinator memory");
  assert.equal(readFileSync(tracked, "utf8"), original);
});

test("direct Node entrypoint provides runtime bots without any project bin", (t) => {
  const { bots, meta, target, repoMemory } = smokeWorkspace(t);
  bots("run", "helper", "--cwd", target);
  assert.equal(existsSync(join(meta, "bin")), false);
  assert.equal(existsSync(join(meta, "runtime", "bin", "bots")), true);
  assert.equal(readFileSync(repoMemory, "utf8"), "repo memory from helper");
});

for (const scenario of ["handoff", "blocked", "early exit", "silent success", "dispatch failure", "resume", "resume direct", "startup timeout", "exit while blocked"]) {
  test(`async delivery returns before readiness and handles ${scenario}`, {
    skip: hc ? false : "hc is absent from PATH",
  }, (t) => {
    const { home, meta, entry, bots, target, options } = smokeWorkspace(t);
    const name = `hb-async-${randomUUID().slice(0, 12)}`;
    const ready = join(target, "ready");
    const result = join(target, "result.md");
    const blocked = join(target, "blocked.md");
    const fixture = join(target, "agent.cjs");
    writeFileSync(fixture, `
      const fs = require("node:fs");
      const status = state => process.stdout.write("\\x1b]7501;state=" + state + ":app=fixture\\x07");
      // 就绪信号只涉及一个文件，使用 stat 轮询以适应共享主机的 inotify 配额。
      fs.watchFile("ready", { interval: 25 }, check);
      function check() {
        if (!fs.existsSync("ready")) return;
        fs.unwatchFile("ready", check);
        if (["early exit", "dispatch failure"].includes("${scenario}")) process.exit(1);
        const needsInput = ${JSON.stringify(["resume", "resume direct", "startup timeout", "exit while blocked"].includes(scenario))};
        process.stdin.on("data", data => {
          if (needsInput && data.toString().includes("continue-startup")) {
            if ("${scenario}" === "exit while blocked") process.exit(1);
            status("idle");
            status("idle");
            return;
          }
          if (!data.toString().includes("[TASK]")) return;
          status("working");
          if ("${scenario}" === "blocked") {
            status("blocked");
            return;
          }
          fs.appendFileSync("result.md", data);
          status("done");
        });
        status(needsInput ? "blocked" : "idle");
      }
      check();
    `);
    writeFileSync(join(meta, "adapters/smoke.mjs"), `export default {
      name: "smoke", binary: process.execPath, capabilities: [],
      build: () => ({ args: [${JSON.stringify(fixture)}] })
    }`);
    const direct = ["silent success", "dispatch failure", "resume direct"].includes(scenario);
    const teamLaunch = scenario === "silent success";
    if (teamLaunch) bots("team", "init", "delivery", "--bot", "helper");
    const prefix = teamLaunch ? ["team"] : [];
    const args = [teamLaunch ? "delivery" : "helper", "--cwd", target, "--bg", "--async", "--name", name, "--task", "check delivery",
      "--scope", "async-smoke"];
    if (scenario === "startup timeout") args.push("--blocked-timeout", "1");
    const ids = [name];
    try {
      if (direct) {
        // 隔离接收回报的终端，避免测试消息打进使用者的会话。
        const parent = JSON.parse(execFileSync("hc", ["run", "--bg", "--no-notify", "--json", "--",
          process.execPath, "-e", "process.stdin.resume()"], options)).address;
        ids.push(parent);
        options.env.HC_TERMINAL_ID = parent;
      } else args.push("--watch", result, "--watch", blocked);
      const preview = JSON.parse(bots(...prefix, "resolve", ...args, "--json"));
      const previewText = spawnSync(process.execPath, [entry, ...prefix, "resolve", ...args], {
        cwd: home, env: options.env, encoding: "utf8", timeout: 30000,
      });
      assert.equal(previewText.status, 0, previewText.stderr || previewText.stdout);
      assert.match(previewText.stdout, direct ? /auto-remove \(--rm\)/ : /retained \(--watch\)/);
      assert.match(preview.taskEnvelope, /Session rules: .*bots exec -- <cmd>/);
      assert.deepEqual(preview.watcher.files, direct ? [] : [result, blocked]);
      assert.equal(preview.watcher.notifyOnFailure, direct ? options.env.HC_TERMINAL_ID : undefined);
      assert.equal(existsSync(join(meta, "runtime", "bin")), false);
      const receipt = JSON.parse(bots(...prefix, "run", ...args, ...(direct ? ["--json"] : [])));
      ids.unshift(receipt.watcher);
      assert.equal(receipt.delivery, "pending");
      assert.equal(existsSync(result), false);
      const get = id => JSON.parse(execFileSync("hc", ["get", id, "--json"], options));
      if (direct) {
        const { labels } = get(receipt.target);
        assert.equal(receipt.scope, "async-smoke");
        assert.equal(receipt.owner, options.env.HC_TERMINAL_ID);
        assert.equal(receipt.bot, "helper");
        assert.equal(receipt.role, labels.role);
        assert.equal(receipt.mode, labels.mode);
        assert.equal(receipt.team, labels.team ?? null);
        assert.equal(receipt.runId, labels.run ?? null);
        if (teamLaunch) {
          assert.equal(receipt.team, "delivery");
          assert.notEqual(receipt.runId, preview.team.runId);
          assert.equal(receipt.runId, get(receipt.watcher).labels.run);
        }
        assert.equal(receipt.launch.cli, "smoke");
        assert.ok(!Object.hasOwn(receipt, "route"));
        assert.equal(new Date(receipt.queuedAt).toISOString(), receipt.queuedAt);
        assert.doesNotMatch(JSON.stringify(receipt), /check delivery|childEnvVars|taskEnvelope|sourceFile/);
      } else {
        assert.deepEqual(Object.keys(receipt).sort(), ["delivery", "files", "target", "watcher"]);
      }
      assert.equal(get(receipt.watcher).labels.target, receipt.target);
      assert.equal(get(receipt.watcher).labels.kind, "watcher");
      assert.equal(get(receipt.watcher).notify, !direct);
      assert.equal(preview.watcher.blockedTimeout, scenario === "startup timeout" ? 1 : 300);
      writeFileSync(ready, "go");
      if (["resume", "resume direct", "exit while blocked"].includes(scenario)) {
        execFileSync("hc", ["wait", receipt.watcher, "--output", "delivery=blocked", "--timeout", "3", "--json"], options);
        assert.equal(get(receipt.target).labels.delivery, "blocked");
        assert.equal(existsSync(result), false);
        // 模拟操作者在测试程序中解除阻塞，产品 watcher 不回答确认框。
        execFileSync("hc", ["send", receipt.target, "continue-startup", "--force"], options);
      }
      const completion = JSON.parse(execFileSync("hc", ["wait", receipt.watcher, "--timeout", "15", "--json"], options));
      if (direct) {
        const failure = scenario === "dispatch failure";
        assert.equal(completion.exit_code, failure ? 1 : 0, JSON.stringify(completion));
        const screen = execFileSync("hc", ["read", ids.at(-1)!], options);
        assert.equal(screen.includes("[DISPATCH]"), failure, screen);
        if (failure) {
          assert.match(screen, /reason=[^\n]+/);
          assert.ok(screen.includes(`target=${receipt.target}`), screen);
          assert.ok(screen.includes(`Inspect hc get/read ${receipt.target}`), screen);
        } else {
          assert.equal(get(receipt.target).labels.delivery, "sent");
          assert.equal(get(receipt.target).labels["bots.inbox_seq"], "1");
        }
        const goneDeadline = Date.now() + 3000;
        let gone = false;
        while (Date.now() < goneDeadline) {
          gone = spawnSync("hc", ["get", receipt.watcher, "--json"], options).status !== 0;
          if (gone) break;
          Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
        }
        assert.equal(gone, true, `pure-delivery watcher ${receipt.watcher} must auto-remove`);
        return;
      }
      assert.equal(get(receipt.watcher).state, "finished");
      if (scenario !== "handoff" && scenario !== "resume") {
        assert.equal(completion.exit_code, 1, JSON.stringify(completion));
        assert.equal(existsSync(result), false);
        assert.equal(get(receipt.target).labels.delivery, scenario === "blocked" ? "sent" : "failed");
        return;
      }
      assert.equal(completion.exit_code, 0, JSON.stringify(completion));
      assert.match(readFileSync(result, "utf8"), /check delivery/);
      assert.equal(readFileSync(result, "utf8").split("bots exec -- <cmd>").length, 2);
      assert.equal(readFileSync(result, "utf8").split("[TASK]").length, 2);
      assert.equal(get(receipt.target).labels.delivery, "sent");
      assert.throws(() => bots("resolve", ...args), /already exists/);
    } catch (error) {
      for (const id of ids) t.diagnostic(spawnSync("hc", ["read", id], options).stdout || "No terminal output");
      throw error;
    } finally {
      for (const id of ids) {
        spawnSync("hc", ["kill", id], options);
        spawnSync("hc", ["rm", id], options);
      }
    }
  });
}

test("sync --bg task delivery initializes inbox_seq and --reply-to records a label without changing owner", {
  skip: hc ? false : "hc is absent from PATH",
}, (t) => {
  const { meta, entry, bots, target, options } = smokeWorkspace(t);
  const suffix = randomUUID().slice(0, 10);
  const script = join(target, "sync-agent.cjs");
  const output = join(target, "sync-task.txt");
  writeFileSync(script, `
    const fs = require("node:fs");
    process.stdout.write("\x1b]7501;state=idle:app=fixture\x07");
    process.stdin.on("data", data => fs.appendFileSync(process.argv[2], data.toString()));
    process.stdin.resume();
  `);
  writeFileSync(join(meta, "adapters/smoke.mjs"), `export default {
    name: "smoke", binary: process.execPath, capabilities: [],
    build: ({ context }) => ({ args: [${JSON.stringify(script)}, ${JSON.stringify(output)}, context.promptFiles[0].path] })
  }`);
  const spawnIdle = (label: string) => {
    const id = `hb-sync-${label}-${suffix}`;
    const created = JSON.parse(execFileSync("hc", ["run", "--bg", "--no-parent", "--no-notify", "--json",
      "--name", id, "--", process.execPath, "-e", "process.stdin.resume()"], options));
    return { id, address: created.address as string };
  };
  const owner = spawnIdle("owner");
  const reply = spawnIdle("reply");
  const name = `hb-sync-agent-${suffix}`;
  try {
    options.env.HC_TERMINAL_ID = owner.address;
    const rejected = spawnSync(process.execPath, [entry, "resolve", "helper", "--cwd", target,
      "--reply-to", reply.address], options);
    assert.equal(rejected.status, 1);
    assert.match(rejected.stderr, /--reply-to requires --bg/);
    const preview = JSON.parse(bots("resolve", "helper", "--cwd", target, "--bg",
      "--reply-to", reply.address, "--task", "sync task body", "--json"));
    assert.equal(preview.replyTo, reply.address);
    assert.ok(preview.hcCommand.args.includes(`owner=${owner.address}`));
    assert.ok(preview.hcCommand.args.includes(`reply_to=${reply.address}`));
    assert.match(preview.taskEnvelope, new RegExp(`reply="hc send ${reply.address}"`));
    const asyncPreview = JSON.parse(bots("resolve", "helper", "--cwd", target, "--bg", "--async",
      "--name", `hb-sync-async-${suffix}`, "--reply-to", reply.address, "--task", "async body", "--json"));
    assert.ok(asyncPreview.hcCommand.args.includes(`reply_to=${reply.address}`));
    assert.ok(asyncPreview.watcher.labels.includes(`owner=${owner.address}`));
    assert.equal(asyncPreview.replyTo, reply.address);
    assert.match(asyncPreview.taskEnvelope, new RegExp(`reply="hc send ${reply.address}"`));
    bots("run", "helper", "--cwd", target, "--bg", "--name", name, "--scope", "sync-e2e",
      "--reply-to", reply.address, "--task", "sync task body");
    const delivered = JSON.parse(execFileSync("hc", ["get", name, "--json"], options));
    assert.equal(delivered.labels.owner, owner.address);
    assert.equal(delivered.labels.reply_to, reply.address);
    assert.equal(delivered.labels.scope, "sync-e2e");
    assert.equal(delivered.labels["bots.inbox_seq"], "1");
    const deadline = Date.now() + 3000;
    let received = "";
    while (Date.now() < deadline) {
      try { received = readFileSync(output, "utf8"); } catch { received = ""; }
      if (received.includes("sync task body")) break;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    }
    assert.match(received, /\[TASK\] scope=sync-e2e \| sync task body/);
  } finally {
    for (const id of [name, owner.id, reply.id]) {
      spawnSync("hc", ["kill", id], options);
      spawnSync("hc", ["rm", id], options);
    }
  }
});

for (const team of [false, true]) {
  test(`hc run --bg propagates the project CLI and ${team ? "team role" : "workspace"} to an external repo`, {
    skip: hc ? false : "hc is absent from PATH",
  }, (t) => {
    const { home, bots, target, repoMemory, options } = smokeWorkspace(t);
    const name = `hb-smoke-${randomUUID().slice(0, 16)}`;
    let launched = false;
    try {
      if (team) bots("team", "init", "smoke", "--bot", "helper");
      const command = team ? ["team", "run", "smoke"] : ["run", "helper"];
      bots(...command, "--bg", "--cwd", target, "--name", name, "--scope", "smoke-bg");
      launched = true;
      const result = JSON.parse(execFileSync("hc", ["wait", name, "--timeout", "20", "--json"], options));
      assert.equal(result.exit_code, 0, JSON.stringify(result));
      assert.equal(readFileSync(join(home, "helper.done"), "utf8"), target);
      if (team) assert.match(readFileSync(join(home, "team.done"), "utf8"), /^smoke:leader:[0-9a-f-]{36}$/);
      assert.equal(readFileSync(repoMemory, "utf8"), "repo memory from helper");
    } catch (err) {
      t.diagnostic(spawnSync("hc", ["read", name], options).stdout || "No terminal output");
      throw err;
    } finally {
      spawnSync("hc", ["kill", name], options);
      const removed = spawnSync("hc", ["rm", name], options);
      if (launched) assert.equal(removed.status, 0, removed.stderr || removed.stdout);
    }
  });
}
