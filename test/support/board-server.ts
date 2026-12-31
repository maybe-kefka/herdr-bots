import assert from "node:assert/strict";

import { spawnSync } from "node:child_process";
import { existsSync, globSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TestContext } from "node:test";
import { validateTaskRecord } from "@herdr-bots/protocol/task-validation";
import { isRecord } from "@herdr-bots/protocol/types";
import { createBoardServer } from "@herdr-bots/board/server";
import { setupHome } from "@herdr-bots/board/runner";

import type { installFakeHc } from "./fake-hc.mjs";

export function foregroundLaunchArgs(bot: string) {
  const runner = import.meta.resolve("@herdr-bots/board/runner");
  const script = `
    import { buildLaunchPlan, executeLaunchPlan } from ${JSON.stringify(runner)};
    const plan = await buildLaunchPlan(process.argv[1], { homeOpts: process.cwd(), cwd: process.cwd() });
    process.exitCode = executeLaunchPlan(plan);
  `;
  return ["--input-type=module", "-e", script, bot];
}

type Cleanup = () => void | Promise<void>;
type DirectoryCleanup = { directory: string; release: Cleanup };
const teardowns = new WeakMap<TestContext, { resources: Cleanup[]; directories: DirectoryCleanup[] }>();

function teardown(t: TestContext) {
  const existing = teardowns.get(t);
  if (existing) return existing;
  const resources: Cleanup[] = [];
  const directories: DirectoryCleanup[] = [];
  const cleanup = { resources, directories };
  teardowns.set(t, cleanup);
  // A failing after hook skips later hooks. Drain all resources across fixtures before any root.
  t.after(async () => {
    const errors: unknown[] = [];
    for (const release of resources.reverse()) {
      try { await release(); } catch (error) { errors.push(error); }
    }
    // Fire-and-forget request handlers may resume after stop resolves; let them
    // settle, then remove roots again if a late retry recreated one.
    await new Promise(resolvePromise => setTimeout(resolvePromise, 0));
    const reversed = directories.reverse();
    const failed = new Set<string>();
    for (let pass = 0; pass < 3; pass += 1) {
      const present = reversed.filter(entry => !failed.has(entry.directory) && existsSync(entry.directory));
      if (!present.length && pass > 0) break;
      for (const entry of present) {
        try {
          await entry.release();
        } catch (error) {
          failed.add(entry.directory);
          errors.push(error);
        }
      }
      if (pass === 2) break;
      await new Promise(resolvePromise => setTimeout(resolvePromise, 40));
    }
    if (errors.length === 1) throw errors[0];
    if (errors.length) throw new AggregateError(errors, "Board fixture teardown failed");
  });
  return cleanup;
}

// Generous upper bounds for event-driven waits: parallel workers and live hc
// daemons can stall for several seconds under load, and these only guard hangs.
const FIXTURE_WAIT_MS = 15_000;

export function onBoardCleanup(t: TestContext, release: Cleanup) {
  teardown(t).resources.push(release);
}

// Dedicated delivery holders are detached by design; stop the ones launched for
// this fixture before its SQLite directory disappears and they recreate it.
function stopDeliveryHolders(directory: string) {
  if (!existsSync(directory)) return;
  let states: string[] = [];
  try {
    states = globSync("**/.herdr-bots/runtime/deliveries/*/state.json", { cwd: directory }).map(String);
  } catch {
    return;
  }
  for (const relativeState of states) {
    const stateFile = join(directory, relativeState);
    let pid = 0;
    try {
      const state: unknown = JSON.parse(readFileSync(stateFile, "utf8"));
      if (isRecord(state) && typeof state.pid === "number") pid = state.pid;
    } catch { /* concurrent cleanup */ }
    if (!Number.isInteger(pid) || pid <= 1 || pid === process.pid || !processAlive(pid)) continue;
    const procFile = `/proc/${pid}/cmdline`;
    if (existsSync(procFile)) {
      let cmdline = "";
      try { cmdline = readFileSync(procFile, "utf8"); } catch { continue; }
      if (!cmdline.includes("--internal-terminal-deliver") || !cmdline.includes(directory)) continue;
    }
    try { process.kill(pid, "SIGKILL"); } catch { /* already exited */ }
    const deadline = Date.now() + 5_000;
    while (processAlive(pid) && Date.now() < deadline) {
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
    }
  }
}

/** Registers directory deletion after every resource registered via onBoardCleanup. */
function onBoardDirectory(t: TestContext, directory: string) {
  teardown(t).directories.push({
    directory,
    release: () => {
      stopDeliveryHolders(directory);
      rmSync(directory, { recursive: true, force: true });
    },
  });
}

/** Creates a temporary root whose removal always runs after registered resources. */
export function temporaryRoot(t: TestContext, prefix: string) {
  const root = mkdtempSync(join(tmpdir(), prefix));
  onBoardDirectory(t, root);
  return root;
}

export function fixture(t: TestContext) {
  const root = temporaryRoot(t, "hb-board-server-");
  const home = join(root, "home");
  setupHome({ homeDir: home });
  return { root, home };
}

export function cleanEnv(base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base };
  const isolatedBoardPort = base.BOTS_BOARD_PORT;
  for (const key of Object.keys(env)) {
    if (/^BOTS_/i.test(key) || key === "HERDR_BOTS_HOME" || /^HC_/i.test(key)) delete env[key];
  }
  if (isolatedBoardPort) env.BOTS_BOARD_PORT = isolatedBoardPort;
  return env;
}

export async function request(info: { url: string; token: string }, path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  if (!headers.has("Authorization")) headers.set("Authorization", `Bearer ${info.token}`);
  if (init.body !== undefined && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  return fetch(`${info.url}${path}`, { ...init, headers });
}

export function record(value: unknown) {
  assert.ok(isRecord(value), "expected a JSON object");
  return value;
}

export function records(value: unknown) {
  assert.ok(Array.isArray(value), "expected an array of objects");
  return value.map(record);
}

export function readAskItem(value: unknown) {
  const { id, home, taskId, status, replyTo, bot, delivery } = record(value);
  assert.ok(typeof id === "string" && typeof home === "string" && typeof status === "string");
  const { status: deliveryStatus, attempts } = record(delivery);
  assert.ok(typeof deliveryStatus === "string" && typeof attempts === "number");
  return { id, home, taskId, status, replyTo, bot, delivery: { status: deliveryStatus, attempts } };
}

export async function callJson(
  info: { url: string; token: string }, path: string, init: { method?: string; body?: unknown } = {},
) {
  const response = await request(info, path, { method: init.method, body: JSON.stringify(init.body) });
  const text = await response.text();
  // File downloads and error responses may be consumed as plain text.
  let json: Record<string, unknown> | undefined;
  let task: ReturnType<typeof validateTaskRecord> | undefined;
  return {
    status: response.status, text,
    get json() { return json ??= record(JSON.parse(text)); },
    get task() { return task ??= validateTaskRecord(this.json); },
    get tasks() { return records(this.json.tasks).map(validateTaskRecord); },
    get items() { return records(this.json.items).map(readAskItem); },
    get item() { return readAskItem(this.json.item); },
  };
}

export async function waitFor<T>(fn: () => Promise<T>, predicate: (value: T) => boolean, timeoutMs = FIXTURE_WAIT_MS): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let last = await fn();
  while (!predicate(last) && Date.now() < deadline) {
    await new Promise(resolvePromise => setTimeout(resolvePromise, 80));
    last = await fn();
  }
  if (!predicate(last)) throw new Error("timed out waiting for board server condition");
  return last;
}

export function attachTestEnv(fake: ReturnType<typeof installFakeHc>, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const base = cleanEnv();
  for (const key of Object.keys(base)) {
    if (key.startsWith("FAKE_HC_ATTACH_") || key.startsWith("FAKE_HC_CONNECT_")) delete base[key];
  }
  return fake.env({ ...base, ...extra });
}

export function createController(t: TestContext, options: Parameters<typeof createBoardServer>[0]) {
  const controller = createBoardServer({ host: "127.0.0.1", port: 0, ...options });
  onBoardCleanup(t, () => controller.stop());
  return controller;
}

export async function startController(t: TestContext, options: Parameters<typeof createBoardServer>[0]) {
  const controller = createController(t, options);
  const info = await controller.start();
  return { controller, info };
}

interface SseFrame {
  event: string;
  data: string;
  json: unknown;
}

function parseSseFrames(text: string): SseFrame[] {
  const frames: SseFrame[] = [];
  for (const block of text.split(/\n\n/)) {
    let event = "message";
    const data: string[] = [];
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
    }
    if (!data.length) continue;
    const raw = data.join("\n");
    let json: unknown = null;
    try { json = JSON.parse(raw); } catch { /* non-json payload */ }
    frames.push({ event, data: raw, json });
  }
  return frames;
}

export async function fullStream(info: { url: string; token: string }, path: string) {
  const response = await request(info, path);
  const text = await response.text();
  return { response, events: parseSseFrames(text), text };
}

export async function openSse(info: { url: string; token: string }, path: string, t?: TestContext) {
  const abort = new AbortController();
  const response = await fetch(`${info.url}${path}`, {
    headers: { Authorization: `Bearer ${info.token}` },
    signal: abort.signal,
  });
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  const events: SseFrame[] = [];
  let buffer = "";
  let pings = 0;
  let ended = false;
  let cursor = 0;
  const consume = () => {
    let index: number;
    while ((index = buffer.indexOf("\n\n")) >= 0) {
      const block = buffer.slice(0, index);
      buffer = buffer.slice(index + 2);
      let event = "message";
      const data: string[] = [];
      for (const line of block.split("\n")) {
        if (line.startsWith(":")) { pings += 1; continue; }
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
      }
      if (!data.length) continue;
      const raw = data.join("\n");
      let json: unknown = null;
      try { json = JSON.parse(raw); } catch { /* non-json payload */ }
      events.push({ event, data: raw, json });
    }
  };
  void (async () => {
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) { ended = true; return; }
        buffer += decoder.decode(value, { stream: true });
        consume();
      }
    } catch { /* aborted or closed */ }
  })();
  const sleep = (ms: number) => new Promise(resolvePromise => setTimeout(resolvePromise, ms));
  const stream = {
    response,
    events,
    get pings() { return pings; },
    get ended() { return ended; },
    async nextEvent(name: string, predicate: (frame: SseFrame) => boolean = () => true, timeoutMs = FIXTURE_WAIT_MS) {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        while (cursor < events.length) {
          const frame = events[cursor++];
          if (frame.event === name && predicate(frame)) return frame;
        }
        await sleep(15);
      }
      throw new Error(`timed out waiting for SSE ${name}; events=${JSON.stringify(events)} pings=${pings} ended=${ended}`);
    },
    async waitForPing(timeoutMs = 5_000) {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        if (pings > 0) return;
        await sleep(15);
      }
      throw new Error(`timed out waiting for SSE heartbeat; pings=${pings}`);
    },
    async waitEnded(timeoutMs = FIXTURE_WAIT_MS) {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        if (ended) return;
        await sleep(15);
      }
      throw new Error("timed out waiting for SSE stream to end");
    },
    close() { abort.abort(); },
  };
  if (t) onBoardCleanup(t, () => stream.close());
  return stream;
}

async function stopObserver(pid: number) {
  try {
    process.kill(pid, "SIGKILL");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ESRCH") return;
    throw error;
  }
  await waitForProcessExit(pid);
}

export async function waitForPid(t: TestContext, pidFile: string, timeoutMs = FIXTURE_WAIT_MS): Promise<number> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (existsSync(pidFile)) {
      const raw = readFileSync(pidFile, "utf8").trim();
      if (/^[1-9]\d*$/.test(raw)) {
        const pid = Number(raw);
        onBoardCleanup(t, () => stopObserver(pid));
        return pid;
      }
    }
    await new Promise(resolvePromise => setTimeout(resolvePromise, 20));
  }
  throw new Error(`timed out waiting for pid file ${pidFile}`);
}

export function fakeConnectProcessCount(binDir: string): number {
  if (process.platform === "win32") return 0;
  const result = spawnSync("ps", ["-ww", "-eo", "pid=,args="], { encoding: "utf8" });
  if (result.status !== 0) return 0;
  return result.stdout.split("\n").filter(line =>
    line.includes(binDir) && /\bconnect\b/.test(line),
  ).length;
}

export function processAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export async function waitForProcessExit(pid: number, timeoutMs = FIXTURE_WAIT_MS): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!processAlive(pid)) return;
    await new Promise(resolvePromise => setTimeout(resolvePromise, 20));
  }
  throw new Error(`process ${pid} is still alive after ${timeoutMs}ms`);
}
