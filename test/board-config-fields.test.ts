import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { networkInterfaces, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test, { type TestContext } from "node:test";
import { loadConfig, resolveBoardConfig, resolveSettings } from "../dist/config/local-config.js";
import {
  boardIdleGraceMs, resolveBoardHost, resolveBoardSettings,
} from "../dist/config/board-config.js";
import { baseUrlFor, discoverBoard, tokenUrlFor } from "../dist/board/store/index.js";
import { createBoardServer } from "../dist/board/server/index.js";
import { initBot, setupHome } from "../dist/runner/index.js";
import { PACKAGE_ROOT } from "../dist/workspace/paths.js";
import { installFakeHc } from "./support/fake-hc.mjs";

const BIN = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "bots.mjs");

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "hb-board-fields-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, "home");
  setupHome({ homeDir: home });
  initBot("helper", { homeOpts: home, callerCwd: home });
  return { root, home, meta: join(home, ".herdr-bots"), config: join(home, ".herdr-bots", "config.local.jsonc") };
}

function cleanEnv(base: NodeJS.ProcessEnv = process.env, path?: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base };
  const isolatedBoardPort = base.BOTS_BOARD_PORT;
  for (const key of Object.keys(env)) {
    if (/^BOTS_/i.test(key) || key === "HERDR_BOTS_HOME" || /^HC_/i.test(key)) delete env[key];
  }
  if (isolatedBoardPort) env.BOTS_BOARD_PORT = isolatedBoardPort;
  if (path !== undefined) env.PATH = path;
  return env;
}

function runCli(args: string[], cwd: string, env: NodeJS.ProcessEnv) {
  return spawnSync(process.execPath, [BIN, ...args], { cwd, env, encoding: "utf8", timeout: 20000 });
}

function snapshot(dir: string): Array<[string, number, string]> {
  if (!existsSync(dir)) return [];
  const rows: Array<[string, number, string]> = [];
  function walk(current: string) {
    for (const entry of readdirSync(current, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const full = join(current, entry.name);
      const stat = statSync(full);
      rows.push([full, stat.mtimeMs, entry.isDirectory() ? "dir" : readFileSync(full, "utf8")]);
      if (entry.isDirectory()) walk(full);
    }
  }
  walk(dir);
  return rows;
}

test("top-level board config merges extends field-by-field, clears publicUrl with null and keeps boolean switches", t => {
  const { home, meta, config } = fixture(t);
  writeFileSync(join(meta, "base.jsonc"), JSON.stringify({
    board: { host: "127.0.0.1", port: 4321, publicUrl: "http://base.example:4321/" },
    defaults: { launch: { cli: "pi" }, board: true },
  }));
  writeFileSync(config, JSON.stringify({
    extends: "./base.jsonc",
    board: { port: 4322, publicUrl: null },
    bots: { helper: { board: false } },
  }));
  const loaded = loadConfig(home);
  const board = resolveBoardConfig(loaded);
  assert.equal(board.host, "127.0.0.1");
  assert.equal(board.port, 4322);
  assert.equal(board.publicUrl, null);
  const bot = loaded.layers.at(-1)?.bots?.helper;
  assert.equal(bot?.board, false);
  const settings = resolveSettings(loaded, {
    name: "helper", source: "shared", home, dir: home, configFile: null, agentsFile: null, skillsDir: null,
    memoryPath: "", memoryFile: null, sessionsDir: "", description: "", role: "", mode: "rw", spawn: false,
    inheritCwdContext: true, includeBotsSkill: false, board: null, skillPaths: [], tools: null, excludeTools: [],
  }, "helper", home);
  assert.equal(settings.board, false);

  writeFileSync(config, JSON.stringify({
    extends: "./base.jsonc",
    board: { publicUrl: "https://child.example/board/" },
  }));
  const inherited = resolveBoardConfig(loadConfig(home));
  assert.equal(inherited.host, "127.0.0.1");
  assert.equal(inherited.port, 4321);
  assert.equal(inherited.publicUrl, "https://child.example/board");
});

test("top-level board validation rejects shape, unknown keys, __proto__, host, port and publicUrl errors", t => {
  const { home, config } = fixture(t);
  const invalid = [
    '{"board":true}', '{"board":[]}', '{"board":null}', '{"board":"x"}', '{"board":1}',
    '{"board":{"host":"127.0.0.1","extra":1}}',
    '{"board":{"__proto__":{"host":"127.0.0.1"}}}',
    '{"board":{},"board":{"__proto__":{"host":"127.0.0.1"}}}',
    '{"board":{"host":""}}', '{"board":{"host":" "}}', '{"board":{"host":"127.0.0.1 "}}',
    '{"board":{"host":"bad\\u0001host"}}', '{"board":{"host":"iface:"}}', '{"board":{"host":1}}',
    '{"board":{"port":-1}}', '{"board":{"port":65536}}', '{"board":{"port":1.5}}',
    '{"board":{"port":"4317"}}', '{"board":{"port":null}}',
    '{"board":{"publicUrl":""}}', '{"board":{"publicUrl":"ftp://example.com"}}',
    '{"board":{"publicUrl":"not a url"}}', '{"board":{"publicUrl":"http://exa mple.com"}}',
    '{"board":{"publicUrl":1}}',
  ];
  for (const raw of invalid) {
    writeFileSync(config, raw);
    assert.throws(() => loadConfig(home), /Invalid config.*board/, raw);
  }
  for (const raw of [
    '{"board":{"host":"iface:tailscale0","port":0,"publicUrl":"http://example.com:4317"}}',
    '{"board":{"publicUrl":null}}', '{"board":{}}',
  ]) {
    writeFileSync(config, raw);
    assert.doesNotThrow(() => loadConfig(home), raw);
  }
});

test("config schema documents top-level board and keeps boolean board settings", () => {
  const schema = JSON.parse(readFileSync(join(PACKAGE_ROOT, "assets/schemas/config.schema.json"), "utf8"));
  const board = schema.properties.board;
  assert.equal(board.type, "object");
  assert.equal(board.additionalProperties, false);
  assert.equal(board.properties.host.type, "string");
  assert.equal(board.properties.port.type, "integer");
  assert.equal(board.properties.port.minimum, 0);
  assert.equal(board.properties.port.maximum, 65535);
  assert.ok(Array.isArray(board.properties.publicUrl.anyOf));
  const urlPattern = new RegExp(board.properties.publicUrl.anyOf[0].pattern);
  for (const valid of ["http://example.com", "https://example.com/path", "HTTP://Example.com"]) {
    assert.match(valid, urlPattern);
  }
  for (const invalid of ["ftp://example.com", "http://exa mple.com", " http://example.com", "http://"]) {
    assert.doesNotMatch(invalid, urlPattern);
  }
  assert.equal(schema.definitions.settings.properties.board.type, "boolean");
  assert.equal(schema.properties.roles.additionalProperties.properties.board.type, "boolean");
});

test("resolveBoardHost uses pure networkInterfaces data deterministically and reports actionable errors", () => {
  const map = {
    eth0: [
      { address: "fe80::1", family: "IPv6", internal: false },
      { address: "10.0.0.2", family: "IPv4", internal: false },
      { address: "10.0.0.3", family: 4, internal: false },
    ],
    lo: [
      { address: "127.0.0.1", family: "IPv4", internal: true },
      { address: "::1", family: "IPv6", internal: true },
    ],
    only6: [{ address: "fe80::2", family: "IPv6", internal: false }],
  };
  assert.equal(resolveBoardHost("iface:eth0", map), "10.0.0.2");
  assert.equal(resolveBoardHost("iface:lo", map), "127.0.0.1");
  assert.equal(resolveBoardHost(" 127.0.0.1 ", map), "127.0.0.1");
  assert.equal(resolveBoardHost("iface:eth0", () => map), "10.0.0.2");
  assert.throws(() => resolveBoardHost("iface:missing0", map), /missing0.*eth0, lo, only6/);
  assert.throws(() => resolveBoardHost("iface:toString", map), /toString.*eth0, lo, only6/);
  assert.throws(() => resolveBoardHost("iface:__proto__", map), /__proto__.*eth0, lo, only6/);
  assert.throws(() => resolveBoardHost("iface:only6", map), /only6.*no IPv4.*eth0, lo, only6/);
});

test("boardIdleGraceMs validates non-negative integers and defaults to 30 seconds", () => {
  assert.equal(boardIdleGraceMs({}), 30_000);
  assert.equal(boardIdleGraceMs({ BOTS_BOARD_IDLE_GRACE_MS: "" }), 30_000);
  assert.equal(boardIdleGraceMs({ BOTS_BOARD_IDLE_GRACE_MS: "0" }), 0);
  assert.equal(boardIdleGraceMs({ BOTS_BOARD_IDLE_GRACE_MS: "300" }), 300);
  for (const bad of ["-1", "1.5", "abc", " 3 ms "]) {
    assert.throws(() => boardIdleGraceMs({ BOTS_BOARD_IDLE_GRACE_MS: bad }), /BOTS_BOARD_IDLE_GRACE_MS/);
  }
});

test("board settings precedence is CLI > env > workspace config > defaults with iface resolution", t => {
  const { home, config } = fixture(t);
  writeFileSync(config, JSON.stringify({
    board: { host: "127.0.0.1", port: 4321, publicUrl: "http://config.example:4321/" },
    defaults: { launch: { cli: "pi" } },
  }));
  assert.deepEqual(resolveBoardSettings({ home, env: {} }), {
    host: "127.0.0.1", port: 4321, publicUrl: "http://config.example:4321",
  });
  const env = resolveBoardSettings({
    home,
    env: {
      BOTS_BOARD_HOST: "iface:lo",
      BOTS_BOARD_PORT: "4400",
      BOTS_BOARD_PUBLIC_URL: "http://env.example:4400/",
    },
  });
  assert.equal(env.host, "127.0.0.1");
  assert.equal(env.port, 4400);
  assert.equal(env.publicUrl, "http://env.example:4400");
  const cli = resolveBoardSettings({
    home,
    env: {
      BOTS_BOARD_HOST: "127.0.0.20",
      BOTS_BOARD_PORT: "4400",
      BOTS_BOARD_PUBLIC_URL: "http://env.example:4400",
    },
    host: "127.0.0.30",
    port: 4500,
    publicUrl: null,
    publicUrlSpecified: true,
  });
  assert.equal(cli.host, "127.0.0.30");
  assert.equal(cli.port, 4500);
  assert.equal(cli.publicUrl, null);
  assert.throws(() => resolveBoardSettings({ home, env: { BOTS_BOARD_HOST: "iface:missing0" } }), /missing0.*Available interfaces/);
});

test("CLI resolve, board status, config and doctor apply board config/env/CLI precedence read-only", t => {
  const { root, home, meta, config } = fixture(t);
  const nodeOnly = dirname(process.execPath);
  const baseEnv = cleanEnv(process.env, nodeOnly);
  delete baseEnv.BOTS_BOARD_PORT;
  writeFileSync(config, JSON.stringify({
    board: { host: "127.0.0.10", port: 4391, publicUrl: "http://config.example:4391" },
    defaults: { launch: { cli: "pi" } },
  }));
  const before = snapshot(meta);
  const resolved = runCli(["resolve", "helper", "--home", home, "--cwd", home, "--board", "--json"], home, baseEnv);
  assert.equal(resolved.status, 0, resolved.stderr);
  const plan = JSON.parse(resolved.stdout);
  assert.equal(plan.board.host, "127.0.0.10");
  assert.equal(plan.board.port, 4391);
  assert.equal(plan.board.publicUrl, "http://config.example:4391");
  assert.equal(plan.board.action, "offline");
  assert.equal(plan.childEnvVars.BOTS_BOARD_URL, undefined);
  const envResolved = runCli(["resolve", "helper", "--home", home, "--cwd", home, "--board", "--json"], home, {
    ...baseEnv,
    BOTS_BOARD_HOST: "iface:lo",
    BOTS_BOARD_PORT: "4392",
    BOTS_BOARD_PUBLIC_URL: "http://env.example:4392/",
  });
  assert.equal(envResolved.status, 0, envResolved.stderr);
  const envPlan = JSON.parse(envResolved.stdout);
  assert.equal(envPlan.board.host, "127.0.0.1");
  assert.equal(envPlan.board.port, 4392);
  assert.equal(envPlan.board.publicUrl, "http://env.example:4392");
  assert.equal(envPlan.childEnvVars.BOTS_BOARD_URL, undefined);

  const status = runCli(["board", "status", "--home", home, "--json"], home, {
    ...baseEnv,
    BOTS_BOARD_HOST: "127.0.0.20",
    BOTS_BOARD_PORT: "4400",
    BOTS_BOARD_PUBLIC_URL: "http://env.example:4400",
  });
  assert.equal(status.status, 0, status.stderr);
  const stopped = JSON.parse(status.stdout);
  assert.equal(stopped.running, false);
  assert.equal(stopped.host, "127.0.0.20");
  assert.equal(stopped.port, 4400);
  assert.equal(stopped.publicUrl, "http://env.example:4400");
  const cliStatus = runCli([
    "board", "status", "--home", home, "--host", "127.0.0.9", "--port", "4501",
    "--public-url", "https://cli.example:4501/", "--json",
  ], home, {
    ...baseEnv,
    BOTS_BOARD_HOST: "127.0.0.20",
    BOTS_BOARD_PORT: "4400",
    BOTS_BOARD_PUBLIC_URL: "http://env.example:4400",
  });
  assert.equal(cliStatus.status, 0, cliStatus.stderr);
  const stoppedCli = JSON.parse(cliStatus.stdout);
  assert.equal(stoppedCli.host, "127.0.0.9");
  assert.equal(stoppedCli.port, 4501);
  assert.equal(stoppedCli.publicUrl, "https://cli.example:4501");

  const configRes = runCli(["config", "helper", "--home", home, "--json"], home, baseEnv);
  assert.equal(configRes.status, 0, configRes.stderr);
  const stubBin = join(root, "test-tools");
  mkdirSync(stubBin, { recursive: true });
  for (const tool of ["hc", "pi"]) {
    writeFileSync(join(stubBin, tool), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
  }
  const doctorEnv = cleanEnv(process.env);
  delete doctorEnv.BOTS_BOARD_PORT;
  doctorEnv.PATH = `${stubBin}:${dirname(process.execPath)}:/usr/bin:/bin`;
  const doctorRes = runCli(["doctor", "--home", home, "--json"], home, doctorEnv);
  assert.equal(doctorRes.status, 0, doctorRes.stderr);
  const doctor = JSON.parse(doctorRes.stdout);
  assert.equal(doctor.checks.find((entry: { name: string }) => entry.name === "board").ok, true);
  assert.deepEqual(snapshot(meta), before, "resolve, config, status and doctor must stay read-only");

  const bad = runCli(["resolve", "helper", "--home", home, "--cwd", home, "--board", "--json"], home, {
    ...baseEnv, BOTS_BOARD_HOST: "iface:missing0",
  });
  assert.notEqual(bad.status, 0);
  assert.match(bad.stderr, /missing0.*Available interfaces/);
});

test("disabled board paths stay compatible when iface hosts are unavailable", t => {
  const { home, config } = fixture(t);
  const nodeOnly = dirname(process.execPath);
  const baseEnv = cleanEnv(process.env, nodeOnly);
  delete baseEnv.BOTS_BOARD_PORT;
  writeFileSync(config, JSON.stringify({
    board: { host: "iface:definitely-missing0", port: 4391, publicUrl: "http://config.example:4391" },
    defaults: { launch: { cli: "pi" } },
  }));
  const disabledFlag = runCli([
    "resolve", "helper", "--home", home, "--cwd", home, "--no-board", "--json",
  ], home, baseEnv);
  assert.equal(disabledFlag.status, 0, disabledFlag.stderr);
  const flagged = JSON.parse(disabledFlag.stdout);
  assert.equal(flagged.board.enabled, false);
  assert.equal(flagged.board.action, "disabled");
  assert.equal(flagged.board.reason, "--no-board");
  assert.equal(flagged.childEnvVars.BOTS_BOARD_URL, undefined);

  const noHc = runCli([
    "resolve", "helper", "--home", home, "--cwd", home, "--json",
  ], home, baseEnv);
  assert.notEqual(noHc.status, 0);
  assert.match(noHc.stderr, /definitely-missing0.*Available interfaces/);

  writeFileSync(config, JSON.stringify({
    board: { host: "iface:definitely-missing0" },
    defaults: { launch: { cli: "pi" }, board: false },
  }));
  const configDisabled = runCli([
    "resolve", "helper", "--home", home, "--cwd", home, "--json",
  ], home, baseEnv);
  assert.equal(configDisabled.status, 0, configDisabled.stderr);
  const parsed = JSON.parse(configDisabled.stdout);
  assert.equal(parsed.board.enabled, false);
  assert.equal(parsed.board.reason, "config");
  const envDisabled = runCli([
    "resolve", "helper", "--home", home, "--cwd", home, "--no-board", "--json",
  ], home, { ...baseEnv, BOTS_BOARD_HOST: "iface:definitely-missing0" });
  assert.equal(envDisabled.status, 0, envDisabled.stderr);
  assert.equal(JSON.parse(envDisabled.stdout).board.enabled, false);
});

test("--bg explicit empty --public-url clears config/env publicUrl for the spawned board", async t => {
  const { root, home, config } = fixture(t);
  const fake = installFakeHc(root);
  writeFileSync(config, JSON.stringify({
    board: { host: "127.0.0.1", port: 0, publicUrl: "http://config.example:4391" },
    defaults: { launch: { cli: "pi" } },
  }));
  const env = fake.env(cleanEnv(process.env));
  env.BOTS_BOARD_PUBLIC_URL = "http://env.example:4391";
  const started = await new Promise<{ status: number | null; stdout: string; stderr: string }>((resolvePromise) => {
    const child = spawn(process.execPath, [
      BIN, "board", "start", "--home", home, "--port", "0", "--public-url", "", "--bg", "--json",
    ], { cwd: home, env, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", chunk => { stdout += chunk; });
    child.stderr.on("data", chunk => { stderr += chunk; });
    child.on("close", status => resolvePromise({ status, stdout, stderr }));
  });
  assert.equal(started.status, 0, started.stderr);
  const report = JSON.parse(started.stdout);
  assert.equal(report.running, true);
  assert.equal(report.publicUrl, null);
  assert.equal(report.url, `http://127.0.0.1:${report.port}`);
  try {
    const status = runCli(["board", "status", "--home", home, "--json"], home, env);
    assert.equal(status.status, 0, status.stderr);
    const stopped = JSON.parse(status.stdout);
    assert.equal(stopped.publicUrl, null);
    assert.equal(stopped.url, `http://127.0.0.1:${report.port}`);
    assert.equal(stopped.openUrl?.includes("http://env.example"), false);
  } finally {
    runCli(["board", "stop", "--home", home, "--json"], home, env);
  }
});

test("non-loopback bind, publicUrl URLs, auth/CSRF/SSE and configured-host discovery work end-to-end", async t => {
  const { root, home } = fixture(t);
  const second = join(root, "second");
  setupHome({ homeDir: second });
  const fake = installFakeHc(root);
  fake.update(state => {
    state.terminals.push({
      address: "t-ip", name: "ip-bot", agent: "pi", cwd: home, state: "live",
      status: { app: "pi", state: "done" }, labels: { kind: "agent" },
    });
  });
  const iface = Object.values(networkInterfaces()).flat()
    .find(entry => entry && entry.family === "IPv4" && !entry.internal && entry.address !== "127.0.0.1");
  if (!iface) { t.skip("no non-loopback IPv4 interface"); return; }
  const ip = iface.address;
  assert.equal(baseUrlFor(ip, 4321, null), `http://${ip}:4321`);
  assert.equal(baseUrlFor("0.0.0.0", 4321, null), "http://127.0.0.1:4321");
  const env = fake.env(cleanEnv(process.env));
  const publicUrl = "http://board.example:4317";
  const controller = createBoardServer({
    home, host: ip, port: 0, publicUrl, hcEnabled: true, env,
  });
  const info = await controller.start();
  t.after(async () => { await controller.stop(); });
  assert.equal(info.host, ip);
  assert.equal(info.publicUrl, publicUrl);
  assert.equal(info.url, publicUrl);
  assert.equal(tokenUrlFor(info, "q-1"), `${publicUrl}/?token=${encodeURIComponent(info.token)}#item=q-1`);
  const localUrl = `http://${ip}:${info.port}`;

  const health = await fetch(`${localUrl}/api/health`).then(response => response.json());
  assert.equal(health.ok, true);
  assert.equal(health.autoShutdown, false);
  assert.equal(health.activeSessions, 0);
  assert.equal((await fetch(`${localUrl}/api/items`)).status, 401);

  const exchange = await fetch(`${localUrl}/?token=${encodeURIComponent(info.token)}`, { redirect: "manual" });
  assert.equal(exchange.status, 302);
  const setCookie = exchange.headers.get("set-cookie") ?? "";
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /SameSite=Strict/i);
  const cookie = setCookie.split(";")[0];
  const rootPage = await fetch(`${localUrl}/`, { headers: { Cookie: cookie } });
  assert.equal(rootPage.status, 200);

  const authHeaders = { Authorization: `Bearer ${info.token}`, "Content-Type": "application/json" };
  for (const origin of [localUrl, publicUrl]) {
    const register = await fetch(`${localUrl}/api/workspaces/register`, {
      method: "POST",
      headers: { ...authHeaders, Origin: origin, "Sec-Fetch-Site": "same-origin" },
      body: JSON.stringify({ home: second }),
    });
    assert.equal(register.status, 200, `origin ${origin} must be accepted`);
  }
  const evil = await fetch(`${localUrl}/api/workspaces/register`, {
    method: "POST",
    headers: { ...authHeaders, Origin: "https://evil.example", "Sec-Fetch-Site": "same-origin" },
    body: JSON.stringify({ home: second }),
  });
  assert.equal(evil.status, 403);

  const events = await fetch(`${localUrl}/api/events`, { headers: { Authorization: `Bearer ${info.token}` } });
  assert.equal(events.status, 200);
  assert.match(events.headers.get("content-type") ?? "", /text\/event-stream/);
  const reader = events.body!.getReader();
  const decoder = new TextDecoder();
  let text = "";
  const deadline = Date.now() + 4000;
  while (!text.includes("event: ready") && Date.now() < deadline) {
    const { value, done } = await reader.read();
    if (done) break;
    text += decoder.decode(value, { stream: true });
  }
  assert.match(text, /event: ready/);
  await reader.cancel();

  const stream = await fetch(`${localUrl}/api/terminals/stream?id=t-ip&history=50`, {
    headers: { Authorization: `Bearer ${info.token}` },
  });
  assert.equal(stream.status, 200);
  const streamText = await stream.text();
  assert.match(streamText, /event: meta/);

  const discovered = await discoverBoard(second, {
    env: cleanEnv(process.env, dirname(process.execPath)),
    host: ip,
    port: info.port,
  });
  assert.equal(discovered.running, true);
  assert.equal(discovered.source, "port");
  assert.equal(discovered.info?.token, info.token);
  assert.equal(discovered.info?.home, home);
});
