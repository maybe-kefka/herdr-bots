import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { createBoardServer, type BoardServerController } from "../dist/board/server/index.js";
import { createBoardItem, writeBoardItem, type BoardItem } from "../dist/board/store/index.js";
import { setupHome } from "../dist/runner/index.js";
import type { BoardServerInfo } from "../dist/board/store/index.js";

function cleanEnv(base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base };
  const isolatedBoardPort = base.BOTS_BOARD_PORT;
  for (const key of Object.keys(env)) {
    if (/^BOTS_/i.test(key) || key === "HERDR_BOTS_HOME" || /^HC_/i.test(key)) delete env[key];
  }
  if (isolatedBoardPort) env.BOTS_BOARD_PORT = isolatedBoardPort;
  return env;
}

function writeBot(home: string, name: string, spec: Record<string, unknown>): void {
  const dir = join(home, ".herdr-bots", "bots", name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "bot.jsonc"), JSON.stringify({ mode: "ro", spawn: false, ...spec }, null, 2));
  writeFileSync(join(dir, "AGENTS.md"), `# ${name}\n`);
}

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "hb-board-active-work-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, "home");
  const second = join(root, "second");
  setupHome({ homeDir: home });
  setupHome({ homeDir: second });
  writeBot(home, "router", {
    description: "Default router", taskHandler: { session: "per-task", capabilities: ["routing"] },
  });
  writeBot(home, "supervisor", {
    description: "Resident supervisor", taskHandler: { session: "resident", capabilities: ["software-dev"] },
  });
  return { root, home, second };
}

function auth(info: { token: string }): Record<string, string> {
  return { Authorization: `Bearer ${info.token}`, "Content-Type": "application/json" };
}

async function call(info: BoardServerInfo, path: string, body?: unknown): Promise<{ status: number; json: Record<string, any> }> {
  const response = await fetch(`${info.url}${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: auth(info),
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  return { status: response.status, json: text ? JSON.parse(text) as Record<string, any> : {} };
}

async function health(info: { url: string }): Promise<Record<string, any> | null> {
  try {
    const response = await fetch(`${info.url}/api/health`, { signal: AbortSignal.timeout(800) });
    if (!response.ok) return null;
    return await response.json() as Record<string, any>;
  } catch {
    return null;
  }
}

async function waitFor<T>(fn: () => Promise<T> | T, predicate: (value: T) => boolean, timeoutMs = 3000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let last = await fn();
  while (!predicate(last) && Date.now() < deadline) {
    await new Promise(resolvePromise => setTimeout(resolvePromise, 20));
    last = await fn();
  }
  assert.ok(predicate(last), `condition not met; last=${JSON.stringify(last)}`);
  return last;
}

function delay(ms: number): Promise<void> {
  return new Promise(resolvePromise => setTimeout(resolvePromise, ms));
}

interface SseFrame { event: string; json: Record<string, any> }

async function openSse(info: BoardServerInfo) {
  const abort = new AbortController();
  const response = await fetch(`${info.url}/api/events`, {
    headers: { Authorization: `Bearer ${info.token}` }, signal: abort.signal,
  });
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  const frames: SseFrame[] = [];
  let buffer = "";
  void (async () => {
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) return;
        buffer += decoder.decode(value, { stream: true });
        let index: number;
        while ((index = buffer.indexOf("\n\n")) >= 0) {
          const block = buffer.slice(0, index);
          buffer = buffer.slice(index + 2);
          let event = "message";
          const data: string[] = [];
          for (const line of block.split("\n")) {
            if (line.startsWith("event:")) event = line.slice(6).trim();
            else if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
          }
          if (!data.length) continue;
          try { frames.push({ event, json: JSON.parse(data.join("\n")) as Record<string, any> }); } catch { /* ignore */ }
        }
      }
    } catch {
      // aborted by test teardown or board stop
    }
  })();
  return {
    async waitForEvent(name: string, predicate: (frame: SseFrame) => boolean = () => true, timeoutMs = 3000) {
      const deadline = Date.now() + timeoutMs;
      let scanned = 0;
      while (Date.now() < deadline) {
        while (scanned < frames.length) {
          const frame = frames[scanned++];
          if (frame.event === name && predicate(frame)) return frame;
        }
        await delay(15);
      }
      throw new Error(`timed out waiting for SSE ${name}; frames=${JSON.stringify(frames)}`);
    },
    close() { try { abort.abort(); } catch { /* closed */ } },
  };
}

function writeDeliveringAsk(home: string, title: string): BoardItem {
  const created = createBoardItem({ home, title, replyTo: "t-busy", env: cleanEnv() });
  return writeBoardItem(home, {
    ...created,
    status: "answered",
    answers: {},
    answeredAt: new Date().toISOString(),
    delivery: { status: "delivering", target: "t-busy", attempts: 1 },
  });
}

async function startServer(t: TestContext, options: Parameters<typeof createBoardServer>[0]): Promise<{ controller: BoardServerController; info: BoardServerInfo }> {
  const controller = createBoardServer({ host: "127.0.0.1", port: 0, ...options });
  const info = await controller.start();
  t.after(async () => { await controller.stop(); });
  return { controller, info };
}

test("delivering asks across workspaces cancel grace, appear on SSE lifecycle and resume idle shutdown", async t => {
  const { home, second } = fixture(t);
  const { info } = await startServer(t, {
    home, hcEnabled: false, env: cleanEnv(), autoShutdown: true, idleGraceMs: 220,
    sessionSweepIntervalMs: 20, deliveryIntervalMs: 60_000,
  });
  const sse = await openSse(info);
  t.after(() => sse.close());
  await sse.waitForEvent("ready");
  assert.equal((await call(info, "/api/workspaces/register", { home: second })).status, 200);

  assert.equal((await call(info, "/api/sessions/acquire", { sessionId: "s1", home })).status, 200);
  assert.equal((await call(info, "/api/sessions/release", { sessionId: "s1" })).status, 200);
  await waitFor(() => health(info), value => typeof value?.shutdownAt === "string");
  await sse.waitForEvent("lifecycle", frame => typeof frame.json.shutdownAt === "string"
    && frame.json.activeWork?.deliveringAsks === 0 && frame.json.activeWork?.activeTasks === 0);

  const ask = writeDeliveringAsk(second, "Cross-workspace delivery");
  await waitFor(() => health(info), value => value?.shutdownAt === null
    && value?.lifecycle?.activeWork?.deliveringAsks === 1 && value?.lifecycle?.activeWork?.activeTasks === 0);
  await sse.waitForEvent("lifecycle", frame => frame.json.shutdownAt === null
    && frame.json.activeWork?.deliveringAsks === 1 && frame.json.activeWork?.activeTasks === 0);

  await delay(300);
  const kept = await health(info);
  assert.ok(kept, "active delivering ask must keep the auto board alive past the idle grace");
  assert.equal(kept!.shutdownAt, null);
  assert.equal(kept!.activeSessions, 0);

  writeBoardItem(second, {
    ...ask,
    delivery: { status: "delivered", target: "t-busy", attempts: 1, deliveredAt: new Date().toISOString() },
  });
  await waitFor(() => health(info), value => typeof value?.shutdownAt === "string"
    && value?.lifecycle?.activeWork?.deliveringAsks === 0);
  await sse.waitForEvent("lifecycle", frame => typeof frame.json.shutdownAt === "string"
    && frame.json.activeWork?.deliveringAsks === 0);
  await waitFor(() => health(info), value => value === null, 4000);
});

test("working tasks keep the auto board alive while waiting and done release it", async t => {
  const { home, second } = fixture(t);
  let launchCount = 0;
  const { info } = await startServer(t, {
    home, hcEnabled: false, env: cleanEnv(), autoShutdown: true, idleGraceMs: 200,
    sessionSweepIntervalMs: 20, deliveryIntervalMs: 60_000,
    launchExecutor: () => ({ status: 0, stdout: JSON.stringify({ ok: true, target: `t${7100 + ++launchCount}` }), stderr: "" }),
  });
  assert.equal((await call(info, "/api/workspaces/register", { home: second })).status, 200);
  assert.equal((await call(info, "/api/sessions/acquire", { sessionId: "s1", home })).status, 200);
  assert.equal((await call(info, "/api/sessions/release", { sessionId: "s1" })).status, 200);
  await waitFor(() => health(info), value => typeof value?.shutdownAt === "string");

  const routed = await call(info, "/api/tasks", { title: "Router task", handler: "router", originWorkspace: second });
  assert.equal(routed.status, 200, JSON.stringify(routed.json));
  assert.equal(routed.json.status, "working");
  await waitFor(() => health(info), value => value?.shutdownAt === null
    && value?.lifecycle?.activeWork?.activeTasks === 1 && value?.lifecycle?.activeWork?.deliveringAsks === 0);
  await delay(280);
  assert.ok(await health(info), "working task must keep the auto board alive past the idle grace");

  const direct = await call(info, "/api/tasks", { title: "Direct task", handler: "supervisor" });
  assert.equal(direct.status, 200, JSON.stringify(direct.json));
  assert.equal(direct.json.status, "working");
  await waitFor(() => health(info), value => value?.lifecycle?.activeWork?.activeTasks === 2 && value?.shutdownAt === null);

  const routedOwner = routed.json.roles.find((role: { role: string; active: boolean }) => role.role === "owner" && role.active);
  const waiting = await call(info, "/api/tasks/reply", {
    taskId: routed.json.id, blocked: "Need more context",
    actor: { hcTerminalId: routedOwner.terminalId, agent: true },
  });
  assert.equal(waiting.status, 200, JSON.stringify(waiting.json));
  assert.equal(waiting.json.status, "waiting");
  await waitFor(() => health(info), value => value?.lifecycle?.activeWork?.activeTasks === 1 && value?.shutdownAt === null);

  const done = await call(info, "/api/tasks/done", { taskId: direct.json.id, result: "Complete" });
  assert.equal(done.status, 200, JSON.stringify(done.json));
  assert.equal(done.json.status, "done");
  await waitFor(() => health(info), value => typeof value?.shutdownAt === "string"
    && value?.lifecycle?.activeWork?.activeTasks === 0);
  await waitFor(() => health(info), value => value === null, 4000);
});

test("task creation cancels pending idle shutdown immediately without waiting for session sweep", async t => {
  const { home } = fixture(t);
  const { info } = await startServer(t, {
    home, hcEnabled: false, env: cleanEnv(), autoShutdown: true, idleGraceMs: 800,
    sessionSweepIntervalMs: 60_000, deliveryIntervalMs: 60_000,
    launchExecutor: () => ({ status: 0, stdout: JSON.stringify({ ok: true, target: "t7450" }), stderr: "" }),
  });
  assert.equal((await call(info, "/api/sessions/acquire", { sessionId: "s-idle", home })).status, 200);
  assert.equal((await call(info, "/api/sessions/release", { sessionId: "s-idle" })).status, 200);
  const countingDown = await health(info);
  assert.equal(typeof countingDown?.shutdownAt, "string");

  const created = await call(info, "/api/tasks", { title: "Cancel idle grace", handler: "router" });
  assert.equal(created.status, 200, JSON.stringify(created.json));
  assert.equal(created.json.status, "working");
  const immediate = await health(info);
  assert.equal(immediate?.shutdownAt, null, "POST /api/tasks must syncActiveWork before broadcasting");
  assert.equal(immediate?.lifecycle?.activeWork?.activeTasks, 1);
});
