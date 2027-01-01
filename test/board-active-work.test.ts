import { callJson, onBoardCleanup, temporaryRoot } from "./support/board-server.ts";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { createBoardServer, type BoardLifecycleSnapshot, type BoardServerController } from "@herdr-bots/board/server";
import { type BoardItem } from "@herdr-bots/protocol";
import { type BoardServerInfo } from "@herdr-bots/board/client/types";
import { createBoardItem, writeBoardItem } from "@herdr-bots/collab/asks";
import { createTaskRecord, finishTask } from "@herdr-bots/collab/tasks";
import { writeTask } from "@herdr-bots/collab/storage";
import { collectActiveWork, HostTaskFeed } from "@herdr-bots/collab/active-work";
import { setupHome } from "@herdr-bots/board/runner";
import { WorkspaceRegistry } from "@herdr-bots/collab/registry";
import { createCollaboration } from "@herdr-bots/collab/scoped";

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
  const root = temporaryRoot(t, "hb-board-active-work-");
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

function call(info: BoardServerInfo, path: string, body?: unknown) {
  return callJson(info, path, { method: body === undefined ? "GET" : "POST", body });
}

async function health(info: { url: string }): Promise<BoardLifecycleSnapshot & { lifecycle: BoardLifecycleSnapshot } | null> {
  try {
    const response = await fetch(`${info.url}/api/health`, { signal: AbortSignal.timeout(800) });
    if (!response.ok) return null;
    return await response.json() as BoardLifecycleSnapshot & { lifecycle: BoardLifecycleSnapshot };
  } catch {
    return null;
  }
}

async function waitFor<T>(fn: () => Promise<T> | T, predicate: (value: T) => boolean, timeoutMs = 15000): Promise<T> {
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

interface SseFrame { event: string; json: BoardLifecycleSnapshot }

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
          try { frames.push({ event, json: JSON.parse(data.join("\n")) as BoardLifecycleSnapshot }); } catch { /* ignore */ }
        }
      }
    } catch {
      // aborted by test teardown or board stop
    }
  })();
  return {
    async waitForEvent(name: string, predicate: (frame: SseFrame) => boolean = () => true, timeoutMs = 15000) {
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

function workspaceIdOf(path: string): string {
  return createCollaboration({ home: path }).workspace().scope.workspaceId;
}

function writeDeliveringAsk(home: string, workspaceId: string, title: string): BoardItem {
  const created = createBoardItem({ home, workspaceId, title, replyTo: "t-busy", env: cleanEnv() });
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
  onBoardCleanup(t, () => controller.stop());
  return { controller, info };
}

test("health and SSE track delivering asks across workspaces while sessions are idle", async t => {
  const { home, second } = fixture(t);
  const { info } = await startServer(t, {
    home, hcEnabled: false, env: cleanEnv(),
    sessionSweepIntervalMs: 20, deliveryIntervalMs: 60_000,
  });
  const sse = await openSse(info);
  onBoardCleanup(t, () => sse.close());
  await sse.waitForEvent("ready");
  assert.equal((await call(info, "/api/workspaces/register", { home: second })).status, 200);

  assert.equal((await call(info, "/api/sessions/acquire", { sessionId: "s1", home })).status, 200);
  assert.equal((await call(info, "/api/sessions/release", { sessionId: "s1" })).status, 200);
  assert.equal((await health(info))?.activeSessions, 0);
  await sse.waitForEvent("lifecycle", frame => frame.json.activeSessions === 0
    && frame.json.activeWork?.deliveringAsks === 0 && frame.json.activeWork?.activeTasks === 0);

  const secondId = workspaceIdOf(second);
  const ask = writeDeliveringAsk(home, secondId, "Cross-workspace delivery");
  await waitFor(() => health(info), value => value?.lifecycle?.activeWork?.deliveringAsks === 1 && value?.lifecycle?.activeWork?.activeTasks === 0);
  await sse.waitForEvent("lifecycle", frame => frame.json.activeWork?.deliveringAsks === 1 && frame.json.activeWork?.activeTasks === 0);

  const kept = await health(info);
  assert.equal(kept?.activeWork.deliveringAsks, 1);
  assert.equal(kept!.activeSessions, 0);

  writeBoardItem(home, {
    ...ask,
    delivery: { status: "delivered", target: "t-busy", attempts: 1, deliveredAt: new Date().toISOString() },
  });
  await waitFor(() => health(info), value => value?.lifecycle?.activeWork?.deliveringAsks === 0);
  await sse.waitForEvent("lifecycle", frame => frame.json.activeWork?.deliveringAsks === 0 && frame.json.activeSessions === 0);
});

test("active work includes working tasks across workspaces and excludes waiting and done tasks", async t => {
  const { home, second } = fixture(t);
  let launchCount = 0;
  const { info } = await startServer(t, {
    home, hcEnabled: false, env: cleanEnv(),
    sessionSweepIntervalMs: 20, deliveryIntervalMs: 60_000,
    launchExecutor: () => ({ status: 0, stdout: JSON.stringify({ ok: true, target: `t${7100 + ++launchCount}` }), stderr: "" }),
  });
  assert.equal((await call(info, "/api/workspaces/register", { home: second })).status, 200);
  assert.equal((await call(info, "/api/sessions/acquire", { sessionId: "s1", home })).status, 200);
  assert.equal((await call(info, "/api/sessions/release", { sessionId: "s1" })).status, 200);
  assert.equal((await health(info))?.activeSessions, 0);

  const routed = await call(info, "/api/tasks", { title: "Router task", handler: "router", originWorkspace: second });
  assert.equal(routed.status, 200, routed.text);
  assert.equal(routed.task.status, "working");
  await waitFor(() => health(info), value => value?.lifecycle?.activeWork?.activeTasks === 1 && value?.lifecycle?.activeWork?.deliveringAsks === 0);

  const direct = await call(info, "/api/tasks", { title: "Direct task", handler: "supervisor" });
  assert.equal(direct.status, 200, direct.text);
  assert.equal(direct.task.status, "working");
  await waitFor(() => health(info), value => value?.lifecycle?.activeWork?.activeTasks === 2);

  const routedOwner = routed.task.roles.find(role => role.role === "owner" && role.active);
  const waiting = await call(info, "/api/tasks/reply", {
    taskId: routed.task.id, blocked: "Need more context",
    actor: { hcTerminalId: routedOwner.terminalId, agent: true },
  });
  assert.equal(waiting.status, 200, waiting.text);
  assert.equal(waiting.task.status, "waiting");
  await waitFor(() => health(info), value => value?.lifecycle?.activeWork?.activeTasks === 1);

  const done = await call(info, "/api/tasks/done", { taskId: direct.task.id, result: "Complete" });
  assert.equal(done.status, 200, done.text);
  assert.equal(done.task.status, "done");
  await waitFor(() => health(info), value => value?.lifecycle?.activeWork?.activeTasks === 0);
});

test("task creation updates active work immediately without waiting for session sweep", async t => {
  const { home } = fixture(t);
  const { info } = await startServer(t, {
    home, hcEnabled: false, env: cleanEnv(),
    sessionSweepIntervalMs: 60_000, deliveryIntervalMs: 60_000,
    launchExecutor: () => ({ status: 0, stdout: JSON.stringify({ ok: true, target: "t7450" }), stderr: "" }),
  });
  assert.equal((await call(info, "/api/sessions/acquire", { sessionId: "s-idle", home })).status, 200);
  assert.equal((await call(info, "/api/sessions/release", { sessionId: "s-idle" })).status, 200);
  assert.equal((await health(info))?.activeWork.activeTasks, 0);

  const created = await call(info, "/api/tasks", { title: "Active task", handler: "router" });
  assert.equal(created.status, 200, created.text);
  assert.equal(created.task.status, "working");
  const immediate = await health(info);
  assert.equal(immediate?.lifecycle?.activeWork?.activeTasks, 1);
});

test("active work counts delivering asks and working tasks across workspaces and tracks host feed changes", t => {
  const { home, second } = fixture(t);
  new WorkspaceRegistry(home).register(second);
  writeDeliveringAsk(home, workspaceIdOf(second), "Cross-workspace delivery");
  const owner = (workspace: string) => ({ name: "supervisor", workspace, session: "resident" as const, terminalId: "t9911" });
  const working = createTaskRecord({
    id: "task-home-working", home, title: "Working", workspace: home, cwd: home, source: "board", owner: owner(home),
  });
  const waiting = createTaskRecord({
    id: "task-home-waiting", home, title: "Waiting", workspace: home, cwd: home, source: "board", owner: owner(home),
  });
  const done = createTaskRecord({
    id: "task-home-done", home, title: "Done", workspace: home, cwd: home, source: "board", owner: owner(home),
  });
  const remote = createTaskRecord({
    id: "task-second-working", home, title: "Remote", workspace: second, cwd: second, source: "board", owner: owner(second),
  });
  writeTask(home, working);
  writeTask(home, { ...waiting, status: "waiting" });
  writeTask(home, finishTask(done, { actorName: "supervisor" }));
  writeTask(home, remote);

  const { work, hostTasks } = collectActiveWork(home);
  assert.deepEqual(work, { deliveringAsks: 1, activeTasks: 2 });
  assert.deepEqual(hostTasks.map(entry => entry.id).sort(), [working.id, waiting.id, done.id, remote.id].sort());

  const queuedEvent = {
    id: "msg-queued", taskId: working.id, at: working.createdAt, kind: "message" as const,
    channel: "user" as const, text: "followup", epoch: 1, terminalId: "t9911",
    delivery: "queued" as const, deliveryId: "delivery-1",
  };
  const queued = { ...working, timeline: [...working.timeline, queuedEvent] };
  const delivered = {
    ...working,
    timeline: [...working.timeline, { ...queuedEvent, delivery: "delivered" as const, deliveredAt: new Date().toISOString() }],
  };
  const feed = new HostTaskFeed();
  assert.deepEqual(feed.update([queued]), { tasks: [queued] });
  assert.equal(feed.update([queued]), null);
  assert.deepEqual(feed.update([delivered]), { tasks: [delivered] });
  assert.equal(feed.update([delivered]), null);
  assert.deepEqual(feed.update([delivered], delivered), { tasks: [delivered], task: delivered, taskId: delivered.id });
});
