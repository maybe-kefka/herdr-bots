import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync,
  rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { PACKAGE_ROOT, encodeRepoPath } from "@herdr-bots/bots/workspace";
import { sandbox, skillSource, smokeWorkspace, version } from "./support/local-cli.ts";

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
  const { home, meta, env, entry } = sandbox(t);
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
