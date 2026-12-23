import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PACKAGE_ROOT, resolveBotsPaths } from "../dist/core/paths.js";
import { editLaunch, saveConfig } from "../dist/commands/config.js";
import { launchEnvironment } from "../dist/core/launch-env.js";

function fixture(t: TestContext) {
  const home = mkdtempSync(join(tmpdir(), "hb launch-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const skill = join(home, "isolated skill");
  cpSync(join(PACKAGE_ROOT, "skills/herdr-bots"), skill, { recursive: true });
  const entry = join(skill, "scripts/bots.mjs");
  const opts = { cwd: home, env: { ...process.env, HERDR_BOTS_HOME: home }, encoding: "utf8" as const, timeout: 8000 };
  const call = (...args: string[]) => execFileSync(process.execPath, [entry, ...args], opts);
  const json = (...args: string[]) => JSON.parse(call(...args, "--json"));
  const fail = (...args: string[]) => {
    const res = spawnSync(process.execPath, [entry, ...args], opts);
    assert.equal(res.status, 1, res.stdout);
    return res.stderr;
  };
  const { metaDir: meta, localConfigFile: file } = json("setup", "--with-coordinator");
  call("init", "reader", "--mode", "ro");
  const write = value => writeFileSync(file, JSON.stringify(value));
  return { home, meta, file, write, call, json, fail, opts };
}

test("one launch per target, named profiles, role selection and CLI changes keep settings isolated", t => {
  const { meta, write, call, json, fail } = fixture(t);
  call("team", "init", "review", "--bot", "reader");
  const base = join(meta, "base.jsonc");
  writeFileSync(base, JSON.stringify({
    profiles: { office: { cli: "agy", env: { HTTPS_PROXY: "hidden-demo" }, args: ["--no-server"] } },
    defaults: { launch: { cli: "pi" } },
    bots: { reader: { launch: "office" } },
  }));
  write({ extends: "./base.jsonc", roles: { "review/leader": { skills: { cwd: false } } } });
  const preview = json("team", "resolve", "review", "--bg", "--async", "--task", "check");
  assert.equal(preview.launch.profile, "office");
  assert.ok(!Object.hasOwn(preview, "route"));
  assert.equal(preview.launch.sourceFile, base);
  assert.deepEqual(preview.launch.envKeys, ["HTTPS_PROXY"]);
  assert.equal(preview.cliCommand.args.at(-1), "--no-server");
  assert.equal(preview.mode, "ro");
  assert.equal(preview.config.skills.cwd, false);
  assert.doesNotMatch(JSON.stringify(preview), /hidden-demo/);
  assert.doesNotMatch(call("config", "reader"), /hidden-demo/);
  assert.doesNotMatch(call("resolve", "reader", "--bg"), /hidden-demo/);
  assert.equal(json("config").launch.cli, "pi");
  assert.equal(json("config", "--role", "review/leader").launch.cli, "agy");
  assert.equal(json("resolve", "reader", "--cli", "codex").launch.envKeys, undefined);
  assert.ok(!json("resolve", "reader", "--cli", "codex").cliCommand.args.includes("--no-server"));
  write({ extends: "./base.jsonc", roles: { "review/leader": { launch: { cli: "codex", args: ["--no-alt-screen"] } } } });
  const selected = json("config", "--role", "review/leader").launch;
  assert.equal(selected.matchedBy, "roles.review/leader");
  assert.equal(selected.cli, "codex");
  assert.equal(selected.envKeys, undefined);
  assert.equal(json("config", "reader").launch.cli, "agy");
  assert.match(fail("config", "--edit"), /interactive terminal/);
  assert.match(fail("resolve", "reader", "--task-type", "work"), /unknown option/);
  assert.ok(!call("ls", "--json").includes("taskType"));
  assert.ok(!existsSync(join(meta, "config.example.jsonc")));
});

test("invalid launches fail with a field path and protect runner-managed inputs", t => {
  const { write, fail } = fixture(t);
  for (const launch of [{ env: { HOME: "/tmp" } }, { env: { bots_current_team: "bad" } },
    { env: { NODE_OPTIONS: "bad" } }, { env: { X: 1 } }, { args: "--bad" }, { args: ["--mode=auto"] },
    { args: ["--settings={}"] }, { args: ["--approve"] }, { args: ["--model", "other"] }, { args: ["--session-dir", "."] },
    { command: "" }]) {
    write({ defaults: { launch: { cli: "pi", ...launch } } });
    assert.match(fail("resolve", "reader"), /defaults\.launch\.(args|env|command)/);
  }
  write({ defaults: { launch: "absent" } });
  assert.match(fail("config"), /unknown profile/);
  for (const input of [{ routes: {} }, { teams: {} }, { bots: { reader: { route: { cli: "pi" } } } }]) {
    write(input);
    assert.match(fail("config"), /unknown setting/);
  }
});

test("interactive edits preserve unrelated JSONC, validate candidates and reject stale writes", t => {
  const { home, file, json } = fixture(t);
  const paths = resolveBotsPaths(home);
  const before = '{\n  // retained\n  "defaults": { "launch": { "cli": "pi" } },\n}\n';
  writeFileSync(file, before);
  const key = ["bots", "reader", "launch"];
  assert.throws(() => editLaunch(paths, before, key, "absent"), /unknown profile/);
  const { after } = editLaunch(paths, before, key, { cli: "agy", env: { A: "B" } });
  assert.equal(readFileSync(file, "utf8"), before);
  assert.match(after, /\/\/ retained/);
  saveConfig(file, before, after);
  assert.equal(json("config", "reader").launch.cli, "agy");
  assert.throws(() => saveConfig(file, before, "{}"), /changed/);
  assert.equal(readFileSync(file, "utf8"), after);
});

test("each setup guide config resolves in an isolated Skill", t => {
  const { home, file, json, call } = fixture(t);
  call("init", "reviewer", "--mode", "ro");
  const guide = readFileSync(join(home, "isolated skill/references/install-and-setup.md"), "utf8");
  const blocks = Array.from(guide.matchAll(/\x60{3}jsonc\n([\s\S]*?)\x60{3}/g));
  assert.ok(blocks.length >= 4);
  for (const [, config] of blocks) {
    writeFileSync(file, config);
    const summary = json("config", "reviewer");
    const plan = json("resolve", "reviewer", "--bg");
    if (config.includes("HTTPS_PROXY")) assert.equal(summary.launch.cli, "agy");
    assert.equal(summary.launch.cli, plan.launch.cli);
    assert.doesNotMatch(JSON.stringify([summary, plan]), /127\.0\.0\.1:7890/);
  }
});

const hc = spawnSync("which", ["hc"], { encoding: "utf8" }).stdout?.trim();
for (const bg of [false, true]) test(`command, argv and private env reach the ${bg ? "hc" : "foreground"} target only`, {
  skip: bg && !hc ? "hc unavailable" : false,
}, t => {
  const { home, meta, opts, write, call, json } = fixture(t);
  const dir = join(meta, "adapters");
  mkdirSync(dir);
  const agent = join(home, "probe.cjs");
  const evidence = join(home, "evidence.json");
  const secret = "test-" + randomUUID();
  const args = ["one two", "dollar-$X", "a=b", "中文"];
  writeFileSync(agent, `
    const fs = require("node:fs");
    const { execFileSync } = require("node:child_process");
    if (process.env.BOTS_CURRENT_BOT === "reader") {
      const nested = execFileSync("bots", ["run", "coordinator"], { encoding: "utf8" });
      fs.writeFileSync(${JSON.stringify(evidence)}, JSON.stringify({
        value: process.env.HB_PRIVATE_EXAMPLE, args: process.argv.slice(3), nested
      }));
    } else process.stdout.write(process.env.HB_PRIVATE_EXAMPLE || "unset");
  `);
  writeFileSync(join(dir, "probe.mjs"), `export default {
    name:"probe", binary:"missing-hb-probe", capabilities:[],
    build({context}) {return {args:[${JSON.stringify(agent)},context.promptFiles[0].path]}}
  }`);
  const launch = { cli: "probe", command: process.execPath };
  write({ defaults: { launch }, bots: { reader: { launch: { ...launch, env: { HB_PRIVATE_EXAMPLE: secret }, args } } } });
  const name = "hb-launch-" + randomUUID().slice(0, 8);
  const flags = ["reader", "--cwd", home, ...(bg ? ["--bg", "--name", name] : [])];
  const p = json("resolve", ...flags);
  assert.equal(p.cliCommand.cmd, process.execPath);
  assert.equal(JSON.stringify(p).includes(secret), false);
  assert.equal(launchEnvironment(p.launch.envSource, {}).HB_PRIVATE_EXAMPLE, secret);
  try {
    call("run", ...flags);
    if (bg) {
      const res = JSON.parse(execFileSync("hc", ["wait", name, "--timeout", "5", "--json"], opts));
      assert.equal(res.exit_code, 0);
      assert.equal(execFileSync("hc", ["get", name], opts).includes(secret), false);
    }
    assert.deepEqual(JSON.parse(readFileSync(evidence, "utf8")), { value: secret, args, nested: "unset" });
  } finally {
    if (bg) for (const action of ["kill", "rm"]) spawnSync("hc", [action, name], opts);
  }
});
