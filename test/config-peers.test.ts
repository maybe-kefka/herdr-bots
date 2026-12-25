import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { loadConfig } from "../dist/config/local-config.js";
import { loadPeers, parseBotRef } from "../dist/workspace/peers.js";
import { expandTilde, normalizeHomePath, PACKAGE_ROOT, resolveBotsPaths } from "../dist/workspace/paths.js";
import { runDoctor, setupHome, initBot } from "../dist/runner/index.js";

function temporary(t, prefix = "hb-config-peers-") {
  const root = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

function workspace(t) {
  const root = temporary(t);
  const home = join(root, "workspace");
  setupHome({ homeDir: home });
  return { root, home, meta: join(home, ".herdr-bots"), config: join(home, ".herdr-bots", "config.local.jsonc") };
}

function runBin(args, cwd, envOverrides = {}) {
  const env = { ...process.env };
  for (const key of Object.keys(env)) if (/^BOTS_/i.test(key) || key.toUpperCase() === "HERDR_BOTS_HOME") delete env[key];
  Object.assign(env, envOverrides);
  return spawnSync(process.execPath, [join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "bots.mjs"), ...args], {
    cwd, env, encoding: "utf8", timeout: 15000,
  });
}

test("config peers accepts valid maps and rejects invalid structure, aliases and targets", t => {
  const { home, config } = workspace(t);
  writeFileSync(config, JSON.stringify({
    peers: { team: "../team", "tools-1": "./tools_1", "my.peer": "~/peer" },
    defaults: { launch: { cli: "pi" } },
  }));
  const loaded = loadConfig(home);
  assert.deepEqual(loaded.layers.at(-1).peers, {
    team: "../team", "tools-1": "./tools_1", "my.peer": "~/peer",
  });

  for (const raw of [
    '{"peers":[]}',
    '{"peers":null}',
    '{"peers":"elsewhere"}',
    '{"peers":1}',
    '{"peers":{"bad alias":"/tmp"}}',
    '{"peers":{"bad:alias":"/tmp"}}',
    '{"peers":{"bad/alias":"/tmp"}}',
    '{"peers":{"bad\\\\alias":"/tmp"}}',
    '{"peers":{"__proto__":"/tmp"}}',
    '{"peers":{"constructor":"/tmp"}}',
    '{"peers":{"prototype":"/tmp"}}',
    '{"peers":{"":"/tmp"}}',
    '{"peers":{".":"/tmp"}}',
    '{"peers":{"..":"/tmp"}}',
    '{"peers":{"team":""}}',
    '{"peers":{"team":"   "}}',
    '{"peers":{"team":1}}',
    '{"peers":{"team":null}}',
    '{"peers":{"team":"/tmp/a\\u0000b"}}',
  ]) {
    writeFileSync(config, raw);
    assert.throws(() => loadConfig(home), /Invalid config.*peers/, raw);
    assert.throws(() => loadPeers(home), /Invalid config.*peers/, raw);
  }
});

test("config schema documents top-level peers with alias and target constraints", () => {
  const configSchema = JSON.parse(readFileSync(join(PACKAGE_ROOT, "assets/schemas/config.schema.json"), "utf8"));
  const peers = configSchema.properties.peers;
  assert.equal(peers.type, "object");
  assert.match(peers.description, /peer/i);
  assert.match(peers.propertyNames.pattern, /\^/);
  assert.equal(peers.additionalProperties.type, "string");
  assert.match(peers.additionalProperties.description, /NUL|\/|\~\//);

  const peerSchema = JSON.parse(readFileSync(join(PACKAGE_ROOT, "assets/schemas/peers.schema.json"), "utf8"));
  assert.doesNotMatch(JSON.stringify(peerSchema), /peers\.local\.jsonc/);
  assert.match(peerSchema.properties.peers.description, /config\.local\.jsonc/);
});

test("loadPeers merges peers.jsonc and extends layers by alias with per-layer path bases", t => {
  const { root, home, meta, config } = workspace(t);
  const externalDir = join(root, "external");
  mkdirSync(externalDir, { recursive: true });
  const absoluteTarget = join(root, "absolute-target");

  writeFileSync(join(meta, "peers.jsonc"), JSON.stringify({
    peers: {
      "peer-only": "./peer-only",
      shared: "./peer-shared",
      override: "./peer-override",
    },
  }));

  writeFileSync(join(externalDir, "base.jsonc"), JSON.stringify({
    peers: {
      "ext-rel": "./ext-target",
      "ext-up": "../ext-up",
      "ext-abs": absoluteTarget,
      "ext-tilde": "~/ext-home",
      override: "./from-external",
      shared: "./shared-external",
    },
  }));

  writeFileSync(join(meta, "config.base.jsonc"), JSON.stringify({
    extends: "../../external/base.jsonc",
    peers: {
      "from-base": "./base-target",
      "strip": "./strip/.herdr-bots",
      "tilde-base": "~/base-home",
      override: "./from-base",
      shared: "./shared-from-base",
    },
  }));

  writeFileSync(config, JSON.stringify({
    extends: "./config.base.jsonc",
    peers: {
      child: "./child-target",
      "local-tilde": "~/child-home",
      override: "./from-child",
    },
  }));

  const peers = loadPeers(home);
  assert.deepEqual(peers, {
    "peer-only": normalizeHomePath(resolve(home, "peer-only")),
    "ext-rel": normalizeHomePath(resolve(externalDir, "ext-target")),
    "ext-up": normalizeHomePath(resolve(externalDir, "../ext-up")),
    "ext-abs": normalizeHomePath(absoluteTarget),
    "ext-tilde": normalizeHomePath(expandTilde("~/ext-home")),
    "from-base": normalizeHomePath(resolve(home, "base-target")),
    "strip": normalizeHomePath(resolve(home, "strip")),
    "tilde-base": normalizeHomePath(expandTilde("~/base-home")),
    child: normalizeHomePath(resolve(home, "child-target")),
    "local-tilde": normalizeHomePath(expandTilde("~/child-home")),
    override: normalizeHomePath(resolve(home, "from-child")),
    shared: normalizeHomePath(resolve(home, "shared-from-base")),
  });
  assert.equal(peers["ext-tilde"], join(homedir(), "ext-home"));
});

test("peers.jsonc flat aliases stay compatible and resolve from the workspace root", t => {
  const { home, meta } = workspace(t);
  writeFileSync(join(meta, "peers.jsonc"), JSON.stringify({ flat: "./flat", "~/absolute": "~/other" }));
  const peers = loadPeers(home);
  assert.equal(peers.flat, normalizeHomePath(resolve(home, "flat")));
  assert.equal(peers["~/absolute"], normalizeHomePath(join(homedir(), "other")));
});

test("peers.local.jsonc is ignored, missing config works and malformed config fails clearly", async t => {
  const { home, meta, config } = workspace(t);
  writeFileSync(join(meta, "peers.jsonc"), JSON.stringify({ shared: "./shared" }));
  writeFileSync(join(meta, "peers.local.jsonc"), JSON.stringify({
    legacy: "./legacy", shared: "./legacy-shared",
  }));
  const paths = resolveBotsPaths(home);
  assert.equal("localPeersFile" in paths, false);
  assert.deepEqual(loadPeers(home), {
    shared: normalizeHomePath(resolve(home, "shared")),
  });

  rmSync(config);
  assert.deepEqual(loadPeers(home), {
    shared: normalizeHomePath(resolve(home, "shared")),
  });

  writeFileSync(config, '{"peers":{"team":');
  assert.throws(() => loadPeers(home), /Failed to parse JSONC.*config\.local\.jsonc/);

  writeFileSync(config, '{"peers":[]}');
  assert.throws(() => loadPeers(home), /Invalid config.*peers/);
  const report = await runDoctor(home);
  assert.equal(report.ok, false);
  assert.equal(report.checks.find(c => c.name === "config").ok, false);
  assert.match(report.checks.find(c => c.name === "peers").detail, /Invalid config.*peers/);
});

test("parseBotRef resolves direct relative paths without a workspace", t => {
  const root = temporary(t);
  const outside = join(root, "outside");
  mkdirSync(outside, { recursive: true });
  const ref = parseBotRef("../other:bot", { callerCwd: outside });
  assert.equal(ref.botName, "bot");
  assert.equal(ref.peerLabel, "../other");
  assert.equal(ref.targetHome, normalizeHomePath(resolve(outside, "../other")));
  assert.equal(ref.callerHome, ref.targetHome);
});

test("CLI peers, resolve alias and doctor work from config.local peers and ignore peers.local.jsonc", t => {
  const { root, home, meta, config } = workspace(t);
  const peer = join(root, "peer");
  setupHome({ homeDir: peer });
  initBot("worker", { homeOpts: peer, callerCwd: peer });
  writeFileSync(join(meta, "peers.jsonc"), JSON.stringify({ shared: "./shared" }));
  writeFileSync(join(meta, "peers.local.jsonc"), JSON.stringify({ team: "./ignored", shared: "./ignored" }));
  writeFileSync(config, JSON.stringify({
    defaults: { launch: { cli: "pi" } },
    peers: { team: peer },
  }));

  const peersRes = runBin(["peers", "--home", home, "--json"], home);
  assert.equal(peersRes.status, 0, peersRes.stderr);
  assert.deepEqual(JSON.parse(peersRes.stdout), {
    shared: normalizeHomePath(resolve(home, "shared")),
    team: normalizeHomePath(peer),
  });

  const resolveRes = runBin(["resolve", "team:worker", "--home", home, "--cwd", home, "--json"], home);
  assert.equal(resolveRes.status, 0, resolveRes.stderr);
  const plan = JSON.parse(resolveRes.stdout);
  assert.equal(plan.botHome, normalizeHomePath(peer));
  assert.equal(plan.isExternalPeer, true);
  assert.equal(plan.bot.name, "worker");

  const doctorRes = runBin(["doctor", "--home", home, "--json"], home);
  const report = JSON.parse(doctorRes.stdout);
  assert.equal(report.checks.find(c => c.name === "peer:team").ok, true);
  assert.equal(report.checks.find(c => c.name === "peer:shared").ok, false);

  const missingRes = runBin(["resolve", "absent:worker", "--home", home, "--cwd", home], home);
  assert.equal(missingRes.status, 1);
  assert.match(missingRes.stderr, /Unknown peer alias "absent"/);
  assert.match(missingRes.stderr, /peers\.jsonc/);
  assert.match(missingRes.stderr, /config\.local\.jsonc/);
  assert.doesNotMatch(missingRes.stderr, /peers\.local/);

  const emptyHome = join(root, "empty");
  setupHome({ homeDir: emptyHome });
  const emptyRes = runBin(["peers", "--home", emptyHome], emptyHome);
  assert.equal(emptyRes.status, 0, emptyRes.stderr);
  assert.match(emptyRes.stdout, /peers\.jsonc.*config\.local\.jsonc/);
  assert.doesNotMatch(emptyRes.stdout, /peers\.local/);
});

test("invalid config.local peers fail doctor with a structured report", t => {
  const { home, config } = workspace(t);
  writeFileSync(config, JSON.stringify({ peers: { "bad alias": "/tmp" } }));
  const res = runBin(["doctor", "--home", home, "--json"], home);
  assert.equal(res.status, 1);
  const report = JSON.parse(res.stdout);
  assert.equal(report.ok, false);
  assert.match(report.checks.find(c => c.name === "peers").detail, /invalid peer alias/);
});

test("editLaunch and config keep top-level peers intact", async t => {
  const { home, config } = workspace(t);
  const { editLaunch } = await import("../dist/commands/config.js");
  const before = readFileSync(config, "utf8");
  const withPeers = JSON.stringify({
    peers: { team: "../team" },
    defaults: { launch: { cli: "pi" } },
  }, null, 2);
  writeFileSync(config, withPeers);
  const paths = resolveBotsPaths(home);
  const { after, config: loaded } = editLaunch(paths, withPeers, ["defaults", "launch"], { cli: "agy" });
  assert.deepEqual(loaded.layers.at(-1).peers, { team: "../team" });
  const parsed = JSON.parse(after);
  assert.deepEqual(parsed.peers, { team: "../team" });
  assert.equal(parsed.defaults.launch.cli, "agy");
  writeFileSync(config, after);
  assert.ok(existsSync(config));
  const res = runBin(["config", "--home", home, "--json"], home);
  assert.equal(res.status, 0, res.stderr);
  assert.equal(JSON.parse(res.stdout).launch.cli, "agy");
  assert.ok(before.includes("defaults"));
});
