import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test, { type TestContext } from "node:test";
import { baseUrlFor, isPidAlive, readBoardServerInfo } from "../dist/board/store/index.js";
import { boardLinkBaseName } from "../dist/board/lifecycle/board-link.js";
import { createBoardServer } from "../dist/board/server/index.js";
import { startBoardBackground, stopBoard } from "../dist/board/lifecycle/index.js";
import { buildLaunchPlan, executeLaunchPlan, initBot, setupHome } from "../dist/runner/index.js";
import { PACKAGE_ROOT } from "../dist/workspace/paths.js";
import { installFakeHc } from "./support/fake-hc.mjs";

const BIN = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "bots.mjs");

function safeKillPid(pid: number): void {
  if (!Number.isInteger(pid) || pid <= 0 || pid === process.pid) return;
  try { process.kill(pid, "SIGKILL"); } catch { /* already exited */ }
}

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "hb-board-link-"));
  const home = join(root, "home");
  setupHome({ homeDir: home });
  const fake = installFakeHc(root);
  const cleanups: Array<() => Promise<void> | void> = [];
  const onCleanup = (fn: () => Promise<void> | void) => { cleanups.push(fn); };
  t.after(async () => {
    for (const fn of cleanups.reverse()) {
      try { await fn(); } catch { /* ignore cleanup error */ }
    }
    try {
      for (const terminal of fake.readState().terminals) {
        if (typeof terminal.pid === "number") safeKillPid(terminal.pid);
      }
    } catch { /* state already removed */ }
    try {
      for (const entry of readdirSync(root)) {
        if (!entry.endsWith(".pid") && !entry.endsWith(".release")) continue;
        if (entry.endsWith(".pid")) {
          const raw = readFileSync(join(root, entry), "utf8").trim();
          if (/^\d+$/.test(raw)) safeKillPid(Number(raw));
        } else {
          try { writeFileSync(join(root, entry), "go", "utf8"); } catch { /* ignore */ }
        }
      }
    } catch { /* already removed */ }
    rmSync(root, { recursive: true, force: true });
  });
  return { root, home, fake, onCleanup };
}

function cleanEnv(base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base };
  const isolatedBoardPort = base.BOTS_BOARD_PORT;
  for (const key of Object.keys(env)) {
    if (/^BOTS_/i.test(key) || key === "HERDR_BOTS_HOME" || /^HC_/i.test(key)) delete env[key];
  }
  if (isolatedBoardPort) env.BOTS_BOARD_PORT = isolatedBoardPort;
  return env;
}

function fakePatch(fakeEnv: NodeJS.ProcessEnv, extra: Record<string, string | undefined> = {}): Record<string, string | undefined> {
  return {
    PATH: fakeEnv.PATH,
    FAKE_HC_STATE: fakeEnv.FAKE_HC_STATE,
    FAKE_HC_LOG: fakeEnv.FAKE_HC_LOG,
    FAKE_HC_FAIL_RUN: undefined,
    ...extra,
  };
}

async function withProcessEnv<T>(patch: Record<string, string | undefined>, fn: () => T | Promise<T>): Promise<T> {
  const saved = new Map<string, string | undefined>();
  for (const [key, value] of Object.entries(patch)) {
    saved.set(key, process.env[key]);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  try {
    return await fn();
  } finally {
    for (const [key, value] of saved) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

async function waitFor<T>(fn: () => Promise<T> | T, predicate: (value: T) => boolean, timeoutMs = 5000, label = "condition"): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let last = await fn();
  while (!predicate(last) && Date.now() < deadline) {
    await new Promise(resolvePromise => setTimeout(resolvePromise, 25));
    last = await fn();
  }
  assert.ok(predicate(last), `${label} not met; last=${JSON.stringify(last)}`);
  return last;
}

function delay(ms: number): Promise<void> {
  return new Promise(resolvePromise => setTimeout(resolvePromise, ms));
}

function auth(info: { token: string }, extra: Record<string, string> = {}) {
  return { Authorization: `Bearer ${info.token}`, "Content-Type": "application/json", ...extra };
}

async function healthOf(info: { url: string }) {
  try {
    const response = await fetch(`${info.url}/api/health`, { signal: AbortSignal.timeout(800) });
    if (!response.ok) return null;
    return await response.json() as {
      ok: boolean; pid: number; home: string; port: number; autoShutdown: boolean; activeSessions: number;
      idleGraceMs: number; shutdownAt: string | null; staleBuild: boolean;
      lifecycle: {
        activeSessions: number; autoShutdown: boolean; idleGraceMs: number; shutdownAt: string | null; staleBuild: boolean;
        sessions?: Array<{ sessionId: string; hcTerminal: string | null; bot: string | null; home: string; acquiredAt: string }>;
      };
    };
  } catch {
    return null;
  }
}

function writeAdapter(home: string, name: string, script: string): void {
  const dir = join(home, ".herdr-bots", "adapters");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${name}.mjs`), `export default {
  name: ${JSON.stringify(name)},
  binary: process.execPath,
  capabilities: [],
  build: ({ context }) => ({ args: ["-e", ${JSON.stringify(script)}, context.promptFiles[0]?.path ?? ""] }),
};
`, "utf8");
}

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
`, "utf8");
}

function addHerdrTab(fake: ReturnType<typeof installFakeHc>, home: string, address: string) {
  fake.update(state => {
    state.terminals.push({
      address, name: `tab-${address}`, cwd: home, state: "live", status: null,
      labels: { "herdr.tab": `tab-${address}`, kind: "user" },
    });
  });
  return address;
}

function cliRun(args: string[], cwd: string, env: NodeJS.ProcessEnv) {
  return new Promise<{ status: number | null; stdout: string; stderr: string }>((resolvePromise) => {
    const child = spawn(process.execPath, [BIN, ...args], { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", chunk => { stdout += chunk; });
    child.stderr.on("data", chunk => { stderr += chunk; });
    child.on("close", status => resolvePromise({ status, stdout, stderr }));
  });
}

function childClosed(child: ReturnType<typeof spawn>): Promise<{ code: number | null; signal: NodeJS.Signals | null }> {
  if (child.exitCode !== null || child.signalCode !== null) {
    return Promise.resolve({ code: child.exitCode, signal: child.signalCode });
  }
  return new Promise(resolvePromise => {
    child.once("close", (code, signal) => resolvePromise({ code, signal }));
  });
}

function latestLifecycle(events: Array<{ event: string; data: any }>) {
  for (let index = events.length - 1; index >= 0; index--) {
    if (events[index].event !== "lifecycle") continue;
    const data = events[index].data;
    if (!data || typeof data !== "object") return data;
    // SSE frames carry a semantic reason alongside the lifecycle snapshot.
    const { reason: _reason, ...snapshot } = data as Record<string, unknown>;
    return snapshot;
  }
  return null;
}

async function openSse(info: { url: string; token: string }) {
  const controller = new AbortController();
  const response = await fetch(`${info.url}/api/events`, {
    headers: { Authorization: `Bearer ${info.token}` },
    signal: controller.signal,
  });
  assert.equal(response.status, 200);
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  const events: Array<{ event: string; data: any }> = [];
  let buffer = "";
  const pump = (async () => {
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let index = buffer.indexOf("\n\n");
        while (index >= 0) {
          const frame = buffer.slice(0, index);
          buffer = buffer.slice(index + 2);
          index = buffer.indexOf("\n\n");
          if (!frame.trim()) continue;
          let event = "message";
          const dataLines: string[] = [];
          for (const line of frame.split("\n")) {
            if (line.startsWith("event:")) event = line.slice(6).trim();
            else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
          }
          if (dataLines.length) events.push({ event, data: JSON.parse(dataLines.join("\n")) });
        }
      }
    } catch { /* aborted */ }
  })();
  return {
    events,
    close: async () => {
      controller.abort();
      await pump.catch(() => undefined);
    },
  };
}

test("board-link process holds one lease, prints openUrl, releases on signals and exits when the board disappears", async t => {
  const { home, fake, onCleanup } = fixture(t);
  const fakeEnv = fake.env(cleanEnv(process.env));
  const started = await startBoardBackground({ home, env: fakeEnv });
  assert.equal(started.running, true);
  const info = readBoardServerInfo(home)!;
  onCleanup(async () => { await stopBoard({ home, env: fakeEnv }); });

  const linkEnv = {
    ...fakeEnv,
    BOTS_BOARD_LINK_POLL_MS: "60",
    BOTS_BOARD_LINK_MAX_MISSES: "2",
  };
  for (const signal of ["SIGTERM", "SIGINT", "SIGHUP"] as const) {
    const sessionId = `signal-${signal.toLowerCase()}`;
    const child = spawn(process.execPath, [
      BIN, "board", "--internal-link",
      "--home", home,
      "--internal-board-home", home,
      "--internal-session-id", sessionId,
      "--internal-bot", "echoer",
    ], {
      cwd: home,
      env: { ...linkEnv, HC_TERMINAL_ID: `t-link-${signal.toLowerCase()}` },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", chunk => { stdout += chunk; });
    child.stderr.on("data", chunk => { stderr += chunk; });
    t.after(() => { if (child.exitCode === null && child.signalCode === null) safeKillPid(child.pid ?? 0); });
    await waitFor(() => stdout, value => value.includes("bots-board link active"), 5000, "link status block");
    assert.ok(stdout.includes("?token="), "status block includes the clickable token open URL");
    assert.match(stdout, /Ctrl\+C or close this terminal/);
    await waitFor(() => healthOf(info), value => value?.activeSessions === 1, 2000, "link lease acquired");
    child.kill(signal);
    const closed = await childClosed(child);
    assert.equal(closed.code, 0, `${signal} must exit 0: ${stderr}`);
    await waitFor(() => healthOf(info), value => value?.activeSessions === 0, 2000, "link lease released");
  }

  const vanishing = spawn(process.execPath, [
    BIN, "board", "--internal-link",
    "--home", home,
    "--internal-board-home", home,
    "--internal-session-id", "vanish",
  ], {
    cwd: home,
    env: { ...linkEnv, HC_TERMINAL_ID: "t-link-vanish" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let vanishOut = "";
  vanishing.stdout.on("data", chunk => { vanishOut += chunk; });
  t.after(() => { if (vanishing.exitCode === null && vanishing.signalCode === null) safeKillPid(vanishing.pid ?? 0); });
  await waitFor(() => vanishOut, value => value.includes("bots-board link active"), 5000, "vanishing link status");
  await waitFor(() => healthOf(info), value => value?.activeSessions === 1, 2000, "vanishing link lease");
  await stopBoard({ home, env: fakeEnv });
  const vanished = await Promise.race([
    childClosed(vanishing),
    delay(4000).then(() => null),
  ]);
  assert.ok(vanished, "link must exit after the target board disappears");
  assert.equal(vanished!.code, 0, "disappearing board exits the link cleanly");
});

test("two herdr-app Tabs share one detached board and their link terminals drive activeSessions 0->1->2->1->0", async t => {
  const { root, home, fake, onCleanup } = fixture(t);
  initBot("echoer", { homeOpts: home, callerCwd: home });
  writeFileSync(join(home, ".herdr-bots", "config.local.jsonc"), JSON.stringify({
    defaults: { launch: { cli: "waitcli" } },
  }));
  writeWaitAdapter(home);
  const tabA = addHerdrTab(fake, home, "t-taba");
  const tabB = addHerdrTab(fake, home, "t-tabb");
  const fakeEnv = fake.env(cleanEnv(process.env));
  const graceEnv = {
    ...fakeEnv,
    BOTS_BOARD_IDLE_GRACE_MS: "250",
    BOTS_BOARD_LINK_POLL_MS: "60",
    BOTS_BOARD_LINK_MAX_MISSES: "2",
  };
  const started = await startBoardBackground({ home, env: graceEnv, autoManaged: true });
  assert.equal(started.running, true);
  const info = readBoardServerInfo(home)!;
  await waitFor(() => healthOf(info), value => value !== null && value.activeSessions === 0 && value.autoShutdown && value.lifecycle.autoShutdown === true,
    3000, "auto board idle initial lifecycle");
  const baseInfo = { url: baseUrlFor(info.host, info.port, info.publicUrl), token: info.token };

  const markerA = join(root, "tabA.pid");
  const releaseA = join(root, "tabA.release");
  const markerB = join(root, "tabB.pid");
  const releaseB = join(root, "tabB.release");
  const runTab = (tabId: string, marker: string, release: string) => spawn(process.execPath, [
    BIN, "run", "echoer", "--home", home, "--cwd", home,
  ], {
    cwd: home,
    env: { ...graceEnv, HC_TERMINAL_ID: tabId, WAIT_MARKER: marker, WAIT_RELEASE: release },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const childA = runTab(tabA, markerA, releaseA);
  let errA = "";
  childA.stderr.on("data", chunk => { errA += chunk; });
  t.after(() => { if (childA.exitCode === null) safeKillPid(childA.pid ?? 0); });
  await waitFor(() => existsSync(markerA), Boolean, 5000, "Tab A bot start");
  await waitFor(() => healthOf(info), value => value?.activeSessions === 1, 5000, "Tab A link lease");

  const childB = runTab(tabB, markerB, releaseB);
  let errB = "";
  childB.stderr.on("data", chunk => { errB += chunk; });
  t.after(() => { if (childB.exitCode === null) safeKillPid(childB.pid ?? 0); });
  await waitFor(() => existsSync(markerB), Boolean, 5000, "Tab B bot start");
  await waitFor(() => healthOf(info), value => value?.activeSessions === 2, 5000, "Tab B link lease");
  const both = await healthOf(info);
  assert.equal(both?.shutdownAt, null);
  assert.equal(both?.lifecycle.activeSessions, 2);
  assert.equal(both?.lifecycle.autoShutdown, true);
  assert.equal(both?.lifecycle.idleGraceMs, 250);
  assert.equal(both?.lifecycle.shutdownAt, null);
  assert.equal(both?.lifecycle.staleBuild, false);
  assert.equal(both?.lifecycle.sessions?.length, 2);
  for (const session of both?.lifecycle.sessions ?? []) {
    assert.deepEqual(Object.keys(session).sort(), ["acquiredAt", "bot", "hcTerminal", "home", "sessionId"]);
  }
  assert.deepEqual(
    (both?.lifecycle.sessions ?? []).map(session => session.hcTerminal).sort(),
    [tabA, tabB].sort(),
    "board-link leases expose their visible host Tab terminal rather than the hidden board-link terminal",
  );

  // The shared board starts detached once; each Tab gets exactly one lightweight link terminal.
  const runLogs = fake.logs().filter(entry => entry.cmd === "run");
  const boardRuns = runLogs.filter(entry => entry.args.includes("bots-board"));
  assert.equal(boardRuns.length, 1);
  assert.ok(boardRuns[0].args.includes("--no-parent"));
  assert.equal(boardRuns[0].args.includes("--parent"), false);
  const linkRuns = runLogs.filter(entry => entry.args.includes("kind=board-link"));
  assert.equal(linkRuns.length, 2);
  for (const [tabId, expectedName] of [[tabA, "bots-board-t-taba"], [tabB, "bots-board-t-tabb"]] as const) {
    const linkRun = linkRuns.find(entry => entry.args[entry.args.indexOf("--name") + 1] === expectedName);
    assert.ok(linkRun, `missing link run ${expectedName}`);
    assert.equal(linkRun.args[linkRun.args.indexOf("--parent") + 1], tabId);
    assert.equal(linkRun.args.includes("--outlive-parent"), false);
    assert.ok(linkRun.args.includes("--rm"));
    assert.ok(linkRun.args.includes("--no-notify"));
    assert.ok(linkRun.args.includes(`board_url=${baseInfo.url}`));
  }

  const links = fake.readState().terminals.filter((entry: { labels?: { kind?: string } }) => entry.labels?.kind === "board-link");
  assert.equal(links.length, 2);
  const linkA = links.find((entry: { name?: string }) => entry.name === "bots-board-t-taba");
  const linkB = links.find((entry: { name?: string }) => entry.name === "bots-board-t-tabb");
  assert.ok(linkA && linkB);

  // board-link terminals stay tracked by hc but are filtered from both Kanban scopes and API management.
  for (const scope of ["current", "all"]) {
    const response = await fetch(`${baseInfo.url}/api/terminals?scope=${scope}`, { headers: auth(info) });
    assert.equal(response.status, 200);
    const data = await response.json() as { terminals: Array<{ kind: string | null; labels: Record<string, string> }> };
    assert.equal(data.terminals.some(terminal => terminal.kind === "board-link" || terminal.labels?.kind === "board-link"), false);
  }
  const killAttempt = await fetch(`${baseInfo.url}/api/terminals/kill`, {
    method: "POST", headers: auth(info), body: JSON.stringify({ id: linkA.address }),
  });
  assert.equal(killAttempt.status, 403, "board-link terminals cannot be managed through the board API");
  assert.equal((await healthOf(info))?.activeSessions, 2);

  // Bot A exits: its link is cleaned up and the lease drops 2 -> 1.
  writeFileSync(releaseA, "go", "utf8");
  const closedA = await withTimeout(childClosed(childA), 5000, "Tab A bot exit");
  assert.equal(closedA.code, 0, errA);
  await waitFor(() => healthOf(info), value => value?.activeSessions === 1, 4000, "Tab A lease release");
  await waitFor(
    () => fake.readState().terminals.filter((entry: { labels?: { kind?: string }; state?: string }) =>
      entry.labels?.kind === "board-link" && entry.state === "live"),
    list => list.length === 1,
    3000,
    "Tab A link terminal cleaned up",
  );

  // Killing link B passively reclaims its lease, then the last idle timer auto-stops the shared board.
  spawnSync(join(fake.binDir, "hc"), ["kill", linkB.address], { env: graceEnv, encoding: "utf8" });
  await waitFor(() => healthOf(info), value => value?.activeSessions === 0 && typeof value.shutdownAt === "string",
    3000, "passive reclaim countdown");
  await waitFor(() => readBoardServerInfo(home), value => value === null, 4000, "auto board shutdown");
  if (typeof linkB.pid === "number") {
    await waitFor(() => isPidAlive(linkB.pid), value => value === false, 4000, "link B exits when board disappears");
  }
  writeFileSync(releaseB, "go", "utf8");
  const closedB = await withTimeout(childClosed(childB), 5000, "Tab B bot exit");
  assert.equal(closedB.code, 0, errB);
});

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([
    promise,
    delay(ms).then(() => { throw new Error(`${label} timed out`); }),
  ]);
}

test("board-link spawn failure falls back to the runner PID lease without failing the Bot", async t => {
  const { root, home, fake, onCleanup } = fixture(t);
  initBot("echoer", { homeOpts: home, callerCwd: home });
  const marker = join(root, "probe.json");
  writeAdapter(home, "probe", [
    "const fs = require('node:fs');",
    "fetch(process.env.BOTS_BOARD_URL + '/api/health')",
    "  .then(r => r.json())",
    "  .then(d => { fs.writeFileSync(" + JSON.stringify(marker) + ", String(d.activeSessions)); process.exit(0); })",
    "  .catch(() => { fs.writeFileSync(" + JSON.stringify(marker) + ", 'error'); process.exit(2); });",
  ].join("\n"));
  writeFileSync(join(home, ".herdr-bots", "config.local.jsonc"), JSON.stringify({
    defaults: { launch: { cli: "probe" } },
  }));
  const tabId = addHerdrTab(fake, home, "t-taba");
  const fakeEnv = fake.env(cleanEnv(process.env));
  const started = await startBoardBackground({ home, env: fakeEnv });
  assert.equal(started.running, true);
  const info = readBoardServerInfo(home)!;
  onCleanup(async () => { await stopBoard({ home, env: fakeEnv }); });
  const tabEnv = { ...fakeEnv, HC_TERMINAL_ID: tabId };
  const plan = await buildLaunchPlan("echoer", { homeOpts: home, cwd: home, bg: false, env: tabEnv });
  assert.ok(plan.board.link);

  let code = -1;
  await withProcessEnv(fakePatch(fakeEnv, { HC_TERMINAL_ID: tabId, FAKE_HC_FAIL_RUN: "1" }), async () => {
    code = executeLaunchPlan(plan, false, { isTTY: true });
  });
  assert.equal(code, 0, "Bot still launches when link terminal spawn fails");
  assert.equal(readFileSync(marker, "utf8"), "1", "fallback wrapper PID lease is active while the Bot runs");
  await waitFor(() => healthOf(info), value => value?.activeSessions === 0, 3000, "fallback lease released");
  const state = fake.readState();
  assert.equal(state.terminals.some((entry: { labels?: { kind?: string } }) => entry.labels?.kind === "board-link"), false);
});

test("board-link names avoid live collisions and resolve reports the plan read-only", async t => {
  const { home, fake } = fixture(t);
  initBot("echoer", { homeOpts: home, callerCwd: home });
  writeFileSync(join(home, ".herdr-bots", "config.local.jsonc"), JSON.stringify({
    defaults: { launch: { cli: "echo" } },
  }));
  writeAdapter(home, "echo", "process.exit(0)");
  const tabId = addHerdrTab(fake, home, "t-taba");
  fake.update(state => {
    state.terminals.push({
      address: "t-blocker", name: "bots-board-t-taba", cwd: home, state: "live", status: null, labels: { kind: "user" },
    });
  });
  const fakeEnv = fake.env(cleanEnv(process.env));
  const tabEnv = { ...fakeEnv, HC_TERMINAL_ID: tabId };
  const before = fake.readState().terminals;
  fake.clearLogs();

  assert.ok(boardLinkBaseName("T_TAB with spaces and a very long identifier 1234567890").length <= 32);
  assert.match(boardLinkBaseName("T_TAB with spaces and a very long identifier 1234567890"), /^[a-z0-9][a-z0-9._-]{0,31}$/);

  const resolved = await cliRun(["resolve", "echoer", "--home", home, "--cwd", home, "--json"], home, tabEnv);
  assert.equal(resolved.status, 0, resolved.stderr);
  const plan = JSON.parse(resolved.stdout);
  assert.equal(plan.board.boardParent, null);
  assert.deepEqual(plan.board.link, { name: "bots-board-t-taba-2", parent: tabId });
  assert.deepEqual(fake.readState().terminals, before);
  assert.equal(fake.logs().some(entry => entry.cmd === "run"), false);
  assert.equal(existsSync(join(home, ".herdr-bots", "runtime", "board")), false);
  assert.equal(existsSync(join(home, ".herdr-bots", "runtime", "bin-alt")), false);

  const text = await cliRun(["resolve", "echoer", "--home", home, "--cwd", home], home, tabEnv);
  assert.equal(text.status, 0, text.stderr);
  assert.match(text.stdout, /board-parent=-/);
  assert.match(text.stdout, /link=bots-board-t-taba-2/);
});

test("SSE lifecycle exposes activeSessions, autoShutdown, idleGraceMs, shutdownAt and staleBuild across every transition", async t => {
  const { home } = fixture(t);
  const env = cleanEnv(process.env);
  const controller = createBoardServer({
    home, host: "127.0.0.1", port: 0, hcEnabled: false, env,
    autoShutdown: true, idleGraceMs: 150, sessionSweepIntervalMs: 30,
  });
  const info = await controller.start();
  t.after(async () => { await controller.stop(); });
  const publicInfo = { url: baseUrlFor(info.host, info.port, info.publicUrl), token: info.token };
  const sse = await openSse(info);
  t.after(async () => { await sse.close(); });

  const initial = {
    activeSessions: 0, sessions: [], autoShutdown: true, idleGraceMs: 150, shutdownAt: null, staleBuild: false,
    activeWork: { deliveringAsks: 0, activeTasks: 0 },
  };
  await waitFor(() => latestLifecycle(sse.events), value => JSON.stringify(value) === JSON.stringify(initial), 3000, "initial lifecycle SSE");
  const ready = sse.events.find(entry => entry.event === "ready");
  assert.deepEqual(ready?.data.lifecycle, initial);
  const itemsEvent = sse.events.find(entry => entry.event === "items");
  assert.deepEqual(itemsEvent?.data.lifecycle, initial);

  const initialHealth = await healthOf(publicInfo);
  assert.equal(initialHealth?.activeSessions, 0);
  assert.equal(initialHealth?.autoShutdown, true);
  assert.equal(initialHealth?.idleGraceMs, 150);
  assert.equal(initialHealth?.shutdownAt, null);
  assert.deepEqual(initialHealth?.lifecycle, initial);
  const itemsPayload = await fetch(`${publicInfo.url}/api/items`, { headers: auth(info) }).then(response => response.json()) as { lifecycle: typeof initial };
  assert.deepEqual(itemsPayload.lifecycle, initial);

  const post = (path: string, body: unknown = {}) => fetch(`${publicInfo.url}${path}`, {
    method: "POST", headers: auth(info), body: JSON.stringify(body),
  });
  await post("/api/sessions/acquire", { sessionId: "a", pid: process.pid, home });
  await waitFor(() => latestLifecycle(sse.events),
    value => value?.activeSessions === 1 && value?.shutdownAt === null, 3000, "acquire lifecycle a");
  await post("/api/sessions/acquire", { sessionId: "b", pid: process.pid, home });
  await waitFor(() => latestLifecycle(sse.events), value => value?.activeSessions === 2, 3000, "acquire lifecycle b");
  await post("/api/sessions/release", { sessionId: "a" });
  await waitFor(() => latestLifecycle(sse.events),
    value => value?.activeSessions === 1 && value?.shutdownAt === null, 3000, "release lifecycle a");
  await post("/api/sessions/release", { sessionId: "b" });
  const countdown = await waitFor(() => latestLifecycle(sse.events),
    value => value?.activeSessions === 0 && typeof value?.shutdownAt === "string", 3000, "countdown lifecycle");
  assert.ok(Number.isFinite(Date.parse(countdown.shutdownAt)), "shutdownAt must be an ISO timestamp");
  const countdownHealth = await healthOf(publicInfo);
  assert.equal(countdownHealth?.shutdownAt, countdown.shutdownAt);
  assert.deepEqual(countdownHealth?.lifecycle, countdown);

  await post("/api/sessions/acquire", { sessionId: "c", pid: process.pid, home });
  await waitFor(() => latestLifecycle(sse.events),
    value => value?.activeSessions === 1 && value?.shutdownAt === null, 3000, "re-acquire cancels countdown");
  await delay(60);
  assert.equal((await healthOf(publicInfo))?.activeSessions, 1, "cancelled idle timer does not stop the board");
  await post("/api/sessions/release", { sessionId: "c" });
  await waitFor(() => latestLifecycle(sse.events),
    value => value?.activeSessions === 0 && typeof value?.shutdownAt === "string", 3000, "second countdown lifecycle");

  await post("/api/lifecycle/persist", {});
  await waitFor(() => latestLifecycle(sse.events),
    value => JSON.stringify(value) === JSON.stringify({
      activeSessions: 0, sessions: [], autoShutdown: false, idleGraceMs: 150, shutdownAt: null, staleBuild: false,
      activeWork: { deliveringAsks: 0, activeTasks: 0 },
    }),
    3000, "persist lifecycle");
  await delay(220);
  assert.ok(await healthOf(publicInfo), "persisted board stays alive past the idle grace");
  assert.deepEqual((await healthOf(publicInfo))?.lifecycle, {
    activeSessions: 0, sessions: [], autoShutdown: false, idleGraceMs: 150, shutdownAt: null, staleBuild: false,
    activeWork: { deliveringAsks: 0, activeTasks: 0 },
  });
});

test("SSE lifecycle broadcasts passive reclamation for dead PIDs", async t => {
  const { home } = fixture(t);
  const env = cleanEnv(process.env);
  const controller = createBoardServer({
    home, host: "127.0.0.1", port: 0, hcEnabled: false, env,
    autoShutdown: true, idleGraceMs: 120, sessionSweepIntervalMs: 30,
  });
  const info = await controller.start();
  t.after(async () => { await controller.stop(); });
  const child = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
  t.after(() => { if (isPidAlive(child.pid ?? 0)) safeKillPid(child.pid!); });
  const publicInfo = { url: baseUrlFor(info.host, info.port, info.publicUrl), token: info.token };
  const sse = await openSse(info);
  t.after(async () => { await sse.close(); });
  await fetch(`${publicInfo.url}/api/sessions/acquire`, {
    method: "POST", headers: auth(info),
    body: JSON.stringify({ sessionId: "pid-one", pid: child.pid, home }),
  });
  await waitFor(() => latestLifecycle(sse.events), value => value?.activeSessions === 1, 3000, "pid lease acquired");
  child.kill("SIGKILL");
  const reclaimed = await waitFor(() => latestLifecycle(sse.events),
    value => value?.activeSessions === 0 && typeof value?.shutdownAt === "string", 3000, "passive reclaim lifecycle");
  assert.equal(reclaimed.autoShutdown, true);
  assert.deepEqual(reclaimed.sessions, [], "passive reclamation clears the sanitized session list");
  await waitFor(() => healthOf(publicInfo), value => value === null, 3000, "auto shutdown after reclaim");
});
