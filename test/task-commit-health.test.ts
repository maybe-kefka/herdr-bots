import assert from "node:assert/strict";
import { watch } from "node:fs";
import { dirname } from "node:path";
import test from "node:test";
import { acquireFileLock } from "../dist/board/store/file-lock.js";
import { createTaskRecord, readTask, taskStorePath } from "../dist/board/store/index.js";
import { callJson, localFixture, startServer } from "./support/task-handoff.ts";

// A competing link attempt creates a temporary claim alongside the lock. Wait for that attempt
// before probing health so a request still in the HTTP queue cannot satisfy the test.
async function duringContention<T>(file: string, request: () => Promise<T>, health: () => Promise<void>): Promise<T> {
  const release = acquireFileLock(`${file}.commit.lock`);
  assert.ok(release);
  const claim = Promise.withResolvers<void>();
  const watcher = watch(dirname(file), (_, name) => {
    if (name?.startsWith("task.json.commit.lock.") && name.endsWith(".tmp")) claim.resolve();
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
    watcher.close();
    release();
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
  const response = await duringContention(taskStorePath(home, task.id),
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
    const response = await duringContention(taskStorePath(home, task.id),
      () => callJson(info, path, { method: "POST", body }), async () => {
        assert.equal((await callJson(info, "/api/health")).status, 200);
        assert.deepEqual(readTask(home, task.id), before);
      });
    assert.equal(response.status, 200, response.text);
    return response.json;
  };
  const { item } = await post(`/api/tasks/${task.id}/asks`, {
    title: "Decide", actor: { hcTerminalId: "t1000", agent: true },
  });
  await post("/api/items/submit", { home, id: item.id, answers: {} });
  const child = await post("/api/tasks", { title: "Child", handler: "router", parentTaskId: task.id });
  await post(`/api/tasks/${task.id}/done`, { result: "Complete" });
  const current = readTask(home, task.id);
  assert.equal(current.status, "done");
  assert.equal(launches, 1);
  assert.deepEqual(current.subtasks, [child.id]);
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
  const response = await duringContention(taskStorePath(home, task.id),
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
  const response = await duringContention(taskStorePath(home, task.id),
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
