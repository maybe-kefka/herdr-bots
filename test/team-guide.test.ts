import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { fileURLToPath } from "node:url";

const source = fileURLToPath(new URL("../skills/herdr-bots/", import.meta.url));

function temporaryProject(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "hb-guide-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

function snapshot(dir: string) {
  return readdirSync(dir, { recursive: true }).sort().map(name => {
    const path = join(dir, name);
    return [name, statSync(path).isDirectory() ? null : readFileSync(path)];
  });
}

test("the copied review team stays in the nested project even with an inherited parent workspace", t => {
  const parent = realpathSync(temporaryProject(t));
  const cwd = join(parent, "project copy");
  const skill = join(cwd, ".agents/skills/herdr-bots");
  cpSync(source, skill, { recursive: true });
  const meta = join(cwd, ".herdr-bots");
  const target = join(cwd, "public");
  mkdirSync(target);
  const stubBin = join(parent, "stub-bin");
  mkdirSync(stubBin, { recursive: true });
  writeFileSync(join(stubBin, process.platform === "win32" ? "hc.cmd" : "hc"),
    process.platform === "win32" ? "@exit /b 1\r\n" : "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PATH: `${stubBin}${process.platform === "win32" ? ";" : ":"}${process.env.PATH ?? ""}`,
    HC_TERMINAL_ID: "test-owner",
  };
  for (const key of Object.keys(env)) if (/^(BOTS_|HERDR_BOTS_)/.test(key)) delete env[key];
  env.BOTS_BOARD_PORT = String(20000 + process.pid % 12000);
  function cli(args: string[], failure?: RegExp) {
    const result = spawnSync(process.execPath, [join(skill, "scripts/bots.mjs"), ...args], {
      cwd, env, encoding: "utf8", timeout: 5000,
    });
    assert.equal(result.status, failure ? 1 : 0, result.stderr || result.stdout);
    if (failure) assert.match(result.stderr, failure);
    return result.stdout;
  }
  const manual = cli(["--skill"]);
  const link = manual.match(/\[Choosing a team\]\((file:[^)]+)\)/);
  assert.ok(link);
  assert.equal(fileURLToPath(link[1]), join(skill, "references/choosing-a-team.md"));
  assert.ok(manual.includes(`${link[1]}#first-assignment`));
  for (const file of ["SKILL.md", "references/teams.md", "scripts/assets/bots-cli/SKILL.md"]) {
    assert.match(readFileSync(join(skill, file), "utf8"), /choosing-a-team\.md/);
  }
  const guide = readFileSync(new URL(link[1]), "utf8");
  const setup = guide.split("## New project")[1].split("## First assignment")[0];
  const commands = [...setup.matchAll(/node "\$cli" ([^`\n]+)/g)].map(match => match[1]);
  assert.equal(commands.length, 6);
  for (const command of commands) assert.match(command, /--home "\$PWD"/);
  assert.doesNotMatch(guide.split("## First assignment")[1], /--home/);

  cli(["setup", "--home", parent]);
  const parentMeta = join(parent, ".herdr-bots");
  const before = snapshot(parentMeta);
  env.HERDR_BOTS_HOME = parent;
  cli(["setup", "--with-coordinator", "--home", cwd]);
  cli(["init", "reader", "--mode", "ro", "--spawn", "false", "--home", cwd]);
  assert.ok(existsSync(join(meta, "bots/reader/bot.jsonc")));
  cpSync(join(skill, "references/examples/first-review"), join(meta, "teams/first-review"), { recursive: true });
  for (const [, path] of guide.matchAll(/\]\((examples\/[^)]+)\)/g)) {
    assert.ok(existsSync(join(skill, "references", path)), path);
  }
  assert.equal(JSON.parse(readFileSync(join(meta, "config.local.jsonc"), "utf8")).defaults.launch.cli, "pi");
  const preview = ["team", "resolve", "first-review", "--cwd", ".", "--json", "--home", cwd];
  const roster = JSON.parse(cli([...preview, "--all"]));
  assert.deepEqual(roster.roles.map(r => [r.role, r.mode, r.spawn, r.launch.cli]), [
    ["leader", "rw", ["reader"], "pi"], ["reader", "ro", [], "pi"],
  ]);
  const parentScope = "steps-v1";
  const scope = guide.match(/^scope=([\w-]+)$/m)?.[1];
  assert.equal(scope, "steps-v1-read");
  assert.notEqual(scope, parentScope);
  const leader = JSON.parse(cli([...preview, "--bg", "--async", "--scope", parentScope, "--task", "Review steps"]));
  assert.equal(leader.watcher.scope, parentScope);
  assert.equal(leader.watcher.owner, "test-owner");
  assert.equal(leader.home, cwd);
  assert.equal(leader.cwd, cwd);
  assert.equal(leader.childEnvVars.HERDR_BOTS_HOME, cwd);
  assert.equal(leader.team.dir, join(meta, "teams/first-review"));
  Object.assign(env, leader.childEnvVars, { HC_TERMINAL_ID: "test-leader" });
  const args = ["resolve", "--role", "reader", "--cwd", target, "--scope", scope,
    "--task", "Check steps.md v1", "--bg", "--async", "--json"];
  const reader = JSON.parse(cli(args));
  assert.equal(reader.home, cwd);
  assert.equal(reader.team.runId, leader.team.runId);
  assert.equal(reader.cwd, target);
  assert.equal(reader.mode, "ro");
  assert.equal(reader.watcher.owner, "test-leader");
  assert.equal(reader.watcher.scope, scope);
  assert.notEqual(reader.watcher.name, leader.watcher.name);
  assert.match(reader.taskEnvelope, /scope=steps-v1-read .*Check steps.md v1.*hc send test-leader/);
  assert.ok(reader.cliCommand.context.promptFiles.some(p => p.layer === "team"));
  Object.assign(env, reader.childEnvVars);
  cli(args, /cannot spawn/);
  assert.deepEqual(snapshot(parentMeta), before);
  for (const name of ["sessions", "bin"]) assert.equal(existsSync(join(meta, "runtime", name)), false);
});

function handoff(t: TestContext) {
  const cwd = temporaryProject(t);
  cpSync(join(source, "references/examples/handoff"), cwd, { recursive: true });
  const example = JSON.parse(readFileSync(join(cwd, "example.json"), "utf8"));
  function run(events: object[], mode = "check", failure?: RegExp) {
    const file = join(cwd, "events.json");
    const input = JSON.stringify({ ...example, events });
    writeFileSync(file, input);
    const result = spawnSync(process.execPath, ["check.mjs", file, mode], { cwd, encoding: "utf8", timeout: 5000 });
    assert.equal(readFileSync(file, "utf8"), input);
    assert.equal(result.status, failure ? 1 : 0, result.stderr || result.stdout);
    if (failure) assert.match(result.stderr, failure);
    else return JSON.parse(result.stdout);
  }
  return { run, events: example.events };
}

test("a new return invalidates an earlier dispatch choice even if every unit eventually finishes", t => {
  const { run, events } = handoff(t);
  assert.equal(run(events).closed, true);
  assert.deepEqual(run(events.slice(0, 3), "status").priorities, []);
  assert.deepEqual(run(events.slice(0, 4), "status").priorities, [{ to: "sam", rest: ["b"] }]);
  const wrongOrder = [...events.slice(0, 4), { send: "sam", items: ["d"] }, { finish: "sam", done: ["d"] }, events[4], events[7]];
  for (const mode of ["check", "status"]) run(wrongOrder, mode, /event 5: .*\["b"\] to sam first/);
  const swapped = [...events.slice(0, 4), { send: "sam", items: ["d"] }, { send: "lee", items: ["b"] },
    { finish: "lee", done: ["b"] }, { finish: "sam", done: ["d"] }];
  run(swapped, "check", /event 5: .*to sam first/);
  run([...events.slice(0, 4), { send: "lee", items: ["b"] }], "status", /previously assigned/);
});

test("an idle recipient's return leaves other workers free to start their fixed shards", t => {
  const { run, events } = handoff(t);
  const [first, second, free, partial, reclaim, fresh, finish, last] = events;
  const prefix = [first, second, partial, free, fresh];
  assert.deepEqual(run(prefix, "status").priorities, [{ to: "sam", rest: ["b"] }]);
  assert.equal(run([...prefix, reclaim, finish, last]).closed, true);
  run([...prefix, finish], "check", /incomplete handoff/);
});

test("returns for one recipient stay in order across repeated handoffs", t => {
  const { run, events } = handoff(t);
  const [first, second, free, partial, reclaim, fresh, , last] = events;
  const prefix = [first, second, free, partial, fresh, { finish: "lee", done: [], rest: ["d"], to: "sam" }];
  const later = { send: "sam", items: ["d"] };
  run([...prefix, later], "status", /event 7: .*to sam first/);
  assert.equal(run([...prefix, reclaim, last, later, { finish: "sam", done: ["d"] }]).closed, true);
});

test("an already busy recipient can finish while another worker takes fresh work", t => {
  const { run, events } = handoff(t);
  const [first, second, free, partial, reclaim, fresh, finish, last] = events;
  const busy = [first, second, partial, fresh];
  assert.deepEqual(run(busy, "status").priorities, []);
  assert.equal(run([...busy, free, reclaim, last, finish]).closed, true);
  run([...busy, reclaim], "status", /idle worker/);
});

test("replay rejects incomplete batches, duplicate claims, invalid transfers and open work", t => {
  const { run, events } = handoff(t);
  const [first, second, free, partial] = events;
  run([first, { ...partial, done: [] }], "check", /cover exactly/);
  run([first, { ...partial, done: ["b"] }], "check", /distinct/);
  run([first, { ...partial, to: "absent" }], "check", /recipient/);
  run([first, free], "check", /current owner/);
  run([first, second, free, second], "check", /previously assigned/);
  for (const length of [0, 4, 7]) run(events.slice(0, length), "check", /incomplete handoff/);
});
