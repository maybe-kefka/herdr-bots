import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { buildLaunchPlan, initBot, runDoctor, setupHome } from "../dist/runner/index.js";
import { writeRepoDoc } from "../dist/workspace/repo-docs.js";
import { initTeam } from "../dist/workspace/teams.js";
import { resolveBotsPaths } from "../dist/workspace/paths.js";
import { PACKAGE_ROOT } from "../dist/workspace/paths.js";

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "hb-context-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, "home");
  const cwd = join(root, "target");
  const meta = setupHome({ homeDir: home }).metaDir;
  const bot = initBot("reviewer", { homeOpts: home, callerCwd: home }).dir;
  const native = join(cwd, ".agents", "skills");
  function skill(dir: string) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "SKILL.md"), "# Example\n");
  }
  skill(join(native, "one"));
  skill(join(native, "two"));
  const config = join(meta, "config.local.jsonc");
  const configure = ({ bots, ...defaults }: Record<string, unknown>) =>
    writeFileSync(config, JSON.stringify({ defaults: { launch: { cli: "pi" }, ...defaults }, bots }));
  const plan = () => buildLaunchPlan("reviewer", { board: false, homeOpts: home, cwd, repo: cwd });
  return { root, home, cwd, meta, bot, native, skill, config, configure, plan };
}

test("trust matches real working directories from the caller, including worktrees and inherited roots", async t => {
  const { root, home, meta, cwd, config, plan } = fixture(t);
  const base = join(meta, "shared", "base.jsonc");
  mkdirSync(join(meta, "shared"));
  writeFileSync(base, JSON.stringify({
    trustedRoots: ["../../../target"], defaults: { launch: { cli: "pi" }, trust: "inherit" },
  }));
  const update = extra => writeFileSync(config, JSON.stringify({ extends: "./shared/base.jsonc", ...extra }));
  update({});
  const p = await plan();
  assert.equal(p.cliCommand.trust.matchedRoot, realpathSync.native(cwd));
  assert.equal(p.config.sources.trustedRoots.file, base);
  assert.ok(p.cliCommand.args.includes("--approve"));
  const preview = dir => buildLaunchPlan("reviewer", { board: false, homeOpts: home, cwd: dir, repo: cwd, bg: true });
  const worktree = join(cwd, ".worktrees", "task");
  const sibling = join(root, "target-copy");
  mkdirSync(worktree, { recursive: true });
  mkdirSync(sibling);
  const escape = join(cwd, "escape");
  symlinkSync(sibling, escape, "junction");
  assert.ok((await preview(worktree)).hcCommand!.args.includes("--approve"));
  for (const outside of [sibling, escape, join(cwd, "missing")]) {
    assert.equal((await preview(outside)).cliCommand.trust.effective, "inherit");
  }
  update({ trustedRoots: [] });
  assert.equal((await plan()).cliCommand.trust.effective, "inherit");
  update({ bots: { reviewer: { trust: "never" } } });
  assert.ok((await plan()).cliCommand.args.includes("--no-approve"));
  update({ trustedRoots: [join(root, "missing")] });
  assert.ok((await runDoctor(home)).checks.some(c => c.name === "trustedRoot" && !c.ok));
  for (const bad of [{ trustedRoots: "anything" }, { trustedRoots: [" "] }, { defaults: { trust: true } },
    { bots: { reviewer: { trust: "yes" } } }, { trust: "always" }]) {
    update(bad);
    await assert.rejects(plan(), /Invalid config.*trust/);
  }
});

test("AGY trusts only the real cwd for one launch and keeps tool permissions separate", async t => {
  const { root, home, cwd, config } = fixture(t);
  const target = join(cwd, ".worktrees", "one task");
  mkdirSync(target, { recursive: true });
  const alias = join(root, "alias");
  symlinkSync(target, alias, "junction");
  const configure = (trust = "inherit") => writeFileSync(config, JSON.stringify({
    trustedRoots: [cwd], defaults: { launch: { cli: "agy" }, trust },
  }));
  const preview = (dir, bg = false) => buildLaunchPlan("reviewer", { board: false, homeOpts: home, cwd: dir, mode: "ro", bg });
  configure();
  for (const bg of [true, false]) {
    const p = await preview(alias, bg);
    const args = bg ? p.hcCommand!.args : p.cliCommand.args;
    assert.equal(p.cliCommand.trust.effective, "always");
    assert.equal(p.cliCommand.trust.matchedRoot, realpathSync.native(cwd));
    assert.equal(args.filter(a => a === "--settings").length, 1);
    assert.deepEqual(JSON.parse(args[args.indexOf("--settings") + 1]), { trustedWorkspaces: [realpathSync.native(target)] });
    assert.ok(!args.includes("--dangerously-skip-permissions"));
    assert.equal(args[args.indexOf("--mode") + 1], "plan");
  }
  assert.ok(!(await preview(home)).cliCommand.args.includes("--settings"));
  assert.match((await runDoctor(home)).checks.find(c => c.name === "trust:agy")!.detail, /always only/);
  configure("always");
  assert.ok((await preview(home)).cliCommand.args.includes("--settings"));
  configure("never");
  await assert.rejects(preview(target), /Cannot enforce trust=never/);
});

test("session rules survive all optional context and skill filters in every built-in adapter", async t => {
  const { home, cwd, bot, configure } = fixture(t);
  const off = { cwd: false, bot: false, repo: false };
  configure({ context: off, skills: off });
  writeFileSync(join(bot, "bot.jsonc"), '{"includeBotsSkill":false}');
  rmSync(join(bot, "AGENTS.md"));
  for (const cli of ["pi", "codex", "agy"]) {
    for (const bg of [false, true]) {
      const { cliCommand: cmd, hcCommand, taskEnvelope } = await buildLaunchPlan("reviewer", {
        board: false,
        homeOpts: home, cli, cwd, bg, noRepo: true, ephemeral: true,
      });
      assert.deepEqual(cmd.context.promptFiles.map(f => f.layer), ["session"]);
      assert.deepEqual(cmd.context.skillPaths, []);
      assert.equal(taskEnvelope, null);
      const args = bg ? hcCommand!.args : cmd.args;
      if (cli === "pi") {
        assert.equal(cmd.composedPrompt, null);
        assert.equal(args.filter(arg => arg.includes(cmd.context.promptFiles[0].path)).length, 1);
      } else {
        assert.deepEqual(cmd.composedPrompt?.sources.map(f => f.layer), ["session"]);
        assert.equal(existsSync(cmd.composedPrompt!.outputPath), false);
        if (cli === "codex") {
          const instructions = args.filter(arg => arg.startsWith("developer_instructions="));
          assert.equal(instructions.length, 1);
          assert.ok(instructions[0].includes("<session_rules source="));
          assert.ok(instructions[0].includes("Keep this session responsive."));
        } else {
          const bundleDir = cmd.composedPrompt!.outputPath.replace(/[\\/]AGENTS\.md$/, "");
          assert.ok(cmd.composedPrompt!.outputPath.endsWith("AGENTS.md"));
          assert.equal(args.filter((arg, i) => arg === "--add-dir" && args[i + 1] === bundleDir).length, 1);
          assert.ok(!args.includes("--prompt-interactive"));
        }
      }
    }
  }
});

test("cwd skills are independent of native instructions and can be selected per bot", async t => {
  const { home, cwd, native, configure, plan } = fixture(t);
  configure({ skills: { cwd: false }, bots: { reviewer: { skills: { cwd: ["two", "absent"] } } } });
  const { cliCommand: cmd } = await plan();
  assert.ok(!cmd.args.includes("--no-context-files"));
  assert.ok(!cmd.args.includes(native));
  assert.ok(cmd.args.includes(join(native, "two")));
  assert.ok(!cmd.args.includes(join(native, "one")));
  assert.deepEqual(cmd.context.missingSkillPaths, [join(native, "absent")]);
  initBot("worker", { homeOpts: home, callerCwd: home });
  const worker = await buildLaunchPlan("worker", { board: false, homeOpts: home, cwd, bg: true, cli: "pi", model: "m" });
  assert.ok(!worker.hcCommand!.args.includes(native));
  assert.ok(!worker.cliCommand.args.includes("--no-context-files"));
  configure({ context: { cwd: false }, skills: { cwd: true } });
  assert.ok((await plan()).cliCommand.args.includes("--no-context-files"));
  assert.ok((await plan()).cliCommand.args.includes(native));
  const codexArgs = (await buildLaunchPlan("worker", { board: false, homeOpts: home, cwd, cli: "codex" })).cliCommand.args;
  assert.ok(codexArgs.some((arg, i) => arg === "-c" && codexArgs[i + 1] === "project_doc_max_bytes=0"));
});

test("scope filters cover skill roots, explicit bot paths and repo memory independently", async t => {
  const { bot, home, cwd, native, skill, configure, plan } = fixture(t);
  const roots = join(bot, "skills");
  skill(join(roots, "local"));
  skill(join(roots, "extra"));
  skill(join(bot, "direct"));
  writeFileSync(join(bot, "bot.jsonc"), '{"skills":["direct"],"inheritCwdContext":false}');
  writeFileSync(join(bot, "memory.local.md"), "Notes");
  writeRepoDoc({ homeOpts: home, repo: cwd, content: "Repo" });
  writeRepoDoc({ homeOpts: home, repo: cwd, file: "skills/helper/SKILL.md", content: "Helper" });
  assert.ok(!(await plan()).cliCommand.args.includes(native));
  configure({
    context: { repo: false, cwd: true },
    skills: { bot: ["local", "direct"], repo: ["helper"], cwd: [] },
    bots: { reviewer: { context: { bot: false } } },
  });
  const p = await plan();
  assert.deepEqual(p.cliCommand.context.promptFiles.map(f => f.layer), ["session"]);
  assert.ok(!p.cliCommand.args.includes("--no-context-files"));
  assert.deepEqual(p.cliCommand.context.skillPaths, [
    join(PACKAGE_ROOT, "assets", "bots-cli"), join(roots, "local"), join(bot, "direct"), join(p.repoContext!.skillsDir!, "helper"),
  ]);
  configure({ skills: { bot: false, repo: false } });
  const { context } = (await plan()).cliCommand;
  assert.deepEqual(context.promptFiles.map(f => f.layer), ["session", "bot", "bot-memory", "repo"]);
  assert.deepEqual(context.skillPaths, [join(PACKAGE_ROOT, "assets", "bots-cli")]);
});

test("explicit cwd selection works in the home project and peers use caller settings", async t => {
  const { home, root, cwd, native, skill, configure, plan } = fixture(t);
  const local = join(home, ".agents", "skills");
  skill(join(local, "one"));
  const atHome = () => buildLaunchPlan("reviewer", { board: false, homeOpts: home, cwd: home });
  assert.ok(!(await atHome()).cliCommand.args.includes(local));
  configure({ skills: { cwd: true } });
  assert.ok((await atHome()).cliCommand.args.includes(local));
  const peer = join(root, "peer");
  const { metaDir } = setupHome({ homeDir: peer });
  initBot("reviewer", { homeOpts: peer, callerCwd: peer });
  writeFileSync(join(metaDir, "config.local.jsonc"), '{"defaults":{"trust":"always","skills":{"cwd":false}}}');
  writeFileSync(join(home, ".herdr-bots", "peers.jsonc"), JSON.stringify({ peers: { team: peer } }));
  const localLaunch = (await plan()).launch;
  configure({ skills: { cwd: true }, bots: {
    "team:reviewer": { launch: { cli: "pi", model: "peer-only" }, skills: { cwd: ["one"] } },
  } });
  const p = await buildLaunchPlan("team:reviewer", { board: false, homeOpts: home, cwd });
  assert.equal(p.launch.model, "peer-only");
  assert.deepEqual(p.cliCommand.context.promptFiles.map(f => f.layer), ["session", "bot"]);
  assert.equal(p.cliCommand.context.promptFiles[0].path, p.sessionRulesPath);
  assert.equal(dirname(p.sessionRulesPath), join(home, ".herdr-bots", "runtime", "composed"));
  assert.equal(p.cliCommand.trust.effective, "inherit");
  assert.equal(p.launch.matchedBy, "bots.team:reviewer");
  assert.deepEqual((await plan()).launch, localLaunch);
  assert.ok(p.cliCommand.args.includes(join(native, "one")));
  assert.ok(!p.cliCommand.args.includes(native));
  assert.ok((await plan()).cliCommand.args.includes(native));
  assert.ok(!existsSync(join(metaDir, "runtime", "bin")));
});

test("missing selections stay visible without broadening to a parent directory", async t => {
  const { home, cwd, native, configure, plan } = fixture(t);
  mkdirSync(join(native, "incomplete", "SKILL.md"), { recursive: true });
  configure({ skills: { cwd: ["incomplete"], repo: ["missing"] } });
  const p = await plan();
  assert.deepEqual(p.cliCommand.context.missingSkillPaths, [
    join(p.repoContext!.dir, "skills", "missing"), join(native, "incomplete"),
  ]);
  assert.ok(p.cliCommand.context.skillPaths.every(path => !path.startsWith(cwd)));
  const noRepo = await buildLaunchPlan("reviewer", { board: false, homeOpts: home, cwd, noRepo: true });
  assert.deepEqual(noRepo.cliCommand.context.missingSkillPaths, [join(native, "incomplete")]);
});

test("invalid local filters fail closed with a config path and field", async t => {
  const { configure, plan, home } = fixture(t);
  for (const value of [1, null, "all", [false], [".."], ["a/b"], ["a\\b"], [""], ["*"]]) {
    configure({ skills: { cwd: value } });
    await assert.rejects(plan(), /config\.local\.jsonc.*skills\.cwd/);
  }
  configure({ bots: { other: { context: { cwd: [] } } } });
  await assert.rejects(plan(), /bots\.other\.context\.cwd/);
  configure({ skills: { cww: false } });
  assert.ok((await runDoctor(home)).checks.some(c => !c.ok && c.detail.includes("skills.cww")));
});

test("capability degradation notes cover every unsupported request while Pi stays silent", async t => {
  const { home, cwd, bot, configure, meta } = fixture(t);
  configure({});
  const piPlan = await buildLaunchPlan("reviewer", {
    board: false,
    homeOpts: home, cwd, repo: cwd, cli: "pi", provider: "p", model: "m", thinking: "high", ephemeral: true,
  });
  assert.deepEqual(piPlan.cliCommand.notes, []);

  writeFileSync(join(bot, "bot.jsonc"), JSON.stringify({
    mode: "rw", tools: ["read"], excludeTools: ["write"], skills: ["missing-skill"], includeBotsSkill: true,
  }));
  configure({ context: { cwd: false } });
  const agyPlan = await buildLaunchPlan("reviewer", {
    board: false,
    homeOpts: home, cwd, repo: cwd, cli: "agy", provider: "provider-x", thinking: "high", ephemeral: true,
  });
  const agyNotes = agyPlan.cliCommand.notes.join("\n");
  assert.match(agyNotes, /Provider "provider-x" is ignored/);
  assert.doesNotMatch(agyNotes, /Thinking level/);
  assert.match(agyNotes, /Tool allow\/exclude settings are ignored/);
  assert.match(agyNotes, /cannot disable native directory context discovery/);
  assert.doesNotMatch(agyNotes, /available_skills|native CLI skill discovery/);
  assert.match(agyNotes, /does not support --ephemeral/);
  assert.match(agyNotes, /Skipped missing skill path: .*missing-skill/);
  assert.equal(agyPlan.cliCommand.env.AGY_CLI_DISABLE_AUTO_UPDATE, "true");
  assert.equal(agyPlan.childEnvVars.AGY_CLI_DISABLE_AUTO_UPDATE, "true");

  const codexPlan = await buildLaunchPlan("reviewer", {
    board: false,
    homeOpts: home, cwd, repo: cwd, cli: "codex", provider: "provider-x", thinking: "high",
  });
  const codexNotes = codexPlan.cliCommand.notes.join("\n");
  assert.match(codexNotes, /Provider "provider-x" is ignored/);
  assert.match(codexNotes, /Tool allow\/exclude settings are ignored/);
  assert.match(codexNotes, /available_skills/);
  assert.doesNotMatch(codexNotes, /directory context discovery/);
  assert.doesNotMatch(codexNotes, /--ephemeral/);
  const sessions = join(meta, "runtime", "sessions");
  const borrowedPi = await buildLaunchPlan("reviewer", {
    board: false, homeOpts: home, cwd, repo: cwd, cli: "pi",
  });
  const borrowedDir = borrowedPi.cliCommand.sessionsDir!;
  assert.equal(dirname(borrowedDir), join(sessions, "borrowed"));
  const args = borrowedPi.cliCommand.args;
  assert.equal(args[args.indexOf("--session-dir") + 1], borrowedDir);
  assert.doesNotMatch(borrowedPi.cliCommand.notes.join("\n"), /custom session directories/);
  assert.equal(codexPlan.cliCommand.sessionsDir, null);
  assert.match(codexNotes, /Adapter "codex" does not support custom session directories/);
  assert.ok(codexNotes.includes(borrowedDir));
  assert.equal(codexPlan.childEnvVars.AGY_CLI_DISABLE_AUTO_UPDATE, undefined);

  const nativeCodex = await buildLaunchPlan("reviewer", {
    board: false, homeOpts: home, cwd: home, repo: home, cli: "codex",
  });
  assert.equal(nativeCodex.cliCommand.sessionsDir, null);
  assert.doesNotMatch(nativeCodex.cliCommand.notes.join("\n"), /custom session directories/);

  initTeam(resolveBotsPaths(home), "crew", "reviewer", true);
  const teamPlan = await buildLaunchPlan("", {
    board: false,
    homeOpts: home, team: "crew", cwd, cli: "codex", provider: "p",
  });
  assert.match(teamPlan.cliCommand.notes.join("\n"), /does not support custom session directories/);

  writeFileSync(join(bot, "bot.jsonc"), JSON.stringify({ mode: "rw", includeBotsSkill: true }));
  configure({ context: { cwd: false } });
  mkdirSync(join(meta, "adapters"));
  writeFileSync(join(meta, "adapters", "plain.mjs"), `export default {
    name: "plain", binary: process.execPath, capabilities: ["model"],
    build: ({ context }) => ({ args: [context.promptFiles[0].path] })
  }`);
  const plainPlan = await buildLaunchPlan("reviewer", {
    board: false,
    homeOpts: home, cwd, repo: cwd, cli: "plain", provider: "p", thinking: "high", ephemeral: true,
  });
  const plainNotes = plainPlan.cliCommand.notes.join("\n");
  assert.match(plainNotes, /Provider "p" is ignored/);
  assert.match(plainNotes, /Thinking level "high" is ignored/);
  assert.match(plainNotes, /does not inject native skills/);
  assert.match(plainNotes, /cannot disable native directory context discovery/);
  assert.match(plainNotes, /does not support --ephemeral/);
  writeFileSync(join(bot, "bot.jsonc"), JSON.stringify({ mode: "rw", includeBotsSkill: true, skills: ["missing-skill"] }));
  const missingPi = await buildLaunchPlan("reviewer", {
    board: false,
    homeOpts: home, cwd, repo: cwd, cli: "pi",
  });
  assert.ok(missingPi.cliCommand.notes.some(note => note.startsWith("Skipped missing skill path: ")));
});
