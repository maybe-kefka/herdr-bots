import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PACKAGE_ROOT } from "../dist/workspace/paths.js";
import { initBot, setupHome } from "../dist/runner/index.js";

function workspace(t) {
  const root = mkdtempSync(join(tmpdir(), "hb-team-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, "caller");
  const target = join(root, "target");
  mkdirSync(target);
  const { metaDir: meta, localConfigFile: config } = setupHome({ homeDir: home, withCoordinator: true });
  const team = join(meta, "teams/example");
  const bin = join(PACKAGE_ROOT, "skills/herdr-bots/scripts/bots.mjs");
  const stubBin = join(root, "stub-bin");
  mkdirSync(stubBin, { recursive: true });
  writeFileSync(join(stubBin, process.platform === "win32" ? "hc.cmd" : "hc"),
    process.platform === "win32" ? "@exit /b 1\r\n" : "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  const env = { ...process.env, HERDR_BOTS_HOME: home, PATH: `${stubBin}${process.platform === "win32" ? ";" : ":"}${process.env.PATH ?? ""}` };
  for (const k of Object.keys(env)) if (k.startsWith("BOTS_")) delete env[k];
  function run(args: string[], error?: RegExp, cwd = home) {
    const res = spawnSync(process.execPath, [bin, ...args], { cwd, env, encoding: "utf8" });
    if (error) {
      assert.equal(res.status, 1, res.stdout);
      assert.match(res.stderr, error);
    } else assert.equal(res.status, 0, res.stderr);
    return res.stdout;
  }
  const json = (...args: string[]) => JSON.parse(run([...args, "--json"]));
  const save = (roles: object) => writeFileSync(join(team, "team.jsonc"), JSON.stringify({ leader: "lead", roles }));
  run(["team", "init", "example"]);
  return { root, home, target, meta, config, team, run, json, save };
}

test("team discovery, schema, private precedence, workspace ownership and invalid roles", t => {
  const { meta, team, run, json, save, target, home } = workspace(t);
  assert.ok(existsSync(join(team, JSON.parse(readFileSync(join(team, "team.jsonc"), "utf8")).$schema)));
  assert.match(readFileSync(join(meta, ".gitignore"), "utf8"), /teams\.local\//);
  run(["team", "init", "external"], /Permission denied/, target);
  run(["team", "init", "../bad"], /Invalid team/);
  initBot("reader", { homeOpts: home, callerCwd: home, mode: "ro", spawn: false });
  for (const [role, error] of [
    [{ bot: "reader", mode: "rw" }, /cannot widen/],
    [{ bot: "reader", spawn: ["lead"] }, /spawn is disabled/],
    [{ bot: "coordinator", spawn: ["absent"] }, /unknown child/],
    [{ bot: "coordinator", skills: ["../other"] }, /Invalid/],
    [{ bot: "coordinator", skills: ["absent"] }, /missing/],
    [{ bot: "absent" }, /Unknown bot/],
  ] as const) {
    save({ lead: role });
    run(["team", "show", "example"], error);
  }
  const report = JSON.parse(run(["doctor", "--json"], /(?:)/));
  assert.equal(report.checks.find(c => c.name === "team:example").ok, false);
  run(["team", "init", "example", "--local", "--bot", "reader"]);
  assert.equal(json("team", "ls")[0].source, "local");
  assert.equal(json("team", "show", "example").roles.leader.bot, "reader");
  run(["team", "resolve", "example", "--mode", "rw"], /Cannot widen/);
  run(["resolve", "--role", "leader"], /requires a team session/);
  run(["resolve", "reader", "--role", "leader"], /either/);
});

test("role overrides compose with peer bot settings, inherited launches and local instructions", t => {
  const { root, meta, team, config, json, target } = workspace(t);
  const peer = join(root, "peer");
  setupHome({ homeDir: peer });
  initBot("helper", { homeOpts: peer, callerCwd: peer });
  writeFileSync(join(meta, "peers.jsonc"), JSON.stringify({ other: peer }));
  writeFileSync(join(team, "AGENTS.local.md"), "Team-local");
  writeFileSync(join(team, "roles/leader/AGENTS.local.md"), "Role-local");
  writeFileSync(join(meta, "base.jsonc"), JSON.stringify({
    bots: { "other:helper": { trust: "always", launch: { cli: "pi", model: "bot" }, skills: { cwd: true, repo: false } } },
    roles: { "example/leader": {
      bot: "other:helper", launch: { cli: "pi", model: "lead", fallback: [{ cli: "pi", model: "fallback" }] },
      context: { repo: false },
    } },
  }));
  writeFileSync(config, JSON.stringify({ extends: "./base.jsonc", roles: { "example/leader": { trust: "never", skills: { cwd: false } } } }));
  const plan = json("team", "resolve", "example", "--cwd", target, "--fallback");
  assert.equal(plan.launch.model, "fallback");
  assert.equal(plan.config.sources.trust.key, "roles.example/leader.trust");
  assert.ok(plan.cliCommand.args.includes("--no-approve"));
  assert.ok(json("resolve", "other:helper").cliCommand.args.includes("--approve"));
  assert.equal(plan.launch.sourceFile, join(meta, "base.jsonc"));
  assert.equal(plan.config.sources["skills.cwd"].key, "roles.example/leader.skills.cwd");
  assert.deepEqual(plan.config.skills, { bot: true, cwd: false, repo: false });
  assert.equal(plan.config.context.repo, false);
  assert.equal(plan.botHome, peer);
  assert.equal(plan.childEnvVars.BOTS_CURRENT_BOT, "other:helper");
  assert.deepEqual(plan.cliCommand.context.promptFiles.map(p => p.layer), ["session", "bot", "team", "team-local", "role", "role-local"]);
  assert.ok(plan.cliCommand.sessionsDir.startsWith(join(meta, "runtime/sessions/teams/example")));
  assert.equal(existsSync(plan.cliCommand.sessionsDir), false);
  assert.equal(json("resolve", "other:helper").launch.model, "bot");
});

test("background team previews shorten long role names and validate explicit hc names before launch", t => {
  const { team, run, json, meta } = workspace(t);
  const leader = "reviewer-" + "x".repeat(24);
  writeFileSync(join(team, "team.jsonc"), JSON.stringify({ leader, roles: { [leader]: { bot: "coordinator" } } }));
  const plan = json("team", "resolve", "example", "--bg", "--scope", "review");
  assert.match(plan.terminalName, /^reviewer-x{14}-[0-9a-f]{8}$/);
  assert.ok(plan.hcCommand.args.includes(`role=${leader}`));
  assert.ok(plan.hcCommand.args.includes(`run=${plan.team.runId}`));
  for (const action of ["resolve", "run"]) {
    run(["team", action, "example", "--bg", "--name", "t7"], /Invalid hc --name/);
  }
  assert.equal(existsSync(join(meta, "runtime/bin")), false);
});

test("team preview summarizes every effective role without starting a session", t => {
  const { meta, config, target, save, run, json } = workspace(t);
  save({ lead: { bot: "coordinator", spawn: ["audit"] }, audit: { bot: "coordinator", mode: "ro" } });
  writeFileSync(config, JSON.stringify({
    defaults: { launch: { cli: "pi", model: "primary" } },
    roles: { "example/audit": { trust: "never", launch: { cli: "pi", model: "review", thinking: "high" } } },
  }));
  const args = ["team", "resolve", "example", "--all", "--cwd", target];
  const roster = json(...args);
  assert.equal(roster.leader, "lead");
  assert.equal(roster.team, "example");
  assert.deepEqual(roster.roles.map(r => [r.role, r.mode, r.spawn, r.launch.model]), [
    ["lead", "rw", ["audit"], "primary"], ["audit", "ro", [], "review"],
  ]);
  assert.equal(roster.roles[1].trust, "never");
  assert.equal(roster.roles[1].launch.thinking, "high");
  assert.equal(roster.roles[1].cwd, target);
  assert.doesNotMatch(JSON.stringify(roster), /runId|childEnvVars|taskEnvelope/);
  assert.match(run(args), /audit.*review/);
  run([...args, "--role", "lead"], /--all.*--role/);
  run([...args, "--mode", "rw"], /Cannot widen/);
  run(["team", "run", "example", "--json"], /--bg --async/);
  run(["run", "coordinator", "--json", "--bg", "--task", "check"], /--bg --async/);
  for (const dir of ["sessions", "bin"]) assert.equal(existsSync(join(meta, "runtime", dir)), false);
});

test("real child processes inherit team roles and cannot dispatch siblings, raw bots or another team", t => {
  const { meta, config, target, save, run } = workspace(t);
  save({ lead: { bot: "coordinator", spawn: ["audit"] }, audit: { bot: "coordinator", mode: "ro" } });
  writeFileSync(config, JSON.stringify({ defaults: { launch: { cli: "fixture" } } }));
  mkdirSync(join(meta, "adapters"));
  const agent = join(meta, "fixture.cjs");
  writeFileSync(join(meta, "adapters/fixture.mjs"), `export default {
    name: 'fixture', binary: process.execPath, capabilities: [],
    build: ({team, mode, bot, context}) => ({args:[${JSON.stringify(agent)}, team?.role ?? 'none', mode, bot.spawn, context.promptFiles[0].path]})
  }`);
  writeFileSync(agent, `
    const assert = require('node:assert/strict');
    const {spawnSync} = require('node:child_process');
    const [role, mode, spawn, session] = process.argv.slice(2);
    assert.match(require('node:fs').readFileSync(session, 'utf8'), /bots exec -- <cmd>/);
    assert.equal(role, process.env.BOTS_CURRENT_ROLE);
    assert.equal(process.cwd(), ${JSON.stringify(target)});
    const run = (...args) => spawnSync('bots', args, { encoding:'utf8' });
    if (role === 'lead') {
      const res = run('run', '--role', 'audit', '--no-board');
      assert.equal(res.status, 0, res.stderr);
      assert.equal(res.stdout.trim(), process.env.BOTS_TEAM_RUN_ID);
    } else {
      assert.deepEqual([role, mode, spawn], ['audit','ro','self']);
      assert.match(run('run', '--role', 'lead', '--no-board').stderr, /cannot spawn/);
      assert.match(run('run', 'coordinator', '--no-board').stderr, /only dispatch/);
      assert.match(run('team', 'run', 'example', '--no-board').stderr, /cannot spawn child team/);
    }
    console.log(process.env.BOTS_TEAM_RUN_ID);
  `);
  const launch = () => run(["team", "run", "example", "--cwd", target, "--no-board"]).trim();
  assert.notEqual(launch(), launch());
});
