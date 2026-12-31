import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PACKAGE_ROOT, readJsoncFile, resolveBotsPaths } from "@herdr-bots/bots/workspace";
import { launchEnvironment, loadConfig } from "@herdr-bots/bots/config";
import { editLaunch, launchOptions, saveConfig, validateNewLaunch } from "@herdr-bots/cli/commands/config";
import { interrupt, scriptedConfig } from "./support/config-prompts.ts";

function fixture(t: TestContext) {
  const home = mkdtempSync(join(tmpdir(), "hb launch-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const skill = join(home, "isolated skill");
  cpSync(join(PACKAGE_ROOT, "skills/herdr-bots"), skill, { recursive: true });
  const entry = join(skill, "scripts/bots.mjs");
  const realHc = spawnSync(process.platform === "win32" ? "where" : "which", ["hc"], { encoding: "utf8" }).stdout?.trim().split(/\r?\n/)[0] ?? "";
  const stubBin = join(home, "hc-mask-bin");
  const env: NodeJS.ProcessEnv = { ...process.env, HERDR_BOTS_HOME: home };
  if (realHc) {
    mkdirSync(stubBin, { recursive: true });
    const wrapper = join(stubBin, "hc");
    writeFileSync(wrapper, `#!/usr/bin/env node
const { spawnSync } = require("node:child_process");
const args = process.argv.slice(2);
if (args[0] === "--version" || (args[0] === "ls" && args.includes("--label") && args.includes("kind=board"))) process.exit(1);
const res = spawnSync(${JSON.stringify(realHc)}, args, { stdio: "inherit" });
if (res.error) { console.error(res.error.message); process.exit(1); }
process.exit(res.status ?? 1);
`, { mode: 0o755 });
    if (process.platform === "win32") writeFileSync(join(stubBin, "hc.cmd"), `@echo off\r\nnode "%~dp0hc" %*\r\n`);
    env.PATH = `${stubBin}${process.platform === "win32" ? ";" : ":"}${env.PATH ?? ""}`;
  }
  const opts = { cwd: home, env, encoding: "utf8" as const, timeout: 8000 };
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

test("one launch per target, named launches, role selection and CLI changes keep settings isolated", t => {
  const { meta, write, call, json, fail } = fixture(t);
  call("team", "init", "review", "--bot", "reader");
  const base = join(meta, "base.jsonc");
  writeFileSync(base, JSON.stringify({
    launches: { office: { cli: "agy", env: { HTTPS_PROXY: "hidden-demo" }, args: ["--no-server"] } },
    defaults: { launch: { cli: "pi" } },
    bots: { reader: { launch: "office" } },
  }));
  write({ extends: "./base.jsonc", roles: { "review/leader": { skills: { cwd: false } } } });
  const preview = json("team", "resolve", "review", "--bg", "--async", "--task", "check");
  assert.equal(preview.launch.name, "office");
  assert.ok(!Object.hasOwn(preview, "route"));
  assert.equal(preview.launch.sourceFile, base);
  assert.deepEqual(preview.launch.envKeys, ["HTTPS_PROXY"]);
  assert.equal(preview.cliCommand.args.at(-1), "--no-server");
  assert.equal(preview.mode, "ro");
  assert.equal(preview.config.skills.cwd, false);
  assert.doesNotMatch(JSON.stringify(preview), /hidden-demo/);
  assert.match(call("config", "reader"), /bots\.reader\.launch → launches\.office/);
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
    { env: { NODE_OPTIONS: "bad" } }, { env: { GEMINI_HOME: "/tmp" } }, { env: { X: 1 } }, { args: "--bad" }, { args: ["--mode=auto"] },
    { args: ["--settings={}"] }, { args: ["--approve"] }, { args: ["--model", "other"] }, { args: ["--session-dir", "."] },
    { command: "" }]) {
    write({ defaults: { launch: { cli: "pi", ...launch } } });
    assert.match(fail("resolve", "reader"), /defaults\.launch\.(args|env|command)/);
  }
  write({ defaults: { launch: "absent" } });
  assert.match(fail("config"), /unknown launch/);
  for (const input of [{ profiles: {} }, { routes: {} }, { teams: {} }, { bots: { reader: { route: { cli: "pi" } } } }]) {
    write(input);
    assert.match(fail("config"), /unknown setting/);
  }
});

test("managed flags keep trust, permission, directory and session boundaries while allowing non-security options", t => {
  const { write, fail, json } = fixture(t);
  for (const args of [
    ["--dangerously-skip-permissions"], ["--dangerously-bypass-approvals-and-sandbox"], ["--dangerously-bypass-hook-trust"],
    ["--approve"], ["--no-approve"], ["--settings={}"], ["--session-dir", "."], ["--session-id", "x"],
    ["--add-dir", "."], ["--agent-dir", "."], ["--cd", "."], ["-C", "."], ["--tools", "bash"],
    ["--no-skills"], ["--config", "x"], ["-c", "x"], ["--append-system-prompt", "x"],
  ]) {
    write({ defaults: { launch: { cli: "pi", args } } });
    assert.match(fail("resolve", "reader"), /defaults\.launch\.args/, args.join(" "));
  }
  write({ defaults: { launch: { cli: "pi", args: ["--permission-mode", "plan"] } } });
  assert.ok(json("resolve", "reader").cliCommand.args.includes("--permission-mode"));
});

test("mixed fallbacks resolve each environment and command from its defining file", t => {
  const { meta, file, write, json } = fixture(t);
  const base = join(meta, "parent", "base.jsonc");
  mkdirSync(join(meta, "parent"));
  writeFileSync(base, JSON.stringify({
    launches: {
      primary: { cli: "pi", env: { EXAMPLE: "private-primary" }, fallback: [
        { cli: "pi", env: { EXAMPLE: "private-inline" }, fallback: ["backup"] }, "backup",
      ] },
      backup: { cli: "codex" },
      last: { cli: "pi", command: "./bin/last", env: { EXAMPLE: "private-last" } },
    },
    defaults: { launch: "primary" },
  }));
  write({ extends: "./parent/base.jsonc", launches: {
    backup: { cli: "agy", env: { EXAMPLE: "private-backup" }, fallback: [
      { cli: "pi", env: { EXAMPLE: "private-child" } }, "last",
    ] },
  } });
  const { launch } = json("resolve", "reader");
  const [inline, backup] = launch.fallback;
  assert.deepEqual(inline.fallback[0], backup);
  assert.equal(backup.cli, "agy");
  assert.equal(backup.fallback[1].command, join(meta, "parent", "bin", "last"));
  for (const [entry, source, path, value] of [
    [launch, base, ["primary"], "primary"],
    [inline, base, ["primary", "fallback", 0], "inline"],
    [backup, file, ["backup"], "backup"],
    [backup.fallback[0], file, ["backup", "fallback", 0], "child"],
    [backup.fallback[1], base, ["last"], "last"],
  ]) {
    assert.deepEqual(entry.envSource, { file: source, path: ["launches", ...path, "env"] });
    assert.equal(launchEnvironment(entry.envSource, {}).EXAMPLE, "private-" + value);
  }
  const selected = json("resolve", "reader", "--fallback", "1").launch;
  assert.equal(selected.sourceFile, file);
  assert.equal(selected.name, "backup");
  assert.deepEqual(selected.envSource, backup.envSource);
  assert.doesNotMatch(JSON.stringify(launch), /private-/);
});

test("explicit --launch selects a complete named launch with env and layered overrides", t => {
  const { meta, write, call, json, fail } = fixture(t);
  call("team", "init", "review", "--bot", "reader");
  const base = join(meta, "base.jsonc");
  writeFileSync(base, JSON.stringify({
    launches: {
      astra: {
        cli: "pi", provider: "magpie", model: "astra-model", thinking: "high",
        env: { EXAMPLE: "private-astra" },
        fallback: [
          "neon",
          { cli: "codex", model: "inline-model", env: { EXAMPLE: "private-inline" } },
        ],
      },
      neon: {
        cli: "agy", model: "neon-model", thinking: "medium",
        env: { EXAMPLE: "private-neon" },
        fallback: [{ cli: "pi", model: "neon-backup" }],
      },
    },
    defaults: { launch: { cli: "pi", model: "default-model" } },
    bots: { reader: { launch: { cli: "pi", model: "bot-model" } } },
  }));
  write({ extends: "./base.jsonc", roles: { "review/leader": { launch: { cli: "codex", model: "role-model" } } } });

  const plan = json("resolve", "reader", "--launch", "astra");
  assert.equal(plan.launch.matchedBy, "explicit");
  assert.equal(plan.launch.name, "astra");
  assert.equal(plan.launch.cli, "pi");
  assert.equal(plan.launch.provider, "magpie");
  assert.equal(plan.launch.model, "astra-model");
  assert.equal(plan.launch.thinking, "high");
  assert.equal(plan.launch.sourceFile, base);
  assert.deepEqual(plan.launch.envKeys, ["EXAMPLE"]);
  assert.deepEqual(plan.launch.envSource, { file: base, path: ["launches", "astra", "env"] });
  assert.equal(launchEnvironment(plan.launch.envSource, {}).EXAMPLE, "private-astra");
  assert.doesNotMatch(JSON.stringify(plan), /private-astra/);

  assert.equal(json("team", "resolve", "review", "--role", "leader").launch.model, "role-model");
  const teamPlan = json("team", "resolve", "review", "--role", "leader", "--launch", "astra");
  assert.equal(teamPlan.launch.matchedBy, "explicit");
  assert.equal(teamPlan.launch.name, "astra");
  assert.equal(teamPlan.launch.model, "astra-model");

  const namedFallback = json("resolve", "reader", "--launch", "astra", "--fallback", "--provider", "override-provider",
    "--model", "override-model", "--thinking", "low");
  assert.equal(namedFallback.launch.matchedBy, "explicit.fallback[0]");
  assert.equal(namedFallback.launch.name, "neon");
  assert.equal(namedFallback.launch.cli, "agy");
  assert.equal(namedFallback.launch.provider, "override-provider");
  assert.equal(namedFallback.launch.model, "override-model");
  assert.equal(namedFallback.launch.thinking, "low");
  assert.deepEqual(namedFallback.launch.envSource, { file: base, path: ["launches", "neon", "env"] });
  assert.equal(launchEnvironment(namedFallback.launch.envSource, {}).EXAMPLE, "private-neon");

  const inlineFallback = json("resolve", "reader", "--launch", "astra", "--fallback", "1", "--model", "override-model",
    "--thinking", "medium");
  assert.equal(inlineFallback.launch.matchedBy, "explicit.fallback[1]");
  assert.equal(inlineFallback.launch.cli, "codex");
  assert.equal(inlineFallback.launch.model, "override-model");
  assert.equal(inlineFallback.launch.thinking, "medium");
  assert.deepEqual(inlineFallback.launch.envSource, { file: base, path: ["launches", "astra", "fallback", 1, "env"] });
  assert.equal(launchEnvironment(inlineFallback.launch.envSource, {}).EXAMPLE, "private-inline");

  assert.match(fail("resolve", "reader", "--launch", "absent"), /Unknown launch "absent"/);
  assert.match(fail("team", "resolve", "review", "--launch", "absent"), /Unknown launch "absent"/);
  for (const command of [["resolve", "reader"], ["run", "reader"], ["team", "resolve", "review"], ["team", "run", "review"]]) {
    assert.match(fail(...command, "--launch", "astra", "--cli", "codex"), /Choose either --launch or --cli/);
  }
  assert.match(fail("resolve", "reader", "--launch", "astra", "--fallback", "2"), /Fallback index 2 out of range/);
});

test("launch layers retain explicit nulls and locate invalid nested fallback fields", t => {
  const { home } = fixture(t);
  const backup = { cli: "pi", model: null, provider: null, thinking: null, args: ["--verbose"], env: { EXAMPLE: "value" } };
  const load = (model: unknown) => loadConfig(home, JSON.stringify({
    defaults: { launch: { cli: "pi", command: "runner", fallback: [{ ...backup, model }] } },
  }));
  assert.deepEqual(load(null).layers[0].defaults?.launch, { cli: "pi", command: "runner", fallback: [backup] });
  assert.throws(() => load(false), /defaults\.launch\.fallback\[0\]\.model: expected a string/);
});

test("launch references reject invalid names, missing definitions and cycles even before binding", t => {
  const { home } = fixture(t);
  const parse = input => loadConfig(home, JSON.stringify(input));
  const launch = (...fallback) => ({ cli: "pi", fallback });
  assert.throws(() => parse({ launches: { "Bad.name": launch() } }), /invalid launch name/);
  assert.throws(() => parse({ launches: { a: "b" } }), /launches\.a: expected an object/);
  assert.throws(() => parse({ defaults: { launch: launch("A") } }), /fallback\[0\]: expected a launch name/);
  assert.throws(() => parse({ launches: { a: launch("constructor") } }), /launches\.a\.fallback\[0\]: unknown launch "constructor"/);
  assert.throws(() => parse({ launches: { a: launch("a") } }), /circular launch reference: a -> a/);
  assert.throws(() => parse({ launches: { a: launch("b"), b: launch(launch("a")) } }),
    /launches\.b\.fallback\[0\]\.fallback\[0\]: circular launch reference: a -> b -> a/);
});

test("editor lists inherited launches, validates creation and previews local replacements", t => {
  const { home, meta } = fixture(t);
  const paths = resolveBotsPaths(home);
  writeFileSync(join(meta, "base.jsonc"), '{"launches":{"base":{"cli":"pi"}}}');
  const before = '{"extends":"./base.jsonc"}';
  const key = ["launches", "2_fast-run"];
  const created = editLaunch(paths, before, key, { cli: "pi", fallback: ["base"] });
  assert.equal(validateNewLaunch(created.config, "good-name_2"), undefined);
  assert.match(validateNewLaunch(created.config, "_bad"), /lowercase/);
  assert.match(validateNewLaunch(created.config, "base"), /already exists/);
  assert.deepEqual(launchOptions(created.config, true), [
    { label: "launches.2_fast-run", value: "launch:2_fast-run", hint: "edit" },
    { label: "launches.base", value: "launch:base", hint: "override locally" },
  ]);
  assert.deepEqual(launchOptions(created.config).map(o => o.value), ["launch:2_fast-run", "launch:base"]);
  const edited = editLaunch(paths, created.after, key, { cli: "agy" });
  assert.equal(edited.config.namedLaunches.get(key[1]).cli, "agy");
  for (const path of [["defaults"], ["bots", "reader"], ["roles", "review/leader"]]) {
    const { config } = editLaunch(paths, edited.after, [...path, "launch"], key[1]);
    assert.equal(config.launches.get(path.join(".")).name, key[1]);
  }
  assert.throws(() => editLaunch(paths, created.after, key, { cli: "pi", fallback: [key[1]] }), /circular/);
});

test("interactive edits preserve unrelated JSONC, validate candidates and reject stale writes", t => {
  const { home, file, json } = fixture(t);
  const paths = resolveBotsPaths(home);
  const before = '{\n  // retained\n  "defaults": { "launch": { "cli": "pi" } },\n}\n';
  writeFileSync(file, before);
  const key = ["bots", "reader", "launch"];
  assert.throws(() => editLaunch(paths, before, key, "absent"), /unknown launch/);
  const { after } = editLaunch(paths, before, key, { cli: "agy", env: { A: "B" } });
  assert.equal(readFileSync(file, "utf8"), before);
  assert.match(after, /\/\/ retained/);
  saveConfig(file, before, after);
  assert.equal(json("config", "reader").launch.cli, "agy");
  assert.throws(() => saveConfig(file, before, "{}"), /changed/);
  assert.equal(readFileSync(file, "utf8"), after);
});

test("config --edit sets and clears bot launch fields independently of the default", async t => {
  const { home, file, write, json } = fixture(t);
  const defaults = { launch: { cli: "codex", model: "shared" } };
  write({ defaults });
  const config = scriptedConfig(t, home);
  const preview = await config(["--edit"], "bot:reader", "pi", " fast ", "local", "high", "custom-pi",
    '["--verbose"]', true, "EXAMPLE", "private-demo", "", true);
  assert.doesNotMatch(preview, /private-demo/);
  const launch = {
    cli: "pi", model: "fast", provider: "local", thinking: "high", command: "custom-pi",
    args: ["--verbose"], env: { EXAMPLE: "private-demo" },
  };
  assert.deepEqual(readJsoncFile(file), { defaults, bots: { reader: { launch } } });
  const summary = JSON.parse(await config(["reader", "--json"]));
  assert.equal(summary.target, "bots.reader.launch");
  assert.equal(summary.launch.model, "fast");
  assert.deepEqual(summary.launch.envKeys, ["EXAMPLE"]);
  assert.doesNotMatch(JSON.stringify(summary), /private-demo/);
  const clearFields = ["pi", "", "", "", "", "[]"];
  await config(["reader", "--edit"], ...clearFields, false, true);
  assert.deepEqual(readJsoncFile(file), { defaults, bots: { reader: { launch: { cli: "pi", env: launch.env } } } });
  await config(["reader", "--edit"], ...clearFields, true, "", true);
  assert.deepEqual(readJsoncFile(file), { defaults, bots: { reader: { launch: { cli: "pi" } } } });
  assert.equal(json("config", "reader").launch.model, null);
});

test("config --edit creates and updates a named launch bound to one role", async t => {
  const { home, call, write, json } = fixture(t);
  call("team", "init", "review", "--bot", "reader");
  write({ defaults: { launch: { cli: "pi" } } });
  const config = scriptedConfig(t, home);
  await config(["--edit"], "new", "office", "codex", "first", "", "", "", "[]", false, true);
  await config(["--edit"], "role:review/leader", "launch:office", true);
  const role = ["--role", "review/leader"];
  assert.match(await config(role), /roles\.review\/leader\.launch → launches\.office/);
  assert.equal(json("config", ...role).launch.model, "first");
  await config(["--edit"], "launch:office", "codex", "second", "", "", "", "[]", false, true);
  assert.equal(json("config", ...role).launch.model, "second");
  assert.equal(json("config", "reader").launch.cli, "pi");
  await assert.rejects(config(["--role", "review"]), /Expected --role <team\/role>/);
  await assert.rejects(config(["--role", "review/missing"]), /Unknown role review\/missing/);
});

test("config --edit rejects invalid input and leaves the file intact on cancellation", async t => {
  const { home, file, write } = fixture(t);
  write({ defaults: { launch: { cli: "pi", model: "original" } } });
  const before = readFileSync(file, "utf8");
  const config = scriptedConfig(t, home);
  const edit = ["--edit"];
  const invalid = await config(edit, "new", "Bad.name", "valid", "pi", "", "", "", "",
    "[1]", "[]", true, "EXAMPLE", "", interrupt);
  assert.match(invalid, /lowercase/);
  assert.match(invalid, /array of strings/);
  assert.match(invalid, /Enter a value/);
  assert.match(invalid, /No changes saved/);
  assert.equal(readFileSync(file, "utf8"), before);

  const change = ["default", "pi", "updated", "", "", ""];
  await assert.rejects(config(edit, ...change, "[]", true, "HOME", "value", ""), /defaults\.launch\.env: .*reserved variable "HOME"/);
  assert.equal(readFileSync(file, "utf8"), before);
  await assert.rejects(config(edit, ...change, '["--approve"]', false), /defaults\.launch\.args/);
  assert.equal(readFileSync(file, "utf8"), before);
  const declined = await config(edit, ...change, "[]", false, false);
  assert.match(declined, /updated/);
  assert.match(declined, /No changes saved/);
  assert.equal(readFileSync(file, "utf8"), before);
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
        value: process.env.HB_PRIVATE_EXAMPLE, args: process.argv.slice(3), nested,
        disabled: process.env.BOTS_NO_BOARD, inherited: process.env.bots_Task_Extra
      }));
    } else process.stdout.write(process.env.HB_PRIVATE_EXAMPLE || "unset");
  `);
  writeFileSync(join(dir, "probe.mjs"), `export default {
    name:"probe", binary:"missing-hb-probe", capabilities:[],
    build({context}) {return {args:[${JSON.stringify(agent)},context.promptFiles[0].path]}}
  }`);
  const readerConfigFile = join(meta, "bots", "reader", "bot.jsonc");
  const readerConfig = readJsoncFile<Record<string, unknown>>(readerConfigFile);
  writeFileSync(readerConfigFile, JSON.stringify({ ...readerConfig, mode: "rw", spawn: true }));
  const launch = { cli: "probe", command: process.execPath };
  write({ defaults: { launch }, bots: { reader: { launch: { ...launch, env: { HB_PRIVATE_EXAMPLE: secret }, args } } } });
  const name = "hb-launch-" + randomUUID().slice(0, 8);
  const flags = ["reader", "--cwd", home, ...(bg ? ["--bg", "--name", name] : [])];
  const p = json("resolve", ...flags);
  assert.equal(p.cliCommand.cmd, process.execPath);
  assert.equal(JSON.stringify(p).includes(secret), false);
  assert.equal(launchEnvironment(p.launch.envSource, {}).HB_PRIVATE_EXAMPLE, secret);
  try {
    opts.env.bots_Task_Extra = "parent";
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
