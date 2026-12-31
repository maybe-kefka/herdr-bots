import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { isPidAlive } from "@herdr-bots/collab/io";
import { baseUrlFor, readBoardServerInfo } from "@herdr-bots/board/client/discovery";
import { foregroundLaunchArgs } from "./support/board-server.ts";
import { createBoardServer } from "@herdr-bots/board/server";
import { startBoardBackground, stopBoard } from "@herdr-bots/board/lifecycle";
import { buildLaunchPlan, executeLaunchPlan, initBot, setupHome } from "@herdr-bots/board/runner";
import { installFakeHc } from "./support/fake-hc.mjs";

function safeKillPid(pid: number): void {
  if (!Number.isInteger(pid) || pid <= 0 || pid === process.pid) return;
  try { process.kill(pid, "SIGKILL"); } catch { /* already exited */ }
}

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "hb-session-leases-"));
  const home = join(root, "home");
  setupHome({ homeDir: home });
  const fake = installFakeHc(root);
  const cleanups: Array<() => Promise<void> | void> = [];
  const onCleanup = (fn: () => Promise<void> | void) => { cleanups.push(fn); };
  t.after(async () => {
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
        if (!entry.endsWith(".pid") && !entry.endsWith(".release")) continue;
        if (entry.endsWith(".pid")) {
          const raw = readFileSync(join(root, entry), "utf8").trim();
          if (/^\d+$/.test(raw)) safeKillPid(Number(raw));
        } else {
          try { writeFileSync(join(root, entry), "go", "utf8"); } catch { /* ignore */ }
        }
      }
    });
    await step(() => rmSync(root, { recursive: true, force: true }));
    if (errors.length === 1) throw errors[0];
    if (errors.length) throw new AggregateError(errors, "session lease teardown failed");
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

async function waitFor<T>(fn: () => Promise<T> | T, predicate: (value: T) => boolean, timeoutMs = 15000, label = "condition"): Promise<T> {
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
      ok: boolean; pid: number; home: string; port: number; activeSessions: number; staleBuild: boolean;
      lifecycle: {
        activeSessions: number; staleBuild: boolean;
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

function childClosed(child: ReturnType<typeof spawn>): Promise<{ code: number | null; signal: NodeJS.Signals | null }> {
  if (child.exitCode !== null || child.signalCode !== null) {
    return Promise.resolve({ code: child.exitCode, signal: child.signalCode });
  }
  return new Promise(resolvePromise => {
    child.once("close", (code, signal) => resolvePromise({ code, signal }));
  });
}

function latestLifecycle(events: Array<{ event: string; data: Record<string, unknown> }>) {
  for (let index = events.length - 1; index >= 0; index--) {
    if (events[index].event !== "lifecycle") continue;
    const data = events[index].data;
    if (!data || typeof data !== "object") return null;
    // SSE frames carry a semantic reason alongside the lifecycle snapshot.
    const { reason: _reason, ...snapshot } = data;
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
  const events: Array<{ event: string; data: Record<string, unknown> }> = [];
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

test("two herdr-app Tabs share a Board and hold independent foreground leases", async t => {
  const { root, home, fake, onCleanup } = fixture(t);
  initBot("echoer", { homeOpts: home, callerCwd: home });
  writeFileSync(join(home, ".herdr-bots", "config.local.jsonc"), JSON.stringify({
    defaults: { launch: { cli: "waitcli" } },
  }));
  writeWaitAdapter(home);
  const tabA = addHerdrTab(fake, home, "t-taba");
  const tabB = addHerdrTab(fake, home, "t-tabb");
  const env = fake.env(cleanEnv(process.env));
  const started = await startBoardBackground({ home, env });
  assert.equal(started.running, true);
  const info = readBoardServerInfo(home)!;
  await waitFor(() => healthOf(info), value => value?.activeSessions === 0, 15000, "initial lifecycle");
  onCleanup(async () => { await stopBoard({ home, env }); });

  const markerA = join(root, "tabA.pid");
  const releaseA = join(root, "tabA.release");
  const markerB = join(root, "tabB.pid");
  const releaseB = join(root, "tabB.release");
  const runTab = (tabId: string, marker: string, release: string) => spawn(process.execPath, foregroundLaunchArgs("echoer"), {
    cwd: home,
    env: { ...env, HC_TERMINAL_ID: tabId, WAIT_MARKER: marker, WAIT_RELEASE: release },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const childA = runTab(tabA, markerA, releaseA);
  let errA = "";
  childA.stderr.on("data", chunk => { errA += chunk; });
  onCleanup(() => { if (childA.exitCode === null) safeKillPid(childA.pid ?? 0); });
  await waitFor(() => existsSync(markerA), Boolean, 15000, "Tab A bot start");
  await waitFor(() => healthOf(info), value => value?.activeSessions === 1, 15000, "Tab A foreground lease");

  const childB = runTab(tabB, markerB, releaseB);
  let errB = "";
  childB.stderr.on("data", chunk => { errB += chunk; });
  onCleanup(() => { if (childB.exitCode === null) safeKillPid(childB.pid ?? 0); });
  await waitFor(() => existsSync(markerB), Boolean, 15000, "Tab B bot start");
  await waitFor(() => healthOf(info), value => value?.activeSessions === 2, 15000, "Tab B foreground lease");
  const both = await healthOf(info);
  assert.equal(both?.lifecycle.activeSessions, 2);
  assert.equal(both?.lifecycle.staleBuild, false);
  assert.equal(both?.lifecycle.sessions?.length, 2);
  for (const session of both?.lifecycle.sessions ?? []) {
    assert.deepEqual(Object.keys(session).sort(), ["acquiredAt", "bot", "hcTerminal", "home", "sessionId"]);
    assert.equal(session.hcTerminal, null);
    assert.equal(session.bot, "echoer");
    assert.equal(session.home, home);
  }
  const runs = fake.logs().filter(entry => entry.cmd === "run");
  assert.equal(runs.length, 1);
  assert.ok(runs[0].args.includes("kind=board"));
  assert.ok(runs[0].args.includes("--no-parent"));
  assert.ok(!runs[0].args.includes("--parent"));

  writeFileSync(releaseA, "go", "utf8");
  const closedA = await withTimeout(childClosed(childA), 15000, "Tab A bot exit");
  assert.equal(closedA.code, 0, errA);
  await waitFor(() => healthOf(info), value => value?.activeSessions === 1, 15000, "Tab A lease release");

  writeFileSync(releaseB, "go", "utf8");
  const closedB = await withTimeout(childClosed(childB), 15000, "Tab B bot exit");
  assert.equal(closedB.code, 0, errB);
  await waitFor(() => healthOf(info), value => value?.activeSessions === 0, 15000, "Tab B lease release");
  assert.equal(readBoardServerInfo(home)?.pid, info.pid);
  await stopBoard({ home, env });
  await waitFor(() => isPidAlive(info.pid), value => value === false, 15000, "Board process exit");
});

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([
    promise,
    delay(ms).then(() => { throw new Error(`${label} timed out`); }),
  ]);
}

test("foreground Tabs acquire a direct lease even when hc run is unavailable", async t => {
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
  assert.equal(Object.hasOwn(plan.board, "link"), false);
  assert.equal(Object.hasOwn(plan.board, "boardParent"), false);
  fake.clearLogs();

  let code = -1;
  await withProcessEnv(fakePatch(fakeEnv, { HC_TERMINAL_ID: tabId, FAKE_HC_FAIL_RUN: "1" }), async () => {
    code = executeLaunchPlan(plan, false, { isTTY: true });
  });
  assert.equal(code, 0);
  assert.equal(readFileSync(marker, "utf8"), "1");
  assert.ok(fake.logs().every(entry => entry.cmd !== "run"));
  await waitFor(() => healthOf(info), value => value?.activeSessions === 0, 15000, "direct lease released");
});

test("foreground preview preserves a Tab even when another terminal has a similar name", async t => {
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

  const plan = await buildLaunchPlan("echoer", { homeOpts: home, cwd: home, env: tabEnv });
  assert.equal(Object.hasOwn(plan.board, "boardParent"), false);
  assert.equal(Object.hasOwn(plan.board, "link"), false);
  assert.deepEqual(fake.readState().terminals, before);
  assert.equal(fake.logs().some(entry => entry.cmd === "run"), false);
  assert.equal(existsSync(join(home, ".herdr-bots", "runtime", "board")), false);
  assert.equal(existsSync(join(home, ".herdr-bots", "runtime", "bin-alt")), false);
});

test("SSE lifecycle exposes sessions, active work and staleBuild across acquire and release", async t => {
  const { home, onCleanup } = fixture(t);
  const env = cleanEnv(process.env);
  const controller = createBoardServer({
    home, host: "127.0.0.1", port: 0, hcEnabled: false, env,
    sessionSweepIntervalMs: 30,
  });
  const info = await controller.start();
  onCleanup(async () => { await controller.stop(); });
  const publicInfo = { url: baseUrlFor(info.host, info.port, info.publicUrl), token: info.token };
  const sse = await openSse(info);
  onCleanup(async () => { await sse.close(); });

  const initial = {
    activeSessions: 0, sessions: [], staleBuild: false,
    activeWork: { deliveringAsks: 0, activeTasks: 0 },
  };
  await waitFor(() => latestLifecycle(sse.events), value => JSON.stringify(value) === JSON.stringify(initial), 15000, "initial lifecycle SSE");
  const ready = sse.events.find(entry => entry.event === "ready");
  assert.deepEqual(ready?.data.lifecycle, initial);
  const itemsEvent = sse.events.find(entry => entry.event === "items");
  assert.deepEqual(itemsEvent?.data.lifecycle, initial);

  const initialHealth = await healthOf(publicInfo);
  assert.equal(initialHealth?.activeSessions, 0);
  assert.deepEqual(initialHealth?.lifecycle, initial);
  assert.deepEqual(initialHealth?.lifecycle, initial);
  const itemsPayload = await fetch(`${publicInfo.url}/api/items`, { headers: auth(info) }).then(response => response.json()) as { lifecycle: typeof initial };
  assert.deepEqual(itemsPayload.lifecycle, initial);

  const post = (path: string, body: unknown = {}) => fetch(`${publicInfo.url}${path}`, {
    method: "POST", headers: auth(info), body: JSON.stringify(body),
  });
  await post("/api/sessions/acquire", { sessionId: "a", pid: process.pid, home });
  await waitFor(() => latestLifecycle(sse.events),
    value => value?.activeSessions === 1, 15000, "acquire lifecycle a");
  await post("/api/sessions/acquire", { sessionId: "b", pid: process.pid, home });
  await waitFor(() => latestLifecycle(sse.events), value => value?.activeSessions === 2, 15000, "acquire lifecycle b");
  await post("/api/sessions/release", { sessionId: "a" });
  await waitFor(() => latestLifecycle(sse.events),
    value => value?.activeSessions === 1, 15000, "release lifecycle a");
  await post("/api/sessions/release", { sessionId: "b" });
  const released = await waitFor(() => latestLifecycle(sse.events), value => value?.activeSessions === 0, 15000, "release lifecycle b");
  assert.deepEqual(released, initial);
  assert.deepEqual((await healthOf(publicInfo))?.lifecycle, released);
  await post("/api/sessions/acquire", { sessionId: "c", pid: process.pid, home });
  await waitFor(() => latestLifecycle(sse.events),
    value => value?.activeSessions === 1, 15000, "re-acquire after last release");
  await post("/api/sessions/release", { sessionId: "c" });
  await waitFor(() => latestLifecycle(sse.events),
    value => value?.activeSessions === 0, 15000, "release lifecycle c");
  assert.deepEqual((await healthOf(publicInfo))?.lifecycle, initial);
});

test("SSE lifecycle broadcasts passive reclamation for dead PIDs", async t => {
  const { home, onCleanup } = fixture(t);
  const env = cleanEnv(process.env);
  const controller = createBoardServer({
    home, host: "127.0.0.1", port: 0, hcEnabled: false, env,
    sessionSweepIntervalMs: 30,
  });
  const info = await controller.start();
  onCleanup(async () => { await controller.stop(); });
  const child = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
  onCleanup(() => { if (isPidAlive(child.pid ?? 0)) safeKillPid(child.pid!); });
  const publicInfo = { url: baseUrlFor(info.host, info.port, info.publicUrl), token: info.token };
  const sse = await openSse(info);
  onCleanup(async () => { await sse.close(); });
  await fetch(`${publicInfo.url}/api/sessions/acquire`, {
    method: "POST", headers: auth(info),
    body: JSON.stringify({ sessionId: "pid-one", pid: child.pid, home }),
  });
  await waitFor(() => latestLifecycle(sse.events), value => value?.activeSessions === 1, 15000, "pid lease acquired");
  child.kill("SIGKILL");
  const reclaimed = await waitFor(() => latestLifecycle(sse.events),
    value => value?.activeSessions === 0, 15000, "passive reclaim lifecycle");
  assert.deepEqual(reclaimed.sessions, [], "passive reclamation clears the sanitized session list");
  assert.deepEqual((await healthOf(publicInfo))?.lifecycle, reclaimed);
});
