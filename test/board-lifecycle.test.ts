import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test, { type TestContext } from "node:test";
import { runtimeEntries } from "@herdr-bots/board/config";
import { isPidAlive } from "@herdr-bots/collab/io";
import { baseUrlFor, readBoardServerInfo } from "@herdr-bots/board/client/discovery";
import { createBoardServer } from "@herdr-bots/board/server";
import { boardLogPreloadUrl, hcBackgroundArgs, startBoardBackground, stopBoard } from "@herdr-bots/board/lifecycle";
import { buildLaunchPlan, executeLaunchPlan, initBot, setupHome } from "@herdr-bots/board/runner";
import { PACKAGE_ROOT } from "@herdr-bots/bots/workspace";
import { installFakeHc } from "./support/fake-hc.mjs";
import { foregroundLaunchArgs, onBoardCleanup, temporaryRoot } from "./support/board-server.ts";

const BIN = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "board.mjs");

function safeKillPid(pid: number): void {
  if (!Number.isInteger(pid) || pid <= 0 || pid === process.pid) return;
  try { process.kill(pid, "SIGKILL"); } catch { /* already exited */ }
}

function fixture(t: TestContext) {
  const root = temporaryRoot(t, "hb-board-lifecycle-");
  const home = join(root, "home");
  setupHome({ homeDir: home });
  const fake = installFakeHc(root);
  const cleanups: Array<() => Promise<void> | void> = [];
  const onCleanup = (fn: () => Promise<void> | void) => { cleanups.push(fn); };
  onBoardCleanup(t, async () => {
    const errors: unknown[] = [];
    const step = async (fn: () => Promise<void> | void) => {
      try { await fn(); } catch (error) { errors.push(error); }
    };
    for (const fn of cleanups.reverse()) await step(fn);
    await step(() => {
      for (const terminal of fake.readState().terminals) {
        if (typeof terminal.pid === "number") safeKillPid(terminal.pid);
      }
    });
    await step(() => {
      for (const entry of readdirSync(root)) {
        if (!entry.endsWith(".pid")) continue;
        const raw = readFileSync(join(root, entry), "utf8").trim();
        if (/^\d+$/.test(raw)) safeKillPid(Number(raw));
      }
    });
    if (errors.length === 1) throw errors[0];
    if (errors.length) throw new AggregateError(errors, "board lifecycle teardown failed");
  });
  return { root, home, fake, onCleanup };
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

async function waitFor<T>(fn: () => Promise<T> | T, predicate: (value: T) => boolean, timeoutMs = 15000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let last = await fn();
  while (!predicate(last) && Date.now() < deadline) {
    await new Promise(resolvePromise => setTimeout(resolvePromise, 30));
    last = await fn();
  }
  assert.ok(predicate(last), `condition not met; last=${JSON.stringify(last)}`);
  return last;
}

function delay(ms: number): Promise<void> {
  return new Promise(resolvePromise => setTimeout(resolvePromise, ms));
}

function auth(info: { token: string }, extra: Record<string, string> = {}) {
  return { Authorization: `Bearer ${info.token}`, "Content-Type": "application/json", ...extra };
}

async function health(info: { url: string }): Promise<{ activeSessions: number } | null> {
  try {
    const response = await fetch(`${info.url}/api/health`, { signal: AbortSignal.timeout(800) });
    if (!response.ok) return null;
    return await response.json() as { activeSessions: number };
  } catch {
    return null;
  }
}

test("session lease API requires auth/CSRF and tracks re-acquisition until explicit stop", async t => {
  const { home, onCleanup } = fixture(t);
  const env = cleanEnv(process.env);
  const controller = createBoardServer({
    home, host: "127.0.0.1", port: 0, hcEnabled: false, env,
    sessionSweepIntervalMs: 30,
  });
  const info = await controller.start();
  onCleanup(async () => { await controller.stop(); });
  assert.equal((await health(info))?.activeSessions, 0);

  const unauthorized = await fetch(`${info.url}/api/sessions/acquire`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId: "s0", home }),
  });
  assert.equal(unauthorized.status, 401);
  const csrf = await fetch(`${info.url}/api/sessions/acquire`, {
    method: "POST", headers: auth(info, { Origin: "https://evil.example" }),
    body: JSON.stringify({ sessionId: "s0", home }),
  });
  assert.equal(csrf.status, 403);
  const invalid = await fetch(`${info.url}/api/sessions/acquire`, {
    method: "POST", headers: auth(info),
    body: JSON.stringify({ sessionId: "", home }),
  });
  assert.equal(invalid.status, 400);

  const acquired = await fetch(`${info.url}/api/sessions/acquire`, {
    method: "POST", headers: auth(info),
    body: JSON.stringify({ sessionId: "s1", pid: process.pid, home, bot: "helper" }),
  });
  assert.equal(acquired.status, 200);
  assert.deepEqual(await acquired.json(), {
    ok: true, sessionId: "s1", activeSessions: 1,
  });
  assert.equal((await health(info))?.activeSessions, 1);

  const released = await fetch(`${info.url}/api/sessions/release`, {
    method: "POST", headers: auth(info), body: JSON.stringify({ sessionId: "s1" }),
  });
  assert.equal(released.status, 200);
  assert.equal((await released.json()).activeSessions, 0);
  await delay(35);
  const reacquired = await fetch(`${info.url}/api/sessions/acquire`, {
    method: "POST", headers: auth(info),
    body: JSON.stringify({ sessionId: "s2", pid: process.pid, home }),
  });
  assert.equal(reacquired.status, 200);
  await delay(160);
  assert.equal((await health(info))?.activeSessions, 1);
  await fetch(`${info.url}/api/sessions/release`, {
    method: "POST", headers: auth(info), body: JSON.stringify({ sessionId: "s2" }),
  });
  assert.equal((await health(info))?.activeSessions, 0);
  assert.equal(readBoardServerInfo(home)?.pid, process.pid);
  await controller.stop();
  assert.equal(readBoardServerInfo(home), null);
});

test("passive reclamation removes PID-only and hcTerminal leases while the service stays live", async t => {
  const { root, home, fake, onCleanup } = fixture(t);
  const env = cleanEnv(process.env);
  const controller = createBoardServer({
    home, host: "127.0.0.1", port: 0, hcEnabled: false, env,
    sessionSweepIntervalMs: 30,
  });
  const info = await controller.start();
  onCleanup(async () => { await controller.stop(); });
  const child = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
  onCleanup(() => { if (isPidAlive(child.pid ?? 0)) try { process.kill(child.pid!, "SIGKILL"); } catch { /* exited */ } });
  await fetch(`${info.url}/api/sessions/acquire`, {
    method: "POST", headers: auth(info),
    body: JSON.stringify({ sessionId: "pid-lease", pid: child.pid, home }),
  });
  assert.equal((await health(info))?.activeSessions, 1);
  await delay(150);
  assert.equal((await health(info))?.activeSessions, 1, "a live PID keeps the lease active");
  child.kill("SIGKILL");
  await waitFor(async () => (await health(info))?.activeSessions, value => value === 0, 8000);
  await controller.stop();

  const hcHome = join(root, "hc-home");
  setupHome({ homeDir: hcHome });
  fake.update(state => {
    state.terminals.push({
      address: "t-agent", name: "agent-one", cwd: hcHome, state: "live", status: null, labels: { kind: "agent" },
    });
  });
  const fakeEnv = fake.env(cleanEnv(process.env));
  const hcController = createBoardServer({
    home: hcHome, host: "127.0.0.1", port: 0, hcEnabled: true, env: fakeEnv,
    sessionSweepIntervalMs: 30,
  });
  const hcInfo = await hcController.start();
  onCleanup(async () => { await hcController.stop(); });
  await fetch(`${hcInfo.url}/api/sessions/acquire`, {
    method: "POST", headers: auth(hcInfo),
    body: JSON.stringify({ sessionId: "hc-lease", hcTerminal: "t-agent", pid: process.pid, home: hcHome }),
  });
  await delay(160);
  assert.equal((await health(hcInfo))?.activeSessions, 1, "a live hc terminal keeps the lease active");
  fake.update(state => {
    const terminal = state.terminals.find((entry: { address: string }) => entry.address === "t-agent");
    terminal.state = "finished";
    terminal.exit_code = 0;
  });
  await waitFor(async () => (await health(hcInfo))?.activeSessions, value => value === 0, 8000);
  assert.equal(readBoardServerInfo(hcHome)?.pid, process.pid);
  await hcController.stop();
  assert.equal(readBoardServerInfo(hcHome), null);
});

test("passive reclamation falls back to PID liveness when hc is disabled or unavailable", async () => {
  for (const mode of ["disabled", "unavailable"] as const) {
    const root = mkdtempSync(join(tmpdir(), "hb-board-reclaim-"));
    const home = join(root, "home");
    setupHome({ homeDir: home });
    const env = mode === "unavailable"
      ? cleanEnv(process.env, dirname(process.execPath))
      : cleanEnv(process.env);
    const child = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
    const controller = createBoardServer({
      home, host: "127.0.0.1", port: 0, hcEnabled: mode === "disabled" ? false : true, env,
      sessionSweepIntervalMs: 30,
    });
    const info = await controller.start();
    try {
      const acquired = await fetch(`${info.url}/api/sessions/acquire`, {
        method: "POST", headers: auth(info),
        body: JSON.stringify({
          sessionId: `lease-${mode}`, hcTerminal: "t-agent", pid: child.pid, home,
        }),
      });
      assert.equal(acquired.status, 200);
      assert.equal((await health(info))?.activeSessions, 1);
      child.kill("SIGKILL");
      await waitFor(async () => (await health(info))?.activeSessions, value => value === 0, 8000);
    } finally {
      if (isPidAlive(child.pid ?? 0)) try { process.kill(child.pid!, "SIGKILL"); } catch { /* exited */ }
      await controller.stop();
      rmSync(root, { recursive: true, force: true });
    }
  }
});

test("foreground board stays persistent after sessions end and restores state on SIGTERM", async t => {
  const { root, onCleanup } = fixture(t);
  const nodeOnly = dirname(process.execPath);
  const explicitHome = join(root, "explicit-process");
  setupHome({ homeDir: explicitHome });
  const explicitEnv = cleanEnv(process.env, nodeOnly);
  const explicitChild = spawn(process.execPath, [
    BIN, "start", "--home", explicitHome, "--port", "0", "--json",
  ], { cwd: explicitHome, env: explicitEnv, stdio: ["ignore", "pipe", "pipe"] });
  let explicitErr = "";
  explicitChild.stderr.on("data", chunk => { explicitErr += chunk; });
  onCleanup(() => { if (explicitChild.exitCode === null) try { explicitChild.kill("SIGKILL"); } catch { /* exited */ } });
  const explicitInfo = await waitFor(() => readBoardServerInfo(explicitHome), value => Boolean(value), 4000);
  assert.ok(explicitInfo);
  const explicitBase = `http://127.0.0.1:${explicitInfo!.port}`;
  await fetch(`${explicitBase}/api/sessions/acquire`, {
    method: "POST", headers: auth(explicitInfo!), body: JSON.stringify({ sessionId: "explicit", home: explicitHome }),
  });
  await fetch(`${explicitBase}/api/sessions/release`, {
    method: "POST", headers: auth(explicitInfo!), body: JSON.stringify({ sessionId: "explicit" }),
  });
  await delay(250);
  assert.equal(explicitChild.exitCode, null, "explicit board must stay persistent after sessions end");
  assert.equal((await health({ url: explicitBase }))?.activeSessions, 0);
  explicitChild.kill("SIGTERM");
  const explicitExit = await new Promise<number | null>((resolvePromise, reject) => {
    const deadline = setTimeout(() => reject(new Error(`explicit board did not stop: ${explicitErr}`)), 5000);
    explicitChild.once("close", code => { clearTimeout(deadline); resolvePromise(code); });
  });
  assert.equal(explicitExit, 0, explicitErr);
  assert.equal(readBoardServerInfo(explicitHome), null);
});

function writeWaitAdapter(home: string): void {
  const dir = join(home, ".herdr-bots", "adapters");
  mkdirSync(dir, { recursive: true });
  const script = [
    "const fs = require('node:fs');",
    "const marker = process.env.WAIT_MARKER;",
    "const release = process.env.WAIT_RELEASE;",
    "if (marker) fs.writeFileSync(marker, String(process.pid));",
    "const timer = setInterval(() => {",
    "  if (release && fs.existsSync(release)) { clearInterval(timer); process.exit(0); }",
    "}, 20);",
  ].join("\n");
  writeFileSync(join(dir, "waitcli.mjs"), `export default {
    name: "waitcli",
    binary: process.execPath,
    capabilities: [],
    build: ({ context }) => ({ args: ["-e", ${JSON.stringify(script)}, context.promptFiles[0]?.path ?? ""] }),
  };
`);
}

function cleanupWaitProcess(marker: string): void {
  try {
    if (!existsSync(marker)) return;
    const pid = Number(readFileSync(marker, "utf8").trim());
    if (Number.isInteger(pid) && pid > 0 && isPidAlive(pid)) process.kill(pid, "SIGKILL");
  } catch { /* already exited */ }
}

// The production service reclaims abandoned leases on a five-second sweep.
test("runner binds foreground leases to wrapper PID and managed launches to agent hcTerminal", async t => {
  const { root, home, fake, onCleanup } = fixture(t);
  initBot("echoer", { homeOpts: home, callerCwd: home });
  writeFileSync(join(home, ".herdr-bots", "config.local.jsonc"), JSON.stringify({
    defaults: { launch: { cli: "waitcli" } },
  }));
  writeWaitAdapter(home);
  fake.update(state => {
    state.terminals.push({
      address: "t-tab", name: "tab-shell", cwd: home, state: "live", status: null,
      labels: { kind: "user" },
    });
  });
  const env = fake.env(cleanEnv(process.env));
  const started = await startBoardBackground({ home, env });
  assert.equal(started.running, true);
  const info = readBoardServerInfo(home)!;
  onCleanup(async () => { await stopBoard({ home, env }); });

  const marker = join(root, "direct.pid");
  const release = join(root, "direct.release");
  onCleanup(() => { cleanupWaitProcess(marker); });
  const directEnv = { ...env, HC_TERMINAL_ID: "t-tab", WAIT_MARKER: marker, WAIT_RELEASE: release };
  const direct = spawn(process.execPath, foregroundLaunchArgs("echoer"), {
    cwd: home, env: directEnv, stdio: ["ignore", "pipe", "pipe"],
  });
  let directErr = "";
  direct.stderr.on("data", chunk => { directErr += chunk; });
  await waitFor(() => existsSync(marker), Boolean, 5000);
  assert.equal((await health(info))?.activeSessions, 1);
  writeFileSync(release, "go");
  const directExit = await new Promise<number | null>((resolvePromise, reject) => {
    const deadline = setTimeout(() => reject(new Error(`direct run did not exit: ${directErr}`)), 5000);
    direct.once("close", code => { clearTimeout(deadline); resolvePromise(code); });
  });
  assert.equal(directExit, 0, directErr);
  await waitFor(async () => (await health(info))?.activeSessions, value => value === 0, 8000);

  // Force-closing the wrapper must reclaim via its PID while the persistent plain terminal stays live.
  const killMarker = join(root, "kill.pid");
  const killRelease = join(root, "kill.release");
  onCleanup(() => { cleanupWaitProcess(killMarker); if (existsSync(killRelease)) rmSync(killRelease, { force: true }); });
  const killRun = spawn(process.execPath, foregroundLaunchArgs("echoer"), {
    cwd: home, env: { ...env, HC_TERMINAL_ID: "t-tab", WAIT_MARKER: killMarker, WAIT_RELEASE: killRelease },
    stdio: ["ignore", "pipe", "pipe"],
  });
  await waitFor(() => existsSync(killMarker), Boolean, 5000);
  assert.equal((await health(info))?.activeSessions, 1);
  const killed = new Promise<number | null>(resolvePromise => killRun.once("exit", code => resolvePromise(code)));
  killRun.kill("SIGKILL");
  await killed;
  writeFileSync(killRelease, "go");
  await waitFor(async () => (await health(info))?.activeSessions, value => value === 0, 8000);
  assert.equal(fake.readState().terminals.find((entry: { address: string }) => entry.address === "t-tab")?.state, "live");

  // Explicit --bg acquires a lease bound to the spawned agent hcTerminal.
  const bgMarker = join(root, "bg.pid");
  const bgRelease = join(root, "bg.release");
  onCleanup(() => { cleanupWaitProcess(bgMarker); if (existsSync(bgRelease)) rmSync(bgRelease, { force: true }); });
  const bgRun = spawnSync(process.execPath, [
    BIN, "launch", "echoer", "--home", home, "--cwd", home, "--bg", "--name", "bg-bot",
  ], {
    cwd: home, env: { ...env, WAIT_MARKER: bgMarker, WAIT_RELEASE: bgRelease },
    encoding: "utf8", timeout: 10000,
  });
  assert.equal(bgRun.status, 0, bgRun.stderr);
  await waitFor(() => existsSync(bgMarker), Boolean, 3000);
  const bgTerminal = fake.readState().terminals.find((entry: { name?: string }) => entry.name === "bg-bot");
  assert.ok(bgTerminal);
  await waitFor(async () => (await health(info))?.activeSessions, value => value === 1, 3000);
  writeFileSync(bgRelease, "go");
  fake.update(state => {
    const terminal = state.terminals.find((entry: { address: string }) => entry.address === bgTerminal.address);
    terminal.state = "finished";
    terminal.exit_code = 0;
  });
  await waitFor(async () => (await health(info))?.activeSessions, value => value === 0, 8000);

  // Foreground TTY attach also binds to the spawned agent hcTerminal after hc run --bg --json returns.
  const attachMarker = join(root, "attach.pid");
  const attachRelease = join(root, "attach.release");
  onCleanup(() => { cleanupWaitProcess(attachMarker); if (existsSync(attachRelease)) rmSync(attachRelease, { force: true }); });
  const plan = await buildLaunchPlan("echoer", {
    homeOpts: home, cwd: home, bg: false, env: { ...env, WAIT_MARKER: attachMarker, WAIT_RELEASE: attachRelease },
  });
  const saved = {
    WAIT_MARKER: process.env.WAIT_MARKER,
    WAIT_RELEASE: process.env.WAIT_RELEASE,
    PATH: process.env.PATH,
    FAKE_HC_STATE: process.env.FAKE_HC_STATE,
    FAKE_HC_LOG: process.env.FAKE_HC_LOG,
  };
  Object.assign(process.env, {
    WAIT_MARKER: attachMarker,
    WAIT_RELEASE: attachRelease,
    PATH: env.PATH,
    FAKE_HC_STATE: env.FAKE_HC_STATE,
    FAKE_HC_LOG: env.FAKE_HC_LOG,
  });
  try {
    assert.equal(executeLaunchPlan(plan, false, { isTTY: true }), 0);
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
  await waitFor(() => existsSync(attachMarker), Boolean, 3000);
  const attachedTerminal = fake.readState().terminals.find(
    (entry: { labels?: { kind?: string }; address: string }) => entry.labels?.kind === "agent" && entry.address !== bgTerminal.address,
  );
  assert.ok(attachedTerminal);
  await waitFor(async () => (await health(info))?.activeSessions, value => value === 1, 3000);
  writeFileSync(attachRelease, "go");
  fake.update(state => {
    const terminal = state.terminals.find((entry: { address: string }) => entry.address === attachedTerminal.address);
    terminal.state = "finished";
    terminal.exit_code = 0;
  });
  await waitFor(async () => (await health(info))?.activeSessions, value => value === 0, 8000);
});

test("board launch reuses the same service after the last lease exits", async t => {
  const { root, home, fake, onCleanup } = fixture(t);
  initBot("echoer", { homeOpts: home, callerCwd: home });
  writeFileSync(join(home, ".herdr-bots", "config.local.jsonc"), JSON.stringify({
    defaults: { launch: { cli: "waitcli" } },
  }));
  writeWaitAdapter(home);
  const marker = join(root, "leased.pid");
  const release = join(root, "leased.release");
  onCleanup(() => { cleanupWaitProcess(marker); if (existsSync(release)) rmSync(release, { force: true }); });
  const env = {
    ...fake.env(cleanEnv(process.env)),
    WAIT_MARKER: marker,
    WAIT_RELEASE: release,
  };
  const started = await startBoardBackground({ home, env });
  onCleanup(async () => { await stopBoard({ home, env }); });
  assert.equal(started.running, true);
  const run = spawnSync(process.execPath, [
    BIN, "launch", "echoer", "--home", home, "--cwd", home, "--bg", "--name", "leased-bot",
  ], { cwd: home, env, encoding: "utf8", timeout: 15000 });
  assert.equal(run.status, 0, run.stderr);
  await waitFor(() => existsSync(marker), Boolean, 3000);
  const info = readBoardServerInfo(home);
  assert.ok(info);
  assert.equal(info.pid, started.pid);
  const live = { url: baseUrlFor(info!.host, info!.port, info!.publicUrl) };
  await waitFor(async () => health(live), value => Boolean(value), 3000);
  const current = await fetch(`${live.url}/api/health`).then(response => response.json()) as {
    activeSessions: number;
  };
  assert.equal(current.activeSessions, 1);
  const boardRuns = fake.logs().filter(entry => entry.cmd === "run" && entry.args.includes("kind=board"));
  assert.equal(boardRuns.length, 1);
  const [boardRun] = boardRuns;
  assert.ok(boardRun.args.includes(runtimeEntries().boardEntry), JSON.stringify(boardRun.args));
  const agentTerminal = fake.readState().terminals.find((entry: { name?: string }) => entry.name === "leased-bot");
  assert.ok(agentTerminal);
  writeFileSync(release, "go");
  fake.update(state => {
    const terminal = state.terminals.find((entry: { address: string }) => entry.address === agentTerminal.address);
    terminal.state = "finished";
    terminal.exit_code = 0;
  });
  await waitFor(() => health(live), value => value?.activeSessions === 0, 8000);
  assert.equal(readBoardServerInfo(home)?.pid, started.pid);
  await stopBoard({ home, env });
  assert.equal(readBoardServerInfo(home), null);
  await waitFor(() => isPidAlive(info!.pid), value => value === false, 4000);
});

test("hcBackgroundArgs forwards caller PATH via --internal-path so detached board keeps user CLI toolchains", () => {
  const customPath = "/custom/mise/bin:/usr/local/bin:/usr/bin";
  const args = hcBackgroundArgs({
    home: "/tmp/home", host: "127.0.0.1", port: 0, publicUrl: "https://api.example",
    apiOnly: true, allowOrigin: "https://ui.example", env: { PATH: customPath },
  });
  assert.ok(args.includes("board_public_url=https://api.example"));
  assert.equal(args[args.indexOf("--public-url") + 1], "https://api.example");
  assert.ok(args.includes("--api-only"));
  assert.equal(args[args.indexOf("--allow-origin") + 1], "https://ui.example");
  const flagIndex = args.indexOf("--internal-path");
  assert.ok(flagIndex > 0, `expected --internal-path in ${JSON.stringify(args)}`);
  assert.equal(args[flagIndex + 1], customPath);
  const dashIndex = args.indexOf("--");
  assert.equal(args[dashIndex + 1], process.execPath, "spawned command stays node directly without env(1) dependency");
  assert.equal(args[dashIndex + 2], "--import", `expected node --import preload after -- in ${JSON.stringify(args)}`);
  assert.equal(args[dashIndex + 3], boardLogPreloadUrl());
  assert.equal(args[dashIndex + 4], runtimeEntries().boardEntry);
  assert.equal(args[dashIndex + 5], "start");
  assert.equal(args.includes("--env"), false, `real hc rejects --env: ${JSON.stringify(args)}`);
});
