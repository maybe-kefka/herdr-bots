import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { buildLaunchPlan, initBot, runDoctor, setupHome } from "../dist/runner/index.js";
import { loadConfig, resolveEffectiveSpawnPolicy, resolveSettings } from "../dist/config/local-config.js";
import { parseBotRef } from "../dist/workspace/peers.js";
import { listBots, listBotsWithErrors } from "../dist/workspace/registry.js";
import {
  evaluateEffectiveSpawnPolicy, formatEffectiveSpawnLabel, formatSpawnPolicy, isEffectiveSpawnDisabled, parseEffectiveSpawnPolicy,
} from "../dist/workspace/spawn-policy.js";
import { loadTeam } from "../dist/workspace/teams.js";
import { resolveBotsPaths } from "../dist/workspace/paths.js";

function cleanEnv(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of Object.keys(env)) {
    if (/^(?:BOTS_|HC_|HERDR_BOTS_)/.test(key)) delete env[key];
  }
  return { ...env, ...extra };
}

function workspace(t: TestContext, prefix = "hb-spawn-") {
  const root = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, "home");
  setupHome({ homeDir: home });
  return { root, home };
}

function writeBot(home: string, name: string, spec: Record<string, unknown> = {}) {
  const dir = join(home, ".herdr-bots", "bots", name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "bot.jsonc"), JSON.stringify({ mode: "rw", ...spec }, null, 2));
  writeFileSync(join(dir, "AGENTS.md"), `# ${name}\n`);
  return dir;
}

function sessionEnv(home: string, bot: string, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  return cleanEnv({
    HERDR_BOTS_HOME: home,
    BOTS_CURRENT_BOT: bot,
    BOTS_CURRENT_BOT_REF: bot,
    BOTS_CURRENT_MODE: "rw",
    ...extra,
  });
}

function plan(home: string, ref: string, env: NodeJS.ProcessEnv, extra: Record<string, unknown> = {}) {
  return buildLaunchPlan(ref, { homeOpts: home, cwd: home, board: false, env, ...extra });
}

test("bot.jsonc spawn parses new policies, defaults false and rejects legacy syntax", async t => {
  const { home } = workspace(t);
  writeBot(home, "omitted");
  writeBot(home, "falsebot", { spawn: false });
  writeBot(home, "truebot", { spawn: true });
  writeBot(home, "selfbot", { spawn: "self" });
  writeBot(home, "globalbot", { spawn: "global" });
  writeBot(home, "emptybot", { spawn: [] });
  writeBot(home, "listbot", { spawn: ["helper", "team:delivery"] });
  const bots = listBots(home);
  assert.equal(bots.find(bot => bot.name === "omitted")!.spawn, false);
  assert.equal(bots.find(bot => bot.name === "falsebot")!.spawn, false);
  assert.equal(bots.find(bot => bot.name === "truebot")!.spawn, true);
  assert.equal(bots.find(bot => bot.name === "selfbot")!.spawn, "self");
  assert.equal(bots.find(bot => bot.name === "globalbot")!.spawn, "global");
  assert.deepEqual(bots.find(bot => bot.name === "emptybot")!.spawn, []);
  assert.deepEqual(bots.find(bot => bot.name === "listbot")!.spawn, ["helper", "team:delivery"]);

  for (const [name, value, pattern] of [
    ["legacyAllowed", "allowed", /legacy spawn value "allowed"/],
    ["legacyForbidden", "forbidden", /legacy spawn value "forbidden"/],
    ["dupe", ["helper", "helper"], /duplicate spawn target/],
    ["badName", ["BadName"], /invalid bot name/],
    ["badTeam", ["team:"], /invalid team reference/],
    ["badType", 42, /expected true, false/],
  ] as const) {
    const dir = writeBot(home, name, { spawn: value });
    assert.throws(() => listBots(home), pattern);
    const failed = listBotsWithErrors(home).failures;
    assert.ok(failed.some(entry => entry.name === name));
    rmSync(dir, { recursive: true, force: true });
  }
});

for (const [key, invalid] of [
  ["defaults.spawn", { defaults: { spawn: true } }],
  ["roles.t/r.spawn", { roles: { "t/r": { spawn: { ".": "*" } } } }],
] as const) {
  test(`config rejects ${key} outside bot overrides`, t => {
    const { home } = workspace(t);
    writeFileSync(join(home, ".herdr-bots", "config.local.jsonc"), JSON.stringify(invalid));
    assert.throws(() => loadConfig(home), (error: Error) => error.message.includes(key + ": unknown setting"));
  });
}

test("external-only spawn maps enable dispatch and label the session as an allowlist", async t => {
  const { root, home } = workspace(t);
  const peer = join(root, "peer");
  setupHome({ homeDir: peer });
  writeBot(home, "caller", { spawn: false });
  writeFileSync(join(home, ".herdr-bots", "config.local.jsonc"), JSON.stringify({
    defaults: { launch: { cli: "pi" } },
    bots: { caller: { spawn: { "../peer": ["helper"] } } },
  }));
  const launch = await plan(home, "caller", cleanEnv());
  assert.equal(launch.spawnLabel, "allowlist");
  const policy = launch.config.spawn;
  assert.equal(evaluateEffectiveSpawnPolicy(policy, home, "helper"), false);
  assert.equal(evaluateEffectiveSpawnPolicy(policy, peer, "helper"), true);
  assert.equal(formatEffectiveSpawnLabel({ ...policy, current: [] }), "allowlist");
  assert.equal(isEffectiveSpawnDisabled(policy), false);
  assert.equal(isEffectiveSpawnDisabled({ ...policy, external: {} }), true);
  assert.equal(isEffectiveSpawnDisabled({ ...policy, external: { [peer]: [] } }), true);
  assert.equal(isEffectiveSpawnDisabled({ ...policy, external: {}, portableExternal: "global" }), false);
});

test("peer references and spawn maps require explicit aliases even for inherited object names", t => {
  const { home } = workspace(t);
  writeBot(home, "caller");
  const caller = listBots(home).find(bot => bot.name === "caller")!;
  const { localConfigFile } = resolveBotsPaths(home);
  const bots = { caller: { spawn: { toString: ["helper"] } } };
  const target = () => parseBotRef("toString:helper", { homeOpts: home }).targetHome;
  const policy = () => resolveEffectiveSpawnPolicy(loadConfig(home), caller, "caller").policy;

  writeFileSync(localConfigFile, JSON.stringify({ bots }));
  assert.throws(policy, /Unknown peer alias "toString" in spawn map/);
  assert.throws(target, /Unknown peer alias "toString" in "toString:helper"/);

  writeFileSync(localConfigFile, JSON.stringify({ bots, peers: { toString: "./explicit" } }));
  assert.equal(target(), join(home, "explicit"));
  assert.deepEqual(policy().external, { [join(home, "explicit")]: ["helper"] });
});

test("peer selection and spawn maps report invalid peers.jsonc before applying local overrides", t => {
  const { home } = workspace(t);
  writeBot(home, "caller");
  const caller = listBots(home).find(bot => bot.name === "caller")!;
  const { localConfigFile, peersFile } = resolveBotsPaths(home);
  writeFileSync(localConfigFile, JSON.stringify({
    peers: { partner: "./local" }, bots: { caller: { spawn: { partner: "*" } } },
  }));
  for (const [source, expected] of [
    ["[]", /Invalid peers config .*peers\.jsonc.*expected a JSON object/],
    ['{"peers":{"partner":" "}}', /Invalid peer target for "partner" in .*peers\.jsonc/],
    ['{"partner":42}', /Invalid peer target for "partner" in .*peers\.jsonc/],
  ] as const) {
    writeFileSync(peersFile, source);
    assert.throws(() => parseBotRef("partner:helper", { homeOpts: home }), expected);
    assert.throws(() => resolveEffectiveSpawnPolicy(loadConfig(home), caller, "caller"), expected);
  }
});

test("peer selection and spawn rules use the caller workspace and the final aliases across extends", t => {
  const { root, home } = workspace(t);
  writeBot(home, "caller");
  const caller = listBots(home).find(bot => bot.name === "caller")!;
  const { localConfigFile, peersFile, metaDir } = resolveBotsPaths(home);
  const shared = join(root, "templates", "shared");
  setupHome({ homeDir: shared });
  writeFileSync(peersFile, JSON.stringify({ peers: { fallback: "./file", inherited: "./old", chosen: "./old" } }));
  writeFileSync(join(shared, "base.jsonc"), JSON.stringify({
    peers: { sibling: "./sibling", personal: "~/personal", chosen: "./old" },
    bots: { caller: { spawn: {
      fallback: ["a"], sibling: ["b"], personal: ["c"], inherited: ["d"], chosen: ["e"], "./direct": ["f"],
    } } },
  }));
  writeFileSync(join(metaDir, "middle.jsonc"), JSON.stringify({
    extends: "../../templates/shared/base.jsonc", peers: { inherited: "./middle", chosen: "./old-middle" },
  }));
  writeFileSync(localConfigFile, JSON.stringify({
    extends: "./middle.jsonc", peers: { chosen: " ./final/.herdr-bots " },
  }));

  const policy = resolveEffectiveSpawnPolicy(loadConfig(home), caller, "caller").policy;
  const targets = [
    ["fallback", "a", join(home, "file")],
    ["sibling", "b", join(shared, "sibling")],
    ["personal", "c", join(homedir(), "personal")],
    ["inherited", "d", join(home, "middle")],
    ["chosen", "e", join(home, "final")],
    ["../templates/shared/direct", "f", join(shared, "direct")],
  ];
  assert.equal(Object.keys(policy.external).length, targets.length);
  const previous = process.cwd();
  try {
    process.chdir(shared);
    for (const [alias, bot, expected] of targets) {
      assert.deepEqual(policy.external[expected], [bot]);
      const ref = parseBotRef(`${alias}:${bot}`, { homeOpts: {}, callerCwd: home });
      assert.equal(ref.targetHome, expected);
      assert.equal(evaluateEffectiveSpawnPolicy(policy, ref.targetHome, bot), true);
      assert.equal(evaluateEffectiveSpawnPolicy(policy, ref.targetHome, "other"), false);
    }
  } finally {
    process.chdir(previous);
  }
});

test("local spawn maps merge current policy, append or override workspaces and reject invalid shapes", t => {
  const { root, home } = workspace(t);
  const peer = join(root, "peer");
  setupHome({ homeDir: peer });
  writeBot(peer, "allowed-peer");
  writeBot(peer, "other-peer");
  writeBot(home, "caller", { spawn: "self" });
  writeBot(home, "local-a");
  writeBot(home, "local-b");
  const config = join(home, ".herdr-bots", "config.local.jsonc");

  writeFileSync(config, JSON.stringify({
    defaults: { launch: { cli: "pi" } },
    peers: { peer: "../peer" },
    bots: { caller: { spawn: { ".": ["local-a"], peer: ["allowed-peer"], "../peer": ["allowed-peer"] } } },
  }));
  const configLoaded = loadConfig(home);
  const caller = listBots(home).find(bot => bot.name === "caller")!;
  const { policy, source } = resolveEffectiveSpawnPolicy(configLoaded, caller, "caller");
  assert.deepEqual(policy.current, ["local-a"]);
  assert.equal(source?.key, "bots.caller.spawn");
  assert.equal(evaluateEffectiveSpawnPolicy(policy, home, "local-a"), true);
  assert.equal(evaluateEffectiveSpawnPolicy(policy, home, "local-b"), false);
  assert.equal(evaluateEffectiveSpawnPolicy(policy, peer, "allowed-peer"), true);
  assert.equal(evaluateEffectiveSpawnPolicy(policy, peer, "other-peer"), false);
  const settings = resolveSettings(configLoaded, caller, "caller", home);
  assert.equal(settings.spawn.current[0], "local-a");
  assert.equal(settings.sources.spawn?.key, "bots.caller.spawn");

  // Omitting "." preserves bot.jsonc current-workspace policy while adding peer access.
  writeFileSync(config, JSON.stringify({
    defaults: { launch: { cli: "pi" } },
    peers: { peer: "../peer" },
    bots: { caller: { spawn: { peer: ["allowed-peer"] } } },
  }));
  const merged = resolveEffectiveSpawnPolicy(loadConfig(home), caller, "caller").policy;
  assert.equal(merged.current, "self");
  assert.equal(evaluateEffectiveSpawnPolicy(merged, home, "local-b"), true);
  assert.equal(evaluateEffectiveSpawnPolicy(merged, peer, "allowed-peer"), true);
  assert.equal(evaluateEffectiveSpawnPolicy(merged, peer, "other-peer"), false);

  // A plain local policy replaces the portable one.
  writeFileSync(config, JSON.stringify({
    defaults: { launch: { cli: "pi" } },
    bots: { caller: { spawn: true } },
  }));
  const replaced = resolveEffectiveSpawnPolicy(loadConfig(home), caller, "caller").policy;
  assert.equal(replaced.current, true);
  assert.equal(evaluateEffectiveSpawnPolicy(replaced, peer, "other-peer"), true);

  // A workspace map defines cross-workspace access even when bot.jsonc is true.
  writeBot(home, "caller", { spawn: true });
  const callerTrue = listBots(home).find(bot => bot.name === "caller")!;
  writeFileSync(config, JSON.stringify({
    defaults: { launch: { cli: "pi" } },
    peers: { peer: "../peer" },
    bots: { caller: { spawn: { peer: ["allowed-peer"] } } },
  }));
  const restricted = resolveEffectiveSpawnPolicy(loadConfig(home), callerTrue, "caller").policy;
  assert.equal(restricted.current, true);
  assert.equal(evaluateEffectiveSpawnPolicy(restricted, peer, "allowed-peer"), true);
  assert.equal(evaluateEffectiveSpawnPolicy(restricted, peer, "other-peer"), false);

  for (const raw of [
    '{"bots":{"caller":{"spawn":{"__proto__":"*"}}}}',
    '{"bots":{"caller":{"spawn":{"":"*"}}}}',
    '{"bots":{"caller":{"spawn":{"peer":1}}}}',
    '{"bots":{"caller":{"spawn":{"peer":["local-a","local-a"]}}}}',
    '{"bots":{"caller":{"spawn":["local-a","local-a"]}}}',
    '{"bots":{"caller":{"spawn":["Bad Name"]}}}',
    '{"bots":{"caller":{"spawn":"allowed"}}}',
  ]) {
    writeFileSync(config, raw);
    assert.throws(() => loadConfig(home), /Invalid config.*spawn|Invalid config.*bots\.caller\.spawn/, raw);
  }
});

test("standalone runtime enforces live policy, propagated env policy, target references and tamper resistance", async t => {
  const { root, home } = workspace(t);
  const peer = join(root, "peer");
  setupHome({ homeDir: peer });
  writeBot(peer, "helper");
  writeBot(peer, "other");
  writeBot(home, "helper", { spawn: ["helper"] });
  writeBot(home, "caller", { spawn: ["helper", "team:delivery"] });
  writeBot(home, "team-spawner", { spawn: true });
  writeBot(home, "no-spawn", { spawn: false });
  writeBot(home, "local-a");
  writeBot(home, "local-b");
  writeFileSync(join(home, ".herdr-bots", "config.local.jsonc"), JSON.stringify({
    defaults: { launch: { cli: "pi" } },
    peers: { peer: "../peer" },
  }));

  const allowed = await plan(home, "helper", sessionEnv(home, "caller"), { bg: true });
  assert.equal(allowed.spawnLabel, "allowlist");
  assert.equal(allowed.hcCommand!.args.includes("spawn=allowlist"), true);
  const propagated = parseEffectiveSpawnPolicy(allowed.childEnvVars.BOTS_CURRENT_SPAWN, "test");
  assert.deepEqual(propagated.current, ["helper"]);
  assert.equal(evaluateEffectiveSpawnPolicy(propagated, home, "helper"), true);
  assert.equal(evaluateEffectiveSpawnPolicy(propagated, home, "local-a"), false);

  for (const target of ["local-a", "no-spawn"]) {
    await assert.rejects(plan(home, target, sessionEnv(home, "caller")), /Spawn denied/);
  }
  await assert.rejects(buildLaunchPlan("", { homeOpts: home, team: "missing", cwd: home, board: false, env: sessionEnv(home, "caller") }), /Unknown team "missing"/);
  await assert.rejects(plan(home, "helper", sessionEnv(home, "no-spawn")), /Spawn denied/);

  // "self" permits only current-workspace targets; true also permits peer targets.
  await assert.rejects(plan(home, "peer:helper", sessionEnv(home, "caller")), /Spawn denied/);
  const peerAllowed = await plan(home, "peer:helper", sessionEnv(home, "team-spawner"));
  assert.equal(peerAllowed.botHome, peer);

  // Editing BOTS_CURRENT_SPAWN cannot widen a live policy...
  const widen = JSON.stringify({ v: 1, callerHome: home, current: true, portableExternal: true, external: {} });
  await assert.rejects(plan(home, "local-a", sessionEnv(home, "no-spawn", { BOTS_CURRENT_SPAWN: widen })), /Spawn denied/);
  // ...and a restrictive propagated policy cannot be widened by the live policy either.
  const narrow = JSON.stringify({ v: 1, callerHome: home, current: false, portableExternal: false, external: {} });
  await assert.rejects(plan(home, "helper", sessionEnv(home, "caller", { BOTS_CURRENT_SPAWN: narrow })), /propagated BOTS_CURRENT_SPAWN/);
  await assert.rejects(plan(home, "helper", sessionEnv(home, "caller", { BOTS_CURRENT_SPAWN: "true" })), /Invalid BOTS_CURRENT_SPAWN|Spawn denied/);

  // Local workspace maps govern cross-workspace targets.
  writeFileSync(join(home, ".herdr-bots", "config.local.jsonc"), JSON.stringify({
    defaults: { launch: { cli: "pi" } },
    peers: { peer: "../peer" },
    bots: { caller: { spawn: { peer: ["helper"] } } },
  }));
  const mapped = await plan(home, "peer:helper", sessionEnv(home, "caller"));
  assert.equal(mapped.isExternalPeer, true);
  assert.equal(mapped.spawnLabel, "false");
  await assert.rejects(plan(home, "peer:other", sessionEnv(home, "caller")), /Spawn denied/);

  // Invalid local map aliases fail clearly at runtime.
  writeFileSync(join(home, ".herdr-bots", "config.local.jsonc"), JSON.stringify({
    defaults: { launch: { cli: "pi" } },
    bots: { caller: { spawn: { ghost: ["helper"] } } },
  }));
  await assert.rejects(plan(home, "helper", sessionEnv(home, "caller")), /Unknown peer alias "ghost"/);
});

test("spawn policy labels and read-only mode conservation are enforced", async t => {
  const { home } = workspace(t);
  writeBot(home, "caller", { spawn: true });
  writeBot(home, "rwbot");
  writeBot(home, "robot", { mode: "ro" });
  writeBot(home, "selfbot", { spawn: "self" });
  writeBot(home, "listbot", { spawn: ["rwbot"] });
  for (const [bot, label] of [["selfbot", "self"], ["caller", "true"], ["listbot", "allowlist"], ["rwbot", "false"]] as const) {
    const p = await plan(home, bot, cleanEnv());
    assert.equal(p.spawnLabel, label);
    assert.equal(formatSpawnPolicy((p.bot).spawn), label);
  }
  await assert.rejects(
    plan(home, "rwbot", sessionEnv(home, "caller", { BOTS_CURRENT_MODE: "ro" })),
    /Read-only session cannot spawn read-write bot rwbot/,
  );
  const narrowed = await plan(home, "rwbot", sessionEnv(home, "caller", { BOTS_CURRENT_MODE: "ro" }), { mode: "ro" });
  assert.equal(narrowed.mode, "ro");
  const roTarget = await plan(home, "robot", sessionEnv(home, "caller", { BOTS_CURRENT_MODE: "ro" }));
  assert.equal(roTarget.mode, "ro");

  // Evaluating "global" and "self" against personal and external workspaces.
  const globalPolicy = { callerHome: home, current: "global" as const, portableExternal: "global" as const, external: {} };
  assert.equal(evaluateEffectiveSpawnPolicy(globalPolicy, home, "x"), false);
  assert.equal(evaluateEffectiveSpawnPolicy(globalPolicy, homedir(), "x"), true);
  const selfPolicy = { callerHome: home, current: "self" as const, portableExternal: "self" as const, external: {} };
  assert.equal(evaluateEffectiveSpawnPolicy(selfPolicy, home, "x"), true);
  assert.equal(evaluateEffectiveSpawnPolicy(selfPolicy, homedir(), "x"), false);
  assert.equal(evaluateEffectiveSpawnPolicy({ ...selfPolicy, external: { [homedir()]: "*" } }, homedir(), "x"), true);
});

test("team roles reject direct bot escapes and disabled bound bots, doctor validates spawn references", async t => {
  const { root, home } = workspace(t);
  writeBot(home, "orchestrator", { spawn: "self" });
  writeBot(home, "leaf", { spawn: false });
  writeBot(home, "disabled", { spawn: false });
  writeBot(home, "target");
  const teams = join(home, ".herdr-bots", "teams", "crew");
  mkdirSync(join(teams, "roles", "leader"), { recursive: true });
  writeFileSync(join(teams, "team.jsonc"), JSON.stringify({
    leader: "leader",
    roles: {
      leader: { bot: "orchestrator", spawn: ["worker", "team:other"] },
      worker: { bot: "leaf", spawn: [] },
    },
  }));
  const other = join(home, ".herdr-bots", "teams", "other");
  mkdirSync(join(other, "roles", "leader"), { recursive: true });
  writeFileSync(join(other, "team.jsonc"), JSON.stringify({
    leader: "leader", roles: { leader: { bot: "leaf", spawn: [] } },
  }));

  const roleEnv = sessionEnv(home, "orchestrator", {
    BOTS_CURRENT_TEAM: "crew",
    BOTS_CURRENT_ROLE: "leader",
    BOTS_TEAM_RUN_ID: "11111111-1111-1111-1111-111111111111",
    BOTS_TEAM_SPAWN: "worker,team:other",
    BOTS_TEAM_DIR: teams,
  });
  await assert.rejects(plan(home, "target", roleEnv), /may only dispatch allowed children/);

  // A role with children cannot bind a spawn-disabled bot.
  const broken = join(home, ".herdr-bots", "teams", "broken");
  mkdirSync(join(broken, "roles", "leader"), { recursive: true });
  writeFileSync(join(broken, "team.jsonc"), JSON.stringify({
    leader: "leader",
    roles: {
      leader: { bot: "disabled", spawn: ["worker"] },
      worker: { bot: "leaf", spawn: [] },
    },
  }));
  assert.throws(() => loadTeam(resolveBotsPaths(home), "broken"), /spawn is disabled for disabled/);

  // Local config can satisfy the bound-bot capability check.
  writeFileSync(join(home, ".herdr-bots", "config.local.jsonc"), JSON.stringify({
    defaults: { launch: { cli: "pi" } },
    bots: { disabled: { spawn: { ".": "*" } } },
  }));
  assert.equal(loadTeam(resolveBotsPaths(home), "broken").roles.leader.spawn[0], "worker");

  writeFileSync(join(home, ".herdr-bots", "config.local.jsonc"), JSON.stringify({
    bots: { disabled: { spawn: { global: ["helper"] } } },
  }));
  assert.deepEqual(loadTeam(resolveBotsPaths(home), "broken").roles.leader.spawn, ["worker"]);

  // Referential checks.
  writeFileSync(join(home, ".herdr-bots", "config.local.jsonc"), JSON.stringify({
    defaults: { launch: { cli: "pi" } },
  }));
  writeBot(home, "badrefs", { spawn: ["ghost", "team:absent"] });
  const report = await runDoctor(home);
  const spawnCheck = report.checks.find(check => check.name === "spawn:badrefs");
  assert.equal(spawnCheck?.ok, false);
  assert.match(spawnCheck?.detail ?? "", /ghost/);
  assert.match(spawnCheck?.detail ?? "", /team:absent/);

  writeFileSync(join(home, ".herdr-bots", "config.local.jsonc"), JSON.stringify({
    defaults: { launch: { cli: "pi" } },
    bots: { target: { spawn: { ghost: ["orchestrator"] } } },
  }));
  const mapReport = await runDoctor(home);
  assert.equal(mapReport.checks.find(check => check.name === "spawn-map")?.ok, false);
  assert.match(mapReport.checks.find(check => check.name === "spawn-map")?.detail ?? "", /ghost/);

  const noMeta = join(root, "no-meta");
  mkdirSync(noMeta);
  writeFileSync(join(home, ".herdr-bots", "config.local.jsonc"), JSON.stringify({
    defaults: { launch: { cli: "pi" } },
    bots: { target: { spawn: { "../no-meta": "*" } } },
  }));
  const pathReport = await runDoctor(home);
  assert.equal(pathReport.checks.find(check => check.name === "spawn-map")?.ok, false);
  assert.match(pathReport.checks.find(check => check.name === "spawn-map")?.detail ?? "", /no-meta/);
});
