import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:http";
import test, { type TestContext } from "node:test";
import {
  BOARD_PREVIEW_LIMIT, createBoardItem, parseFieldSpec, readBoardServerInfo,
} from "../dist/board/store/index.js";
import { createBoardServer, type BoardServerController } from "../dist/board/server/index.js";
import { stopBoard } from "../dist/board/lifecycle/index.js";
import { setupHome } from "../dist/runner/index.js";
import { installFakeHc } from "./support/fake-hc.mjs";

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "hb-board-server-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, "home");
  setupHome({ homeDir: home });
  return { root, home };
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

async function request(info: { url: string; token: string }, path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  if (!headers.has("Authorization")) headers.set("Authorization", `Bearer ${info.token}`);
  if (init.body !== undefined && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  return fetch(`${info.url}${path}`, { ...init, headers });
}

async function waitFor<T>(fn: () => Promise<T>, predicate: (value: T) => boolean, timeoutMs = 4000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let last = await fn();
  while (!predicate(last) && Date.now() < deadline) {
    await new Promise(resolvePromise => setTimeout(resolvePromise, 80));
    last = await fn();
  }
  if (!predicate(last)) throw new Error("timed out waiting for board server condition");
  return last;
}

function attachTestEnv(fake: ReturnType<typeof installFakeHc>, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const base = cleanEnv();
  for (const key of Object.keys(base)) {
    if (key.startsWith("FAKE_HC_ATTACH_") || key.startsWith("FAKE_HC_CONNECT_")) delete base[key];
  }
  return fake.env({ ...base, ...extra });
}

async function startController(t: TestContext, options: Parameters<typeof createBoardServer>[0]) {
  const controller = createBoardServer({ host: "127.0.0.1", port: 0, ...options });
  const info = await controller.start();
  t.after(async () => { await controller.stop(); });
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

async function fullStream(info: { url: string; token: string }, path: string) {
  const response = await request(info, path);
  const text = await response.text();
  return { response, events: parseSseFrames(text), text };
}

async function openSse(info: { url: string; token: string }, path: string) {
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
  return {
    response,
    events,
    get pings() { return pings; },
    get ended() { return ended; },
    async nextEvent(name: string, predicate: (frame: SseFrame) => boolean = () => true, timeoutMs = 4000) {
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
    async waitForPing(timeoutMs = 2000) {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        if (pings > 0) return;
        await sleep(15);
      }
      throw new Error(`timed out waiting for SSE heartbeat; pings=${pings}`);
    },
    async waitEnded(timeoutMs = 3000) {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        if (ended) return;
        await sleep(15);
      }
      throw new Error("timed out waiting for SSE stream to end");
    },
    close() { try { abort.abort(); } catch { /* already closed */ } },
  };
}

async function waitForPid(pidFile: string, timeoutMs = 3000): Promise<number> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (existsSync(pidFile)) {
      const raw = readFileSync(pidFile, "utf8").trim();
      if (/^\d+$/.test(raw)) return Number(raw);
    }
    await new Promise(resolvePromise => setTimeout(resolvePromise, 20));
  }
  throw new Error(`timed out waiting for pid file ${pidFile}`);
}

const hasRealHc = (() => {
  try {
    return spawnSync(process.platform === "win32" ? "where" : "which", ["hc"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).status === 0;
  } catch {
    return false;
  }
})();

function boardChildHcCount(): number {
  if (process.platform === "win32") return 0;
  const result = spawnSync("ps", ["-ww", "-eo", "pid=,ppid=,args="], { encoding: "utf8" });
  if (result.status !== 0) return 0;
  return result.stdout.split("\n").filter(line =>
    line.trim().split(/\s+/)[1] === String(process.pid) && /\bhc\b/.test(line) && /\b(connect|attach)\b/.test(line),
  ).length;
}

function fakeConnectProcessCount(binDir: string): number {
  if (process.platform === "win32") return 0;
  const result = spawnSync("ps", ["-ww", "-eo", "pid=,args="], { encoding: "utf8" });
  if (result.status !== 0) return 0;
  return result.stdout.split("\n").filter(line =>
    line.includes(binDir) && /\bconnect\b/.test(line),
  ).length;
}

function processAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function waitForProcessExit(pid: number, timeoutMs = 3000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!processAlive(pid)) return;
    await new Promise(resolvePromise => setTimeout(resolvePromise, 20));
  }
  throw new Error(`process ${pid} is still alive after ${timeoutMs}ms`);
}

test("health is minimal, browser auth exchanges token for an HttpOnly cookie, and api routes require auth", async t => {
  const { home } = fixture(t);
  const { info } = await startController(t, { home, hcEnabled: false, env: cleanEnv() });
  const health = await fetch(`${info.url}/api/health`).then(response => response.json());
  assert.deepEqual(Object.keys(health).sort(), ["activeSessions", "activeWork", "autoShutdown", "home", "idleGraceMs", "lifecycle", "ok", "pid", "port", "sessions", "shutdownAt", "staleBuild"]);
  assert.equal(health.ok, true);
  assert.equal(health.idleGraceMs, 30000);
  assert.equal(health.shutdownAt, null);
  assert.equal(health.staleBuild, false);
  assert.deepEqual(health.sessions, []);
  assert.deepEqual(health.lifecycle, {
    activeSessions: 0, sessions: [], autoShutdown: false, idleGraceMs: 30000, shutdownAt: null, staleBuild: false,
    activeWork: { deliveringAsks: 0, activeTasks: 0 },
  });
  assert.equal(health.home, home);
  assert.equal(health.port, info.port);
  assert.equal(health.autoShutdown, false);
  assert.equal(health.activeSessions, 0);

  const unauthorized = await fetch(`${info.url}/api/items`);
  assert.equal(unauthorized.status, 401);
  const rootUnauthorized = await fetch(`${info.url}/`);
  assert.equal(rootUnauthorized.status, 401);
  const badToken = await fetch(`${info.url}/?token=wrong`, { redirect: "manual" });
  assert.equal(badToken.status, 401);

  const exchange = await fetch(`${info.url}/?token=${encodeURIComponent(info.token)}`, { redirect: "manual" });
  assert.equal(exchange.status, 302);
  assert.equal(exchange.headers.get("location"), "/");
  const cookie = exchange.headers.get("set-cookie") ?? "";
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /SameSite=Strict/i);
  assert.ok(cookie.includes(`bots_board_token=${encodeURIComponent(info.token)}`));

  const root = await fetch(`${info.url}/`, { headers: { Cookie: cookie.split(";")[0] } });
  assert.equal(root.status, 200);
  assert.match(await root.text(), /herdr-bots board/);
  const app = await fetch(`${info.url}/app.js`);
  assert.equal(app.status, 200);
  assert.match(await app.text(), /EventSource/);
  const styles = await fetch(`${info.url}/styles.css`);
  assert.equal(styles.status, 200);
  assert.match(styles.headers.get("content-type") ?? "", /text\/css/);

  const viaCookie = await fetch(`${info.url}/api/items`, { headers: { Cookie: cookie.split(";")[0] } });
  assert.equal(viaCookie.status, 200);
  const viaBearer = await request(info, "/api/items");
  assert.equal(viaBearer.status, 200);
});

test("mutating API routes enforce Origin and Sec-Fetch-Site while CLI Bearer requests work", async t => {
  const { root, home } = fixture(t);
  const second = join(root, "second");
  mkdirSync(second);
  const { info } = await startController(t, { home, hcEnabled: false, env: cleanEnv() });
  const body = JSON.stringify({ home: second });

  const evil = await request(info, "/api/workspaces/register", {
    method: "POST", body, headers: { Origin: "https://evil.example" },
  });
  assert.equal(evil.status, 403);
  const crossSite = await request(info, "/api/workspaces/register", {
    method: "POST", body, headers: { "Sec-Fetch-Site": "cross-site" },
  });
  assert.equal(crossSite.status, 403);
  const sameOrigin = await request(info, "/api/workspaces/register", {
    method: "POST", body, headers: { Origin: info.url, "Sec-Fetch-Site": "same-origin" },
  });
  assert.equal(sameOrigin.status, 200);
  const cli = await request(info, "/api/workspaces/register", { method: "POST", body });
  assert.equal(cli.status, 200);
  const workspaces = await request(info, "/api/workspaces").then(response => response.json());
  assert.ok(workspaces.workspaces.includes(second));
});

test("multi-workspace cards persist per workspace and file previews enforce the whitelist and size limit", async t => {
  const { root, home } = fixture(t);
  const second = join(root, "second");
  mkdirSync(second);
  const allowedFile = join(root, "allowed.md");
  writeFileSync(allowedFile, "allowed content");
  const outsideFile = join(root, "outside.md");
  writeFileSync(outsideFile, "secret");
  const hugeFile = join(root, "huge.txt");
  writeFileSync(hugeFile, "x".repeat(BOARD_PREVIEW_LIMIT + 10));
  const symlinkFile = join(root, "link.md");
  symlinkSync(allowedFile, symlinkFile);

  const { info, controller } = await startController(t, { home, hcEnabled: false, env: cleanEnv() });
  assert.equal((await request(info, "/api/workspaces/register", { method: "POST", body: JSON.stringify({ home: second }) })).status, 200);
  const itemA = createBoardItem({
    home, title: "Home item", files: [allowedFile, hugeFile], env: cleanEnv(),
    fields: [parseFieldSpec("note:text:Note:required"), parseFieldSpec("pick:select:Pick:a,b:required"), parseFieldSpec("ok:boolean:OK:required")],
  });
  const itemB = createBoardItem({ home: second, title: "Second item", files: [symlinkFile], env: cleanEnv() });
  assert.equal(JSON.parse(readFileSync(join(second, ".herdr-bots", "runtime", "board", "items", `${itemB.id}.json`), "utf8")).title, "Second item");

  const items = await request(info, "/api/items").then(response => response.json());
  assert.deepEqual(items.workspaces.sort(), [home, second].sort());
  assert.deepEqual(items.items.map((item: { id: string }) => item.id).sort(), [itemA.id, itemB.id].sort());

  const preview = await request(info, `/api/items/file?home=${encodeURIComponent(home)}&id=${itemA.id}&path=${encodeURIComponent(allowedFile)}`);
  assert.equal(preview.status, 200);
  assert.equal((await preview.json()).content, "allowed content");
  const notListed = await request(info, `/api/items/file?home=${encodeURIComponent(home)}&id=${itemA.id}&path=${encodeURIComponent(outsideFile)}`);
  assert.equal(notListed.status, 403);
  const traversal = await request(info, `/api/items/file?home=${encodeURIComponent(home)}&id=${itemA.id}&path=${encodeURIComponent(join(root, "..", "outside.md"))}`);
  assert.equal(traversal.status, 403);
  const huge = await request(info, `/api/items/file?home=${encodeURIComponent(home)}&id=${itemA.id}&path=${encodeURIComponent(hugeFile)}`);
  assert.equal(huge.status, 413);
  const symlinkPath = await request(info, `/api/items/file?home=${encodeURIComponent(second)}&id=${itemB.id}&path=${encodeURIComponent(symlinkFile)}`);
  assert.equal(symlinkPath.status, 403);
  const canonical = await request(info, `/api/items/file?home=${encodeURIComponent(second)}&id=${itemB.id}&path=${encodeURIComponent(itemB.files[0])}`);
  assert.equal(canonical.status, 200);

  if (process.platform !== "win32") {
    rmSync(allowedFile);
    symlinkSync(outsideFile, allowedFile);
    const swapped = await request(info, `/api/items/file?home=${encodeURIComponent(home)}&id=${itemA.id}&path=${encodeURIComponent(allowedFile)}`);
    assert.equal(swapped.status, 403);
  }
  assert.equal(controller.clientCount(), 0);
});

test("item submit validates answers, saves atomically and SSE pushes item updates", async t => {
  const { home } = fixture(t);
  const { info } = await startController(t, { home, hcEnabled: false, env: cleanEnv() });
  const item = createBoardItem({
    home, title: "Submit me", scope: "s", replyTo: "t1", env: cleanEnv(),
    fields: [parseFieldSpec("note:text:Note:required"), parseFieldSpec("pick:select:Pick:a,b:required"), parseFieldSpec("ok:boolean:OK:required")],
  });
  const abort = new AbortController();
  const streamResponse = await fetch(`${info.url}/api/events`, {
    headers: { Authorization: `Bearer ${info.token}` },
    signal: abort.signal,
  });
  assert.equal(streamResponse.status, 200);
  assert.match(streamResponse.headers.get("content-type") ?? "", /text\/event-stream/);
  const reader = streamResponse.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  async function readUntil(marker: string) {
    const deadline = Date.now() + 4000;
    while (!buffer.includes(marker) && Date.now() < deadline) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
    }
    assert.ok(buffer.includes(marker), `SSE missing ${marker}; got:\n${buffer}`);
  }
  await readUntil("event: ready");
  await readUntil("event: terminals");

  const invalid = await request(info, "/api/items/submit", {
    method: "POST", body: JSON.stringify({ home, id: item.id, answers: { note: "hello", pick: "a" } }),
  });
  assert.equal(invalid.status, 400);
  const wrongOption = await request(info, "/api/items/submit", {
    method: "POST", body: JSON.stringify({ home, id: item.id, answers: { note: "hello", pick: "z", ok: true } }),
  });
  assert.equal(wrongOption.status, 400);
  const notAnswered = createBoardItem({ home, title: "Still open", env: cleanEnv() });
  const deliverOpen = await request(info, "/api/items/deliver", {
    method: "POST", body: JSON.stringify({ home, id: notAnswered.id }),
  });
  assert.equal(deliverOpen.status, 409);

  const valid = await request(info, "/api/items/submit", {
    method: "POST", body: JSON.stringify({ home, id: item.id, answers: { note: "hello", pick: "b", ok: false } }),
  });
  assert.equal(valid.status, 200);
  const saved = await valid.json();
  assert.equal(saved.item.status, "answered");
  assert.deepEqual(saved.item.answers, { note: "hello", pick: "b", ok: false });
  assert.equal(existsSync(join(home, ".herdr-bots", "runtime", "board", "items", `${item.id}.json`)), true);
  await readUntil('"status":"answered"');

  const failed = await waitFor(async () => {
    const data = await request(info, "/api/items").then(response => response.json());
    return data.items.find((entry: { id: string }) => entry.id === item.id);
  }, (entry: { delivery: { status: string } } | undefined) => entry?.delivery.status === "delivery_failed");
  assert.equal(failed.delivery.status, "delivery_failed");
  assert.match(failed.delivery.error, /hc is not available/);
  abort.abort();
});

test("background delivery queues working terminals, retries blocked/exited targets and forwards", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const env = fake.env(cleanEnv());
  fake.update(state => {
    state.terminals.push(
      { address: "t-idle", name: "idle", cwd: home, state: "live", status: { app: "pi", state: "done" }, labels: {} },
      { address: "t-work", name: "work", cwd: home, state: "live", status: { app: "pi", state: "working" }, labels: {} },
      { address: "t-blocked", name: "blocked", cwd: home, state: "live", status: { app: "pi", state: "blocked" }, labels: {} },
      { address: "t-dead", name: "dead", cwd: home, state: "finished", status: null, labels: {} },
      { address: "t-forward", name: "forward", cwd: home, state: "live", status: { app: "pi", state: "done" }, labels: {} },
    );
  });
  const { info } = await startController(t, { home, hcEnabled: true, deliveryIntervalMs: 80, pollIntervalMs: 5000, env });

  const deliveredItem = createBoardItem({
    home, title: "Idle delivery", scope: "idle", replyTo: "t-idle",
    fields: [parseFieldSpec("note:text:Note:required")], env,
  });
  const submit = await request(info, "/api/items/submit", {
    method: "POST", body: JSON.stringify({ home, id: deliveredItem.id, answers: { note: "ok" } }),
  });
  assert.equal(submit.status, 200);
  const delivered = await waitFor(async () => {
    const data = await request(info, "/api/items").then(response => response.json());
    return data.items.find((entry: { id: string }) => entry.id === deliveredItem.id);
  }, (entry: { delivery?: { status: string } } | undefined) => entry?.delivery?.status === "delivered");
  assert.equal(delivered.delivery.status, "delivered");
  const firstSend = fake.logs().find(entry => entry.cmd === "send-delivered");
  assert.equal(firstSend.target, "t-idle");
  assert.match(firstSend.text, new RegExp(`^\\[BOARD_REPLY\\] id=${deliveredItem.id} scope=idle \\| Idle delivery \\| note=ok$`));

  const workingItem = createBoardItem({
    home, title: "Slow delivery", scope: "work", replyTo: "t-work",
    fields: [parseFieldSpec("note:text:Note:required")], env,
  });
  await request(info, "/api/items/submit", {
    method: "POST", body: JSON.stringify({ home, id: workingItem.id, answers: { note: "later" } }),
  });
  const queued = await waitFor(async () => {
    const data = await request(info, "/api/items").then(response => response.json());
    return data.items.find((entry: { id: string }) => entry.id === workingItem.id);
  }, (entry: { delivery?: { status: string } } | undefined) => entry?.delivery?.status === "delivering");
  assert.equal(queued.delivery.status, "delivering");
  assert.equal(queued.delivery.attempts, 0);
  await new Promise(resolvePromise => setTimeout(resolvePromise, 250));
  const stillQueued = (await request(info, "/api/items").then(response => response.json())).items
    .find((entry: { id: string }) => entry.id === workingItem.id);
  assert.equal(stillQueued.delivery.attempts, 0, "polling a busy terminal must not rewrite attempts");
  assert.equal(fake.logs().filter(entry => entry.cmd === "send-delivered" && entry.target === "t-work").length, 0);
  fake.update(state => {
    const terminal = state.terminals.find((entry: { address: string }) => entry.address === "t-work");
    terminal.status = { app: "pi", state: "done" };
  });
  const workingDone = await waitFor(async () => {
    const data = await request(info, "/api/items").then(response => response.json());
    return data.items.find((entry: { id: string }) => entry.id === workingItem.id);
  }, (entry: { delivery?: { status: string } } | undefined) => entry?.delivery?.status === "delivered");
  assert.equal(workingDone.delivery.status, "delivered");
  assert.equal(workingDone.delivery.attempts, 1);
  assert.equal(fake.logs().filter(entry => entry.cmd === "send-delivered" && entry.target === "t-work").length, 1);

  const blockedItem = createBoardItem({
    home, title: "Retry delivery", scope: "retry", replyTo: "t-blocked",
    fields: [parseFieldSpec("note:text:Note:required")], env,
  });
  await request(info, "/api/items/submit", {
    method: "POST", body: JSON.stringify({ home, id: blockedItem.id, answers: { note: "retry" } }),
  });
  const failed = await waitFor(async () => {
    const data = await request(info, "/api/items").then(response => response.json());
    return data.items.find((entry: { id: string }) => entry.id === blockedItem.id);
  }, (entry: { delivery?: { status: string } } | undefined) => entry?.delivery?.status === "delivery_failed");
  assert.equal(failed.delivery.status, "delivery_failed");
  assert.match(failed.delivery.error, /blocked/);

  const retry = await request(info, "/api/items/deliver", {
    method: "POST", body: JSON.stringify({ home, id: blockedItem.id, replyTo: "t-forward" }),
  });
  assert.equal(retry.status, 200);
  const forwarded = await waitFor(async () => {
    const data = await request(info, "/api/items").then(response => response.json());
    return data.items.find((entry: { id: string }) => entry.id === blockedItem.id);
  }, (entry: { delivery?: { status: string } } | undefined) => entry?.delivery?.status === "delivered");
  assert.equal(forwarded.delivery.target, "t-forward");
  assert.equal(fake.logs().filter(entry => entry.cmd === "send-delivered" && entry.target === "t-forward").length, 1);

  const deadItem = createBoardItem({
    home, title: "Dead delivery", scope: "dead", replyTo: "t-dead",
    fields: [parseFieldSpec("note:text:Note:required")], env,
  });
  await request(info, "/api/items/submit", {
    method: "POST", body: JSON.stringify({ home, id: deadItem.id, answers: { note: "dead" } }),
  });
  const dead = await waitFor(async () => {
    const data = await request(info, "/api/items").then(response => response.json());
    return data.items.find((entry: { id: string }) => entry.id === deadItem.id);
  }, (entry: { delivery?: { status: string } } | undefined) => entry?.delivery?.status === "delivery_failed");
  assert.match(dead.delivery.error, /not live/);
});

test("terminal snapshots group live hc terminals, filter the current workspace and expose actions", async t => {
  const { root, home } = fixture(t);
  const outside = join(root, "outside-cwd");
  mkdirSync(outside);
  const fake = installFakeHc(root);
  const env = fake.env(cleanEnv());
  fake.update(state => {
    state.terminals.push(
      { address: "t1", name: "working-one", agent: "pi", cwd: home, state: "live", status: { app: "pi", state: "working" }, cols: 132, rows: 43, labels: { bot: "worker" } },
      { address: "t2", name: "blocked-one", agent: "pi", cwd: home, state: "live", status: { app: "pi", state: "blocked" }, labels: {} },
      { address: "t3", name: "outside-one", agent: "pi", cwd: outside, state: "live", status: { app: "pi", state: "done" }, labels: {} },
      { address: "t4", name: "finished-one", agent: "bash", cwd: home, state: "finished", status: null, exit_code: 0, labels: {} },
      { address: "t5", name: "delivery-blocked", agent: "pi", cwd: home, state: "live", status: { app: "pi", state: "done" }, labels: { delivery: "blocked" } },
      { address: "t6", name: "asked-one", agent: "pi", cwd: home, state: "live", status: { app: "pi", state: "done" }, labels: {} },
      { address: "t7", name: "board-service", agent: "node", cwd: home, state: "live", status: null, labels: { kind: "board" } },
      { address: "machine/t8", name: "remote", agent: "pi", cwd: home, state: "live", status: "working", labels: {} },
      { address: "t9", name: "idle-one", agent: "pi", cwd: home, state: "live", status: { app: "pi", state: "done" }, labels: { bot: "idle-bot" } },
    );
  });
  const { info } = await startController(t, { home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env });
  createBoardItem({ home, title: "Waiting on asked-one", replyTo: "t6", env });

  const current = await request(info, "/api/terminals").then(response => response.json());
  assert.equal(current.available, true);
  assert.equal(current.scope, "current");
  assert.equal(current.total, 7);
  assert.equal(current.terminals.length, 6);
  const byGroup = (data: typeof current, group: string) => data.terminals.filter((terminal: { group: string }) => terminal.group === group).map((terminal: { address: string }) => terminal.address).sort();
  assert.deepEqual(byGroup(current, "working"), ["t1"]);
  assert.deepEqual(byGroup(current, "needs_attention"), ["t2", "t5", "t6"]);
  assert.deepEqual(byGroup(current, "idle"), ["t9"]);
  assert.deepEqual(byGroup(current, "finished"), ["t4"]);
  assert.ok(current.terminals.every((terminal: { workspaceMatch: boolean }) => terminal.workspaceMatch));
  const t1 = current.terminals.find((terminal: { address: string }) => terminal.address === "t1");
  assert.equal(t1.labels.bot, "worker");
  assert.equal(t1.name, "working-one");
  assert.equal(t1.status, "working");
  assert.equal(t1.cols, 132);
  assert.equal(t1.rows, 43);
  const t2View = current.terminals.find((terminal: { address: string }) => terminal.address === "t2");
  assert.equal(t2View.cols, null);
  assert.equal(t2View.rows, null);

  const all = await request(info, "/api/terminals?scope=all").then(response => response.json());
  assert.equal(all.scope, "all");
  assert.equal(all.total, 7);
  assert.equal(all.terminals.length, 7);
  assert.deepEqual(byGroup(all, "idle"), ["t3", "t9"]);
  assert.equal(all.terminals.find((terminal: { address: string }) => terminal.address === "t3").workspaceMatch, false);
  assert.equal(all.terminals.some((terminal: { address: string }) => terminal.address === "t7"), false);
  assert.equal(all.terminals.some((terminal: { address: string }) => terminal.address === "machine/t8"), false);

  const output = await request(info, "/api/terminals/read?id=t1&lines=50").then(response => response.json());
  assert.equal(output.output, "fake output for t1");
  assert.equal(output.cols, 132);
  assert.equal(output.rows, 43);
  const outputWithoutDims = await request(info, "/api/terminals/read?id=t2&lines=50").then(response => response.json());
  assert.equal(outputWithoutDims.output, "fake output for t2");
  assert.equal(outputWithoutDims.cols, null);
  assert.equal(outputWithoutDims.rows, null);
  const kill = await request(info, "/api/terminals/kill", {
    method: "POST", headers: { Origin: info.url }, body: JSON.stringify({ id: "t2" }),
  });
  assert.equal(kill.status, 200);
  assert.equal(fake.readState().terminals.find((terminal: { address: string }) => terminal.address === "t2").state, "finished");
  const rm = await request(info, "/api/terminals/rm", {
    method: "POST", headers: { Origin: info.url }, body: JSON.stringify({ id: "t3" }),
  });
  assert.equal(rm.status, 200);
  assert.equal(fake.readState().terminals.some((terminal: { address: string }) => terminal.address === "t3"), false);
  const boardKill = await request(info, "/api/terminals/kill", {
    method: "POST", headers: { Origin: info.url }, body: JSON.stringify({ id: "t7" }),
  });
  assert.equal(boardKill.status, 403);
  const remoteRm = await request(info, "/api/terminals/rm", {
    method: "POST", headers: { Origin: info.url }, body: JSON.stringify({ id: "machine/t8" }),
  });
  assert.equal(remoteRm.status, 400);
  const missingKill = await request(info, "/api/terminals/kill", {
    method: "POST", headers: { Origin: info.url }, body: JSON.stringify({ id: "t999" }),
  });
  assert.equal(missingKill.status, 404);
  assert.equal(fake.readState().terminals.find((terminal: { address: string }) => terminal.address === "t7").state, "live");
  assert.ok(fake.readState().terminals.some((terminal: { address: string }) => terminal.address === "machine/t8"));
});

test("terminal stream enforces auth and validation and clamps history", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const env = attachTestEnv(fake, { FAKE_HC_ATTACH_EXIT_CODE: "0" });
  fake.update(state => {
    state.terminals.push({ address: "t1", name: "live-one", cwd: home, state: "live", cols: 132, rows: 43, labels: {} });
  });
  const { info } = await startController(t, { home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env });

  const unauthorized = await fetch(`${info.url}/api/terminals/stream?id=t1`);
  assert.equal(unauthorized.status, 401);
  const invalid = await request(info, "/api/terminals/stream?id=bad%20id");
  assert.equal(invalid.status, 400);
  const malformed = await request(info, "/api/terminals/stream?id=bad!id");
  assert.equal(malformed.status, 400);
  const missing = await request(info, "/api/terminals/stream?id=t-missing");
  assert.equal(missing.status, 404);

  const exchange = await fetch(`${info.url}/?token=${encodeURIComponent(info.token)}`, { redirect: "manual" });
  const cookie = exchange.headers.get("set-cookie")?.split(";")[0] ?? "";
  assert.ok(cookie.includes("bots_board_token="));
  const cookieStream = await fetch(`${info.url}/api/terminals/stream?id=t1&history=42`, { headers: { Cookie: cookie } });
  assert.equal(cookieStream.status, 200);
  assert.match(cookieStream.headers.get("content-type") ?? "", /text\/event-stream/);
  await cookieStream.text();

  const high = await fullStream(info, "/api/terminals/stream?id=t1&history=99999");
  assert.equal(high.response.status, 200);
  assert.match(high.response.headers.get("content-type") ?? "", /text\/event-stream/);
  assert.equal(high.events[0]?.event, "meta");
  const low = await fullStream(info, "/api/terminals/stream?id=t1&history=-9");
  assert.equal(low.response.status, 200);
  const invalidHistory = await fullStream(info, "/api/terminals/stream?id=t1&history=abc");
  assert.equal(invalidHistory.response.status, 200);
  const defaultHistory = await fullStream(info, "/api/terminals/stream?id=t1");
  assert.equal(defaultHistory.response.status, 200);

  const histories = fake.logs()
    .filter(entry => entry.cmd === "attach")
    .map(entry => entry.args[entry.args.indexOf("--history") + 1]);
  assert.deepEqual(histories, ["42", "2000", "0", "200", "200"]);

  const disabled = fixture(t);
  const disabledServer = await startController(t, { home: disabled.home, hcEnabled: false, env: cleanEnv() });
  const unavailable = await request(disabledServer.info, "/api/terminals/stream?id=t1");
  assert.equal(unavailable.status, 503);
});

test("terminal stream live pushes lossless base64 chunks, size updates and heartbeats", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const pidFile = join(root, "observer.pid");
  const first = Buffer.concat([Buffer.from("\x1b[32mhi "), Buffer.from([0xe4, 0xbd])]);
  const second = Buffer.concat([Buffer.from([0xa0]), Buffer.from(" 世界\x1b[0m\r\n")]);
  const raw = Buffer.concat([first, second]);
  const env = attachTestEnv(fake, {
    FAKE_HC_ATTACH_CHUNKS_B64: `${first.toString("base64")},${second.toString("base64")}`,
    FAKE_HC_ATTACH_CHUNK_DELAY_MS: "120",
    FAKE_HC_ATTACH_HOLD: "1",
    FAKE_HC_ATTACH_PID_FILE: pidFile,
  });
  fake.update(state => {
    state.terminals.push({ address: "t-live", name: "live-stream", cwd: home, state: "live", cols: 132, rows: 43, labels: {} });
  });
  const { controller, info } = await startController(t, {
    home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env,
    terminalStreamHeartbeatMs: 40, terminalObserverKillGraceMs: 100,
  });
  const stream = await openSse(info, "/api/terminals/stream?id=t-live&history=150");
  t.after(() => stream.close());
  assert.equal(stream.response.status, 200);
  assert.match(stream.response.headers.get("content-type") ?? "", /text\/event-stream/);

  const meta = await stream.nextEvent("meta");
  assert.deepEqual(meta.json, { id: "t-live", mode: "live", cols: 132, rows: 43, state: "live" });
  const chunks: Buffer[] = [];
  let total = 0;
  while (total < raw.length) {
    const frame = await stream.nextEvent("chunk");
    const bytes = Buffer.from((frame.json as { data: string }).data, "base64");
    chunks.push(bytes);
    total += bytes.length;
  }
  assert.deepEqual(Buffer.concat(chunks), raw, "chunk events must preserve every raw byte including split UTF-8 and ANSI");
  assert.ok(chunks.length >= 2, "split stdout chunks must arrive as base64 chunk events");

  const attachLog = fake.logs().find(entry => entry.cmd === "attach");
  assert.ok(attachLog, "live stream must spawn hc attach");
  assert.ok(attachLog.args.includes("--observe"));
  assert.equal(attachLog.args[attachLog.args.indexOf("--history") + 1], "150");
  assert.equal(attachLog.args[attachLog.args.length - 1], "t-live");

  await stream.waitForPing(1500);
  fake.update(state => {
    const terminal = state.terminals.find((entry: { address: string }) => entry.address === "t-live");
    terminal.cols = 140;
    terminal.rows = 50;
  });
  controller.refreshTerminals("stream-size-test");
  const size = await stream.nextEvent("size");
  assert.deepEqual(size.json, { id: "t-live", cols: 140, rows: 50 });

  const pid = await waitForPid(pidFile);
  t.after(() => { if (processAlive(pid)) { try { process.kill(pid, "SIGKILL"); } catch { /* exited */ } } });
  stream.close();
  await waitForProcessExit(pid, 2500);
});

test("terminal stream ends cleanly when observer exits and falls back to 80x24 dimensions", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const raw = Buffer.from("\x1b[35mbye\x1b[0m\r\n");
  const env = attachTestEnv(fake, {
    FAKE_HC_ATTACH_CHUNKS_B64: raw.toString("base64"),
    FAKE_HC_ATTACH_CHUNK_DELAY_MS: "30",
    FAKE_HC_ATTACH_EXIT_CODE: "0",
  });
  fake.update(state => {
    state.terminals.push({ address: "t-exit", name: "exiting", cwd: home, state: "live", labels: {} });
  });
  const { info } = await startController(t, { home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env });
  const { response, events } = await fullStream(info, "/api/terminals/stream?id=t-exit&history=200");
  assert.equal(response.status, 200);
  const meta = events.find(frame => frame.event === "meta");
  assert.deepEqual(meta?.json, { id: "t-exit", mode: "live", cols: 80, rows: 24, state: "live" });
  const decoded = Buffer.concat(events
    .filter(frame => frame.event === "chunk")
    .map(frame => Buffer.from((frame.json as { data: string }).data, "base64")));
  assert.deepEqual(decoded, raw);
  const end = events.find(frame => frame.event === "end");
  assert.ok(end, "observer exit must emit an end event");
  assert.deepEqual(end.json, { id: "t-exit", reason: "finished" });
  assert.equal(events[events.length - 1]?.event, "end");
});

test("terminal stream returns snapshot meta and end for finished terminals without attaching", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  fake.update(state => {
    state.terminals.push({ address: "t-fin", name: "finished-one", cwd: home, state: "finished", exit_code: 0, cols: 100, rows: 30, output: "done", labels: {} });
  });
  const env = attachTestEnv(fake);
  const { info } = await startController(t, { home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env });
  const { response, events } = await fullStream(info, "/api/terminals/stream?id=t-fin&history=500");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /text\/event-stream/);
  assert.deepEqual(events.map(frame => frame.event), ["meta", "end"]);
  assert.deepEqual(events[0]?.json, { id: "t-fin", mode: "snapshot", cols: 100, rows: 30, state: "finished" });
  assert.deepEqual(events[1]?.json, { id: "t-fin", reason: "finished" });
  assert.equal(fake.logs().filter(entry => entry.cmd === "attach").length, 0, "finished snapshots must not spawn hc attach");
});

test("terminal stream kills observer on client disconnect and controller stop", async t => {
  for (const mode of ["disconnect", "stop"] as const) {
    const { root, home } = fixture(t);
    const fake = installFakeHc(root);
    const pidFile = join(root, `observer-${mode}.pid`);
    const env = attachTestEnv(fake, {
      FAKE_HC_ATTACH_HOLD: "1",
      FAKE_HC_ATTACH_PID_FILE: pidFile,
    });
    fake.update(state => {
      state.terminals.push({ address: "t-live", name: "live-hold", cwd: home, state: "live", cols: 90, rows: 28, labels: {} });
    });
    const { controller, info } = await startController(t, {
      home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env,
      terminalObserverKillGraceMs: 100,
    });
    const stream = await openSse(info, "/api/terminals/stream?id=t-live");
    t.after(() => stream.close());
    await stream.nextEvent("meta");
    const pid = await waitForPid(pidFile);
    t.after(() => { if (processAlive(pid)) { try { process.kill(pid, "SIGKILL"); } catch { /* exited */ } } });
    assert.ok(processAlive(pid));
    if (mode === "disconnect") {
      stream.close();
      await waitForProcessExit(pid, 2500);
    } else {
      await controller.stop();
      await waitForProcessExit(pid, 1000);
      await stream.waitEnded(1500);
    }
  }
});

test("terminal stream escalates observer termination to SIGKILL after the grace timeout", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const pidFile = join(root, "observer-ignore-term.pid");
  const env = attachTestEnv(fake, {
    FAKE_HC_ATTACH_HOLD: "1",
    FAKE_HC_ATTACH_IGNORE_TERM: "1",
    FAKE_HC_ATTACH_PID_FILE: pidFile,
  });
  fake.update(state => {
    state.terminals.push({ address: "t-live", name: "live-stubborn", cwd: home, state: "live", cols: 90, rows: 28, labels: {} });
  });
  const { info } = await startController(t, {
    home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env,
    terminalObserverKillGraceMs: 60,
  });
  const stream = await openSse(info, "/api/terminals/stream?id=t-live");
  t.after(() => stream.close());
  await stream.nextEvent("meta");
  const pid = await waitForPid(pidFile);
  t.after(() => { if (processAlive(pid)) { try { process.kill(pid, "SIGKILL"); } catch { /* exited */ } } });
  assert.ok(processAlive(pid));
  stream.close();
  await waitForProcessExit(pid, 3000);
});

test("stop removes server.json and shutdown route closes the instance", async t => {
  const { home } = fixture(t);
  const controller: BoardServerController = createBoardServer({ home, host: "127.0.0.1", port: 0, hcEnabled: false, env: cleanEnv() });
  const info = await controller.start();
  assert.equal(readBoardServerInfo(home)?.pid, process.pid);
  const response = await request(info, "/api/shutdown", { method: "POST" });
  assert.equal(response.status, 200);
  await new Promise(resolvePromise => setTimeout(resolvePromise, 150));
  assert.equal(readBoardServerInfo(home), null);
  await controller.stop();
  assert.equal(existsSync(join(home, ".herdr-bots", "runtime", "board", "server.json")), false);
});

test("stop keeps server.json and reports running when the board process refuses to exit", async t => {
  const { home } = fixture(t);
  const token = "hung-token";
  const fakeHealth = { ok: true, pid: process.pid, home, port: 0 };
  const http = createServer((req, res) => {
    if (req.url === "/api/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(fakeHealth));
      return;
    }
    if (req.url === "/api/shutdown") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, pid: process.pid, home }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise<void>(resolvePromise => http.listen(0, "127.0.0.1", resolvePromise));
  const address = http.address();
  const port = typeof address === "object" && address ? address.port : 0;
  fakeHealth.port = port;
  const boardDir = join(home, ".herdr-bots", "runtime", "board");
  mkdirSync(join(boardDir, "items"), { recursive: true });
  const serverFile = join(boardDir, "server.json");
  writeFileSync(serverFile, JSON.stringify({
    token, pid: process.pid, host: "127.0.0.1", port, home,
    publicUrl: null, startedAt: new Date().toISOString(), url: `http://127.0.0.1:${port}`,
  }, null, 2), { mode: 0o600 });
  try {
    const result = await stopBoard({ home, env: cleanEnv(), stopTimeoutMs: 300 });
    assert.equal(result.stopped, false);
    assert.equal(result.running, true);
    assert.equal(result.cleaned, false);
    assert.equal(result.pid, process.pid);
    assert.match(result.error ?? "", /still running/);
    assert.equal(existsSync(serverFile), true, "server.json must be kept while the board still responds");
  } finally {
    http.closeAllConnections?.();
    await new Promise<void>(resolvePromise => http.close(() => resolvePromise()));
    rmSync(serverFile, { force: true });
  }
});

test("interactive stream validates mode/size queries and guards input and resize with auth, CSRF and payload rules", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const env = attachTestEnv(fake);
  fake.update(state => {
    state.terminals.push({ address: "t-guard", name: "guard-one", cwd: home, state: "live", cols: 90, rows: 28, labels: {} });
  });
  const { info } = await startController(t, { home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env });

  const unauthorized = await fetch(`${info.url}/api/terminals/stream?id=t-guard&mode=interactive`);
  assert.equal(unauthorized.status, 401);
  for (const path of [
    "/api/terminals/stream?id=t-guard&mode=bad",
    "/api/terminals/stream?id=t-guard&mode=interactive&cols=1",
    "/api/terminals/stream?id=t-guard&mode=interactive&cols=501",
    "/api/terminals/stream?id=t-guard&mode=interactive&cols=abc",
    "/api/terminals/stream?id=t-guard&mode=interactive&rows=0",
    "/api/terminals/stream?id=t-guard&mode=interactive&rows=301",
    "/api/terminals/stream?id=t-guard&mode=observe&cols=999",
  ]) {
    assert.equal((await request(info, path)).status, 400, path);
  }

  const post = (path: string, body: unknown, headers: Record<string, string> = { Origin: info.url }) =>
    request(info, path, { method: "POST", body: JSON.stringify(body), headers });
  assert.equal((await fetch(`${info.url}/api/terminals/input`, { method: "POST" })).status, 401);
  assert.equal((await post("/api/terminals/input", { streamId: "x", data: "aGk=" }, { Origin: "https://evil.example" })).status, 403);
  assert.equal((await post("/api/terminals/resize", { streamId: "x", cols: 80, rows: 24 }, { "Sec-Fetch-Site": "cross-site" })).status, 403);

  for (const body of [
    {},
    { streamId: "" },
    { streamId: 42, data: "aGk=" },
    { streamId: "x", data: "" },
    { streamId: "x", data: "not base64!" },
    { streamId: "x", data: "A===" },
    { streamId: "x", data: Buffer.alloc(65_537).toString("base64") },
    { streamId: "x", data: Buffer.alloc(70_000).toString("base64") },
  ]) {
    assert.equal((await post("/api/terminals/input", body)).status, 400, JSON.stringify(body).slice(0, 60));
  }
  assert.equal((await post("/api/terminals/input", { streamId: "missing", data: Buffer.from("hi").toString("base64") })).status, 404);

  for (const body of [
    {},
    { streamId: "" },
    { streamId: "missing", cols: 1, rows: 24 },
    { streamId: "missing", cols: 80, rows: 0 },
    { streamId: "missing", cols: 501, rows: 24 },
    { streamId: "missing", cols: 80, rows: 301 },
    { streamId: "missing", cols: 80.5, rows: 24 },
    { streamId: "missing", cols: "80", rows: "24" },
  ]) {
    assert.equal((await post("/api/terminals/resize", body)).status, 400, JSON.stringify(body));
  }
  assert.equal((await post("/api/terminals/resize", { streamId: "missing", cols: 80, rows: 24 })).status, 404);
});

test("interactive stream falls back to observe on hc connect failure or non-manageable targets while observe keeps real dimensions", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const env = attachTestEnv(fake, { FAKE_HC_ATTACH_EXIT_CODE: "0", FAKE_HC_CONNECT_FAIL: "1" });
  fake.update(state => {
    state.terminals.push(
      { address: "t-fb", name: "fallback-one", cwd: home, state: "live", cols: 92, rows: 29, labels: {} },
      { address: "t-link", name: "link-one", cwd: home, state: "live", cols: 92, rows: 29, labels: { kind: "board-link" } },
      { address: "machine/remote", name: "remote-one", cwd: home, state: "live", cols: 92, rows: 29, labels: {} },
      { address: "t-fin-stream", name: "finished-stream", cwd: home, state: "finished", exit_code: 0, cols: 100, rows: 30, labels: {} },
    );
  });
  const { info } = await startController(t, {
    home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env,
  });
  const fallback = await fullStream(info, "/api/terminals/stream?id=t-fb&mode=interactive&cols=110&rows=33");
  assert.equal(fallback.response.status, 200);
  const meta = fallback.events.find(frame => frame.event === "meta")?.json as Record<string, unknown>;
  assert.equal(meta.id, "t-fb");
  assert.equal(meta.mode, "live");
  assert.equal(meta.streamId, null);
  assert.equal(meta.cols, 92, "fallback meta must use the real target dimensions");
  assert.equal(meta.rows, 29);
  assert.equal(meta.state, "live");
  assert.match(String(meta.fallbackReason), /connect|failed|exited|unsupported/i);
  const attach = fake.logs().filter(entry => entry.cmd === "attach").pop();
  assert.ok(attach?.args.includes("--observe"), "fallback must spawn the read-only observer");

  const observe = await fullStream(info, "/api/terminals/stream?id=t-fb&mode=observe&cols=110&rows=33");
  assert.equal(observe.response.status, 200);
  const observeMeta = observe.events.find(frame => frame.event === "meta")?.json as Record<string, unknown>;
  assert.deepEqual(observeMeta, { id: "t-fb", mode: "live", cols: 92, rows: 29, state: "live" });

  for (const [id, reason] of [["t-link", /Board link/], ["machine/remote", /Remote/]] as const) {
    const result = await fullStream(info, `/api/terminals/stream?id=${encodeURIComponent(id)}&mode=interactive&cols=110&rows=33`);
    const fallbackMeta = result.events.find(frame => frame.event === "meta")?.json as Record<string, unknown>;
    assert.equal(fallbackMeta.mode, "live", id);
    assert.equal(fallbackMeta.streamId, null, id);
    assert.equal(fallbackMeta.cols, 92, id);
    assert.equal(fallbackMeta.rows, 29, id);
    assert.match(String(fallbackMeta.fallbackReason), reason, id);
  }

  const finished = await fullStream(info, "/api/terminals/stream?id=t-fin-stream&mode=interactive");
  assert.deepEqual(finished.events.map(frame => frame.event), ["meta", "end"]);
  assert.equal((finished.events[0]?.json as { mode: string }).mode, "snapshot");

  const noFramedEnv = attachTestEnv(fake, { FAKE_HC_ATTACH_EXIT_CODE: "0", FAKE_HC_CONNECT_NO_FRAMED: "1" });
  const noFramed = await startController(t, {
    home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env: noFramedEnv,
  });
  const noFramedStream = await fullStream(noFramed.info, "/api/terminals/stream?id=t-fb&mode=interactive");
  const noFramedMeta = noFramedStream.events.find(frame => frame.event === "meta")?.json as Record<string, unknown>;
  assert.equal(noFramedMeta.mode, "live");
  assert.equal(noFramedMeta.streamId, null);
  assert.equal(noFramedMeta.cols, 92);
  assert.equal(noFramedMeta.rows, 29);
  assert.match(String(noFramedMeta.fallbackReason), /framed/i);
});

test("interactive stream bridges framed hc connect input, credit, resize and clean CLOSE detach leaving the target live", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const inputFile = join(root, "int-input.log");
  const pidFile = join(root, "connect.pid");
  const env = attachTestEnv(fake, {
    FAKE_HC_CONNECT_ECHO: "1",
    FAKE_HC_CONNECT_INITIAL: "READY\r\n",
    FAKE_HC_CONNECT_INPUT_FILE: inputFile,
    FAKE_HC_CONNECT_PID_FILE: pidFile,
    FAKE_HC_CONNECT_RESIZE_NOTIFY: "1",
  });
  fake.update(state => {
    state.terminals.push({ address: "t-int", name: "interactive-one", cwd: home, state: "live", cols: 90, rows: 28, labels: {} });
  });
  const { info } = await startController(t, {
    home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env,
    interactiveDetachGraceMs: 150, terminalObserverKillGraceMs: 250,
  });
  const stream = await openSse(info, "/api/terminals/stream?id=t-int&mode=interactive&history=150&cols=100&rows=30");
  t.after(() => stream.close());
  const meta = await stream.nextEvent("meta");
  const metaJson = meta.json as { id: string; streamId: string; mode: string; cols: number; rows: number; state: string };
  assert.equal(metaJson.id, "t-int");
  assert.equal(metaJson.mode, "interactive");
  assert.equal(metaJson.cols, 100);
  assert.equal(metaJson.rows, 30);
  assert.equal(metaJson.state, "live");
  assert.match(metaJson.streamId, /^[A-Za-z0-9_-]{16,}$/);
  const streamId = metaJson.streamId;

  await stream.nextEvent("chunk", frame => Buffer.from((frame.json as { data: string }).data, "base64").toString("utf8").includes("READY"));
  const connectPid = await waitForPid(pidFile);
  t.after(() => { if (processAlive(connectPid)) { try { process.kill(connectPid, "SIGKILL"); } catch { /* exited */ } } });
  const findTerminal = () => fake.readState().terminals.find((entry: { address: string }) => entry.address === "t-int");
  assert.equal(findTerminal().cols, 100, "attach request must apply viewer initial dimensions");
  assert.equal(findTerminal().rows, 30);

  const post = (path: string, body: unknown) => request(info, path, {
    method: "POST", headers: { Origin: info.url, "Sec-Fetch-Site": "same-origin" }, body: JSON.stringify(body),
  });
  const sendInput = (sid: string, text: string) => post("/api/terminals/input", { streamId: sid, data: Buffer.from(text).toString("base64") });
  assert.equal((await sendInput(streamId, "hello 世界")).status, 200);
  await stream.nextEvent("chunk", frame => Buffer.from((frame.json as { data: string }).data, "base64").toString("utf8").includes("ECHO:hello 世界"));
  assert.equal(readFileSync(inputFile, "utf8"), "hello 世界");
  const maxInput = Buffer.alloc(64 * 1024, 0x61);
  assert.equal((await post("/api/terminals/input", { streamId, data: maxInput.toString("base64") })).status, 200, "64 KiB decoded input must be accepted");

  await waitFor(async () => fake.logs().filter(entry => entry.cmd === "connect-frame" && entry.kind === 1), entries => entries.length > 0, 3000);
  const credits = fake.logs().filter(entry => entry.cmd === "connect-frame" && entry.kind === 1);
  const firstCredit = Buffer.from(credits[0].data, "base64");
  assert.equal(firstCredit.readUInt32LE(0), Buffer.byteLength("READY\r\n"), "DATA receipt must replenish consumed bytes through CREDIT frames");

  assert.equal((await post("/api/terminals/resize", { streamId, cols: 120, rows: 40 })).status, 200);
  await waitFor(async () => findTerminal(), entry => entry.cols === 120 && entry.rows === 40, 3000);
  const size = await stream.nextEvent("size");
  assert.deepEqual(size.json, { id: "t-int", cols: 120, rows: 40 });
  assert.equal((await post("/api/terminals/resize", { streamId, cols: 2, rows: 1 })).status, 200, "minimum resize bounds must be accepted");
  await waitFor(async () => findTerminal(), entry => entry.cols === 2 && entry.rows === 1, 3000);
  assert.equal((await post("/api/terminals/resize", { streamId, cols: 500, rows: 300 })).status, 200, "maximum resize bounds must be accepted");
  await waitFor(async () => findTerminal(), entry => entry.cols === 500 && entry.rows === 300, 3000);

  stream.close();
  await waitForProcessExit(connectPid, 3500);
  assert.equal(findTerminal().state, "live", "CLOSE detach must not kill the target terminal");
  assert.equal(findTerminal().cols, 90, "detach restores the target's original viewport size");
  assert.equal(findTerminal().rows, 28);
  await waitFor(async () => (await sendInput(streamId, "late")).status, status => status === 404, 3000);
  await waitFor(async () => fakeConnectProcessCount(fake.binDir), count => count === 0, 3000);
  const frames = fake.logs().filter(entry => entry.cmd === "connect-frame");
  assert.ok(frames.some(entry => entry.kind === 0 && entry.channel === 1 && Buffer.from(entry.data, "base64").toString("utf8") === "hello 世界"));
  assert.ok(frames.some(entry => entry.kind === 3 && entry.channel === 1));
  assert.ok(frames.some(entry => entry.kind === 2 && entry.channel === 1), "disconnect must send a CLOSE frame");
});

test("disconnect followed by immediate stop reaps a stubborn framed hc connect process and leaves the target live", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const pidFile = join(root, "stubborn-connect.pid");
  const env = attachTestEnv(fake, {
    FAKE_HC_CONNECT_ECHO: "1",
    FAKE_HC_CONNECT_INITIAL: "READY\r\n",
    FAKE_HC_CONNECT_PID_FILE: pidFile,
    FAKE_HC_CONNECT_IGNORE_CLOSE: "1",
    FAKE_HC_CONNECT_IGNORE_TERM: "1",
  });
  fake.update(state => {
    state.terminals.push({ address: "t-stubborn", name: "stubborn-one", cwd: home, state: "live", cols: 80, rows: 24, labels: {} });
  });
  const { controller, info } = await startController(t, {
    home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env,
    interactiveDetachGraceMs: 120, terminalObserverKillGraceMs: 300,
  });
  const stream = await openSse(info, "/api/terminals/stream?id=t-stubborn&mode=interactive");
  t.after(() => stream.close());
  const meta = await stream.nextEvent("meta");
  assert.equal((meta.json as { mode: string }).mode, "interactive");
  await stream.nextEvent("chunk", frame => Buffer.from((frame.json as { data: string }).data, "base64").toString("utf8").includes("READY"));
  const connectPid = await waitForPid(pidFile);
  t.after(() => { if (processAlive(connectPid)) { try { process.kill(connectPid, "SIGKILL"); } catch { /* exited */ } } });

  stream.close();
  await controller.stop();
  await waitForProcessExit(connectPid, 4000);
  await waitFor(async () => fakeConnectProcessCount(fake.binDir), count => count === 0, 3000);
  const terminal = fake.readState().terminals.find((entry: { address: string }) => entry.address === "t-stubborn");
  assert.equal(terminal.state, "live");
  assert.equal(terminal.cols, 80);
  assert.equal(terminal.rows, 24);
});

test("interactive stream integrates real hc connect through the board endpoints and detaches cleanly", { skip: !hasRealHc ? "hc is absent from PATH" : false }, async t => {
  const { root, home } = fixture(t);
  const env = cleanEnv();
  const name = `hb-srv-fr-${process.pid}-${Date.now().toString(36)}`.slice(0, 32).toLowerCase();
  const script = `let b="";process.stdin.setEncoding("utf8");process.stdin.on("data",d=>{b+=d;let i;while((i=b.indexOf("\\n"))>=0){const line=b.slice(0,i);b=b.slice(i+1);process.stdout.write("REAL_GOT:"+line+"\\r\\n");}});setInterval(()=>{},60000);`;
  const run = spawnSync("hc", ["run", "--bg", "--json", "--name", name, "--cwd", home, "--", process.execPath, "-e", script], {
    env, encoding: "utf8", timeout: 15000,
  });
  assert.equal(run.status, 0, `hc run failed: ${run.stderr}\n${run.stdout}`);
  const terminalId = JSON.parse(run.stdout).address as string;
  t.after(() => {
    spawnSync("hc", ["kill", terminalId], { env, timeout: 5000 });
    spawnSync("hc", ["rm", terminalId], { env, timeout: 5000 });
  });
  const { controller, info } = await startController(t, {
    home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env,
    interactiveDetachGraceMs: 150, terminalObserverKillGraceMs: 250,
  });
  const stream = await openSse(info, `/api/terminals/stream?id=${encodeURIComponent(terminalId)}&mode=interactive&history=100&cols=100&rows=30`);
  t.after(() => stream.close());
  const meta = await stream.nextEvent("meta");
  const metaJson = meta.json as { mode: string; streamId: string; cols: number; rows: number; state: string };
  assert.equal(metaJson.mode, "interactive");
  assert.match(metaJson.streamId, /^[A-Za-z0-9_-]{16,}$/);
  assert.equal(metaJson.cols, 100);
  assert.equal(metaJson.rows, 30);
  assert.equal(metaJson.state, "live");
  const streamId = metaJson.streamId;

  const post = (path: string, body: unknown) => request(info, path, {
    method: "POST", headers: { Origin: info.url }, body: JSON.stringify(body),
  });
  assert.equal((await post("/api/terminals/input", { streamId, data: Buffer.from("real 世界\n").toString("base64") })).status, 200);
  await stream.nextEvent("chunk", frame => Buffer.from((frame.json as { data: string }).data, "base64").toString("utf8").includes("REAL_GOT:real 世界"));
  const read = await request(info, `/api/terminals/read?id=${encodeURIComponent(terminalId)}&lines=20`).then(response => response.json());
  assert.match(read.output, /REAL_GOT:real 世界/);

  assert.equal((await post("/api/terminals/resize", { streamId, cols: 120, rows: 40 })).status, 200);
  await waitFor(async () => {
    const got = spawnSync("hc", ["get", terminalId, "--json"], { env, encoding: "utf8", timeout: 3000 });
    if (got.status !== 0) return false;
    const terminal = JSON.parse(got.stdout) as { cols?: number; rows?: number };
    return terminal.cols === 120 && terminal.rows === 40;
  }, terminal => terminal === true, 4000);
  if (process.platform !== "win32") {
    assert.ok(boardChildHcCount() >= 1, "active interactive stream should own an hc connect child");
  }

  stream.close();
  await waitFor(async () => {
    const got = spawnSync("hc", ["get", terminalId, "--json"], { env, encoding: "utf8", timeout: 3000 });
    if (got.status !== 0) return null;
    return JSON.parse(got.stdout) as { state?: string };
  }, terminal => terminal?.state === "live", 3000);
  if (process.platform !== "win32") {
    assert.equal(boardChildHcCount(), 1, "the shared hc connect client stays alive for events.subscribe after a single stream closes");
  }
  await controller.stop();
  await waitFor(async () => boardChildHcCount(), count => count === 0, 3500);
});

test("interactive stream cancels in-flight attach on early disconnect and immediate stop without leaks", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const pidFile = join(root, "inflight.pid");
  const env = attachTestEnv(fake, {
    FAKE_HC_CONNECT_HANG_HANDSHAKE: "1",
    FAKE_HC_CONNECT_PID_FILE: pidFile,
  });
  fake.update(state => {
    state.terminals.push({ address: "t-inflight", name: "inflight-one", cwd: home, state: "live", cols: 80, rows: 24, labels: {} });
  });
  const { controller, info } = await startController(t, {
    home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env,
    interactiveDetachGraceMs: 100, terminalObserverKillGraceMs: 150,
  });
  const findTerminal = () => fake.readState().terminals.find((entry: { address: string }) => entry.address === "t-inflight");

  // Client aborts while the hello handshake is still pending.
  const abortOne = new AbortController();
  const pendingOne = fetch(`${info.url}/api/terminals/stream?id=t-inflight&mode=interactive`, {
    headers: { Authorization: `Bearer ${info.token}` }, signal: abortOne.signal,
  }).then(response => response.text()).catch(() => null);
  const firstPid = await waitForPid(pidFile);
  t.after(() => { if (processAlive(firstPid)) { try { process.kill(firstPid, "SIGKILL"); } catch { /* exited */ } } });
  abortOne.abort();
  await pendingOne;
  await waitForProcessExit(firstPid, 3500);
  assert.equal(findTerminal().state, "live");
  await waitFor(async () => fakeConnectProcessCount(fake.binDir), count => count === 0, 3000);
  assert.equal(fake.logs().filter(entry => entry.cmd === "connect-attach").length, 0, "aborted handshake must never complete attach");

  // Board stop while another handshake is pending must cancel and await it.
  rmSync(pidFile, { force: true });
  const abortTwo = new AbortController();
  const pendingTwo = fetch(`${info.url}/api/terminals/stream?id=t-inflight&mode=interactive`, {
    headers: { Authorization: `Bearer ${info.token}` }, signal: abortTwo.signal,
  }).then(response => response.text()).catch(() => null);
  const secondPid = await waitForPid(pidFile);
  t.after(() => { if (processAlive(secondPid)) { try { process.kill(secondPid, "SIGKILL"); } catch { /* exited */ } } });
  assert.notEqual(secondPid, firstPid);
  await controller.stop();
  assert.equal(processAlive(secondPid), false, "controller.stop must await in-flight attach cleanup");
  abortTwo.abort();
  await pendingTwo;
  await waitForProcessExit(secondPid, 3500);
  await waitFor(async () => fakeConnectProcessCount(fake.binDir), count => count === 0, 3000);
  assert.equal(findTerminal().state, "live");
  assert.equal(fake.logs().filter(entry => entry.cmd === "connect-attach").length, 0, "stopped handshake must never complete attach");
});

test("unified hc connect events.subscribe maintains terminal state, SSE, size, lease reclamation and delivery without polling forks", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const env = fake.env({ ...cleanEnv(), FAKE_HC_CONNECT_EVENTS: "1" });
  fake.update(state => {
    state.terminals.push(
      { address: "t-main", name: "main-one", agent: "pi", cwd: home, state: "live", status: { app: "pi", state: "working" }, cols: 132, rows: 43, labels: { bot: "worker" } },
      { address: "t-fin", name: "finished-one", agent: "bash", cwd: home, state: "finished", exit_code: 0, labels: {} },
      { address: "t-board", name: "board-svc", agent: "node", cwd: home, state: "live", labels: { kind: "board" } },
      { address: "remote/t9", name: "remote-one", agent: "pi", cwd: home, state: "live", labels: {} },
    );
  });
  const { controller, info } = await startController(t, {
    home, hcEnabled: true, pollIntervalMs: 50, deliveryIntervalMs: 5000, env,
  });
  const initial = await request(info, "/api/terminals?scope=all").then(response => response.json());
  assert.equal(initial.available, true);
  assert.equal(initial.events, true);
  assert.equal(initial.total, 2);
  const mainView = initial.terminals.find((terminal: { address: string }) => terminal.address === "t-main");
  assert.equal(mainView.agent, "pi");
  assert.equal(mainView.cols, 132);
  assert.equal(mainView.rows, 43);
  assert.equal(fakeConnectProcessCount(fake.binDir), 1, "one shared connect child serves events");
  fake.clearLogs();
  await new Promise(resolvePromise => setTimeout(resolvePromise, 250));
  assert.equal(fake.logs().filter(entry => entry.cmd === "ls" || entry.cmd === "get").length, 0,
    "subscribed unified mode suppresses the periodic hc ls/get polling");

  const sse = await openSse(info, "/api/events");
  t.after(() => sse.close());
  await sse.nextEvent("terminals", frame => (frame.json as { terminals?: Array<{ address: string }> }).terminals?.some(terminal => terminal.address === "t-main") === true);
  fake.update(state => {
    state.terminals.push({ address: "t-new", name: "new-one", agent: "pi", cwd: home, state: "live", status: { app: "pi", state: "done" }, cols: 100, rows: 30, labels: {} });
  });
  await sse.nextEvent("terminals", frame => (frame.json as { terminals?: Array<{ address: string }> }).terminals?.some(terminal => terminal.address === "t-new") === true, 3000);
  fake.update(state => {
    const terminal = state.terminals.find((entry: { address: string }) => entry.address === "t-new");
    terminal.labels = { bot: "labeled" };
    terminal.status = { app: "pi", state: "working" };
  });
  await sse.nextEvent("terminals", frame => {
    const terminal = (frame.json as { terminals?: Array<{ address: string; labels?: Record<string, string>; status?: string | null }> })
      .terminals?.find(entry => entry.address === "t-new");
    return terminal?.labels?.bot === "labeled" && terminal?.status === "working";
  }, 3000);

  const observe = await openSse(info, "/api/terminals/stream?id=t-main&history=50");
  t.after(() => observe.close());
  const meta = await observe.nextEvent("meta");
  assert.equal((meta.json as { mode: string }).mode, "live");
  fake.update(state => {
    const terminal = state.terminals.find((entry: { address: string }) => entry.address === "t-main");
    terminal.cols = 140;
    terminal.rows = 50;
  });
  const size = await observe.nextEvent("size", frame => (frame.json as { cols?: number; rows?: number }).cols === 140, 3000);
  assert.deepEqual(size.json, { id: "t-main", cols: 140, rows: 50 });

  fake.update(state => {
    state.terminals.push({ address: "t-remove", name: "remove-one", agent: "pi", cwd: home, state: "live", cols: 80, rows: 24, labels: {} });
  });
  await sse.nextEvent("terminals", frame => (frame.json as { terminals?: Array<{ address: string }> }).terminals?.some(terminal => terminal.address === "t-remove") === true, 3000);
  fake.update(state => {
    state.terminals = state.terminals.filter((terminal: { address: string }) => terminal.address !== "t-remove");
  });
  await sse.nextEvent("terminals", frame => (frame.json as { terminals?: Array<{ address: string }> }).terminals?.some(terminal => terminal.address === "t-remove") === false, 3000);

  fake.update(state => {
    state.missedToken = 1;
    const terminal = state.terminals.find((entry: { address: string }) => entry.address === "t-main");
    terminal.cols = 133;
    terminal.rows = 44;
    state.staleEventToken = 1;
    state.staleEventSeq = 1;
    state.staleEvent = {
      type: "created",
      terminal: "t-stale",
      data: { address: "t-stale", name: "stale-one", cwd: home, state: "live", cols: 80, rows: 24, labels: {} },
    };
  });
  await sse.nextEvent("terminals", frame => {
    const terminal = (frame.json as { terminals?: Array<{ address: string; cols?: number; rows?: number }> }).terminals
      ?.find(entry => entry.address === "t-main");
    return terminal?.cols === 133 && terminal?.rows === 44;
  }, 3000);
  await new Promise(resolvePromise => setTimeout(resolvePromise, 250));
  const afterMissed = await request(info, "/api/terminals?scope=all").then(response => response.json());
  assert.equal(afterMissed.terminals.some((terminal: { address: string }) => terminal.address === "t-stale"), false,
    "events at or below the missed snapshot seq are ignored");
  fake.update(state => {
    const terminal = state.terminals.find((entry: { address: string }) => entry.address === "t-main");
    terminal.labels = { ...(terminal.labels || {}), afterMissed: "yes" };
  });
  await sse.nextEvent("terminals", frame => {
    const terminal = (frame.json as { terminals?: Array<{ address: string; labels?: Record<string, string> }> }).terminals
      ?.find(entry => entry.address === "t-main");
    return terminal?.labels?.afterMissed === "yes";
  }, 3000);

  fake.update(state => {
    const terminal = state.terminals.find((entry: { address: string }) => entry.address === "t-main");
    terminal.keep = true;
    state.injectEventToken = 1;
    state.injectEvent = { type: "lost", terminal: "t-main", data: { reason: "holder_lost" } };
  });
  await new Promise(resolvePromise => setTimeout(resolvePromise, 160));
  const afterMetadataEvents = await request(info, "/api/terminals?scope=all").then(response => response.json());
  const metadataView = afterMetadataEvents.terminals.find((terminal: { address: string }) => terminal.address === "t-main");
  assert.equal(metadataView?.state, "live", "keep/lost metadata events merge without removing or finishing the terminal");
  assert.equal(afterMetadataEvents.terminals.filter((terminal: { address: string }) => terminal.address === "t-main").length, 1);

  await request(info, "/api/sessions/acquire", {
    method: "POST", body: JSON.stringify({ sessionId: "s-events", hcTerminal: "t-new", home }),
  });
  assert.equal((await request(info, "/api/health").then(response => response.json())).activeSessions, 1);
  fake.update(state => {
    const terminal = state.terminals.find((entry: { address: string }) => entry.address === "t-new");
    terminal.state = "finished";
    terminal.reason = "exited";
    terminal.exit_code = 0;
  });
  await waitFor(async () => (await request(info, "/api/health").then(response => response.json())).activeSessions, value => value === 0, 3000);

  const item = createBoardItem({
    home, title: "Unified delivery", scope: "unified", replyTo: "t-main",
    fields: [parseFieldSpec("note:text:Note:required")], env,
  });
  await request(info, "/api/items/submit", {
    method: "POST", body: JSON.stringify({ home, id: item.id, answers: { note: "go" } }),
  });
  await waitFor(async () => {
    const data = await request(info, "/api/items").then(response => response.json());
    return data.items.find((entry: { id: string }) => entry.id === item.id)?.delivery?.status;
  }, status => status === "delivering", 2500);
  const deliveredAfter = Date.now();
  fake.update(state => {
    const terminal = state.terminals.find((entry: { address: string }) => entry.address === "t-main");
    terminal.status = { app: "antigravity", state: "done", title: "Finished turn" };
  });
  await waitFor(async () => {
    const data = await request(info, "/api/items").then(response => response.json());
    return data.items.find((entry: { id: string }) => entry.id === item.id)?.delivery?.status;
  }, status => status === "delivered", 2000);
  assert.ok(Date.now() - deliveredAfter < 2000, "status event schedules ask delivery before the 5s delivery interval");
  assert.ok(fake.logs().some(entry => entry.cmd === "send-delivered" && entry.target === "t-main"));
  const afterStatusList = await request(info, "/api/terminals?scope=all").then(response => response.json());
  const mainAfterStatus = afterStatusList.terminals.find((entry: { address: string }) => entry.address === "t-main");
  assert.equal(mainAfterStatus?.state, "live", "flat hc status event must preserve terminal.state as live");
  assert.equal(mainAfterStatus?.status, "done", "flat hc status event must update terminal.status");
  assert.equal(mainAfterStatus?.group, "idle", "live terminal with done agent status must stay idle, not finished");
  const interactiveAfterStatus = await openSse(info, "/api/terminals/stream?id=t-main&history=10&mode=interactive&cols=100&rows=30");
  t.after(() => interactiveAfterStatus.close());
  const interactiveMeta = await interactiveAfterStatus.nextEvent("meta");
  assert.equal((interactiveMeta.json as { mode: string }).mode, "interactive");
  assert.equal((interactiveMeta.json as { state: string }).state, "live");
  interactiveAfterStatus.close();
  assert.equal(fakeConnectProcessCount(fake.binDir), 1);
  await controller.stop();
  await waitFor(async () => fakeConnectProcessCount(fake.binDir), count => count === 0, 3000);
});

test("unified client serves read, kill, rm, interrupt and concurrent interactive/observe streams over one connect child", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const env = fake.env({
    ...cleanEnv(),
    FAKE_HC_CONNECT_EVENTS: "1",
    FAKE_HC_CONNECT_ECHO: "1",
    FAKE_HC_CONNECT_INITIAL: "READY\r\n",
    FAKE_HC_CONNECT_RESIZE_NOTIFY: "1",
  });
  fake.update(state => {
    state.terminals.push(
      { address: "t-read", name: "read-one", agent: "pi", cwd: home, state: "live", cols: 100, rows: 30, labels: {}, output: "unified read text" },
      { address: "t-kill", name: "kill-one", agent: "pi", cwd: home, state: "live", cols: 80, rows: 24, labels: {} },
      { address: "t-rm", name: "rm-one", agent: "bash", cwd: home, state: "finished", exit_code: 0, labels: {} },
      { address: "t-int", name: "int-one", agent: "pi", cwd: home, state: "live", cols: 80, rows: 24, labels: {} },
      { address: "t-stream", name: "stream-one", agent: "pi", cwd: home, state: "live", cols: 100, rows: 30, labels: {} },
      { address: "t-obs", name: "observe-one", agent: "pi", cwd: home, state: "live", cols: 92, rows: 29, labels: {} },
    );
  });
  const { controller, info } = await startController(t, {
    home, hcEnabled: true, pollIntervalMs: 50, deliveryIntervalMs: 5000, env,
    interactiveDetachGraceMs: 100, terminalObserverKillGraceMs: 200,
  });
  fake.clearLogs();
  const post = (path: string, body: unknown) => request(info, path, {
    method: "POST", headers: { Origin: info.url, "Sec-Fetch-Site": "same-origin" }, body: JSON.stringify(body),
  });

  const read = await request(info, "/api/terminals/read?id=t-read&lines=25").then(response => response.json());
  assert.equal(read.output, "unified read text");
  assert.equal(read.complete, true);
  assert.equal(read.cols, 100);
  assert.equal(read.rows, 30);
  assert.ok(fake.logs().some(entry => entry.cmd === "connect-read" && entry.terminal === "t-read" && entry.lines === 25));
  assert.equal(fake.logs().filter(entry => entry.cmd === "get" || entry.cmd === "read").length, 0, "read uses the shared client without CLI forks");

  assert.equal((await post("/api/terminals/kill", { id: "t-kill" })).status, 200);
  assert.equal(fake.readState().terminals.find((entry: { address: string }) => entry.address === "t-kill").state, "finished");
  assert.equal((await post("/api/terminals/rm", { id: "t-rm" })).status, 200);
  assert.equal(fake.readState().terminals.some((entry: { address: string }) => entry.address === "t-rm"), false);
  assert.ok(fake.logs().some(entry => entry.cmd === "connect-kill" && entry.terminal === "t-kill"));
  assert.ok(fake.logs().some(entry => entry.cmd === "connect-rm" && entry.terminal === "t-rm"));
  assert.equal(fake.logs().filter(entry => entry.cmd === "kill" || entry.cmd === "rm").length, 0, "kill/rm use the shared client without CLI forks");

  const interruptResponse = await post("/api/terminals/interrupt", { id: "t-int" });
  assert.equal(interruptResponse.status, 200);
  assert.deepEqual(await interruptResponse.json(), { ok: true, id: "t-int", result: { key: "ctrl+c", outcome: "stopped" } });
  assert.equal(fake.readState().terminals.find((entry: { address: string }) => entry.address === "t-int").state, "live");
  assert.ok(fake.logs().some(entry => entry.cmd === "connect-interrupt" && entry.terminal === "t-int" && entry.timeout === 5));

  const interactive = await openSse(info, "/api/terminals/stream?id=t-stream&mode=interactive&history=10&cols=100&rows=30");
  t.after(() => interactive.close());
  const interactiveMeta = await interactive.nextEvent("meta");
  const metaJson = interactiveMeta.json as { mode: string; streamId: string; cols: number; rows: number };
  assert.equal(metaJson.mode, "interactive");
  assert.equal(metaJson.cols, 100);
  assert.equal(metaJson.rows, 30);
  assert.match(metaJson.streamId, /^[A-Za-z0-9_-]{16,}$/);
  await interactive.nextEvent("chunk", frame => Buffer.from((frame.json as { data: string }).data, "base64").toString("utf8").includes("READY"));
  const observe = await openSse(info, "/api/terminals/stream?id=t-obs&history=10");
  t.after(() => observe.close());
  const observeMeta = await observe.nextEvent("meta");
  assert.equal((observeMeta.json as { mode: string }).mode, "live");
  assert.equal((observeMeta.json as { cols: number }).cols, 92);
  assert.equal((observeMeta.json as { rows: number }).rows, 29);
  await observe.nextEvent("chunk", frame => Buffer.from((frame.json as { data: string }).data, "base64").toString("utf8").includes("READY"));

  const streamId = metaJson.streamId;
  assert.equal((await post("/api/terminals/input", { streamId, data: Buffer.from("shared-input").toString("base64") })).status, 200);
  await interactive.nextEvent("chunk", frame => Buffer.from((frame.json as { data: string }).data, "base64").toString("utf8").includes("ECHO:shared-input"));
  assert.equal((await post("/api/terminals/resize", { streamId, cols: 120, rows: 40 })).status, 200);
  await waitFor(async () => {
    const entry = fake.readState().terminals.find((terminal: { address: string }) => terminal.address === "t-stream");
    return entry.cols === 120 && entry.rows === 40;
  }, value => value === true, 3000);
  await interactive.nextEvent("size", frame => (frame.json as { cols?: number }).cols === 120, 3000);

  const attachLogs = fake.logs().filter(entry => entry.cmd === "connect-attach");
  assert.equal(attachLogs.length, 2, "both streams reuse the shared connection");
  assert.notEqual(attachLogs[0].channel, attachLogs[1].channel);
  assert.equal(fake.logs().filter(entry => entry.cmd === "attach").length, 0, "observe stream uses the shared client instead of spawning hc attach");
  assert.equal(fakeConnectProcessCount(fake.binDir), 1, "only one hc connect child serves all streams");

  interactive.close();
  await waitFor(async () => fake.logs().some(entry => entry.cmd === "connect-frame" && entry.kind === 2 && entry.channel === attachLogs[0].channel), value => value === true, 3000);
  assert.equal(fakeConnectProcessCount(fake.binDir), 1, "closing one stream keeps the shared connect child");
  fake.update(state => {
    const terminal = state.terminals.find((entry: { address: string }) => entry.address === "t-obs");
    terminal.cols = 99;
    terminal.rows = 33;
  });
  await observe.nextEvent("size", frame => (frame.json as { cols?: number }).cols === 99, 3000);
  observe.close();
  await waitFor(async () => fake.logs().some(entry => entry.cmd === "connect-frame" && entry.kind === 2 && entry.channel === attachLogs[1].channel), value => value === true, 3000);
  await controller.stop();
  await waitFor(async () => fakeConnectProcessCount(fake.binDir), count => count === 0, 3000);
});

test("POST /api/terminals/interrupt enforces auth, CSRF, manageability, finished state and hc availability", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const env = fake.env({ ...cleanEnv(), FAKE_HC_CONNECT_EVENTS: "1" });
  fake.update(state => {
    state.terminals.push(
      { address: "t-live", name: "live-one", agent: "pi", cwd: home, state: "live", cols: 80, rows: 24, labels: {} },
      { address: "t-fin", name: "fin-one", agent: "bash", cwd: home, state: "finished", exit_code: 0, labels: {} },
      { address: "t-board", name: "board-svc", agent: "node", cwd: home, state: "live", labels: { kind: "board" } },
      { address: "t-link", name: "link-svc", agent: "node", cwd: home, state: "live", labels: { kind: "board-link" } },
      { address: "machine/remote", name: "remote-one", agent: "pi", cwd: home, state: "live", labels: {} },
    );
  });
  const { controller, info } = await startController(t, {
    home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env,
  });
  const post = (body: unknown, headers: Record<string, string> = { Origin: info.url, "Sec-Fetch-Site": "same-origin" }) =>
    request(info, "/api/terminals/interrupt", { method: "POST", body: JSON.stringify(body), headers });
  const unauth = await fetch(`${info.url}/api/terminals/interrupt`, {
    method: "POST", headers: { Origin: info.url, "Content-Type": "application/json" }, body: JSON.stringify({ id: "t-live" }),
  });
  assert.equal(unauth.status, 401);
  assert.equal((await post({ id: "t-live" }, { Origin: "https://evil.example", "Sec-Fetch-Site": "same-origin" })).status, 403);
  assert.equal((await post({ id: "t-live" }, { "Sec-Fetch-Site": "cross-site" })).status, 403);
  assert.equal((await post({ id: "bad id" })).status, 400);
  assert.equal((await post({ id: "machine/remote" })).status, 400);
  assert.equal((await post({ id: "t-board" })).status, 403);
  assert.equal((await post({ id: "t-link" })).status, 403);
  assert.equal((await post({ id: "t-missing" })).status, 404);
  assert.equal((await post({ id: "t-fin" })).status, 409);
  const ok = await post({ id: "t-live" });
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { ok: true, id: "t-live", result: { key: "ctrl+c", outcome: "stopped" } });
  assert.equal(fakeConnectProcessCount(fake.binDir), 1);
  await controller.stop();
  await waitFor(async () => fakeConnectProcessCount(fake.binDir), count => count === 0, 3000);

  const endedFixture = fixture(t);
  const endedFake = installFakeHc(endedFixture.root);
  const endedEnv = endedFake.env({ ...cleanEnv(), FAKE_HC_CONNECT_EVENTS: "1", FAKE_HC_CONNECT_INTERRUPT_ERROR: "finished" });
  endedFake.update(state => {
    state.terminals.push({ address: "t-race", name: "race-one", agent: "pi", cwd: endedFixture.home, state: "live", cols: 80, rows: 24, labels: {} });
  });
  const ended = await startController(t, {
    home: endedFixture.home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env: endedEnv,
  });
  const race = await request(ended.info, "/api/terminals/interrupt", {
    method: "POST", headers: { Origin: ended.info.url }, body: JSON.stringify({ id: "t-race" }),
  });
  assert.equal(race.status, 409);
  await ended.controller.stop();

  const disabledFixture = fixture(t);
  const disabled = await startController(t, { home: disabledFixture.home, hcEnabled: false, env: cleanEnv() });
  const disabledRes = await request(disabled.info, "/api/terminals/interrupt", {
    method: "POST", headers: { Origin: disabled.info.url }, body: JSON.stringify({ id: "t-live" }),
  });
  assert.equal(disabledRes.status, 503);

  const missingFixture = fixture(t);
  const emptyBin = join(missingFixture.root, "empty-bin");
  mkdirSync(emptyBin, { recursive: true });
  const missingEnv = { ...cleanEnv(), PATH: emptyBin };
  const missing = await startController(t, { home: missingFixture.home, hcEnabled: true, env: missingEnv });
  const unavailable = await request(missing.info, "/api/terminals/interrupt", {
    method: "POST", headers: { Origin: missing.info.url }, body: JSON.stringify({ id: "t-live" }),
  });
  assert.equal(unavailable.status, 503);
});

test("POST /api/terminals/interrupt falls back to hc interrupt CLI with timeout 5 and JSON output", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const env = attachTestEnv(fake, { FAKE_HC_INTERRUPT_OUTCOME: "still_working" });
  fake.update(state => {
    state.terminals.push(
      { address: "t-cli", name: "cli-one", agent: "pi", cwd: home, state: "live", cols: 80, rows: 24, labels: {} },
      { address: "t-cli-fin", name: "cli-fin", agent: "bash", cwd: home, state: "finished", exit_code: 0, labels: {} },
    );
  });
  const { controller, info } = await startController(t, {
    home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env,
  });
  const post = (body: unknown) => request(info, "/api/terminals/interrupt", {
    method: "POST", headers: { Origin: info.url, "Sec-Fetch-Site": "same-origin" }, body: JSON.stringify(body),
  });
  const ok = await post({ id: "t-cli" });
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { ok: true, id: "t-cli", result: { key: "ctrl+c", outcome: "still_working" } });
  const interruptLogs = fake.logs().filter(entry => entry.cmd === "interrupt");
  const interruptLog = interruptLogs.find(entry => entry.fake !== true);
  const wrapperLog = interruptLogs.find(entry => entry.fake === true);
  assert.ok(interruptLog, "CLI fallback invokes hc interrupt");
  assert.equal(interruptLog.target, "t-cli");
  assert.equal(interruptLog.timeout, "5");
  assert.ok(wrapperLog?.args.includes("--json"));
  assert.equal(wrapperLog?.args[wrapperLog.args.indexOf("--timeout") + 1], "5");
  assert.equal(fake.readState().terminals.find((entry: { address: string }) => entry.address === "t-cli").state, "live");
  assert.equal((await post({ id: "t-cli-fin" })).status, 409);
  assert.equal((await post({ id: "t-none" })).status, 404);
  await controller.stop();
});

test("controller.stop sends CLOSE and waits graceful detach on open unified streams before terminating hc connect", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const env = fake.env({
    ...cleanEnv(),
    FAKE_HC_CONNECT_EVENTS: "1",
    FAKE_HC_CONNECT_ECHO: "1",
    FAKE_HC_CONNECT_INITIAL: "READY\r\n",
    FAKE_HC_CONNECT_CLOSE_DELAY_MS: "100",
  });
  fake.update(state => {
    state.terminals.push({ address: "t-stop", name: "stop-one", agent: "pi", cwd: home, state: "live", cols: 90, rows: 28, labels: {} });
  });
  const { controller, info } = await startController(t, {
    home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env,
    interactiveDetachGraceMs: 220, terminalObserverKillGraceMs: 200,
  });
  const stream = await openSse(info, "/api/terminals/stream?id=t-stop&mode=interactive&history=10&cols=100&rows=30");
  t.after(() => stream.close());
  const meta = await stream.nextEvent("meta");
  assert.equal((meta.json as { mode: string }).mode, "interactive");
  await stream.nextEvent("chunk", frame => Buffer.from((frame.json as { data: string }).data, "base64").toString("utf8").includes("READY"));
  const attachLog = fake.logs().find(entry => entry.cmd === "connect-attach");
  assert.ok(attachLog);
  assert.equal(fake.readState().terminals.find((entry: { address: string }) => entry.address === "t-stop").cols, 100);

  await controller.stop();
  const terminal = fake.readState().terminals.find((entry: { address: string }) => entry.address === "t-stop");
  assert.equal(terminal.state, "live");
  assert.equal(terminal.cols, 90, "graceful CLOSE restores the target viewport before SIGTERM");
  assert.equal(terminal.rows, 28);
  assert.ok(fake.logs().some(entry => entry.cmd === "connect-frame" && entry.kind === 2 && entry.channel === attachLog.channel));
  await waitFor(async () => fakeConnectProcessCount(fake.binDir), count => count === 0, 3000);
});

test("unified terminal lookup maps RPC failures and updates the resolved address on cache misses", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const env = fake.env({ ...cleanEnv(), FAKE_HC_CONNECT_EVENTS: "1" });
  fake.update(state => {
    state.terminals.push(
      { address: "t-hidden-kill", name: "hidden-kill", agent: "pi", cwd: home, state: "live", cols: 80, rows: 24, labels: {}, skipSubscribe: true },
      { address: "t-hidden-rm", name: "hidden-rm", agent: "bash", cwd: home, state: "finished", exit_code: 0, labels: {}, skipSubscribe: true },
    );
  });
  const { controller, info } = await startController(t, {
    home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env,
  });
  const post = (path: string, body: unknown) => request(info, path, {
    method: "POST", headers: { Origin: info.url, "Sec-Fetch-Site": "same-origin" }, body: JSON.stringify(body),
  });
  assert.equal((await post("/api/terminals/kill", { id: "hidden-kill" })).status, 200);
  let listed = await request(info, "/api/terminals?scope=all").then(response => response.json());
  const killedView = listed.terminals.find((terminal: { address: string }) => terminal.address === "t-hidden-kill");
  assert.equal(killedView?.state, "finished");
  assert.equal(listed.terminals.some((terminal: { address: string }) => terminal.address === "hidden-kill"), false,
    "kill updates liveTerminals by the resolved address, not the name input");
  assert.equal((await post("/api/terminals/rm", { id: "hidden-rm" })).status, 200);
  listed = await request(info, "/api/terminals?scope=all").then(response => response.json());
  assert.equal(listed.terminals.some((terminal: { address: string }) => terminal.address === "t-hidden-rm" || terminal.address === "hidden-rm"), false);
  await controller.stop();

  const errFixture = fixture(t);
  const errFake = installFakeHc(errFixture.root);
  const errEnv = errFake.env({ ...cleanEnv(), FAKE_HC_CONNECT_EVENTS: "1", FAKE_HC_CONNECT_GET_ERROR: "unavailable" });
  errFake.update(state => {
    state.terminals.push({ address: "t-known", name: "known-one", agent: "pi", cwd: errFixture.home, state: "live", cols: 80, rows: 24, labels: {} });
  });
  const err = await startController(t, {
    home: errFixture.home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env: errEnv,
  });
  const errPost = (path: string, body: unknown) => request(err.info, path, {
    method: "POST", headers: { Origin: err.info.url, "Sec-Fetch-Site": "same-origin" }, body: JSON.stringify(body),
  });
  assert.equal((await errPost("/api/terminals/kill", { id: "t-missing" })).status, 503,
    "non-not_found RPC errors keep their status instead of becoming 404");
  assert.equal((await errPost("/api/terminals/rm", { id: "t-missing" })).status, 503);
  await err.controller.stop();
});

test("cancelling a stream during initial subscribe keeps the shared client connected for later polling-free operation", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const env = fake.env({
    ...cleanEnv(),
    FAKE_HC_CONNECT_EVENTS: "1",
    FAKE_HC_CONNECT_HELLO_DELAY_MS: "180",
  });
  fake.update(state => {
    state.terminals.push({ address: "t-boot", name: "boot-one", agent: "pi", cwd: home, state: "live", cols: 90, rows: 28, labels: {} });
  });
  const controller = createBoardServer({
    home, host: "127.0.0.1", port: 0, hcEnabled: true, pollIntervalMs: 50, deliveryIntervalMs: 5000, env,
  });
  t.after(async () => { await controller.stop(); });
  const startPromise = controller.start();
  const serverFile = join(home, ".herdr-bots", "runtime", "board", "server.json");
  await waitFor(async () => existsSync(serverFile), value => value === true, 2000);
  const bootInfo = readBoardServerInfo(home);
  assert.ok(bootInfo);
  const abort = new AbortController();
  const streamPromise = fetch(`${bootInfo.url}/api/terminals/stream?id=t-boot&mode=interactive&cols=80&rows=24`, {
    headers: { Authorization: `Bearer ${bootInfo.token}` }, signal: abort.signal,
  }).then(response => response.text()).catch(() => null);
  await new Promise(resolvePromise => setTimeout(resolvePromise, 30));
  abort.abort();
  await streamPromise;
  await startPromise;

  const listed = await request(bootInfo, "/api/terminals?scope=all").then(response => response.json());
  assert.equal(listed.available, true);
  assert.equal(listed.events, true);
  assert.ok(listed.terminals.some((terminal: { address: string; state: string }) => terminal.address === "t-boot" && terminal.state === "live"));
  assert.equal(fakeConnectProcessCount(fake.binDir), 1, "the shared client survives a stream cancelled during its initial subscribe");
  fake.clearLogs();
  await new Promise(resolvePromise => setTimeout(resolvePromise, 220));
  assert.equal(fake.logs().filter(entry => entry.cmd === "ls" || entry.cmd === "get").length, 0,
    "the board stays in unified mode without resuming CLI polling");
});

test("late subscribe reply after the startup timeout falls back cleanly to CLI polling without mixed unified state", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const env = fake.env({
    ...cleanEnv(),
    FAKE_HC_CONNECT_EVENTS: "1",
    FAKE_HC_CONNECT_SUBSCRIBE_DELAY_MS: "380",
    FAKE_HC_CONNECT_IGNORE_TERM: "1",
  });
  fake.update(state => {
    state.terminals.push({ address: "t-late-start", name: "late-start", agent: "pi", cwd: home, state: "live", cols: 90, rows: 28, labels: {} });
  });
  const { controller, info } = await startController(t, {
    home, hcEnabled: true, pollIntervalMs: 50, deliveryIntervalMs: 5000, env,
    terminalObserverKillGraceMs: 300,
  });
  assert.equal(fakeConnectProcessCount(fake.binDir), 0, "timed-out initial connect child is reaped");
  assert.ok(fake.logs().some(entry => entry.cmd === "events"), "CLI events fallback starts when the initial subscribe times out");
  const listed = await request(info, "/api/terminals?scope=all").then(response => response.json());
  assert.equal(listed.available, true);
  assert.ok(listed.terminals.some((terminal: { address: string }) => terminal.address === "t-late-start"));
  fake.clearLogs();
  await new Promise(resolvePromise => setTimeout(resolvePromise, 180));
  assert.ok(fake.logs().some(entry => entry.cmd === "ls" || entry.cmd === "get"),
    "CLI fallback polling stays active instead of leaving a closed shared client in unified mode");
  assert.ok(fake.logs().some(entry => entry.cmd === "ls" && entry.args.includes("--all")), "fallback snapshot uses hc ls --all");
  await controller.stop();
});

test("snapshot hydration precedes events decoded from the same subscribe stdout chunk in unified mode", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const env = fake.env({
    ...cleanEnv(),
    FAKE_HC_CONNECT_EVENTS: "1",
    FAKE_HC_CONNECT_SUBSCRIBE_IMMEDIATE_EVENT: "1",
  });
  fake.update(state => {
    state.terminals.push({ address: "t-base", name: "base-one", agent: "pi", cwd: home, state: "live", cols: 90, rows: 28, labels: {} });
  });
  const { controller, info } = await startController(t, {
    home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env,
  });
  const listed = await request(info, "/api/terminals?scope=all").then(response => response.json());
  const addresses = listed.terminals.map((terminal: { address: string }) => terminal.address);
  assert.ok(addresses.includes("t-base"));
  assert.ok(addresses.includes("t-immediate"), "event from the same chunk must not be overwritten by the snapshot");
  await controller.stop();
});

test("stop during the startup probe returns cleanly without starting hc events, timers or child processes", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const env = fake.env({
    ...cleanEnv(),
    FAKE_HC_CONNECT_EVENTS: "1",
    FAKE_HC_CONNECT_HELLO_DELAY_MS: "150",
  });
  fake.update(state => {
    state.terminals.push({ address: "t-stop-start", name: "stop-start", agent: "pi", cwd: home, state: "live", cols: 80, rows: 24, labels: {} });
  });
  const controller = createBoardServer({
    home, host: "127.0.0.1", port: 0, hcEnabled: true, pollIntervalMs: 40, deliveryIntervalMs: 5000, env,
  });
  const startPromise = controller.start();
  const serverFile = join(home, ".herdr-bots", "runtime", "board", "server.json");
  await waitFor(async () => existsSync(serverFile), value => value === true, 2000);
  await controller.stop();
  await startPromise;
  fake.clearLogs();
  await new Promise(resolvePromise => setTimeout(resolvePromise, 220));
  assert.equal(fake.logs().some(entry => entry.cmd === "events"), false, "stop during startup must not spawn hc events");
  assert.equal(fake.logs().filter(entry => entry.cmd === "ls" || entry.cmd === "get").length, 0, "stop during startup must not start CLI pollers");
  assert.equal(fakeConnectProcessCount(fake.binDir), 0, "the startup probe child is reaped");
  assert.equal(existsSync(serverFile), false);
});

test("unified interactive attach RPC failure falls back to the CLI observe stream", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const raw = Buffer.from("FALLBACK_READY\r\n");
  const env = fake.env({
    ...cleanEnv(),
    FAKE_HC_CONNECT_EVENTS: "1",
    FAKE_HC_CONNECT_ATTACH_ERROR: "finished",
    FAKE_HC_ATTACH_CHUNKS_B64: raw.toString("base64"),
    FAKE_HC_ATTACH_EXIT_CODE: "0",
  });
  fake.update(state => {
    state.terminals.push({ address: "t-fb-rpc", name: "fb-rpc", agent: "pi", cwd: home, state: "live", cols: 90, rows: 28, labels: {} });
  });
  const { info } = await startController(t, {
    home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env,
  });
  const { events } = await fullStream(info, "/api/terminals/stream?id=t-fb-rpc&mode=interactive&cols=100&rows=30");
  const meta = events.find(frame => frame.event === "meta")?.json as Record<string, unknown>;
  assert.equal(meta.mode, "live");
  assert.equal(meta.streamId, null);
  assert.match(String(meta.fallbackReason), /finished/i);
  assert.equal(meta.cols, 90);
  assert.equal(meta.rows, 28);
  const decoded = Buffer.concat(events.filter(frame => frame.event === "chunk").map(frame => Buffer.from((frame.json as { data: string }).data, "base64")));
  assert.deepEqual(decoded, raw);
  const attachLog = fake.logs().find(entry => entry.cmd === "attach");
  assert.ok(attachLog?.args.includes("--observe"));
});

test("unified kill returns 502 without CLI retry when the RPC outcome is unknown", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const env = fake.env({
    ...cleanEnv(),
    FAKE_HC_CONNECT_EVENTS: "1",
    FAKE_HC_CONNECT_DROP_ON_METHOD: "terminal.kill",
  });
  fake.update(state => {
    state.terminals.push({ address: "t-unk-kill", name: "unk-kill", agent: "pi", cwd: home, state: "live", cols: 80, rows: 24, labels: {} });
  });
  const { controller, info } = await startController(t, {
    home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env,
  });
  fake.clearLogs();
  const response = await request(info, "/api/terminals/kill", {
    method: "POST", headers: { Origin: info.url, "Sec-Fetch-Site": "same-origin" }, body: JSON.stringify({ id: "t-unk-kill" }),
  });
  assert.equal(response.status, 502);
  assert.match(String((await response.json()).error), /outcome unknown/i);
  assert.equal(fake.logs().filter(entry => entry.cmd === "kill").length, 0, "unknown RPC outcome must not repeat kill through the CLI");
  await controller.stop();
});

test("unified interrupt returns 502 without CLI retry when the RPC outcome is unknown", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const env = fake.env({
    ...cleanEnv(),
    FAKE_HC_CONNECT_EVENTS: "1",
    FAKE_HC_CONNECT_DROP_ON_METHOD: "terminal.interrupt",
  });
  fake.update(state => {
    state.terminals.push({ address: "t-unk-int", name: "unk-int", agent: "pi", cwd: home, state: "live", cols: 80, rows: 24, labels: {} });
  });
  const { controller, info } = await startController(t, {
    home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env,
  });
  fake.clearLogs();
  const response = await request(info, "/api/terminals/interrupt", {
    method: "POST", headers: { Origin: info.url, "Sec-Fetch-Site": "same-origin" }, body: JSON.stringify({ id: "t-unk-int" }),
  });
  assert.equal(response.status, 502);
  assert.match(String((await response.json()).error), /outcome unknown/i);
  assert.equal(fake.logs().filter(entry => entry.cmd === "interrupt").length, 0, "unknown RPC outcome must not repeat interrupt through the CLI");
  await controller.stop();
});

test("terminal management during reconnect uses CLI lookup instead of the stale unified cache", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const pidFile = join(root, "reconnect-cache.pid");
  const env = fake.env({
    ...cleanEnv(),
    FAKE_HC_CONNECT_EVENTS: "1",
    FAKE_HC_CONNECT_PID_FILE: pidFile,
  });
  fake.update(state => {
    state.terminals.push({ address: "t-gone", name: "gone-one", agent: "pi", cwd: home, state: "live", cols: 80, rows: 24, labels: {} });
  });
  const { controller, info } = await startController(t, {
    home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env,
  });
  const connectPid = await waitForPid(pidFile);
  t.after(() => { if (processAlive(connectPid)) { try { process.kill(connectPid, "SIGKILL"); } catch { /* exited */ } } });
  process.kill(connectPid, "SIGKILL");
  await waitForProcessExit(connectPid, 2000);
  await new Promise(resolvePromise => setTimeout(resolvePromise, 20));
  fake.update(state => {
    state.terminals = state.terminals.filter((terminal: { address: string }) => terminal.address !== "t-gone");
  });
  const response = await request(info, "/api/terminals/kill", {
    method: "POST", headers: { Origin: info.url, "Sec-Fetch-Site": "same-origin" }, body: JSON.stringify({ id: "t-gone" }),
  });
  assert.equal(response.status, 404, "CLI lookup during reconnect must report the removed terminal instead of trusting stale cache");
  await controller.stop();
});

test("session leases acquired during reconnect are not reclaimed from the stale unified cache", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const pidFile = join(root, "reconnect-lease.pid");
  const env = fake.env({
    ...cleanEnv(),
    FAKE_HC_CONNECT_EVENTS: "1",
    FAKE_HC_CONNECT_PID_FILE: pidFile,
  });
  fake.update(state => {
    state.terminals.push({ address: "t-old", name: "old-one", agent: "pi", cwd: home, state: "live", cols: 80, rows: 24, labels: {} });
  });
  const { controller, info } = await startController(t, {
    home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, sessionSweepIntervalMs: 40, env,
  });
  const connectPid = await waitForPid(pidFile);
  t.after(() => { if (processAlive(connectPid)) { try { process.kill(connectPid, "SIGKILL"); } catch { /* exited */ } } });
  process.kill(connectPid, "SIGKILL");
  await waitForProcessExit(connectPid, 2000);
  await new Promise(resolvePromise => setTimeout(resolvePromise, 20));
  fake.update(state => {
    state.terminals.push({ address: "t-new-lease", name: "new-lease", agent: "pi", cwd: home, state: "live", cols: 80, rows: 24, labels: {} });
  });
  const acquired = await request(info, "/api/sessions/acquire", {
    method: "POST", body: JSON.stringify({ sessionId: "s-reconnect", hcTerminal: "t-new-lease", home }),
  });
  assert.equal(acquired.status, 200);
  await new Promise(resolvePromise => setTimeout(resolvePromise, 140));
  const health = await request(info, "/api/health").then(response => response.json());
  assert.equal(health.activeSessions, 1, "reconnect-window leases must be checked against live CLI state, not the stale snapshot");
  await controller.stop();
});

test("terminal stream lookup during reconnect uses CLI instead of the stale unified cache", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const pidFile = join(root, "reconnect-stream.pid");
  const env = fake.env({
    ...cleanEnv(),
    FAKE_HC_CONNECT_EVENTS: "1",
    FAKE_HC_CONNECT_PID_FILE: pidFile,
  });
  fake.update(state => {
    state.terminals.push({ address: "t-stream-gone", name: "stream-gone", agent: "pi", cwd: home, state: "live", cols: 80, rows: 24, labels: {} });
  });
  const { controller, info } = await startController(t, {
    home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env,
  });
  const connectPid = await waitForPid(pidFile);
  t.after(() => { if (processAlive(connectPid)) { try { process.kill(connectPid, "SIGKILL"); } catch { /* exited */ } } });
  process.kill(connectPid, "SIGKILL");
  await waitForProcessExit(connectPid, 2000);
  await new Promise(resolvePromise => setTimeout(resolvePromise, 20));
  fake.update(state => {
    state.terminals = state.terminals.filter((terminal: { address: string }) => terminal.address !== "t-stream-gone");
  });
  const response = await request(info, "/api/terminals/stream?id=t-stream-gone&mode=observe");
  assert.equal(response.status, 404, "reconnect-window stream lookup must report the removed terminal from CLI state");
  await controller.stop();
});

test("unified rm returns 502 without CLI retry when the RPC outcome is unknown", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const env = fake.env({
    ...cleanEnv(),
    FAKE_HC_CONNECT_EVENTS: "1",
    FAKE_HC_CONNECT_DROP_ON_METHOD: "terminal.rm",
  });
  fake.update(state => {
    state.terminals.push({ address: "t-unk-rm", name: "unk-rm", agent: "bash", cwd: home, state: "finished", exit_code: 0, labels: {} });
  });
  const { controller, info } = await startController(t, {
    home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env,
  });
  fake.clearLogs();
  const response = await request(info, "/api/terminals/rm", {
    method: "POST", headers: { Origin: info.url, "Sec-Fetch-Site": "same-origin" }, body: JSON.stringify({ id: "t-unk-rm" }),
  });
  assert.equal(response.status, 502);
  assert.match(String((await response.json()).error), /outcome unknown/i);
  assert.equal(fake.logs().filter(entry => entry.cmd === "rm").length, 0, "unknown RPC outcome must not repeat rm through the CLI");
  await controller.stop();
});

test("GET /api/terminals/transcript enforces auth, ID checks and whitelisted Pi JSONL parsing", async t => {
  const { root, home } = fixture(t);
  const sessionDir = join(home, ".herdr-bots", "runtime", "sessions", "bot");
  mkdirSync(sessionDir, { recursive: true });
  const lines = [
    JSON.stringify({ type: "session", version: 3, id: "sess-api", cwd: home }),
    JSON.stringify({ type: "model_change", provider: "demo-provider", modelId: "demo-model" }),
    JSON.stringify({ type: "thinking_level_change", thinkingLevel: "high" }),
    JSON.stringify({ type: "message", message: { role: "user", content: [{ type: "text", text: "任务" }] } }),
    JSON.stringify({
      type: "message",
      message: {
        role: "assistant",
        content: [
          { type: "text", text: "处理中" },
          { type: "toolCall", id: "call-1", name: "bash", arguments: { command: "echo hi" } },
        ],
        usage: { input: 10, output: 5, cacheRead: 1, totalTokens: 16, cost: { total: 0.001 } },
      },
    }),
    JSON.stringify({ type: "message", message: { role: "toolResult", toolCallId: "call-1", toolName: "bash", isError: true, durationMs: 12, content: "boom" } }),
  ].join("\n");
  writeFileSync(join(sessionDir, "session.jsonl"), lines, "utf8");
  const outside = join(root, "outside-session");
  mkdirSync(outside, { recursive: true });
  const fake = installFakeHc(root);
  const env = attachTestEnv(fake);
  fake.update(state => {
    state.terminals.push(
      { address: "t-pi", name: "pi-one", agent: "pi", cwd: home, state: "live", argv: ["env", "PATH=/usr/bin", "pi", "--session-dir", sessionDir], labels: {} },
      { address: "t-bash", name: "bash-one", agent: "bash", cwd: home, state: "live", argv: ["bash", "-lc", "sleep 10"], labels: {} },
      { address: "t-out", name: "pi-outside", agent: "pi", cwd: home, state: "live", argv: ["pi", "--session-dir", outside], labels: {} },
    );
  });
  const { info } = await startController(t, { home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env });

  assert.equal((await fetch(`${info.url}/api/terminals/transcript?id=t-pi`)).status, 401);
  assert.equal((await request(info, "/api/terminals/transcript?id=bad!id")).status, 400);
  assert.equal((await request(info, "/api/terminals/transcript?id=machine/t-pi")).status, 400);
  assert.equal((await request(info, "/api/terminals/transcript?id=t-missing")).status, 404);

  const full = await request(info, "/api/terminals/transcript?id=t-pi&limit=60").then(response => response.json());
  assert.equal(full.available, true);
  assert.equal(full.cli, "pi");
  assert.equal(full.sessionId, "sess-api");
  assert.equal(full.model, "demo-model");
  assert.equal(full.provider, "demo-provider");
  assert.equal(full.thinkingLevel, "high");
  assert.equal(full.cwd, home);
  assert.equal(full.totals.turns, 1);
  assert.equal(full.totals.inputTokens, 10);
  assert.equal(full.totals.totalTokens, 16);
  assert.ok(Math.abs(full.totals.costUsd - 0.001) < 1e-9);
  const tool = full.entries.find((entry: { kind: string }) => entry.kind === "tool");
  assert.equal(tool.toolName, "bash");
  assert.equal(tool.isError, true);
  assert.equal(tool.durationMs, 12);
  assert.equal(tool.output, "boom");

  const limited = await request(info, "/api/terminals/transcript?id=t-pi&limit=1").then(response => response.json());
  assert.equal(limited.entries.length, 1);
  assert.equal(limited.truncated, true);
  const clampedHigh = await request(info, "/api/terminals/transcript?id=t-pi&limit=9999").then(response => response.json());
  assert.ok(clampedHigh.entries.length <= 200);
  const invalidLimit = await request(info, "/api/terminals/transcript?id=t-pi&limit=abc").then(response => response.json());
  assert.equal(invalidLimit.available, true);

  const bash = await request(info, "/api/terminals/transcript?id=t-bash").then(response => response.json());
  assert.equal(bash.available, false);
  assert.equal(bash.cli, null);
  assert.deepEqual(bash.entries, []);
  const outsideResult = await request(info, "/api/terminals/transcript?id=t-out").then(response => response.json());
  assert.equal(outsideResult.available, false);
  assert.equal(outsideResult.entries.length, 0);
});

test("SSE frames carry reason reset for initial full snapshots and update for incremental changes", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const env = attachTestEnv(fake);
  const { info } = await startController(t, { home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env });
  const sse = await openSse(info, "/api/events");
  const ready = await sse.nextEvent("ready");
  assert.equal((ready.json as { reason?: string }).reason, "reset");
  const workspaces = await sse.nextEvent("workspaces");
  assert.equal((workspaces.json as { reason?: string }).reason, "reset");
  const items = await sse.nextEvent("items");
  assert.equal((items.json as { reason?: string }).reason, "reset");
  const terminals = await sse.nextEvent("terminals");
  assert.equal((terminals.json as { reason?: string }).reason, "reset");
  const lifecycle = await sse.nextEvent("lifecycle");
  assert.equal((lifecycle.json as { reason?: string }).reason, "reset");

  const second = join(root, "second-workspace");
  mkdirSync(second, { recursive: true });
  const registered = await request(info, "/api/workspaces/register", {
    method: "POST", headers: { Origin: info.url }, body: JSON.stringify({ home: second }),
  });
  assert.equal(registered.status, 200);
  const updated = await sse.nextEvent("items", frame => (frame.json as { reason?: string }).reason === "update");
  assert.equal((updated.json as { reason?: string }).reason, "update");
  sse.close();
});
