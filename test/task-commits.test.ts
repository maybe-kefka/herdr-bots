import assert from "node:assert/strict";
import { bindTaskWorker, recordTaskWorkerReply } from "@herdr-bots/collab/task-workers";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { execFile } from "node:child_process";
import test, { type TestContext } from "node:test";
import { promisify } from "node:util";
import { boardTaskDir } from "@herdr-bots/collab/paths";
import { addUserFollowup, reopenTaskRecord, resumeOwnerRecord, appendOwnerLaunchFailure, appendTaskTimeline, createTaskRecord, doneTaskRecord, linkParentSubtask, replyTaskRecord } from "@herdr-bots/collab/tasks";
import { currentTaskOwner } from "@herdr-bots/protocol/tasks";
import { readTask, writeTask } from "@herdr-bots/collab/storage";
import { followupTaskEntry, handoffTaskEntry } from "@herdr-bots/collab/task-service";
import { taskPromptText } from "@herdr-bots/collab/task-launch";
import { boardTaskPorts } from "@herdr-bots/board/runner/task-ports";
import { answerBoardItemEntry, createTaskAskEntry } from "@herdr-bots/collab/asks";
import { canDeliverTaskEvent, prepareFollowups } from "@herdr-bots/collab/task-delivery";
import { resolveTaskActor } from "@herdr-bots/collab/permissions";
import { localFixture } from "./support/task-handoff.ts";

function fixture(t: TestContext) {
  const { home } = localFixture(t);
  const task = createTaskRecord({
    home, title: "Shared task", workspace: home, cwd: home, source: "cli",
    owner: { name: "router", workspace: home, session: "per-task", terminalId: "t1000" },
  });
  const queued = appendTaskTimeline(home, task, {
    id: "ev-pending", taskId: task.id, at: task.createdAt, kind: "message", channel: "user",
    text: "Continue", epoch: 1, terminalId: "t1000", delivery: "queued", deliveryId: "delivery-1",
  });
  const run = (code: string) => promisify(execFile)(process.execPath, ["--input-type=module", "--eval", `
    import { confirmTaskDelivery } from "@herdr-bots/collab/task-delivery";
    import * as store from "@herdr-bots/collab/task-service";
    import { createTaskAskEntry, answerBoardItemEntry } from "@herdr-bots/collab/asks";
    import { readTask } from "@herdr-bots/collab/storage";
    import { createTaskRecord } from "@herdr-bots/collab/tasks";
    import { bindTaskWorker, recordTaskWorkerReply } from "@herdr-bots/collab/task-workers";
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
  const pending = fx.queued.timeline.find(event => event.id === "ev-pending");
  assert.ok(pending);
  appendTaskTimeline(fx.home, fx.queued, pending);
  doneTaskRecord({ home: fx.home, task: fx.queued, actorName: "router", text: "Finished" });
  const current = fx.read();
  assert.equal(current.status, "done");
  assert.deepEqual(current.timeline.filter(event => event.kind === "message").map(event => event.delivery), ["delivered"]);
  assert.equal(current.timeline.filter(event => event.kind === "done").length, 1);
});

test("a matching receipt arriving after done settles the queued event and preserves the conclusion", async t => {
  const fx = fixture(t);
  const done = doneTaskRecord({ home: fx.home, task: fx.queued, actorName: "router", text: "Finished" });
  await fx.confirm();
  const current = fx.read();
  assert.equal(current.status, "done");
  assert.equal(current.doneAt, done.doneAt);
  assert.deepEqual(current.timeline.filter(event => event.kind === "done"), done.timeline.filter(event => event.kind === "done"));
  assert.deepEqual(current.timeline.filter(event => event.kind === "message").map(event => event.delivery), ["delivered"]);
});

test("reopening fences old sends while the matching batch receipt settles both earlier follow-ups", async t => {
  const { home, queued, read } = fixture(t);
  const target = "t1000";
  const second = addUserFollowup(queued, "More", { delivery: "queued", deliveryId: "delivery-2", terminalId: target });
  const task = writeTask(home, second.task);
  const queue = task.timeline.filter(event => event.kind === "message").map(event => ({
    id: event.deliveryId!, target,
    context: { ownerTaskId: task.id, eventId: event.id, ownerEpoch: task.ownerEpoch, target },
    message: taskPromptText({ task, taskDir: boardTaskDir(home, task.id), kind: "followup", eventId: event.id, message: event.text }),
  }));
  const batch = prepareFollowups(home, queue);
  assert.ok(batch);
  const done = doneTaskRecord({ home, task, actorName: "router" });
  assert.equal(canDeliverTaskEvent(home, queue[0], queue[0].context), false);
  const next = addUserFollowup(reopenTaskRecord(done), "New request", {
    delivery: "queued", deliveryId: "delivery-3", terminalId: target,
  });
  const reopened = writeTask(home, next.task);
  assert.equal(canDeliverTaskEvent(home, queue[0], queue[0].context), false);
  assert.equal(prepareFollowups(home, queue), undefined);
  assert.equal(canDeliverTaskEvent(home, { id: "delivery-3", target }, { ...queue[0].context, eventId: next.eventId }), true);
  const receipt = { id: queue[0].id, target, status: "delivered", deliveredAt: task.updatedAt, deliveredTurn: 3 } as const;
  await batch.confirm({ ...receipt, id: "unrelated" });
  assert.deepEqual(read(), reopened);
  await batch.confirm(receipt);
  const current = read();
  assert.equal(current.status, "working");
  assert.deepEqual(current.timeline.filter(event => event.kind === "message").map(event =>
    [event.delivery, event.deliveredAt, event.deliveredTurn]), [
    ["delivered", receipt.deliveredAt, 3], ["delivered", receipt.deliveredAt, 3], ["queued", undefined, undefined],
  ]);
});

test("handoff accepts confirmations during launch and fences old decisions after assignment", async t => {
  const fx = fixture(t);
  const { home, queued } = fx;
  const context = {
    home, catalog: { defaultWorkspace: home, workspaces: [home] }, hcEnabled: false, ports: boardTaskPorts,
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
    home, catalog: { defaultWorkspace: home, workspaces: [home] }, hcEnabled: false, ports: boardTaskPorts,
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
    home, catalog: { defaultWorkspace: home, workspaces: [home] }, hcEnabled: false, ports: boardTaskPorts,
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
    createTaskRecord({
      home, id: "${id}", title: "Child", workspace: home, cwd: home, source: "cli", parentTaskId: taskId,
      owner: { name: "router", workspace: home, session: "per-task" },
    });
  `)));
  const parent = fx.read();
  assert.deepEqual([...parent.subtasks].sort(), ids);
  assert.deepEqual(parent.timeline.filter(event => event.kind === "subtask").map(event => event.childTaskId).sort(), ids);
  for (const id of ids) assert.equal(readTask(fx.home, id).parentTaskId, parent.id);
  assert.deepEqual(linkParentSubtask(fx.home, parent, readTask(fx.home, ids[0])), parent);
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
    home, catalog: { defaultWorkspace: home, workspaces: [home] }, hcEnabled: false, ports: boardTaskPorts,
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
    bindTaskWorker({
      home, taskId, ownerEpoch: 1, kind: "bot", name: "${writer}", workspace: home,
      terminalId: worker, reportToTerminalId: "t1000",
    });
    const { item } = createTaskAskEntry({ home }, {
      taskId, title: "${writer}", actor: store.taskActorFromEnv(readTask(home, taskId), {
        hcTerminalId: worker, agent: true, human: false,
      }),
    });
    for (let i = 0; i < 12; i++) {
      store.replyTaskEntry({ home }, { taskId, actor: { kind: "human" }, outcome: "result", text: "${writer}-" + i });
    }
    answerBoardItemEntry(home, item.id, {}, { noSend: true });
    recordTaskWorkerReply({ home, taskId, terminalId: worker }, "result", "${writer} finished");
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
