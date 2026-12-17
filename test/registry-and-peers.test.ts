import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { writeBotDoc } from "../dist/core/docs-store.js";
import { loadPeers, parseBotRef } from "../dist/core/peers.js";
import { getBot, listBots } from "../dist/core/registry.js";
import { buildLaunchPlan, initBot, setupHome } from "../dist/core/runner.js";

function makeTempRoot(prefix = "hb-peer-") {
  return mkdtempSync(join(tmpdir(), prefix));
}

test("registry scans .herdr-bots/bots and lets bots.local override", () => {
  const home = makeTempRoot();
  try {
    setupHome({ homeDir: home });
    mkdirSync(join(home, ".herdr-bots", "bots", "reviewer", "skills"), { recursive: true });
    writeFileSync(
      join(home, ".herdr-bots", "bots", "reviewer", "bot.jsonc"),
      `{ "description": "shared reviewer", "taskType": "work", "mode": "ro" }\n`
    );
    writeFileSync(join(home, ".herdr-bots", "bots", "reviewer", "AGENTS.md"), "# Reviewer\n");

    mkdirSync(join(home, ".herdr-bots", "bots.local", "reviewer"), { recursive: true });
    writeFileSync(
      join(home, ".herdr-bots", "bots.local", "reviewer", "bot.jsonc"),
      `{ "description": "local override", "taskType": "architecture", "mode": "ro" }\n`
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
      `{ "routes": { "work": { "cli": "pi", "provider": "provider-a", "model": "coding-model", "thinking": "max" } } }`
    );
    initBot("reviewer", { homeOpts: coordHome, callerCwd: coordHome, taskType: "work", mode: "ro" });

    setupHome({
      homeDir: projectHome,
      extendsConfig: join(coordHome, ".herdr-bots", "config.local.jsonc"),
    });
    writeFileSync(
      join(projectHome, ".herdr-bots", "peers.jsonc"),
      `{ "peers": { "coord": ${JSON.stringify(coordHome)} } }\n`
    );

    assert.equal(loadPeers(projectHome).coord, coordHome);
    // Inheriting a route and selecting a peer bot must not execute the peer's adapter code.
    mkdirSync(join(coordHome, ".herdr-bots", "adapters"));
    writeFileSync(join(coordHome, ".herdr-bots", "adapters", "pi.mjs"), 'throw new Error("peer override")');

    const plan = await buildLaunchPlan("coord:reviewer", {
      homeOpts: projectHome,
      callerCwd: projectHome,
      cwd: projectHome,
      bg: true,
      scope: "pr-1",
      owner: "t1",
    });
    assert.equal(plan.isExternalPeer, true);
    assert.equal(plan.route.model, "coding-model");
    assert.equal(plan.home, projectHome);
    assert.equal(plan.botHome, coordHome);
    assert.equal(plan.bot.dir, join(coordHome, ".herdr-bots", "bots", "reviewer"));
    assert.ok(plan.cliCommand.sessionsDir?.startsWith(join(projectHome, ".herdr-bots", "runtime", "sessions")));
    assert.equal(plan.childEnvVars.PATH.split(delimiter)[0], join(projectHome, ".herdr-bots", "runtime", "bin"));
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
