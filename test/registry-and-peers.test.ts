import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { writeBotDoc } from "../dist/workspace/docs-store.js";
import { loadPeers, parseBotRef } from "../dist/workspace/peers.js";
import { getBot, listBots } from "../dist/workspace/registry.js";
import { buildLaunchPlan, initBot, setupHome } from "../dist/runner/index.js";
import { runtimeCliBinDir } from "../dist/runner/runtime-cli.js";

function makeTempRoot(prefix = "hb-peer-") {
  return mkdtempSync(join(tmpdir(), prefix));
}

test("background plans fit hc names while preserving the original scope", async t => {
  const home = makeTempRoot();
  t.after(() => rmSync(home, { recursive: true, force: true }));
  setupHome({ homeDir: home });
  initBot("reviewer", { homeOpts: home, callerCwd: home });
  const preview = (scope?: string, name?: string) => buildLaunchPlan("reviewer", {
    homeOpts: home, bg: true, asyncDelivery: true, task: "Check", scope, name, board: false,
  });
  assert.equal((await preview()).terminalName, "bot-reviewer");
  const exact = "a".repeat(23);
  assert.equal((await preview(exact)).terminalName, `reviewer-${exact}`);
  const scope = exact + "1";
  const plan = await preview(scope);
  assert.match(plan.terminalName, /^reviewer-a{14}-[0-9a-f]{8}$/);
  assert.equal((await preview(scope)).terminalName, plan.terminalName);
  assert.notEqual((await preview(exact + "2")).terminalName, plan.terminalName);
  const args = plan.hcCommand!.args;
  assert.equal(args[args.indexOf("--name") + 1], plan.terminalName);
  assert.ok(args.includes(`scope=${scope}`));
  assert.ok(plan.taskEnvelope!.includes(`scope=${scope} |`));
  assert.equal(plan.watcher!.scope, scope);
  const mixed = await preview("PR/修复 A");
  assert.match(mixed.terminalName, /^reviewer-pr-a-[0-9a-f]{8}$/);
  assert.ok(mixed.watcher!.labels.includes("scope=PR/修复 A"));
  assert.notEqual((await preview("pr/a")).terminalName, mixed.terminalName);
  const longBot = "x".repeat(32);
  initBot(longBot, { homeOpts: home, callerCwd: home });
  assert.match((await buildLaunchPlan(longBot, { homeOpts: home, bg: true, board: false })).terminalName, /^bot-x{19}-[0-9a-f]{8}$/);

  for (const name of ["x", "1.a_b-c", "t0", "test", "t7a", "a".repeat(32)]) {
    assert.equal((await preview(scope, name)).terminalName, name);
  }
  for (const name of ["", "A", "_bad", "-bad", ".bad", "bad/slug", "t7", "t7z", "a".repeat(33)]) {
    await assert.rejects(preview(scope, name), /Invalid hc --name .*1-32.*t7/);
  }
  const foregroundLong = await buildLaunchPlan(longBot, { homeOpts: home, board: false });
  assert.match(foregroundLong.terminalName, /^bot-x{19}-[0-9a-f]{8}$/);
  for (const name of ["", "A", "_bad", "bad/slug", "t7", "a".repeat(33)]) {
    await assert.rejects(
      buildLaunchPlan("reviewer", { homeOpts: home, name, board: false }),
      /Invalid hc --name .*1-32.*t7/,
    );
  }
});

test("registry scans .herdr-bots/bots and lets bots.local override", () => {
  const home = makeTempRoot();
  try {
    setupHome({ homeDir: home });
    mkdirSync(join(home, ".herdr-bots", "bots", "reviewer", "skills"), { recursive: true });
    writeFileSync(
      join(home, ".herdr-bots", "bots", "reviewer", "bot.jsonc"),
      `{ "description": "shared reviewer", "mode": "ro" }\n`
    );
    writeFileSync(join(home, ".herdr-bots", "bots", "reviewer", "AGENTS.md"), "# Reviewer\n");

    mkdirSync(join(home, ".herdr-bots", "bots.local", "reviewer"), { recursive: true });
    writeFileSync(
      join(home, ".herdr-bots", "bots.local", "reviewer", "bot.jsonc"),
      `{ "description": "local override", "mode": "ro" }\n`
    );
    mkdirSync(join(home, ".herdr-bots", "bots.local", "ops", "skills"), { recursive: true });

    const bots = listBots(home);
    assert.deepEqual(
      bots.map((b) => [b.name, b.source]),
      [
        ["ops", "local"],
        ["reviewer", "local"],
      ]
    );
    assert.equal(getBot("reviewer", home).description, "local override");
    assert.equal(getBot("ops", home).skillsDir, join(home, ".herdr-bots", "bots.local", "ops", "skills"));
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("cross-repo peer addressing supports <peer>:<bot> and <path>:<bot> with isolated sessions", async () => {
  const coordHome = makeTempRoot("hb-coord-");
  const projectHome = makeTempRoot("hb-project-");
  try {
    setupHome({ homeDir: coordHome, ignoreRepos: true });
    writeFileSync(
      join(coordHome, ".herdr-bots", "config.local.jsonc"),
      `{ "defaults": { "launch": { "cli": "pi", "provider": "provider-a", "model": "coding-model", "thinking": "max" } } }`
    );
    initBot("reviewer", { homeOpts: coordHome, callerCwd: coordHome, mode: "ro" });

    setupHome({
      homeDir: projectHome,
      extendsConfig: join(coordHome, ".herdr-bots", "config.local.jsonc"),
    });
    writeFileSync(
      join(projectHome, ".herdr-bots", "peers.jsonc"),
      `{ "peers": { "coord": ${JSON.stringify(coordHome)} } }\n`
    );

    assert.equal(loadPeers(projectHome).coord, coordHome);
    // Peer launches use the caller's adapter registry.
    mkdirSync(join(coordHome, ".herdr-bots", "adapters"));
    writeFileSync(join(coordHome, ".herdr-bots", "adapters", "pi.mjs"), 'throw new Error("peer override")');

    const plan = await buildLaunchPlan("coord:reviewer", {
      homeOpts: projectHome,
      callerCwd: projectHome,
      cwd: projectHome,
      bg: true,
      scope: "pr-1",
      owner: "t1",
      board: false,
    });
    assert.equal(plan.isExternalPeer, true);
    assert.equal(plan.launch.model, "coding-model");
    assert.equal(plan.home, projectHome);
    assert.equal(plan.botHome, coordHome);
    assert.equal(plan.bot.dir, join(coordHome, ".herdr-bots", "bots", "reviewer"));
    assert.ok(plan.cliCommand.sessionsDir?.startsWith(join(projectHome, ".herdr-bots", "runtime", "sessions")));
    assert.equal(plan.childEnvVars.PATH.split(delimiter)[0], runtimeCliBinDir(projectHome));
    if (process.platform !== "win32") {
      assert.ok(plan.hcCommand?.args.includes(`PATH=${plan.childEnvVars.PATH}`));
      assert.ok(plan.hcCommand?.args.includes(`HERDR_BOTS_HOME=${projectHome}`));
      assert.ok(plan.hcCommand?.args.includes("BOTS_CURRENT_BOT=coord:reviewer"));
    }

    const ref = parseBotRef(`${coordHome}:reviewer`, { homeOpts: projectHome, callerCwd: projectHome });
    assert.equal(ref.targetHome, coordHome);
    assert.equal(ref.botName, "reviewer");

    assert.throws(
      () =>
        writeBotDoc(ref.botName, {
          file: "AGENTS.md",
          content: "blocked",
          callerCwd: projectHome,
          homeOpts: ref.targetHome,
        }),
      /Permission denied/
    );
  } finally {
    rmSync(coordHome, { recursive: true, force: true });
    rmSync(projectHome, { recursive: true, force: true });
  }
});
