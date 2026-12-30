import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import {
  PACKAGE_ROOT, readBotDoc, readBotMemory, readJsoncFile, readRepoDoc, writeBotDoc, writeBotMemory, writeRepoDoc,
} from "@herdr-bots/bots/workspace";
import { initBot, setupHome } from "@herdr-bots/bots/runner";

const BIN_PATH = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "bots.mjs");

function makeTempRoot(prefix = "hb-cli-") {
  return mkdtempSync(join(tmpdir(), prefix));
}

function runBin(args: string[], cwd: string, envOverrides: Record<string, string | undefined> = {}) {
  const env = { ...process.env };
  delete env.HERDR_BOTS_HOME;
  for (const [k, v] of Object.entries(envOverrides)) {
    if (v === undefined) delete env[k];
    else env[k] = v;
  }
  return spawnSync(process.execPath, [BIN_PATH, ...args], {
    cwd,
    env,
    encoding: "utf8",
  });
}

test("AGENTS.local.md and legacy memory share one active path with explicit backed-up migration", t => {
  const home = makeTempRoot();
  t.after(() => rmSync(home, { recursive: true, force: true }));
  setupHome({ homeDir: home, withCoordinator: true });
  const dir = join(home, ".herdr-bots/bots/coordinator");
  const legacy = join(dir, "memory.local.md");
  const current = join(dir, "AGENTS.local.md");
  const path = () => runBin(["memory", "path", "coordinator"], home).stdout.trim();
  assert.equal(path(), current);
  writeFileSync(legacy, "legacy");
  setupHome({ homeDir: home });
  assert.equal(path(), legacy);
  assert.equal(runBin(["memory", "write", "coordinator", "--append", "--content", "note"], home).status, 0);
  const { migratedInstructions } = setupHome({ homeDir: home, migrate: true });
  assert.equal(path(), current);
  assert.equal(existsSync(legacy), false);
  assert.equal(readFileSync(migratedInstructions[0].backup, "utf8"), "legacy\nnote");
  writeFileSync(legacy, "other");
  assert.deepEqual(setupHome({ homeDir: home, migrate: true }).migratedInstructions, []);
  assert.equal(readBotMemory("coordinator", { homeOpts: home }).content, "legacy\nnote");
  const plan = JSON.parse(runBin(["resolve", "coordinator", "--cwd", home, "--json"], home).stdout);
  assert.deepEqual(plan.cliCommand.context.promptFiles.filter(p => p.layer === "bot-memory").map(p => p.path), [current]);
  assert.equal(readFileSync(legacy, "utf8"), "other");
  assert.throws(() => writeBotMemory("coordinator", {
    homeOpts: home, file: "notes.local.dir/../AGENTS.md", content: "bad",
  }), /naming convention/);
});

test("memory *.local.* naming guard and cwd write boundaries enforce ownership", () => {
  const home = makeTempRoot("hb-perm-");
  const outside = makeTempRoot("hb-outside-");
  try {
    setupHome({ homeDir: home });
    assert.throws(
      () => initBot("shared-bot", { homeOpts: home, callerCwd: outside }),
      /Permission denied/
    );
    initBot("shared-bot", { homeOpts: home, callerCwd: home, mode: "ro" });

    writeBotDoc("shared-bot", {
      file: "AGENTS.md",
      content: "# Updated\n",
      callerCwd: home,
      homeOpts: home,
    });
    assert.equal(readBotDoc("shared-bot", { homeOpts: home }).content, "# Updated\n");

    assert.throws(
      () => writeBotMemory("shared-bot", { file: "AGENTS.md", content: "x", homeOpts: home }),
      /\*\.local\.\*/
    );
    writeBotMemory("shared-bot", { content: "- note 1\n", homeOpts: home });
    writeBotMemory("shared-bot", { content: "- note 2\n", append: true, homeOpts: home });
    assert.equal(readBotMemory("shared-bot", { homeOpts: home }).content, "- note 1\n- note 2\n");

    writeRepoDoc({ cwd: outside, content: "line 1\n", homeOpts: home });
    assert.equal(readRepoDoc({ cwd: outside, homeOpts: home }).content, "line 1\n");
  } finally {
    rmSync(home, { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
  }
});

test("commander CLI end-to-end: --version, --skill, setup, init, resolve --fallback, and guard", () => {
  const home = makeTempRoot("hb-e2e-home-");
  const outside = makeTempRoot("hb-e2e-out-");
  try {
    const ver = runBin(["--version"], outside);
    assert.equal(ver.status, 0);
    assert.match(ver.stdout.trim(), /^\d+\.\d+\.\d+$/);

    const skill = runBin(["--skill"], outside);
    assert.equal(skill.status, 0);
    assert.ok(skill.stdout.includes("# bots manual (herdr-bots)"));

    const builtins = runBin(["adapters", "--json"], outside);
    assert.equal(builtins.status, 0, builtins.stderr);
    assert.deepEqual(JSON.parse(builtins.stdout).map((a) => a.name), ["agy", "codex", "pi"]);

    const setupRes = runBin(["setup", "--ignore-repos"], home);
    assert.equal(setupRes.status, 0);

    // Removed top-level shortcuts are rejected.
    for (const shortcut of ["console", "coord", "coordinator"]) {
      const rejected = runBin([shortcut, "--resolve"], home);
      assert.equal(rejected.status, 1, shortcut);
      assert.match(rejected.stderr, /unknown option|too many arguments/);
    }

    // Missing coordinator fails through the normal bot lookup.
    const missingCoord = runBin(["resolve", "coordinator", "--json"], home);
    assert.equal(missingCoord.status, 1);
    assert.match(missingCoord.stderr, /Unknown bot "coordinator"/);

    // Template init creates root coordinator (rw + spawn=self)
    const initCoord = runBin(["init", "coordinator", "--template", "coordinator"], home);
    assert.equal(initCoord.status, 0);
    const coordPlanRes = runBin(["resolve", "coordinator", "--cwd", home, "--json"], home);
    assert.equal(coordPlanRes.status, 0, coordPlanRes.stderr);
    const coordPlan = JSON.parse(coordPlanRes.stdout);
    assert.equal(coordPlan.bot.name, "coordinator");
    assert.equal(coordPlan.mode, "rw");
    assert.equal(coordPlan.bot.spawn, "self");
    assert.equal(coordPlan.cwd, home);

    writeFileSync(
      join(home, ".herdr-bots", "config.local.jsonc"),
      `{
        "defaults": {
          "launch": {
            "cli": "pi",
            "provider": "p1",
            "model": "m1",
            "thinking": "max",
            "fallback": [{ "cli": "pi", "provider": "p2", "model": "m2", "thinking": "high" }]
          }
        }
      }`
    );

    const initRes = runBin(["init", "reviewer", "--mode", "ro"], home);
    assert.equal(initRes.status, 0);

    const resolveFb = runBin(["resolve", "reviewer", "--fallback", "--json"], home);
    assert.equal(resolveFb.status, 0);
    const parsed = JSON.parse(resolveFb.stdout);
    assert.equal(parsed.launch.matchedBy, "defaults.fallback[0]");
    assert.equal(parsed.launch.provider, "p2");

    // External workspace blocked from editing tracked bot doc
    const blocked = runBin(["doc", "write", "reviewer", "--content", "x"], outside, {
      HERDR_BOTS_HOME: home,
    });
    assert.equal(blocked.status, 1);
    assert.match(blocked.stderr, /Permission denied/);
  } finally {
    rmSync(home, { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
  }
});

test("bundled skill scripts/bots.mjs runs completely standalone when copied outside repo", () => {
  const isolatedSkill = makeTempRoot("hb-standalone-skill-");
  const workspace = makeTempRoot("hb-standalone-ws-");
  try {
    cpSync(join(PACKAGE_ROOT, "skills", "herdr-bots"), isolatedSkill, { recursive: true });
    assert.equal(existsSync(join(isolatedSkill, "package.json")), true);
    assert.equal(existsSync(join(isolatedSkill, "scripts", "install.mjs")), false);
    assert.equal(existsSync(join(isolatedSkill, "scripts", "install.sh")), false);
    const standaloneBin = join(isolatedSkill, "scripts", "bots.mjs");
    const env = { ...process.env };
    delete env.HERDR_BOTS_HOME;

    const ver = spawnSync(process.execPath, [standaloneBin, "--version"], { cwd: workspace, env, encoding: "utf8" });
    assert.equal(ver.status, 0);
    assert.match(ver.stdout.trim(), /^\d+\.\d+\.\d+$/);

    const setupRes = spawnSync(
      process.execPath,
      [standaloneBin, "setup", "--ignore-repos", "--with-coordinator"],
      {
        cwd: workspace,
        env,
        encoding: "utf8",
      }
    );
    assert.equal(setupRes.status, 0);

    const coordRes = spawnSync(process.execPath, [standaloneBin, "resolve", "coordinator", "--cwd", workspace, "--json"], {
      cwd: workspace,
      env,
      encoding: "utf8",
    });
    assert.equal(coordRes.status, 0, coordRes.stderr);
    const coordPlan = JSON.parse(coordRes.stdout);
    assert.equal(coordPlan.bot.name, "coordinator");
    assert.equal(coordPlan.mode, "rw");
    assert.equal(coordPlan.bot.spawn, "self");
    assert.equal(coordPlan.cwd, workspace);

    const initRes = spawnSync(process.execPath, [standaloneBin, "init", "helper"], {
      cwd: workspace,
      env,
      encoding: "utf8",
    });
    assert.equal(initRes.status, 0);

    const resolveRes = spawnSync(process.execPath, [standaloneBin, "resolve", "helper", "--json"], {
      cwd: workspace,
      env,
      encoding: "utf8",
    });
    assert.equal(resolveRes.status, 0);
    const plan = JSON.parse(resolveRes.stdout);
    // The isolated Skill supplies its own orchestration guidance.
    assert.ok(plan.cliCommand.context.skillPaths.includes(join(isolatedSkill, "scripts", "assets", "bots-cli")));
    assert.equal(existsSync(join(isolatedSkill, "node_modules")), false);

    function query(...args: string[]) {
      const result = spawnSync(process.execPath, [standaloneBin, ...args, "--json"], {
        cwd: workspace, env, encoding: "utf8",
      });
      assert.equal(result.status, 0, result.stderr);
      return JSON.parse(result.stdout);
    }
    const meta = join(workspace, ".herdr-bots");
    for (const [name, schema] of [
      ["config.local.jsonc", "config"],
      ["bots/coordinator/bot.jsonc", "bot"], ["bots/helper/bot.jsonc", "bot"],
    ]) {
      const file = join(meta, name);
      const ref = resolve(dirname(file), readJsoncFile(file).$schema);
      assert.equal(ref, join(meta, "runtime", "schemas", schema + ".schema.json"));
      assert.equal(JSON.parse(readFileSync(ref, "utf8")).type, "object");
    }
    assert.deepEqual(readJsoncFile(join(meta, "config.local.jsonc")), {
      $schema: "./runtime/schemas/config.schema.json",
      defaults: { launch: { cli: "pi" } },
    });
    for (const p of [coordPlan, plan]) {
      assert.equal(p.launch.cli, "pi");
      assert.equal(p.launch.model, null);
      assert.equal(p.launch.provider, null);
      assert.deepEqual(p.launch.fallback, []);
      assert.equal(p.launch.sourceFile, join(meta, "config.local.jsonc"));
    }
    const peers = { "$schema": "./runtime/schemas/peers.schema.json", peers: { team: "." } };
    const initialConfig = readJsoncFile(join(meta, "config.local.jsonc"));
    writeFileSync(join(meta, "config.local.jsonc"), JSON.stringify({ ...initialConfig, ...peers }));
    assert.ok(existsSync(join(meta, peers.$schema)));
    assert.ok(query("peers").team);
    assert.doesNotMatch(JSON.stringify(query("peers")), /\$schema/);

    const filters = JSON.stringify({
      defaults: { launch: { cli: "pi" }, skills: { bot: false } },
      bots: { helper: { launch: { cli: "pi", model: "test-model" } } },
    });
    writeFileSync(join(meta, "config.local.jsonc"), filters);
    query("setup");
    assert.equal(readFileSync(join(meta, "config.local.jsonc"), "utf8"), filters);
    assert.equal(query("resolve", "helper").launch.model, "test-model");
    assert.deepEqual(query("resolve", "helper").cliCommand.context.skillPaths, [
      join(isolatedSkill, "scripts", "assets", "bots-cli"),
    ]);

    const adapters = query("adapters");
    assert.deepEqual(adapters.map((a) => a.name), ["agy", "codex", "pi"]);
    for (const { name, source, binary, capabilities } of adapters) {
      assert.equal(source, "builtin");
      assert.equal(binary, name);
      assert.ok(capabilities.includes("model"));
      assert.equal(query("resolve", "helper", "--cli", name).cliCommand.cmd, name);
    }

    // Changing only a sibling file changes the resolved command in a fresh process.
    const scripts = join(isolatedSkill, "scripts", "adapters");
    const local = join(workspace, ".herdr-bots", "adapters");
    mkdirSync(local);
    function install(dir: string, name: string, binary: string) {
      writeFileSync(join(dir, `${name}.mjs`), `export default {
        name: "${name}", binary: "${binary}", capabilities: ["model"],
        build: ({ launch, context }) => ({ args: [launch.model, context.promptFiles[0].path] })
      }`);
    }
    install(scripts, "pi", "replacement");
    assert.equal(query("resolve", "helper").cliCommand.cmd, "replacement");
    install(local, "pi", "override");
    assert.equal(query("resolve", "helper").cliCommand.cmd, "override");
    install(local, "custom", "custom-agent");
    const custom = query("resolve", "helper", "--cli", "custom", "--model", "test");
    assert.equal(custom.cliCommand.cmd, "custom-agent");
    assert.match(custom.sessionRulesPath, /session-rules-[a-f0-9]+\.md$/);
    assert.deepEqual(custom.cliCommand.args, ["test", custom.sessionRulesPath]);
    assert.deepEqual(query("adapters").filter((a) => a.source === "workspace").map((a) => a.name), ["custom", "pi"]);

    const board = join(isolatedSkill, "scripts", "board.mjs");
    const preview = () => spawnSync(process.execPath, [board, "task", "run", "helper", "--task-id", "review",
      "--preview", "--cli", "custom", "--model", "test"], {
      cwd: workspace, env: { ...env, BOTS_NO_BOARD: "1" }, encoding: "utf8", timeout: 10000,
    });
    const before = JSON.parse(preview().stdout);
    const rules = join(isolatedSkill, "scripts/assets/session-rules.md");
    const original = readFileSync(rules, "utf8");
    writeFileSync(rules, original.replace("Keep this session responsive.", "Updated rule."));
    const updated = JSON.parse(preview().stdout);
    assert.notEqual(updated.sessionRulesPath, before.sessionRulesPath);
    assert.match(updated.cliCommand.context.promptFiles[0].rendered, /Updated rule\./);
    for (const contents of [original.replace(/^## Delegation[\s\S]*?(?=^## )/m, ""), "  \n", null]) {
      if (contents === null) rmSync(rules);
      else writeFileSync(rules, contents);
      const check = (...args: string[]) => spawnSync(process.execPath, [standaloneBin, ...args], {
        cwd: workspace, env, encoding: "utf8",
      });
      const doctor = check("doctor", "--json");
      assert.equal(JSON.parse(doctor.stdout).checks.find(c => c.name === "session-rules").ok, true);
      assert.equal(query("resolve", "helper", "--cli", "custom", "--model", "test").sessionRulesPath, custom.sessionRulesPath);
      const blocked = preview();
      assert.equal(blocked.status, 1);
      assert.match(blocked.stderr, /session-rules\.md/);
    }
  } finally {
    rmSync(isolatedSkill, { recursive: true, force: true });
    rmSync(workspace, { recursive: true, force: true });
  }
});
