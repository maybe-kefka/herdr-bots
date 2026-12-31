import { withBoardDatabase } from "./support/board-database.ts";
import { pendingEvents } from "@herdr-bots/collab/task-ack";
import { invalidateTaskContext, readTaskContext, unreadTaskEvents, useTaskContext } from "@herdr-bots/collab/task-context";
import { bindTaskWorker, confirmTaskWorkerReply, recordTaskWorkerReply } from "@herdr-bots/collab/task-workers";
import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { commitWithContextDetach, readTask, withContextLock, writeTask } from "@herdr-bots/collab/storage";
import { confirmTaskDelivery } from "@herdr-bots/collab/task-delivery";
import { tryDeliverBoardItem } from "@herdr-bots/collab/delivery";
import { runtimeEntries } from "@herdr-bots/board/config";
import { addUserFollowup, planHandoffTaskRecord, resumeOwnerRecord, appendTaskAskEvent, markTaskAskAnswered } from "@herdr-bots/collab/tasks";
import { answerBoardItemEntry } from "@herdr-bots/collab/asks";
import { fixture } from "./support/task-workers.ts";

function resident(t: TestContext) {
  const fx = fixture(t);
  const first = fx.createTask("supervisor");
  const owner = fx.ownerEnv(first);
  function json(...args: string[]) {
    const result = fx.cli([...args, "--json"], owner);
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  }
  return { ...fx, first, owner, json };
}

test("task use reads a resident Owner's pending input once across switches without acknowledging it", t => {
  const { home, first, json, createTask, owner, cli } = resident(t);
  const second = createTask("supervisor");
  assert.equal(json("task", "use").state, "none");
  const selected = json("task", "use", second.id);
  assert.equal(selected.state, "active");
  assert.equal(selected.taskId, second.id);
  assert.equal(selected.ownerEpoch, 1);
  assert.equal(selected.unread.length, 1);
  assert.equal(selected.unread[0].eventId, second.timeline[1].id);
  assert.match(selected.unread[0].text, /Do it/);
  assert.equal(json("task", "use").taskId, second.id);
  const text = cli(["task", "use", first.id], owner);
  assert.equal(text.status, 0, text.stderr);
  assert.match(text.stdout, /Do it/);
  assert.ok(text.stdout.includes(`event_id=${first.timeline[1].id}`));
  assert.equal(json("task", "use", "--clear").state, "none");
  assert.deepEqual(json("task", "use", second.id).unread, []);
  assert.ok(pendingEvents(readTask(home, second.id), []).has(second.timeline[1].id));
});

test("resident context selects task commands and launches while explicit selections only affect one invocation", t => {
  const { first, json, createTask, home, owner, cli, workersOf } = resident(t);
  const second = createTask("supervisor");
  json("task", "use", second.id);
  assert.equal(json("task", "show").id, second.id);
  assert.equal(json("task", "show", "--task-id", first.id).id, first.id);
  assert.equal(json("task", "reply", "--message", "Reading").id, second.id);
  assert.equal(json("ask", "--title", "Select").item.taskId, second.id);
  assert.equal(json("ask", "--title", "Other", "--task-id", first.id).item.taskId, first.id);
  for (const args of [["task", "run", "helper"], ["task", "team", "crew"]]) {
    json(...args, "--bg", "--no-board");
  }
  assert.equal(workersOf(readTask(home, second.id)).length, 2);
  assert.equal(workersOf(readTask(home, first.id)).length, 0);
  assert.equal(json("task", "handoff", "router", "--force").id, second.id);
  assert.equal(json("task", "use").state, "none");
  assert.notEqual(cli(["task", "use", second.id], owner).status, 0);
  json("task", "use", first.id);
  assert.equal(json("task", "done").id, first.id);
  assert.equal(json("task", "use").state, "none");
  assert.notEqual(cli(["task", "use", first.id], owner).status, 0);
});

test("closing a stale selection keeps read events and reopening requires a fresh selection", t => {
  const { first, owner, home, cli, json } = resident(t);
  const { item } = json("ask", "--task-id", first.id, "--title", "Pick", "--field", "color:text:Color");
  answerBoardItemEntry(home, item.id, { color: "blue" }, { noSend: true });
  const { unread } = json("task", "use", first.id);
  assert.ok(unread.some(event => event.kind === "BOARD_REPLY"));
  const failed = cli(["task", "done", "--result", "x".repeat(20001)], owner);
  assert.notEqual(failed.status, 0);
  assert.match(failed.stderr, /Invalid task conclusion/);
  assert.equal(json("task", "use").state, "active");
  invalidateTaskContext(home, owner.HC_TERMINAL_ID, null);
  assert.equal(json("task", "use").state, "stale");
  assert.equal(json("task", "done", "--task-id", first.id).status, "done");
  assert.equal(json("task", "use").state, "none");
  const reopened = cli(["task", "followup", first.id, "--home", home, "--message", "Please continue", "--json"]);
  assert.equal(reopened.status, 0, reopened.stderr);
  assert.equal(JSON.parse(reopened.stdout).ownerEpoch, first.ownerEpoch);
  assert.equal(json("task", "use").state, "none");
  assert.deepEqual(json("task", "use", first.id).unread.map(event => event.text), ["Please continue"]);
});

test("explicit completion and handoff preserve the selected Task and its read history", t => {
  const { first, createTask, json } = resident(t);
  const second = createTask("supervisor");
  const third = createTask("supervisor");
  json("task", "use", second.id);
  assert.equal(json("task", "done", "--task-id", first.id).status, "done");
  assert.equal(json("task", "show").id, second.id);
  assert.equal(json("task", "handoff", "router", "--task-id", third.id).ownerEpoch, 2);
  assert.equal(json("task", "show").id, second.id);
  assert.deepEqual(json("task", "use", second.id).unread, []);
});

test("only confirmed cross-task delivery invalidates the selection and blocks implicit writes", async t => {
  const { home, first, owner, createTask, cli, json } = resident(t);
  const second = createTask("supervisor");
  json("task", "use", first.id);
  const target = owner.HC_TERMINAL_ID;
  async function deliver(taskId: string, status: "delivered" | "unknown") {
    const id = "send-" + taskId + status;
    const { task, eventId } = addUserFollowup(readTask(home, taskId), "Look here", {
      delivery: "queued", deliveryId: id, terminalId: target,
    });
    writeTask(home, task);
    assert.equal(json("task", "use").state, "active");
    await confirmTaskDelivery(home, { id, target, status, error: "unknown" }, {
      ownerTaskId: taskId, eventId, ownerEpoch: 1, target,
    });
  }
  await deliver(first.id, "delivered");
  await deliver(second.id, "unknown");
  await deliver(second.id, "delivered");
  assert.equal(json("task", "use").state, "stale");
  for (const args of [
    ["task", "reply", "--message", "Update"], ["task", "done"], ["task", "handoff", "router"],
    ["ask", "--title", "Question"], ["task", "run", "helper", "--bg"], ["task", "team", "crew", "--bg"],
  ]) {
    const result = cli(args, owner);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /stale.*board task use <id>.*--task-id/i);
  }
  assert.equal(json("ask", "--title", "Override", "--task-id", second.id).item.taskId, second.id);
  assert.equal(json("task", "use").state, "stale");
  json("task", "use", "--clear");
  assert.equal(json("ask", "--title", "Independent").item.taskId, undefined);
});

test("task use returns new follow-ups, Worker reports and late Ask answers in arrival order", t => {
  const { json, first, owner, home, taskDir } = resident(t);
  const taskId = first.id;
  const target = owner.HC_TERMINAL_ID;
  const { item } = json("ask", "--task-id", taskId, "--title", "Pick", "--field", "color:text:Color");
  json("task", "use", taskId);
  const { task, eventId } = addUserFollowup(readTask(home, taskId), "Check file", {
    delivery: "queued", terminalId: target, attachments: [{ name: "note.txt", storageName: "att9-note.txt" }],
  });
  writeTask(home, task);
  const worker = { home, taskId, terminalId: "t7923" };
  bindTaskWorker({ ...worker, kind: "bot", name: "helper", workspace: home, ownerEpoch: 1, reportToTerminalId: target });
  recordTaskWorkerReply(worker, "blocked", "Need approval");
  recordTaskWorkerReply(worker, "result", "Released");
  const answered = answerBoardItemEntry(home, item.id, { color: "blue" }, { noSend: true });
  const { unread } = json("task", "use", taskId);
  assert.deepEqual(unread.map(event => event.kind), ["TASK_FOLLOWUP", "BLOCKED", "RESULT", "BOARD_REPLY"]);
  assert.equal(unread[0].eventId, eventId);
  assert.match(unread[0].text, /Check file/);
  assert.ok(unread[0].text.includes(taskDir(taskId)));
  assert.match(unread[0].text, /att9-note.txt/);
  assert.match(unread[1].text, /Need approval/);
  assert.match(unread[2].text, /Released/);
  assert.match(unread[3].text, /color=blue/);
  assert.equal(unread[3].at, answered.item.answeredAt);
  assert.deepEqual(json("task", "use", taskId).unread, []);
});

test("cross-task Ask and Worker receipts and a delivered digest invalidate but never consume input", async t => {
  const { json, first, owner, home, createTask, env, fake } = resident(t);
  const { id: taskId } = createTask("supervisor");
  const starter = owner.HC_TERMINAL_ID;
  json("task", "use", first.id);
  const { item } = json("ask", "--task-id", taskId, "--title", "Pick", "--field", "color:text:Color");
  answerBoardItemEntry(home, item.id, { color: "green" }, { noSend: true });
  assert.equal(json("task", "use").state, "active");
  const delivered = tryDeliverBoardItem(home, item.id, {
    retry: true, env: env(), waitMs: 5000, entry: runtimeEntries().boardEntry,
  });
  assert.equal(delivered.delivery.status, "pending");
  const index = fake.logs().findLast(entry => entry.cmd === "send-delivered");
  assert.ok(index);
  assert.match(index.text, /^\[TASK_DIGEST\].*BOARD_REPLY/s);
  assert.doesNotMatch(index.text, /color=green/);
  assert.equal(json("task", "use").state, "stale");
  json("task", "use", first.id);
  const worker = { home, taskId, terminalId: "t7900" };
  const bound = bindTaskWorker({ ...worker, kind: "bot", name: "helper", workspace: home,
    ownerEpoch: 1, reportToTerminalId: starter });
  const confirmation = {
    starter, ownerEpoch: 1, workerId: bound.roles.at(-1)!.id, superseded: false, deliveredAt: new Date().toISOString(),
  };
  await confirmTaskWorkerReply({ ...worker, confirmation }, "result", "Done");
  assert.equal(json("task", "use").state, "stale");
  json("task", "use", first.id);
  invalidateTaskContext(home, starter, null);
  assert.equal(json("task", "use").state, "stale");
  const unread = unreadTaskEvents(home, readTask(home, taskId));
  assert.ok(unread.some(event => event.kind === "BOARD_REPLY"));
  assert.ok(unread.some(event => event.kind === "RESULT"));
  assert.deepEqual(json("task", "use", taskId).unread, unread);
  assert.deepEqual(unreadTaskEvents(home, readTask(home, taskId)), []);
});

test("a resident can ask independently for one invocation without bypassing other task bindings", t => {
  const { first, json, createTask, cli, owner, ownerEnv } = resident(t);
  json("task", "use", first.id);
  const args = ["ask", "--title", "Independent", "--no-task"];
  assert.equal(json(...args).item.taskId, undefined);
  assert.equal(json("task", "use").taskId, first.id);
  assert.notEqual(cli([...args, "--task-id", first.id], owner).status, 0);
  const perTask = createTask("router");
  assert.notEqual(cli(args, ownerEnv(perTask)).status, 0);
  assert.notEqual(cli(["task", "use", perTask.id], ownerEnv(perTask)).status, 0);
});

test("task use is isolated by terminal, workspace and current term", async t => {
  const { first, home, owner, json } = resident(t);
  const task = readTask(home, first.id);
  const terminalId = owner.HC_TERMINAL_ID;
  const selections = await Promise.all([useTaskContext(home, terminalId, task.id), useTaskContext(home, terminalId, task.id)]);
  assert.equal(selections.flatMap(selection => selection.unread).length, 1);
  assert.equal(readTaskContext(fixture(t).home, terminalId).state, "none");
  assert.equal(readTaskContext(home, "t999").state, "none");
  await assert.rejects(useTaskContext(home, "t999", task.id), /current resident Owner/);
  writeTask(home, planHandoffTaskRecord({
    task, cwd: home, target: { name: "supervisor", workspace: home, session: "resident", terminalId },
  }));
  assert.equal(json("task", "use").state, "none");
  const selected = json("task", "use", task.id);
  assert.equal(selected.ownerEpoch, 2);
  const selection = { state: "active", taskId: task.id, ownerEpoch: 2 };
  withContextLock({ home, terminalId }, (...args) => {
    assert.equal(args.length, 1);
    assert.deepEqual(args[0].selection, selection);
  });
  withContextLock({ home, terminalId: "other" }, state => assert.deepEqual(state.selection, { state: "none" }));
  // A delayed release for the previous epoch must leave this selection intact.
  commitWithContextDetach(home, task, () => {});
  assert.deepEqual(readTaskContext(home, terminalId), selection);
  assert.equal(selected.unread.length, 1);
  assert.notEqual(selected.unread[0].eventId, task.timeline[1].id);
});

test("losing the initial resident terminal never silently converts an implicit dispatch to an unbound run", t => {
  const { first, home, owner, cli, json } = resident(t);
  json("task", "use", first.id);
  writeTask(home, resumeOwnerRecord(readTask(home, first.id), "t999").task);
  assert.equal(json("task", "use").state, "stale");
  const launch = cli(["task", "run", "helper", "--bg", "--no-board"], owner);
  assert.notEqual(launch.status, 0);
  assert.match(launch.stderr, /stale.*board task use/i);
});

test("missing legacy Ask items do not hide pending input from the same task", t => {
  const { home, first, json } = resident(t);
  const task = appendTaskAskEvent(home, readTask(home, first.id), "missing-item");
  markTaskAskAnswered(home, task, "missing-item");
  const { unread } = json("task", "use", first.id);
  assert.equal(unread.length, 1);
  assert.equal(unread[0].kind, "TASK");
});

test("damaged context data blocks implicit launches until an explicit clear", t => {
  const { home, first, json, cli, owner } = resident(t);
  json("task", "use", first.id);
  withBoardDatabase(home, db => db.exec("UPDATE active_task_contexts SET data='{}'"));
  const attempt = cli(["task", "run", "helper", "--bg", "--no-board"], owner);
  assert.notEqual(attempt.status, 0);
  assert.match(attempt.stderr, /board task use --clear/);
  assert.equal(json("task", "use", "--clear").state, "none");
  assert.equal(json("task", "use", first.id).unread.length, 1);
});
