import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { createBoardServer, type BoardServerController } from "@herdr-bots/board/server";
import { bindTaskWorker, planHandoffTaskRecord, readTask, writeTask } from "@herdr-bots/board/store";
import { reconcileItemUpdate } from "@herdr-bots/board-ui/entities/ask-item/model";
import { setupHome } from "@herdr-bots/board/runner";
import { PACKAGE_ROOT } from "@herdr-bots/bots/workspace";
import { installFakeHc } from "./support/fake-hc.mjs";

const BIN = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "board.mjs");

function cleanEnv(base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base };
  const isolatedBoardPort = base.BOTS_BOARD_PORT;
  for (const key of Object.keys(env)) {
    if (/^BOTS_/i.test(key) || key === "HERDR_BOTS_HOME" || /^HC_/i.test(key)) delete env[key];
  }
  if (isolatedBoardPort) env.BOTS_BOARD_PORT = isolatedBoardPort;
  return env;
}

function runCli(args: string[], cwd: string, env: NodeJS.ProcessEnv) {
  return new Promise<{ status: number | null; stdout: string; stderr: string }>(resolvePromise => {
    const child = spawn(process.execPath, [BIN, ...args], {
      cwd, env, stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", chunk => { stdout += String(chunk); });
    child.stderr.on("data", chunk => { stderr += String(chunk); });
    child.on("close", status => resolvePromise({ status, stdout, stderr }));
  });
}

function writeBot(home: string, name: string, spec: Record<string, unknown>) {
  const dir = join(home, ".herdr-bots", "bots", name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "bot.jsonc"), JSON.stringify({ mode: "rw", spawn: false, ...spec }, null, 2));
  writeFileSync(join(dir, "AGENTS.md"), `# ${name}\n`);
}

async function waitFor<T>(label: string, probe: () => T | Promise<T>, timeoutMs = 4000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      const value = await probe();
      if (value) return value;
    } catch { /* retry */ }
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${label}`);
    await new Promise(resolvePromise => setTimeout(resolvePromise, 20));
  }
}

async function callJson(
  info: { url: string; token: string },
  path: string,
  init: { method?: string; body?: unknown } = {},
) {
  const headers: Record<string, string> = { Authorization: `Bearer ${info.token}` };
  let body: string | undefined;
  if (init.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(init.body);
  }
  const response = await fetch(`${info.url}${path}`, {
    method: init.method ?? "GET", headers, ...(body !== undefined ? { body } : {}),
  });
  const text = await response.text();
  let json: Record<string, any> = {};
  try { json = JSON.parse(text) as Record<string, any>; } catch { /* raw */ }
  return { status: response.status, json, text };
}

async function createFixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "hb-task-ask-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const fake = installFakeHc(root);
  const home = join(root, "home");
  setupHome({ homeDir: home });
  writeBot(home, "router", {
    description: "Default router", mode: "ro",
    taskHandler: { session: "per-task", capabilities: ["routing"] },
  });
  writeBot(home, "supervisor", {
    description: "Resident supervisor",
    taskHandler: { session: "resident", capabilities: ["software-dev", "release"] },
  });
  writeBot(home, "helper", { description: "Worker helper" });
  const baseEnv = () => fake.env(cleanEnv());
  const launches: Array<{ target: string; terminal: string }> = [];
  const launchExecutor = (command: { args: readonly string[]; env: NodeJS.ProcessEnv; cwd: string }) => {
    const terminal = `t${7600 + launches.length}`;
    assert.deepEqual(command.args.slice(0, 2), ["task", "run"]);
    const target = command.args[2];
    fake.update(state => {
      (state.terminals as Array<Record<string, unknown>>).push({
        address: terminal, name: `task-${terminal}`, agent: "pi", cwd: command.cwd, state: "live",
        status: { app: "pi", state: "done" }, cols: 90, rows: 26,
        labels: { kind: "agent", bot: target, role: target, "bots.home": home, mode: target === "router" ? "ro" : "rw" },
      });
    });
    launches.push({ target, terminal });
    return { status: 0, stderr: "", stdout: JSON.stringify({ ok: true, target: terminal }) };
  };
  const controller: BoardServerController = createBoardServer({
    home, host: "127.0.0.1", port: 0, hcEnabled: true,
    env: fake.env({ ...cleanEnv(), FAKE_HC_CONNECT_FAIL: "1" }),
    launchExecutor,
  });
  const info = await controller.start();
  t.after(async () => { await controller.stop(); });
  return { root, home, fake, baseEnv, launches, controller, info };
}

function ownerEnv(fixture: Awaited<ReturnType<typeof createFixture>>, terminal: string, extra: Record<string, string> = {}) {
  return fixture.fake.env({
    ...cleanEnv(),
    HC_TERMINAL_ID: terminal,
    BOTS_CURRENT_BOT: "supervisor",
    BOTS_CURRENT_ROLE: "owner",
    ...extra,
  });
}

test("stale local ask responses never regress delivered or answered items", () => {
  const base = {
    id: "ask-race", home: "/tmp/home", title: "Race", summary: "", scope: null, replyTo: "t1", bot: null, team: null,
    role: null, runId: null, status: "answered", fields: [], files: [], createdAt: "2026-01-01T00:00:00.000Z",
    delivery: { status: "delivered", target: "t1", attempts: 1 },
  } as any;
  const staleDelivering = { ...base, delivery: { status: "delivering", target: "t1", attempts: 1 } };
  assert.equal(reconcileItemUpdate(base, staleDelivering).delivery.status, "delivered");
  const staleOpen = { ...base, status: "open", delivery: { status: "pending", target: "t1", attempts: 0 } };
  assert.equal(reconcileItemUpdate(base, staleOpen).status, "answered");
  const failed = { ...base, delivery: { status: "delivery_failed", target: "t1", attempts: 2 } };
  assert.equal(reconcileItemUpdate({ ...base, delivery: { status: "delivering", target: "t1", attempts: 1 } }, failed).delivery.status, "delivery_failed");
});

test("owner and worker asks share one item per question across timeline and inbox and deliver once to each asker", async t => {
  const fixture = await createFixture(t);
  const { home, fake, info } = fixture;
  const created = await callJson(info, "/api/tasks", {
    method: "POST", body: { title: "Release task", prompt: "Ship it", handler: "supervisor", workspace: home },
  });
  assert.equal(created.status, 200, created.text);
  const task = created.json;
  const owner = (task.roles as Array<Record<string, any>>).find(role => role.role === "owner" && role.active);
  assert.equal(owner.terminalId, "t7600");

  const sseAbort = new AbortController();
  const sseResponse = await fetch(`${info.url}/api/events`, {
    headers: { Authorization: `Bearer ${info.token}` }, signal: sseAbort.signal,
  });
  const sseReader = sseResponse.body!.getReader();
  const sseDecoder = new TextDecoder();
  let sseBuffer = "";
  const readSseUntil = async (predicate: (buffer: string) => boolean, label: string): Promise<void> => {
    const deadline = Date.now() + 4000;
    while (!predicate(sseBuffer) && Date.now() < deadline) {
      const chunk = await sseReader.read();
      if (chunk.done) break;
      sseBuffer += sseDecoder.decode(chunk.value, { stream: true });
    }
    assert.ok(predicate(sseBuffer), `SSE missing ${label}; got:\n${sseBuffer}`);
  };
  await readSseUntil(buffer => buffer.includes("event: lifecycle"), "initial lifecycle");
  sseBuffer = "";

  const ask = await runCli([
    "ask", "--home", home, "--task-id", task.id, "--title", "Confirm release",
    "--summary", "Need approval", "--field", "decision:text:Decision:required", "--json",
  ], home, ownerEnv(fixture, owner.terminalId));
  assert.equal(ask.status, 0, ask.stderr);
  const payload = JSON.parse(ask.stdout) as Record<string, any>;
  assert.equal(payload.boardRunning, true);
  assert.equal(payload.taskId, task.id);
  assert.equal(payload.item.taskId, task.id);
  assert.equal(payload.item.home, home);
  assert.equal(payload.item.replyTo, owner.terminalId);
  assert.match(String(payload.url), new RegExp(payload.item.id));
  const itemId = String(payload.item.id);
  await readSseUntil(buffer => buffer.includes("event: tasks") && buffer.includes("event: items")
    && buffer.split(itemId).length - 1 >= 2, "task ask updates");
  sseBuffer = "";

  const waitingTask = await callJson(info, `/api/tasks/${task.id}`);
  assert.equal(waitingTask.status, 200, waitingTask.text);
  assert.equal(waitingTask.json.status, "waiting");
  const askEvent = (waitingTask.json.timeline as Array<Record<string, any>>).find(event =>
    event.kind === "ask" && event.itemId === itemId);
  assert.ok(askEvent, "task timeline records the linked ask event");
  assert.equal(askEvent.status, "open");
  assert.equal(askEvent.previousStatus, "working");
  assert.ok((waitingTask.json.timeline as Array<Record<string, any>>).some(event =>
    event.kind === "status" && event.status === "waiting" && event.previous === "working"));

  const items = await callJson(info, "/api/items");
  const inboxItem = (items.json.items as Array<Record<string, any>>).find(item => item.id === itemId);
  assert.ok(inboxItem, "task ask is listed in the shared inbox");
  assert.equal(inboxItem.taskId, task.id);
  assert.equal(inboxItem.status, "open");
  assert.equal(inboxItem.delivery.status, "pending");

  const first = await callJson(info, "/api/items/submit", {
    method: "POST", body: { home, id: itemId, answers: { decision: "GO" } },
  });
  assert.equal(first.status, 200, first.text);
  await readSseUntil(buffer => buffer.includes("event: tasks") && buffer.includes("event: items")
    && buffer.includes("\"status\":\"answered\""), "answered sync");
  sseAbort.abort();
  assert.equal(first.json.item.status, "answered");
  assert.equal(first.json.task.id, task.id);
  const answeredEvent = (first.json.task.timeline as Array<Record<string, any>>).find(event =>
    event.kind === "ask" && event.itemId === itemId);
  assert.equal(answeredEvent.status, "answered");
  assert.equal(first.json.task.status, "working");
  assert.ok((first.json.task.timeline as Array<Record<string, any>>).some(event =>
    event.kind === "status" && event.status === "working" && event.previous === "waiting"));

  const delivered = await waitFor("single delivery", async () => {
    const data = await callJson(info, "/api/items");
    const item = (data.json.items as Array<Record<string, any>>).find(entry => entry.id === itemId);
    return item?.delivery?.status === "delivered" ? item : null;
  });
  assert.equal(delivered.delivery.attempts, 1);
  const sends = () => fake.logs().filter((entry: any) =>
    entry.cmd === "send-delivered" && String(entry.text).includes(`id=${itemId}`));
  assert.equal(sends().length, 1);
  assert.equal(sends()[0].target, owner.terminalId);

  const duplicate = await callJson(info, "/api/items/submit", {
    method: "POST", body: { home, id: itemId, answers: { decision: "OVERWRITE" } },
  });
  assert.equal(duplicate.status, 409, duplicate.text);
  assert.equal(sends().length, 1, "duplicate answer must not deliver a second time");

  // Concurrent answers with distinct payloads: exactly one accepted and one rejection, one delivery.
  fake.update(state => {
    state.terminals.push({ address: "t7800", name: "crew-leader", state: "live", status: null, labels: { owner: owner.terminalId } });
  });
  bindTaskWorker({
    home, taskId: task.id, kind: "team", name: "crew", workspace: home,
    ownerEpoch: 1, terminalId: "t7800", reportToTerminalId: owner.terminalId,
  });
  const secondAsk = await callJson(info, `/api/tasks/${task.id}/asks`, {
    method: "POST",
    body: {
      title: "Second confirm", summary: "Concurrent", fields: [{ name: "decision", type: "text", label: "Decision", required: true }],
      actor: { hcTerminalId: "t7800", agent: true },
    },
  });
  assert.equal(secondAsk.status, 200, secondAsk.text);
  assert.equal(secondAsk.json.item.replyTo, "t7800");
  assert.equal(secondAsk.json.item.bot, "crew");
  assert.equal(secondAsk.json.item.taskId, task.id);
  const secondId = String(secondAsk.json.item.id);
  const race = await Promise.all([
    callJson(info, "/api/items/submit", { method: "POST", body: { home, id: secondId, answers: { decision: "A" } } }),
    callJson(info, "/api/items/submit", { method: "POST", body: { home, id: secondId, answers: { decision: "B" } } }),
  ]);
  assert.deepEqual(race.map(entry => entry.status).sort(), [200, 409]);
  await waitFor("concurrent single delivery", async () => {
    const data = await callJson(info, "/api/items");
    const item = (data.json.items as Array<Record<string, any>>).find(entry => entry.id === secondId);
    return item?.delivery?.status === "delivered";
  });
  const deliveries = fake.logs().filter((entry: any) =>
    entry.cmd === "send-delivered" && String(entry.text).includes(`id=${secondId}`));
  assert.deepEqual(deliveries.map(entry => entry.target), ["t7800"]);
  const synced = readTask(home, task.id);
  assert.ok(synced.timeline.some(event => event.kind === "ask" && event.itemId === secondId && event.status === "answered"));
  assert.ok(synced.roles.some(role => role.role === "worker" && role.reportToTerminalId === owner.terminalId));
});

test("task asks reject humans, inactive workers, stale owners, unauthorized terminals and illegal ids", async t => {
  const fixture = await createFixture(t);
  const { home, info } = fixture;
  const created = await callJson(info, "/api/tasks", {
    method: "POST", body: { title: "Permission task", prompt: "Check", handler: "supervisor", workspace: home },
  });
  assert.equal(created.status, 200, created.text);
  const task = created.json;
  const owner = (task.roles as Array<Record<string, any>>).find(role => role.role === "owner" && role.active);
  const bound = bindTaskWorker({
    home, taskId: task.id, kind: "bot", name: "helper", workspace: home,
    ownerEpoch: 1, terminalId: "t7800", reportToTerminalId: owner.terminalId,
  });
  for (const status of ["completed", "blocked", "archived"]) {
    const updated = writeTask(home, {
      ...bound, roles: bound.roles.map(role => role.role === "worker" ? { ...role, status } : role),
    });
    const denied = await callJson(info, `/api/tasks/${task.id}/asks`, {
      method: "POST", body: { title: status, actor: { hcTerminalId: "t7800", agent: true } },
    });
    assert.equal(denied.status, 403, denied.text);
    assert.deepEqual(readTask(home, task.id), updated);
  }

  const askCli = (env: NodeJS.ProcessEnv, taskId = task.id) => runCli([
    "ask", "--home", home, "--task-id", taskId, "--title", "Nope", "--json",
  ], home, env);

  const human = await askCli(fixture.fake.env({ ...cleanEnv(), HC_TERMINAL_ID: owner.terminalId }));
  assert.notEqual(human.status, 0);
  assert.match(human.stderr, /owner|permission|denied/i);

  const unauthorized = await askCli(ownerEnv(fixture, "t9999"));
  assert.notEqual(unauthorized.status, 0);
  assert.match(unauthorized.stderr, /owner|permission|terminal/i);

  const worker = await askCli(ownerEnv(fixture, "t7800", { BOTS_CURRENT_BOT: "helper" }));
  assert.notEqual(worker.status, 0);
  assert.match(worker.stderr, /worker|owner|permission/i);

  const illegal = await askCli(ownerEnv(fixture, owner.terminalId), "../evil");
  assert.notEqual(illegal.status, 0);
  assert.match(illegal.stderr, /task id|not found|invalid/i);

  const humanApi = await callJson(info, `/api/tasks/${task.id}/asks`, {
    method: "POST", body: { title: "Human ask", actor: { human: true } },
  });
  assert.equal(humanApi.status, 403, humanApi.text);

  const badPath = await callJson(info, "/api/tasks/bad%2Fid/asks", {
    method: "POST", body: { title: "Bad id", actor: { hcTerminalId: owner.terminalId, agent: true } },
  });
  assert.equal(badPath.status, 400, badPath.text);

  const missing = await callJson(info, "/api/tasks/task-missing-id/asks", {
    method: "POST", body: { title: "Missing", actor: { hcTerminalId: owner.terminalId, agent: true } },
  });
  assert.equal(missing.status, 404, missing.text);

  assert.deepEqual((await callJson(info, "/api/items")).json.items, []);
  writeTask(home, bound);
  const handoff = await callJson(info, `/api/tasks/${task.id}/handoff`, {
    method: "POST", body: { handler: "router", workspace: home, actor: { human: true }, force: true },
  });
  assert.equal(handoff.status, 200, handoff.text);
  const handed = handoff.json;
  const nextOwner = (handed.roles as Array<Record<string, any>>).find(role => role.role === "owner" && role.active);
  assert.notEqual(nextOwner.terminalId, owner.terminalId);

  const oldRunning = writeTask(home, {
    ...handed, roles: handed.roles.map((role: any) => role.role === "worker" ? { ...role, status: "running" } : role),
  });
  for (const hcTerminalId of ["t7800", owner.terminalId, "t9999"]) {
    const denied = await callJson(info, `/api/tasks/${task.id}/asks`, {
      method: "POST", body: { title: "Denied", actor: { hcTerminalId, agent: true } },
    });
    assert.equal(denied.status, 403, denied.text);
  }
  assert.deepEqual(readTask(home, task.id), oldRunning);
  assert.deepEqual((await callJson(info, "/api/items")).json.items, []);
  const ownerSession = (terminal: string) => ownerEnv(fixture, terminal, { BOTS_TASK_ID: task.id });
  for (const online of [true, false]) {
    if (!online) await fixture.controller.stop();
    const staleShow = await runCli(["task", "show", "--json"], home, ownerSession(owner.terminalId));
    assert.notEqual(staleShow.status, 0);
    assert.match(staleShow.stderr, /--task-id/);
    for (const terminal of [owner.terminalId, "t7800"]) {
      const denied = await askCli(ownerSession(terminal));
      assert.notEqual(denied.status, 0);
      assert.match(denied.stderr, /epoch|owner|permission/i);
    }
    const user = fixture.fake.env({ ...cleanEnv(), HC_TERMINAL_ID: nextOwner.terminalId });
    const unbound = await runCli(["ask", "--title", "Standalone", "--json"], home, user);
    assert.equal(unbound.status, 0, unbound.stderr);
    assert.equal(JSON.parse(unbound.stdout).item.taskId, undefined);
    const userAsk = await askCli(user);
    assert.notEqual(userAsk.status, 0);
    assert.match(userAsk.stderr, /owner|permission|denied/i);
    const router = ownerEnv(fixture, nextOwner.terminalId, { BOTS_CURRENT_BOT: "router", BOTS_TASK_ID: task.id });
    const next = await runCli(["ask", "--title", "Inherited", "--json"], home, router);
    assert.equal(next.status, 0, next.stderr);
    assert.equal(JSON.parse(next.stdout).boardRunning, online);
    assert.equal(JSON.parse(next.stdout).item.taskId, task.id);
    const reply = await runCli(["task", "reply", "--result", "Owner reply", "--json"], home, router);
    assert.equal(reply.status, 0, reply.stderr);
    assert.equal(JSON.parse(reply.stdout).id, task.id);
  }
});

for (const binding of ["worker", "per-task owner"]) {
  test(`a former resident inherits the same task as a current ${binding}`, async t => {
    const fixture = await createFixture(t);
    const { home, info } = fixture;
    const created = await callJson(info, "/api/tasks", {
      method: "POST", body: { title: "Reassigned terminal", handler: "supervisor", workspace: home },
    });
    assert.equal(created.status, 200, created.text);
    const task = readTask(home, created.json.id);
    const terminal = fixture.launches[0].terminal;
    const owner = binding === "worker" ? "t7800" : terminal;
    const next = writeTask(home, planHandoffTaskRecord({
      task, cwd: home, target: { name: "router", workspace: home, session: "per-task", terminalId: owner },
    }));
    if (binding === "worker") {
      bindTaskWorker({
        home, taskId: task.id, kind: "bot", name: "helper", workspace: home,
        ownerEpoch: next.ownerEpoch, terminalId: terminal, reportToTerminalId: owner,
      });
    }
    const bot = binding === "worker" ? "helper" : "router";
    const env = ownerEnv(fixture, terminal, { BOTS_CURRENT_BOT: bot, BOTS_TASK_ID: task.id });
    for (const online of [true, false]) {
      if (!online) await fixture.controller.stop();
      const ask = await runCli(["ask", "--title", "Current binding", "--json"], home, env);
      assert.equal(ask.status, 0, ask.stderr);
      const { boardRunning, item } = JSON.parse(ask.stdout);
      assert.equal(boardRunning, online);
      assert.equal(item.taskId, task.id);
      assert.equal(item.bot, bot);
      assert.equal(item.replyTo, terminal);
    }
    const reply = await runCli(["task", "reply", "--result", "Current owner", "--json"], home, env);
    if (binding === "worker") {
      assert.notEqual(reply.status, 0);
      assert.match(reply.stderr, /Worker cannot perform/);
    } else {
      assert.equal(reply.status, 0, reply.stderr);
      assert.equal(JSON.parse(reply.stdout).id, task.id);
    }
  });
}

test("online CLI inbox reply broadcasts task and item answer sync over SSE", async t => {
  const fixture = await createFixture(t);
  const { home, info } = fixture;
  const created = await callJson(info, "/api/tasks", {
    method: "POST", body: { title: "Online inbox reply", prompt: "Wait", handler: "supervisor", workspace: home },
  });
  assert.equal(created.status, 200, created.text);
  const task = created.json;
  const owner = (task.roles as Array<Record<string, any>>).find(role => role.role === "owner" && role.active);
  const ask = await callJson(info, `/api/tasks/${task.id}/asks`, {
    method: "POST",
    body: {
      title: "Online question", fields: [{ name: "decision", type: "text", label: "Decision", required: true }],
      actor: { hcTerminalId: owner.terminalId, agent: true },
    },
  });
  assert.equal(ask.status, 200, ask.text);
  const itemId = String(ask.json.item.id);
  const abort = new AbortController();
  const stream = await fetch(`${info.url}/api/events`, {
    headers: { Authorization: `Bearer ${info.token}` }, signal: abort.signal,
  });
  const reader = stream.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const readUntil = async (predicate: (value: string) => boolean, label: string) => {
    const deadline = Date.now() + 4000;
    while (!predicate(buffer) && Date.now() < deadline) {
      const chunk = await reader.read();
      if (chunk.done) break;
      buffer += decoder.decode(chunk.value, { stream: true });
    }
    assert.ok(predicate(buffer), `SSE missing ${label}; got:\n${buffer}`);
  };
  await readUntil(value => value.includes("event: lifecycle"), "initial lifecycle");
  buffer = "";
  const reply = await runCli([
    "inbox", "reply", itemId, "--home", home, "--answer", "decision=CLI", "--no-send", "--json",
  ], home, ownerEnv(fixture, owner.terminalId));
  assert.equal(reply.status, 0, reply.stderr);
  await readUntil(value => value.includes("event: tasks") && value.includes("event: items")
    && value.includes("\"status\":\"answered\""), "CLI answer sync");
  abort.abort();
  const synced = await callJson(info, `/api/tasks/${task.id}`);
  assert.equal(synced.json.status, "working");
  assert.equal((synced.json.timeline as Array<Record<string, any>>).find(event =>
    event.kind === "ask" && event.itemId === itemId)?.status, "answered");
});

for (const online of [true, false]) {
  test(`${online ? "online" : "offline"} resident owners select tasks explicitly while workers inherit their binding`,
    t => checkResidentSelection(t, online));
}

async function checkResidentSelection(t: TestContext, online: boolean) {
  const fixture = await createFixture(t);
  const { home, info } = fixture;
  const create = async (title: string) => {
    const result = await callJson(info, "/api/tasks", {
      method: "POST", body: { title, handler: "supervisor", workspace: home },
    });
    assert.equal(result.status, 200, result.text);
    return result.json;
  };
  const first = await create("First");
  const second = await create("Second");
  const terminal = first.roles[0].terminalId;
  assert.equal(second.roles[0].terminalId, terminal);
  const env = {
    BOTS_TASK_ID: first.id,
    BOTS_TASK_DIR: join(home, ".herdr-bots", "runtime", "board", "tasks", first.id),
  };
  const ask = (id: string, args: string[] = []) => runCli(
    ["ask", "--title", "Question", "--json", ...args], home, ownerEnv(fixture, id, env),
  );
  if (!online) await fixture.controller.stop();
  const resident = ownerEnv(fixture, terminal, env);
  const reply = (args: string[]) => runCli(["task", "reply", "--result", "Selected", "--json", ...args], home, resident);
  const implicit = await reply([]);
  assert.notEqual(implicit.status, 0);
  assert.match(implicit.stderr, /--task-id/);
  const borrowed = { ...resident, HERDR_BOTS_HOME: fixture.root, BOTS_TASK_DIR: undefined };
  const implicitShow = await runCli(["task", "show", "--home", home, "--json"], home, borrowed);
  assert.notEqual(implicitShow.status, 0);
  assert.match(implicitShow.stderr, /--task-id/);
  const ordinary = await runCli(["ask", "--home", home, "--title", "Standalone", "--json"], home, borrowed);
  assert.equal(ordinary.status, 0, ordinary.stderr);
  assert.equal(JSON.parse(ordinary.stdout).item.taskId, undefined);
  const explicit = await reply(["--task-id", second.id]);
  assert.equal(explicit.status, 0, explicit.stderr);
  assert.equal(JSON.parse(explicit.stdout).id, second.id);
  const standalone = await ask(terminal);
  assert.equal(standalone.status, 0, standalone.stderr);
  assert.equal(JSON.parse(standalone.stdout).item.taskId, undefined);
  const selected = await ask(terminal, ["--task-id", second.id]);
  assert.equal(selected.status, 0, selected.stderr);
  assert.equal(JSON.parse(selected.stdout).boardRunning, online);
  assert.equal(JSON.parse(selected.stdout).item.taskId, second.id);
  assert.deepEqual(readTask(home, first.id), first);
  bindTaskWorker({
    home, taskId: first.id, kind: "bot", name: "helper", workspace: home,
    ownerEpoch: 1, terminalId: "t7800", reportToTerminalId: terminal,
  });
  const worker = await ask("t7800");
  assert.equal(worker.status, 0, worker.stderr);
  const { item } = JSON.parse(worker.stdout);
  assert.equal(item.taskId, first.id);
  assert.equal(item.bot, "helper");
  assert.equal(item.replyTo, "t7800");
  const override = await ask("t7800", ["--reply-to", terminal]);
  assert.equal(override.status, 0, override.stderr);
  assert.equal(JSON.parse(override.stdout).item.replyTo, terminal);

  const use = await runCli(["task", "use", second.id, "--json"], home, resident);
  assert.equal(use.status, 0, use.stderr);
  assert.equal(JSON.parse(use.stdout).state, "active");
  const implicitAsk = await ask(terminal);
  assert.equal(implicitAsk.status, 0, implicitAsk.stderr);
  assert.equal(JSON.parse(implicitAsk.stdout).item.taskId, second.id);
  const implicitReply = await reply([]);
  assert.equal(implicitReply.status, 0, implicitReply.stderr);
  assert.equal(JSON.parse(implicitReply.stdout).id, second.id);
}

test("offline per-task owners inherit the task and inbox replies update its timeline", async t => {
  const fixture = await createFixture(t);
  const { home, info, controller } = fixture;
  const created = await callJson(info, "/api/tasks", {
    method: "POST", body: { title: "Offline ask task", prompt: "Wait", handler: "router", workspace: home },
  });
  assert.equal(created.status, 200, created.text);
  const task = created.json;
  const owner = (task.roles as Array<Record<string, any>>).find(role => role.role === "owner" && role.active);
  await controller.stop();

  const ask = await runCli([
    "ask", "--title", "Offline question", "--field", "decision:text:Decision:required", "--json",
  ], home, ownerEnv(fixture, owner.terminalId, { BOTS_CURRENT_BOT: "router", BOTS_TASK_ID: task.id }));
  assert.equal(ask.status, 0, ask.stderr);
  const payload = JSON.parse(ask.stdout) as Record<string, any>;
  assert.equal(payload.boardRunning, false);
  assert.equal(payload.item.taskId, task.id);
  const itemId = String(payload.item.id);
  assert.equal(readTask(home, task.id).status, "waiting");

  const reply = await runCli([
    "inbox", "reply", itemId, "--home", home, "--answer", "decision=OFFLINE", "--no-send", "--json",
  ], home, fixture.fake.env({ ...cleanEnv(), HC_TERMINAL_ID: owner.terminalId }));
  assert.equal(reply.status, 0, reply.stderr);
  const answered = JSON.parse(reply.stdout) as Record<string, any>;
  assert.equal(answered.status, "answered");
  assert.equal(answered.taskId, task.id);
  const synced = readTask(home, task.id);
  assert.equal(synced.status, "working");
  const askEvent = (synced.timeline as Array<Record<string, any>>).find(event =>
    event.kind === "ask" && event.itemId === itemId);
  assert.equal(askEvent?.status, "answered");
});
