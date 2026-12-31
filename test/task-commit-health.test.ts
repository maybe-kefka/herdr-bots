import assert from "node:assert/strict";
import { createTaskRecord } from "@herdr-bots/collab/tasks";
import { DatabaseSync } from "node:sqlite";
import test, { mock } from "node:test";
import { boardPaths } from "@herdr-bots/collab/paths";
import { readTask } from "@herdr-bots/collab/storage";
import { readBoardItem } from "@herdr-bots/collab/asks";
import { callJson, localFixture, startServer } from "./support/task-handoff.ts";

// Observe an actual SQLITE_BUSY before probing health, so a request still in the
// HTTP queue cannot satisfy the test. All SQL runs against the real WAL database.
async function duringContention<T>(home: string, request: () => Promise<T>, health: () => Promise<void>): Promise<T> {
  const db = new DatabaseSync(boardPaths(home).database);
  db.exec("BEGIN IMMEDIATE");
  const claim = Promise.withResolvers<void>();
  const exec = DatabaseSync.prototype.exec;
  const probe = mock.method(DatabaseSync.prototype, "exec", function(this: DatabaseSync, sql: string) {
    try { exec.call(this, sql); }
    catch (error) {
      if (error instanceof Error && "errcode" in error && error.errcode === 5) claim.resolve();
      throw error;
    }
  });
  const timeout = setTimeout(() => claim.reject(new Error("No contending Task commit")), 3000);
  const start = performance.now();
  const response = request();
  try {
    await claim.promise;
    await health();
    assert.ok(performance.now() - start < 2500, "health must respond before the commit lock timeout");
  } finally {
    clearTimeout(timeout);
    probe.mock.restore();
    db.close();
  }
  return response;
}

test("Board accepts health checks while a Task reply waits for a real commit lock", async t => {
  const { home } = localFixture(t);
  const task = createTaskRecord({
    home, title: "Contended", workspace: home, cwd: home, source: "cli",
    owner: { name: "router", workspace: home, session: "per-task", terminalId: "t1000" },
  });
  const { info } = await startServer(t, { home, hcEnabled: false });
  const response = await duringContention(home,
    () => callJson(info, `/api/tasks/${task.id}/reply`, { method: "POST", body: { result: "Ready" } }),
    async () => {
      assert.equal((await callJson(info, "/api/health")).status, 200);
      assert.deepEqual(readTask(home, task.id), task);
    });
  assert.equal(response.status, 200, response.text);
  assert.deepEqual(readTask(home, task.id).timeline.filter(event => event.kind === "reply").map(event => event.text), ["Ready"]);
});

test("Task Ask, answer, child creation and done yield to health while waiting for the same lock", async t => {
  const { home } = localFixture(t);
  const task = createTaskRecord({
    home, title: "Parent", workspace: home, cwd: home, source: "cli",
    owner: { name: "router", workspace: home, session: "per-task", terminalId: "t1000" },
  });
  let launches = 0;
  const { info } = await startServer(t, {
    home, hcEnabled: false,
    launchExecutor() {
      launches++;
      return { status: 0, stdout: JSON.stringify({ target: "t2000" }), stderr: "" };
    },
  });
  const post = async (path: string, body: object) => {
    const before = readTask(home, task.id);
    const response = await duringContention(home,
      () => callJson(info, path, { method: "POST", body }), async () => {
        assert.equal((await callJson(info, "/api/health")).status, 200);
        assert.deepEqual(readTask(home, task.id), before);
      });
    assert.equal(response.status, 200, response.text);
    return response;
  };
  const { item } = await post(`/api/tasks/${task.id}/asks`, {
    title: "Decide", actor: { hcTerminalId: "t1000", agent: true },
  });
  await post("/api/items/submit", { home, id: item.id, answers: {} });
  // The disabled transport settles asynchronously. Let that separate write finish
  // before taking the database-wide lock for the child creation request.
  for (let i = 0; i < 100 && readBoardItem(home, item.id).delivery.status === "delivering"; i++) {
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  assert.equal(readBoardItem(home, item.id).delivery.status, "delivery_failed");
  const child = await post("/api/tasks", { title: "Child", handler: "router", parentTaskId: task.id });
  await post(`/api/tasks/${task.id}/done`, { result: "Complete" });
  const current = readTask(home, task.id);
  assert.equal(current.status, "done");
  assert.equal(launches, 1);
  assert.deepEqual(current.subtasks, [child.task.id]);
  assert.deepEqual(current.timeline.filter(event => event.kind === "ask").map(event => event.status), ["answered"]);
});

test("waiting to commit a handoff yields to health and starts the new Owner exactly once", async t => {
  const { home } = localFixture(t);
  const task = createTaskRecord({
    home, title: "Launch once", workspace: home, cwd: home, source: "cli",
    owner: { name: "router", workspace: home, session: "per-task", terminalId: "t1000" },
  });
  let launches = 0;
  const { info } = await startServer(t, {
    home, hcEnabled: false,
    launchExecutor() {
      launches++;
      return { status: 0, stdout: JSON.stringify({ target: "t2000" }), stderr: "" };
    },
  });
  const response = await duringContention(home,
    () => callJson(info, `/api/tasks/${task.id}/handoff`, { method: "POST", body: { handler: "supervisor" } }),
    async () => {
      assert.equal((await callJson(info, "/api/health")).status, 200);
      assert.equal(launches, 1);
      assert.equal(readTask(home, task.id).ownerEpoch, 1);
    });
  assert.equal(response.status, 200, response.text);
  assert.equal(readTask(home, task.id).ownerEpoch, 2);
  assert.equal(launches, 1);
});

test("an Owner failure observed during contention commits after release while health remains available", async t => {
  const { home, fake } = localFixture(t);
  const task = createTaskRecord({
    home, title: "Terminal", workspace: home, cwd: home, source: "cli",
    owner: { name: "router", workspace: home, session: "per-task", terminalId: "t1000" },
  });
  const { info } = await startServer(t, {
    home, env: fake.env({ ...process.env, FAKE_HC_CONNECT_FAIL: "1" }), pollIntervalMs: 60_000,
  });
  fake.update(state => state.terminals.push({
    address: "t1000", state: "finished", exit_code: 1, output: "FAILURE", labels: {},
  }));
  const response = await duringContention(home,
    () => callJson(info, "/api/terminals?scope=all"),
    async () => {
      assert.equal((await callJson(info, "/api/health")).status, 200);
      assert.deepEqual(readTask(home, task.id), task);
    });
  assert.equal(response.status, 200);
  const failures = () => readTask(home, task.id).timeline.filter(event => event.kind === "launch_failed");
  for (let attempt = 0; attempt < 100 && !failures().length; attempt++) {
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  assert.equal(failures().length, 1);
  assert.match(failures()[0].message, /FAILURE/);
});
