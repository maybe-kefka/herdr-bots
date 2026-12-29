import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { buildLaunchPlan, setupHome } from "../dist/runner/index.js";
import { loadTeam } from "../dist/workspace/teams.js";
import { resolveBotsPaths } from "../dist/workspace/paths.js";

function cleanEnv(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of Object.keys(env)) {
    if (/^(?:BOTS_|HC_|HERDR_BOTS_)/.test(key)) delete env[key];
  }
  return { ...env, ...extra };
}

function writeBot(home: string, name: string, spec: Record<string, unknown> = {}) {
  const dir = join(home, ".herdr-bots", "bots", name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "bot.jsonc"), JSON.stringify({ mode: "rw", spawn: "self", ...spec }, null, 2));
  writeFileSync(join(dir, "AGENTS.md"), `# ${name}\n`);
}

function writeTeam(home: string, name: string, roles: Record<string, unknown>) {
  const dir = join(home, ".herdr-bots", "teams", name);
  mkdirSync(join(dir, "roles"), { recursive: true });
  for (const role of Object.keys(roles)) mkdirSync(join(dir, "roles", role), { recursive: true });
  writeFileSync(join(dir, "team.jsonc"), JSON.stringify({ leader: "leader", roles }, null, 2));
  writeFileSync(join(dir, "AGENTS.md"), `# ${name}\n`);
}

function fixture(t: TestContext, prefix = "hb-team-child-") {
  const home = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  setupHome({ homeDir: home });
  writeBot(home, "orchestrator", { spawn: "self" });
  writeBot(home, "leaf", { spawn: false });
  writeTeam(home, "a", {
    leader: { bot: "orchestrator", spawn: ["worker", "team:b", "team:r"] },
    worker: { bot: "leaf", spawn: [] },
  });
  writeTeam(home, "b", { leader: { bot: "orchestrator", spawn: ["team:c"] } });
  writeTeam(home, "c", { leader: { bot: "orchestrator", spawn: ["team:d"] } });
  writeTeam(home, "d", {
    leader: { bot: "orchestrator", spawn: ["leaf-role"] },
    "leaf-role": { bot: "leaf", spawn: [] },
  });
  writeTeam(home, "r", { leader: { bot: "orchestrator", mode: "ro", spawn: [] } });
  writeTeam(home, "cycself", { leader: { bot: "orchestrator", spawn: ["team:cycself"] } });
  writeTeam(home, "cyca", { leader: { bot: "orchestrator", spawn: ["team:cycb"] } });
  writeTeam(home, "cycb", { leader: { bot: "orchestrator", spawn: ["team:cyca"] } });
  writeTeam(home, "brokenchild", { leader: { bot: "orchestrator", spawn: ["team:missing"] } });
  const canonical = realpathSync(home);
  return { home, canonical };
}

function envFor(
  home: string,
  team: string,
  role: string,
  spawn: string[],
  runId: string,
  chain?: string,
  extra: Record<string, string> = {},
): NodeJS.ProcessEnv {
  return cleanEnv({
    HERDR_BOTS_HOME: home,
    BOTS_CURRENT_TEAM: team,
    BOTS_CURRENT_ROLE: role,
    BOTS_TEAM_RUN_ID: runId,
    BOTS_TEAM_SPAWN: spawn.join(","),
    BOTS_TEAM_DIR: join(home, ".herdr-bots", "teams", team),
    BOTS_CURRENT_BOT: "orchestrator",
    BOTS_CURRENT_BOT_REF: "orchestrator",
    BOTS_CURRENT_MODE: "rw",
    HC_TERMINAL_ID: "t123",
    ...(chain !== undefined ? { BOTS_TEAM_CHAIN: chain } : {}),
    ...extra,
  });
}

test("static team loads validate child teams, arbitrary DAG depth and reject cycles", t => {
  const { home, canonical } = fixture(t, "hb-team,static-");
  const paths = resolveBotsPaths(home);
  const a = loadTeam(paths, "a");
  assert.deepEqual(a.roles.leader.spawn, ["worker", "team:b", "team:r"]);
  assert.ok(loadTeam(paths, "d"));
  assert.throws(() => loadTeam(paths, "cycself"), /Team spawn cycle detected: cycself -> cycself/);
  assert.throws(() => loadTeam(paths, "cyca"), /Team spawn cycle detected: cyca -> cycb -> cyca/);
  assert.throws(() => loadTeam(paths, "brokenchild"), /Unknown team "missing"/);
  // Child teams are black boxes: not part of intra-team reachability or role definitions.
  assert.deepEqual(Object.keys(a.roles).sort(), ["leader", "worker"]);
  assert.ok(canonical.length > 0);
});

test("nested teams preserve workspace paths containing commas across launches", async t => {
  const { home, canonical } = fixture(t, "hb-team,child-");
  const base = { homeOpts: home, cwd: home, bg: true, board: false };
  const a = await buildLaunchPlan("", { ...base, team: "a", env: cleanEnv() });
  const worker = await buildLaunchPlan("", { ...base, role: "worker", env: a.childEnvVars });
  assert.deepEqual(JSON.parse(worker.childEnvVars.BOTS_TEAM_CHAIN), [`${canonical}::a`]);
  const b = await buildLaunchPlan("", { ...base, team: "b", env: a.childEnvVars });
  const c = await buildLaunchPlan("", { ...base, team: "c", env: b.childEnvVars });
  assert.deepEqual(JSON.parse(c.childEnvVars.BOTS_TEAM_CHAIN), [
    `${canonical}::a`, `${canonical}::b`, `${canonical}::c`,
  ]);
});

test("runtime cycle checks use canonical workspace and team identity for comma paths", async t => {
  const { home, canonical } = fixture(t, "hb-team,cycle-");
  const base = { homeOpts: home, cwd: home, bg: true, board: false, team: "a" };
  const runId = "44444444-4444-4444-4444-444444444444";
  // Keep the live configuration acyclic so only the session's ancestors can close a cycle.
  writeTeam(home, "a", { leader: { bot: "orchestrator", spawn: [] } });
  writeTeam(home, "b", { leader: { bot: "orchestrator", spawn: ["team:a"] } });
  writeTeam(home, "c", { leader: { bot: "orchestrator", spawn: ["team:a"] } });
  const envB = envFor(home, "b", "leader", ["team:a"], runId, JSON.stringify([
    `${canonical}/.::a`, `${canonical}::b`,
  ]));
  await assert.rejects(buildLaunchPlan("", { ...base, env: envB }), /Team spawn cycle detected: a -> b -> a/);
  const envC = envFor(home, "c", "leader", ["team:a"], runId, JSON.stringify([
    `${canonical}::a`, `${canonical}::b`, `${canonical}::c`,
  ]));
  await assert.rejects(buildLaunchPlan("", { ...base, env: envC }), /Team spawn cycle detected: a -> b -> c -> a/);

  const other = join(canonical, "other");
  envB.BOTS_TEAM_CHAIN = JSON.stringify([`${other}::a`, `${canonical}::b`]);
  const child = await buildLaunchPlan("", { ...base, env: envB });
  assert.deepEqual(JSON.parse(child.childEnvVars.BOTS_TEAM_CHAIN), [
    `${other}::a`, `${canonical}::b`, `${canonical}::a`,
  ]);
});

test("team roles delegate black-box child teams with fresh runs, chain env, labels and no depth cap", async t => {
  const { home, canonical } = fixture(t);
  const parentA = "11111111-1111-1111-1111-111111111111";
  const parentB = "22222222-2222-2222-2222-222222222222";
  const parentC = "33333333-3333-3333-3333-333333333333";
  // A running legacy session passes comma-separated canonical entries to its child.
  const envA = envFor(home, "a", "leader", ["worker", "team:b", "team:r"], parentA, `${canonical}::a`);

  const childB = await buildLaunchPlan("", {
    homeOpts: home, team: "b", cwd: home, bg: true, board: false, env: envA,
  });
  assert.equal(childB.team?.team, "b");
  assert.notEqual(childB.team?.runId, parentA);
  assert.match(childB.team!.runId, /^[a-f0-9-]{36}$/);
  assert.equal(childB.childEnvVars.BOTS_PARENT_TEAM_RUN_ID, parentA);
  assert.deepEqual(JSON.parse(childB.childEnvVars.BOTS_TEAM_CHAIN), [`${canonical}::a`, `${canonical}::b`]);
  assert.equal(childB.childEnvVars.BOTS_CURRENT_TEAM, "b");
  assert.equal(childB.childEnvVars.BOTS_TEAM_RUN_ID, childB.team!.runId);
  assert.equal(childB.childEnvVars.BOTS_TEAM_SPAWN, "team:c");
  assert.equal(childB.childEnvVars.BOTS_CURRENT_MODE, "rw");
  assert.ok(childB.childEnvVars.BOTS_CURRENT_SPAWN.includes("\"team\""));
  assert.ok(childB.hcCommand!.args.includes(`parent_run=${parentA}`));
  assert.ok(childB.hcCommand!.args.includes("owner=t123"));
  assert.ok(childB.hcCommand!.args.includes("team=b"));
  assert.ok(childB.hcCommand!.args.includes(`run=${childB.team!.runId}`));
  assert.ok(!childB.hcCommand!.args.includes(`run=${parentA}`));

  // C from B and D from C extend the chain without any artificial depth limit.
  const envB = envFor(home, "b", "leader", ["team:c"], parentB, `${canonical}::a,${canonical}::b`);
  const childC = await buildLaunchPlan("", {
    homeOpts: home, team: "c", cwd: home, bg: true, board: false, env: envB,
  });
  assert.equal(childC.childEnvVars.BOTS_PARENT_TEAM_RUN_ID, parentB);
  assert.deepEqual(JSON.parse(childC.childEnvVars.BOTS_TEAM_CHAIN), [
    `${canonical}::a`, `${canonical}::b`, `${canonical}::c`,
  ]);
  assert.notEqual(childC.team!.runId, childB.team!.runId);

  const envC = envFor(home, "c", "leader", ["team:d"], parentC, `${canonical}::a,${canonical}::b,${canonical}::c`);
  const childD = await buildLaunchPlan("", {
    homeOpts: home, team: "d", cwd: home, bg: true, board: false, env: envC,
  });
  assert.deepEqual(JSON.parse(childD.childEnvVars.BOTS_TEAM_CHAIN), [
    `${canonical}::a`, `${canonical}::b`, `${canonical}::c`, `${canonical}::d`,
  ]);
  assert.equal(childD.team?.role, "leader");
  assert.ok(childD.team!.runId !== childC.team!.runId && childD.team!.runId !== parentC);

  // Unset BOTS_TEAM_CHAIN falls back to the current parent team.
  const envNoChain = envFor(home, "a", "leader", ["worker", "team:b"], parentA);
  const childFallback = await buildLaunchPlan("", {
    homeOpts: home, team: "b", cwd: home, bg: true, board: false, env: envNoChain,
  });
  assert.deepEqual(JSON.parse(childFallback.childEnvVars.BOTS_TEAM_CHAIN), [`${canonical}::a`, `${canonical}::b`]);
});

test("team child delegation rejects undeclared children, env mismatches, cycles, cross-workspace and ro widening", async t => {
  const { home, canonical } = fixture(t);
  const runId = "44444444-4444-4444-4444-444444444444";
  const base = { homeOpts: home, cwd: home, bg: true, board: false } as const;

  const workerEnv = envFor(home, "a", "worker", [], runId, `${canonical}::a`);
  await assert.rejects(
    buildLaunchPlan("", { ...base, team: "b", env: workerEnv }),
    /Team a: worker cannot spawn child team b/,
  );

  const envMismatch = envFor(home, "a", "leader", ["worker", "team:b"], runId, `${canonical}::a`);
  envMismatch.BOTS_TEAM_SPAWN = "worker";
  await assert.rejects(
    buildLaunchPlan("", { ...base, team: "b", env: envMismatch }),
    /cannot spawn child team b/,
  );

  for (const chain of ["broken", "[", "[null]", '["missing-team::"]']) {
    const env = envFor(home, "a", "leader", ["team:b"], runId, chain);
    await assert.rejects(buildLaunchPlan("", { ...base, team: "b", env }), /Invalid BOTS_TEAM_CHAIN/);
  }

  const runtimeCycle = envFor(home, "a", "leader", ["worker", "team:b"], runId, `${canonical}::a,${canonical}::b`);
  await assert.rejects(
    buildLaunchPlan("", { ...base, team: "b", env: runtimeCycle }),
    /Team spawn cycle detected/,
  );

  const crossWorkspace = envFor(home, "a", "leader", ["worker", "team:b"], runId, `${canonical}::a`, {
    HERDR_BOTS_HOME: join(home, "other-workspace"),
  });
  await assert.rejects(
    buildLaunchPlan("", { ...base, team: "b", env: crossWorkspace }),
    /must stay in the same workspace/,
  );

  const roEnv = envFor(home, "a", "leader", ["worker", "team:b", "team:r"], runId, `${canonical}::a`, {
    BOTS_CURRENT_MODE: "ro",
  });
  await assert.rejects(
    buildLaunchPlan("", { ...base, team: "b", env: roEnv }),
    /Read-only session cannot spawn read-write team b/,
  );
  const roChild = await buildLaunchPlan("", { ...base, team: "r", env: roEnv });
  assert.equal(roChild.mode, "ro");

  const missingRun = envFor(home, "a", "leader", ["worker", "team:b"], "", `${canonical}::a`);
  delete missingRun.BOTS_TEAM_RUN_ID;
  await assert.rejects(
    buildLaunchPlan("", { ...base, team: "b", env: missingRun }),
    /missing parent team run ID/,
  );

  // Intra-team role delegation keeps the existing run ID; workers still cannot spawn siblings.
  const leaderEnv = envFor(home, "a", "leader", ["worker", "team:b", "team:r"], runId, `${canonical}::a`);
  const inherited = await buildLaunchPlan("", {
    homeOpts: home, role: "worker", cwd: home, bg: true, board: false, env: leaderEnv,
  });
  assert.equal(inherited.team?.runId, runId);
  assert.equal(inherited.childEnvVars.BOTS_PARENT_TEAM_RUN_ID, undefined);
  await assert.rejects(
    buildLaunchPlan("", { ...base, role: "worker", env: workerEnv }),
    /Team a: worker cannot spawn worker/,
  );
  await assert.rejects(
    buildLaunchPlan("", { ...base, team: "missing", env: leaderEnv }),
    /Unknown team "missing"/,
  );
});
