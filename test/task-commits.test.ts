import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { execFile } from "node:child_process";
import test, { type TestContext } from "node:test";
import { promisify } from "node:util";
import {
  answerBoardItemEntry, appendOwnerLaunchFailure, bindTaskWorker, createTaskAskEntry, createTaskRecord,
  currentTaskOwner, doneTaskRecord, followupTaskEntry, handoffTaskEntry, readTask, recordTaskWorkerReply,
  replyTaskRecord, resumeOwnerRecord, writeTask,
} from "../dist/board/store/index.js";
import { resolveTaskActor } from "../dist/board/shared/tasks.js";
import { localFixture } from "./support/task-handoff.ts";

function fixture(t: TestContext) {
  const { home } = localFixture(t);
  const task = createTaskRecord({
    home, title: "Shared task", workspace: home, cwd: home, source: "cli",
    owner: { name: "router", workspace: home, session: "per-task", terminalId: "t1000" },
  });
  const queued = writeTask(home, { ...task, timeline: [...task.timeline, {
    id: "ev-pending", taskId: task.id, at: task.createdAt, kind: "message", channel: "user",
    text: "Continue", epoch: 1, terminalId: "t1000", delivery: "queued", deliveryId: "delivery-1",
  }] });
  const run = (code: string) => promisify(execFile)(process.execPath, ["--input-type=module", "--eval", `
    import { confirmTaskDelivery } from "./dist/board/store/task-delivery.js";
    import * as store from "./dist/board/store/index.js";
    const [home, taskId] = process.argv.slice(1);
    ${code}
  `, home, task.id], { timeout: 5000 });
  const confirm = () => run(`
    await confirmTaskDelivery(home, { id: "delivery-1", target: "t1000", status: "delivered" },
      { ownerTaskId: taskId, eventId: "ev-pending", ownerEpoch: 1, target: "t1000" });
  `);
  return { home, queued, confirm, run, read: () => readTask(home, task.id) };
}

test("done preserves a receipt committed by a separate process after the Owner read the task", async t => {
  const fx = fixture(t);
  await fx.confirm();
  doneTaskRecord({ home: fx.home, task: fx.queued, actorName: "router", text: "Finished" });
  const current = fx.read();
  assert.equal(current.status, "done");
  assert.deepEqual(current.timeline.filter(event => event.kind === "message").map(event => event.delivery), ["delivered"]);
  assert.equal(current.timeline.filter(event => event.kind === "done").length, 1);
});

test("handoff accepts confirmations during launch and fences old decisions after assignment", async t => {
  const fx = fixture(t);
  const { home, queued } = fx;
  const context = {
    home, catalog: { defaultWorkspace: home, workspaces: [home] }, hcEnabled: false,
    async executor() {
      await fx.confirm();
      replyTaskRecord({ home, task: queued, actorName: "router", outcome: "result", text: "Prior work" });
      return { status: 0, stdout: JSON.stringify({ target: "t2000" }), stderr: "" };
    },
  };
  const handed = await handoffTaskEntry(context, {
    taskId: queued.id, target: "supervisor", actor: { kind: "human" },
  });
  assert.equal(handed.ownerEpoch, 2);
  assert.equal(currentTaskOwner(handed).terminalId, "t2000");
  assert.deepEqual(handed.timeline.filter(event => event.kind === "message").map(event => event.delivery), ["delivered"]);
  assert.deepEqual(handed.timeline.filter(event => event.kind === "reply").map(event => event.text), ["Prior work"]);
  assert.equal(handed.timeline.filter(event => event.kind === "owner" && event.action === "handoff").length, 1);
  assert.throws(() => doneTaskRecord({ home, task: queued, actorName: "router" }), /owner/i);
  await fx.confirm();
  assert.deepEqual(fx.read(), handed);
});

test("a done decision during a slow handoff wins alongside a racing receipt", async t => {
  const fx = fixture(t);
  const { home, queued } = fx;
  await assert.rejects(handoffTaskEntry({
    home, catalog: { defaultWorkspace: home, workspaces: [home] }, hcEnabled: false,
    async executor() {
      await Promise.all([fx.confirm(), fx.run(`
        store.doneTaskEntry({ home }, { taskId, actor: { kind: "human" }, text: "Stop" });
      `)]);
      return { status: 0, stdout: JSON.stringify({ target: "t2000" }), stderr: "" };
    },
  }, { taskId: queued.id, target: "supervisor", actor: { kind: "human" } }), /already done/);
  const task = fx.read();
  assert.equal(task.ownerEpoch, 1);
  assert.equal(task.status, "done");
  assert.deepEqual(task.timeline.filter(event => event.kind === "message").map(event => event.delivery), ["delivered"]);
  assert.deepEqual(task.timeline.filter(event => event.kind === "done").map(event => event.text), ["Stop"]);
});

test("a delayed follow-up launch cannot reopen a task closed after the request", async t => {
  const { home } = localFixture(t);
  const task = createTaskRecord({
    home, title: "Offline", workspace: home, cwd: home, source: "cli",
    owner: { name: "router", workspace: home, session: "per-task" },
  });
  await assert.rejects(followupTaskEntry({
    home, catalog: { defaultWorkspace: home, workspaces: [home] }, hcEnabled: false,
    executor() {
      doneTaskRecord({ home, task, actorName: "user" });
      return { status: 0, stdout: JSON.stringify({ target: "t2000" }), stderr: "" };
    },
  }, {
    taskId: task.id, actor: { kind: "human" }, message: "Continue",
    attachments: [{ name: "brief.txt", mime: "text/plain", data: "YWJj" }],
  }), /done/);
  const files = join(home, ".herdr-bots", "runtime", "board", "tasks", task.id, "files");
  assert.deepEqual(existsSync(files) ? readdirSync(files) : [], []);
  const current = readTask(home, task.id);
  assert.equal(current.status, "done");
  assert.equal(currentTaskOwner(current).terminalId, null);
  assert.equal(current.timeline.filter(event => event.kind === "done").length, 1);
});

test("independent child creation preserves both links and exactly one event per sibling", async t => {
  const fx = fixture(t);
  const ids = ["first", "second"];
  await Promise.all(ids.map(id => fx.run(`
    store.createTaskRecord({
      home, id: "${id}", title: "Child", workspace: home, cwd: home, source: "cli", parentTaskId: taskId,
      owner: { name: "router", workspace: home, session: "per-task" },
    });
  `)));
  const parent = fx.read();
  assert.deepEqual([...parent.subtasks].sort(), ids);
  assert.deepEqual(parent.timeline.filter(event => event.kind === "subtask").map(event => event.childTaskId).sort(), ids);
  for (const id of ids) assert.equal(readTask(fx.home, id).parentTaskId, parent.id);
  assert.throws(() => createTaskRecord({
    home: fx.home, id: parent.id, title: "Duplicate", workspace: fx.home, cwd: fx.home, source: "cli",
    owner: { name: "router", workspace: fx.home, session: "per-task" },
  }), /already exists/);
  assert.deepEqual(fx.read(), parent);
});

test("a Worker started before an Owner terminal replacement keeps its starter but cannot act", t => {
  const fx = fixture(t);
  const { home, queued } = fx;
  writeTask(home, resumeOwnerRecord(queued, "t2000").task);
  const bound = bindTaskWorker({
    home, taskId: queued.id, ownerEpoch: 1, name: "helper", workspace: home, kind: "bot",
    reportToTerminalId: "t1000", terminalId: "t3000",
  });
  const worker = bound.roles.find(role => role.role === "worker");
  assert.equal(worker?.reportToTerminalId, "t1000");
  assert.equal(worker?.status, "archived");
  assert.equal(recordTaskWorkerReply({ home, taskId: queued.id, terminalId: "t3000" }, "result", "Late result"), null);
  assert.deepEqual(fx.read(), bound);
});

test("answering the previous Owner's Ask updates both views and preserves the new Owner's blocked reply", async t => {
  const fx = fixture(t);
  const { home, queued } = fx;
  const { item } = createTaskAskEntry({ home }, {
    taskId: queued.id, title: "Decision", actor: resolveTaskActor(queued, { hcTerminalId: "t1000" }),
  });
  await fx.confirm();
  const next = await handoffTaskEntry({
    home, catalog: { defaultWorkspace: home, workspaces: [home] }, hcEnabled: false,
    executor: () => ({ status: 0, stdout: JSON.stringify({ target: "t2000" }), stderr: "" }),
  }, { taskId: queued.id, target: "supervisor", actor: { kind: "human" } });
  replyTaskRecord({ home, task: next, actorName: "supervisor", outcome: "blocked", text: "Other issue" });
  const answer = answerBoardItemEntry(home, item.id, {}, { noSend: true });
  assert.equal(answer.item.status, "answered");
  const task = fx.read();
  assert.equal(task.ownerEpoch, 2);
  assert.equal(task.status, "waiting");
  assert.deepEqual(task.timeline.filter(event => event.kind === "ask").map(event => event.status), ["answered"]);
  assert.deepEqual(task.timeline.filter(event => event.kind === "message").map(event => event.delivery), ["delivered"]);
});

test("a terminal probe finishing after a reply cannot publish a launch failure", async t => {
  const fx = fixture(t);
  const { home, queued } = fx;
  await fx.run(`
    store.replyTaskEntry({ home }, { taskId, actor: { kind: "human" }, outcome: "result", text: "Ready" });
  `);
  const replied = fx.read();
  appendOwnerLaunchFailure(home, queued, "Delayed failure", "router", { terminalId: "t1000", exitCode: 1 });
  assert.deepEqual(fx.read(), replied);
});

test("parallel Worker, Ask and reply commits keep every accepted event once", async t => {
  const fx = fixture(t);
  const writers = ["left", "right", "third", "fourth"];
  await Promise.all(writers.map((writer, index) => fx.run(`
    const worker = "t500${index}";
    store.bindTaskWorker({
      home, taskId, ownerEpoch: 1, kind: "bot", name: "${writer}", workspace: home,
      terminalId: worker, reportToTerminalId: "t1000",
    });
    const { item } = store.createTaskAskEntry({ home }, {
      taskId, title: "${writer}", actor: store.taskActorFromEnv(store.readTask(home, taskId), {
        env: { HC_TERMINAL_ID: worker, BOTS_CURRENT_BOT: "${writer}" },
      }),
    });
    for (let i = 0; i < 12; i++) {
      store.replyTaskEntry({ home }, { taskId, actor: { kind: "human" }, outcome: "result", text: "${writer}-" + i });
    }
    store.answerBoardItemEntry(home, item.id, {}, { noSend: true });
    store.recordTaskWorkerReply({ home, taskId, terminalId: worker }, "result", "${writer} finished");
  `)));
  const task = fx.read();
  const replies = task.timeline.filter(event => event.kind === "reply").map(event => event.text);
  const expected = writers.flatMap(name => [
    ...Array.from({ length: 12 }, (_, i) => `${name}-${i}`), `${name} finished`,
  ]);
  assert.deepEqual(replies.sort(), expected.sort());
  assert.equal(new Set(task.timeline.map(event => event.id)).size, task.timeline.length);
  assert.deepEqual(task.timeline.filter(event => event.kind === "ask").map(event => event.status), writers.map(() => "answered"));
  assert.deepEqual(task.roles.filter(role => role.role === "worker").map(role => role.status), writers.map(() => "completed"));
});
