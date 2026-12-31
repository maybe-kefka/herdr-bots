import assert from "node:assert/strict";
import { bindTaskWorker, recordTaskWorkerReply } from "@herdr-bots/collab/task-workers";
import { createTaskReconciler } from "@herdr-bots/collab/task-reconciliation";
import { createTaskRecord } from "@herdr-bots/collab/tasks";
import test, { type TestContext } from "node:test";
import { readTask, writeTask } from "@herdr-bots/collab/storage";
import { buildTerminalView } from "@herdr-bots/board/server";
import { taskWorkers } from "@herdr-bots/protocol/tasks";
import { attachTestEnv, createController, startController, waitFor } from "./support/board-server.ts";
import { localFixture } from "./support/task-handoff.ts";
import { seedTaskTrace } from "./support/task-trace.ts";

function workers(t: TestContext) {
  const { home, fake } = localFixture(t);
  const { task, worker, lead, member } = seedTaskTrace(home, fake);
  const bind = (terminalId: string | null) => bindTaskWorker({
    home, taskId: task.id, workspace: home, ownerEpoch: 1, kind: "bot", name: "helper",
    terminalId, reportToTerminalId: "t9911",
  });
  const statuses = () => taskWorkers(readTask(home, task.id)).map(role => role.status);
  const now = Date.now;
  const pastGrace = () => t.mock.method(Date, "now", () => now() + 60_000);
  return { home, fake, task, worker, lead, member, bind, statuses, pastGrace };
}

test("a missing team is archived once after launch grace with its trace intact", async t => {
  const { home, fake, task, worker, lead, member, pastGrace } = workers(t);
  const board = createController(t, { home, env: attachTestEnv(fake) });
  const read = () => taskWorkers(readTask(home, task.id))[0];
  fake.update(state => { state.terminals = [lead.terminal, member.terminal]; });
  board.refreshTerminals();
  const initial = await waitFor(async () => read(), current => current.trace?.length === 2);
  assert.equal(initial.status, "running");

  fake.update(state => { state.terminals = []; });
  board.refreshTerminals();
  assert.equal(read().status, "running");
  pastGrace();
  board.refreshTerminals();
  const archived = await waitFor(async () => read(), current => current.status === "archived");
  assert.ok(archived.endedAt);
  assert.deepEqual(archived.trace?.map(node => node.launchId), initial.trace?.map(node => node.launchId));
  assert.ok(archived.trace?.every(node => node.endedAt));
  board.refreshTerminals();
  const events = readTask(home, task.id).timeline.filter(event =>
    event.kind === "worker" && event.workerId === worker.id && event.action === "archived");
  assert.equal(events.length, 1);
  assert.deepEqual(read(), archived);
});

test("only a confirmed exit closes a listed worker, even when terminal detail is unavailable", t => {
  const { home, fake, bind, statuses, pastGrace } = workers(t);
  for (const terminalId of ["t-unknown", "t-ended", null, "peer/t-remote"]) bind(terminalId);
  pastGrace();
  const unavailable = createController(t, { home, env: { PATH: home } });
  assert.equal(unavailable.refreshTerminals().available, false);
  assert.ok(statuses().every(status => status === "running"));
  const board = createController(t, { home, env: attachTestEnv(fake) });
  fake.update(state => {
    state.terminals = [
      { address: "t-lead", state: "live", status: "idle" },
      { address: "t-unknown", state: "unknown" },
      { address: "t-ended", state: "finished", exit_code: 0 },
    ];
    state.unavailableGet = "t-lead";
  });
  board.refreshTerminals();
  assert.deepEqual(statuses(), ["running", "running", "archived", "running", "running"]);
});

test("a quiet subscription rechecks early removals after grace and verifies omitted live terminals", async t => {
  const { home, fake, lead, bind, statuses } = workers(t);
  bind("t-finished");
  bind("t-gone");
  fake.update(state => {
    state.terminals = [
      { ...lead.terminal, skipSubscribe: true },
      { address: "t-finished", state: "finished", exit_code: 1, skipSubscribe: true },
    ];
  });
  const { controller } = await startController(t, {
    home, env: attachTestEnv(fake, { FAKE_HC_CONNECT_EVENTS: "1" }), livenessEnabled: false,
  });
  assert.equal(controller.refreshTerminals().events, true);
  assert.deepEqual(statuses(), ["running", "running", "running"]);
  const settled = await waitFor(async () => statuses(), current => current[2] === "archived", 6000);
  assert.deepEqual(settled, ["running", "archived", "archived"]);
});

test("a newer live snapshot supersedes an exit while another worker is being checked", async t => {
  const { home, fake, lead, bind, statuses, pastGrace } = workers(t);
  bind("t-gone");
  pastGrace();
  const board = createController(t, { home, env: attachTestEnv(fake) });
  fake.update(state => { state.terminals = [{ ...lead.terminal, state: "finished" }]; });
  board.refreshTerminals();
  fake.update(state => { state.terminals = [lead.terminal]; });
  board.refreshTerminals();
  const settled = await waitFor(async () => statuses(), current => current[1] === "archived");
  assert.deepEqual(settled, ["running", "archived"]);
});

test("a pending lookup respects replies, new bindings and transient lookup failures", async t => {
  const { home, fake, task, bind, statuses, pastGrace } = workers(t);
  bind("t-uncertain");
  bind("t-gone");
  pastGrace();
  fake.update(state => { state.terminals = []; state.unavailableGet = "t-uncertain"; });
  const board = createController(t, { home, env: attachTestEnv(fake) });
  board.refreshTerminals();
  recordTaskWorkerReply({ home, taskId: task.id, terminalId: "t-lead" }, "result", "Complete");
  bind("t-new");
  const settled = await waitFor(async () => statuses(), current => current[2] === "archived");
  assert.deepEqual(settled, ["completed", "running", "archived", "running"]);
});

test("collab task reconciliation dedupes concurrent owner failures and retries after an excerpt failure", async t => {
  const { home } = localFixture(t);
  const task = createTaskRecord({
    id: "task-reconcile-owner", home, title: "Reconcile", workspace: home, cwd: home, source: "board",
    owner: { name: "supervisor", workspace: home, session: "per-task", terminalId: "t1" },
  });
  writeTask(home, task);
  const view = buildTerminalView({
    address: "t1", state: "finished", exit_code: 2, status: null, cwd: home,
    labels: { delivery: "failed" },
  }, null, new Set(), home, [home]);
  const reconciler = createTaskReconciler();
  const options = {
    home, trace: new Map(), terminals: [view], signal: new AbortController().signal,
    isCurrent: () => true, confirmWorkerExit: async () => false, retry: () => {},
  };
  let reads = 0;
  await reconciler.sync({
    ...options,
    readOwnerFailureMessage: async () => {
      reads += 1;
      throw new Error("transient excerpt failure");
    },
  });
  assert.equal(reads, 1);
  assert.equal(readTask(home, task.id).timeline.some(event => event.kind === "launch_failed"), false);

  const started = Promise.withResolvers<void>();
  const finish = Promise.withResolvers<string>();
  const first = reconciler.sync({
    ...options,
    readOwnerFailureMessage: () => {
      reads += 1;
      started.resolve();
      return finish.promise;
    },
  });
  await started.promise;
  assert.deepEqual(await reconciler.sync({
    ...options,
    readOwnerFailureMessage: async () => {
      reads += 1;
      return "duplicate failure";
    },
  }), []);
  finish.resolve("Owner 终端 t1 启动失败（投递失败 (delivery=failed)，退出码 2）");
  await first;
  assert.equal(reads, 2);
  const failures = readTask(home, task.id).timeline.filter(event => event.kind === "launch_failed");
  assert.equal(failures.length, 1);
  assert.partialDeepStrictEqual(failures[0], {
    kind: "launch_failed", targetName: "supervisor", epoch: 1, terminalId: "t1", exitCode: 2,
    message: "Owner 终端 t1 启动失败（投递失败 (delivery=failed)，退出码 2）",
  });
  await reconciler.sync({
    ...options,
    readOwnerFailureMessage: async () => {
      reads += 1;
      return "repeat failure";
    },
  });
  assert.equal(reads, 2);
});
