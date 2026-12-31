import assert from "node:assert/strict";
import { readTaskContext, useTaskContext } from "@herdr-bots/collab/task-context";
import { pendingEvents } from "@herdr-bots/collab/task-ack";
import { bindTaskWorker } from "@herdr-bots/collab/task-workers";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setImmediate } from "node:timers/promises";
import test, { type TestContext } from "node:test";
import { acquireFileLock } from "@herdr-bots/hc/delivery";
import { boardItemDeliveryLock } from "@herdr-bots/collab/paths";
import { BoardLivenessEngine } from "@herdr-bots/board/server/liveness";
import { planHandoffTaskRecord } from "@herdr-bots/collab/tasks";
import { listDeliveries } from "@herdr-bots/collab/queue";
import { readTask, writeTask } from "@herdr-bots/collab/storage";
import { followupTaskEntry } from "@herdr-bots/collab/task-service";
import { boardTaskPorts } from "@herdr-bots/board/runner/task-ports";
import { tryDeliverBoardItem } from "@herdr-bots/collab/delivery";
import { runtimeEntries } from "@herdr-bots/board/config";
import { answerBoardItemEntry, createTaskAskEntry, listBoardItems, readBoardItem } from "@herdr-bots/collab/asks";
import { fixture } from "./support/task-workers.ts";
import { onBoardCleanup, waitFor } from "./support/board-server.ts";

function resident(t: TestContext) {
  const fx = fixture(t);
  const { home, fake, env } = fx;
  const first = fx.createTask("supervisor");
  const target = fx.ownerOf(first).terminalId;
  const change = (patch: object) => fake.update(state => Object.assign(state.terminals.find(n => n.address === target), patch));
  const labels = fake.readState().terminals.find(entry => entry.address === target).labels;
  change({ status: "idle", labels: { ...labels, delivery: "sent" } });
  const sent = () => fake.logs().filter(entry => entry.cmd === "send-delivered").map(entry => entry.text as string);
  const select = (id: string) => useTaskContext(home, target, id);
  const context = () => readTaskContext(home, target);
  const follow = (taskId: string, message: string) => followupTaskEntry({
    home, env: env(), catalog: { defaultWorkspace: home, workspaces: [home] }, ports: boardTaskPorts,
  }, { taskId, message, actor: { kind: "human" } });
  function start() {
    let now = 0;
    const engine = new BoardLivenessEngine({
      env: env(), idleDebounceMs: 100, checkIntervalMs: 10, now: () => now,
      getWorkspaces: () => [home], getItems: () => listBoardItems(home), getTerminals: () => fake.readState().terminals,
    });
    onBoardCleanup(t, () => engine.stop());
    return {
      stop: () => engine.stop(),
      async tick(elapsed = 0) {
        now += elapsed;
        engine.tick();
        await setImmediate();
        return engine.snapshot().ownerTasks;
      },
    };
  }
  return { ...fx, first, target, change, sent, select, context, follow, start };
}

test("only the selected task goes directly to a shared resident, other input waits durably for task use", async t => {
  const { home, first, createTask, select, context, follow, sent } = resident(t);
  await select(first.id);
  const second = createTask("supervisor");
  assert.equal(second.timeline[1].delivery, "queued");
  const updated = await follow(second.id, "Private notes");
  assert.partialDeepStrictEqual(updated.timeline.at(-1), { delivery: "queued" });
  assert.equal(context().state, "active");
  assert.deepEqual(sent(), []);
  await follow(first.id, "Current input");
  assert.equal(sent().length, 1);
  assert.match(sent()[0], /^\[TASK_FOLLOWUP\].*Current input/s);
  const { unread } = await select(second.id);
  assert.deepEqual(unread.map(event => event.kind), ["TASK", "TASK_FOLLOWUP"]);
  assert.match(unread[1].text, /Private notes/);
  assert.deepEqual((await select(second.id)).unread, []);
  const read = readTask(home, second.id);
  assert.equal(pendingEvents(read, []).size, 2);
  for (const input of unread) {
    const event = read.timeline.find(event => event.id === input.eventId);
    assert.ok(event && "delivery" in event && event.delivery === "delivered" && event.deliveredAt);
  }
});

test("a late answer for a different task waits for selection, Worker and redirected answers keep their recipients", async t => {
  const { home, first, target, createTask, select, sent, context, env, fake, start } = resident(t);
  const { id: taskId } = createTask("supervisor");
  const { roles } = bindTaskWorker({ home, taskId, ownerEpoch: 1, name: "helper", kind: "bot", terminalId: "tw",
    reportToTerminalId: target, workspace: home });
  fake.update(state => state.terminals.push({ address: "tw", state: "live", status: "idle" }));
  const ask = (terminalId: string, replyTo?: string) => createTaskAskEntry({ home, env: env() }, {
    taskId, title: "Confirm", replyTo, fields: [{ name: "choice", type: "text", label: "Choice" }],
    actor: terminalId === target ? { kind: "owner", epoch: 1, workspace: home, terminalId, name: "supervisor" }
      : { kind: "worker", terminalId, workerId: roles.at(-1)!.id },
  }).item;
  function answer(id: string) {
    answerBoardItemEntry(home, id, { choice: "blue" });
    return tryDeliverBoardItem(home, id, { env: env(), waitMs: 5000, entry: runtimeEntries().boardEntry });
  }
  const ownerAsk = ask(target);
  await select(taskId);
  await select(first.id);
  const queued = answer(ownerAsk.id);
  assert.equal(queued.delivery.status, "pending");
  assert.deepEqual(sent(), []);
  assert.equal(context().state, "active");
  for (const item of [ask("tw"), ask(target, "tw")]) {
    assert.partialDeepStrictEqual(answer(item.id).delivery, { status: "delivered", target: "tw" });
  }
  assert.equal(sent().length, 2);
  const engine = start();
  await engine.tick();
  await waitFor(async () => context(), selection => selection.state === "stale");
  assert.match(sent()[2], /^\[TASK_DIGEST\].*count=1.*BOARD_REPLY/s);
  assert.doesNotMatch(sent()[2], /blue/);
  const { unread } = await select(taskId);
  assert.deepEqual(unread.map(event => event.kind), ["BOARD_REPLY"]);
  assert.match(unread[0].text, /choice=blue/);
  assert.equal(readBoardItem(home, ownerAsk.id).delivery.status, "delivered");
  assert.equal(answer(ask(target).id).delivery.status, "delivered");
});

test("task use leaves the entire batch unread until every queued answer can be delivered", async t => {
  const { home, first, target, createTask, select, context, env, cli, ownerEnv, follow, sent } = resident(t);
  await select(first.id);
  const { id: taskId } = createTask("supervisor");
  const ids = ["blue", "green"].map(choice => {
    const { item } = createTaskAskEntry({ home, env: env() }, {
      taskId, title: "Confirm", fields: [{ name: "choice", type: "text", label: "Choice" }],
      actor: { kind: "owner", epoch: 1, workspace: home, terminalId: target, name: "supervisor" },
    });
    answerBoardItemEntry(home, item.id, { choice });
    assert.equal(tryDeliverBoardItem(home, item.id, {
      env: env(), entry: runtimeEntries().boardEntry,
    }).delivery.status, "pending");
    return item.id;
  });
  const before = await follow(taskId, "Review both answers");
  const release = acquireFileLock(boardItemDeliveryLock(home, ids[1]));
  assert.ok(release);
  try {
    const attempt = cli(["task", "use", taskId, "--json"], ownerEnv(first));
    assert.notEqual(attempt.status, 0);
    assert.match(attempt.stderr, /retry.*task use/i);
    assert.deepEqual(context(), { state: "active", taskId: first.id, ownerEpoch: 1 });
    assert.deepEqual(readTask(home, taskId).timeline, before.timeline);
    for (const id of ids) assert.equal(readBoardItem(home, id).delivery.status, "pending");
  } finally { release(); }

  const { unread } = await select(taskId);
  const replies = unread.filter(event => event.kind === "BOARD_REPLY");
  assert.equal(replies.length, 2);
  assert.match(replies[0].text, /choice=blue/);
  assert.match(replies[1].text, /choice=green/);
  assert.ok(unread.some(event => event.text === "Review both answers"));
  for (const id of ids) {
    const { delivery } = readBoardItem(home, id);
    assert.partialDeepStrictEqual(delivery, { status: "delivered", outcome: "delivered", target });
    assert.ok(delivery.deliveredAt);
  }
  assert.deepEqual((await select(taskId)).unread, []);
  assert.deepEqual(sent(), []);
});

test("idle wake-up aggregates unread tasks once across restarts, then task use enables per-event reminders", async t => {
  const { home, first, fake, target, createTask, select, context, change, sent, follow, start } = resident(t);
  await select(first.id);
  change({ status: "working" });
  const b = createTask("supervisor");
  const c = createTask("supervisor");
  await follow(b.id, "Private notes");
  const before = start();
  await before.tick();
  await before.tick(200);
  await before.stop();
  change({ status: "done" });
  const engine = start();
  fake.update(state => state.terminals.push({ address: "tj", state: "live", labels: { kind: "job", owner: target } }));
  await engine.tick();
  fake.update(state => { state.terminals = state.terminals.filter(n => n.address !== "tj"); });
  const dir = join(home, ".herdr-bots", "runtime", "deliveries", "other");
  mkdirSync(dir, { recursive: true });
  for (const route of [{ target }, { sender: target, target: "tw" }]) {
    writeFileSync(join(dir, "state.json"), JSON.stringify({ ...route, deadline: Date.now() + 60000, sending: false }));
    await engine.tick(200);
  }
  assert.deepEqual(sent(), []);
  assert.equal(context().state, "active");
  rmSync(dir, { recursive: true });
  await engine.tick();
  await waitFor(async () => context(), selection => selection.state === "stale", 1500);
  assert.equal(sent().length, 1);
  assert.equal(listDeliveries(home, "delivered").length, 3);
  const [digest] = sent();
  assert.match(digest, /^\[TASK_DIGEST\].*board task use <task_id>/s);
  assert.doesNotMatch(digest, /Private notes|Do it/);
  const row = (id: string) => digest.split("\n").find(line => line.includes(`task_id=${id}`)) ?? "";
  assert.match(row(b.id), /Ship feature.*count=2.*TASK_FOLLOWUP/);
  assert.match(row(c.id), /Ship feature.*count=1.*TASK/);
  assert.equal(row(first.id), "");
  await engine.stop();
  const restart = start();
  await restart.tick();
  const pending = await restart.tick(200);
  assert.ok(pending.filter(entry => entry.taskId === b.id || entry.taskId === c.id).every(entry => entry.state === "digest"));
  // The fake terminal logs a send before the Board receives and applies its receipt.
  await waitFor(() => restart.tick(), entries => entries.some(entry => entry.taskId === first.id && entry.state === "nudged"));
  assert.equal(sent().length, 2);
  assert.ok(sent()[1].includes(`task_id=${first.id}`));
  const { unread } = await select(b.id);
  assert.equal(unread.length, 2);
  await waitFor(() => restart.tick(200), entries => entries.filter(entry => entry.taskId === b.id && entry.state === "nudged").length === 2);
  assert.equal(sent().length, 4);
  for (const { eventId } of unread) assert.ok(sent().some(text => text.includes(`event_id=${eventId}`)));
  assert.equal(context().state, "active");
});

test("selection and handoff during the final probe remove obsolete digest rows", async t => {
  const { home, first, createTask, select, start, sent, context } = resident(t);
  await select(first.id);
  const b = createTask("supervisor");
  const c = createTask("supervisor");
  const other = createTask("supervisor");
  const engine = start();
  await engine.tick();
  await select(b.id);
  writeTask(home, planHandoffTaskRecord({
    task: readTask(home, c.id), cwd: home,
    target: { name: "supervisor", workspace: home, session: "resident", terminalId: "t-other" },
  }));
  await waitFor(async () => context(), selection => selection.state === "stale");
  await engine.stop();
  assert.equal(sent().length, 1);
  assert.ok(sent()[0].includes(other.id));
  assert.ok(!sent()[0].includes(b.id) && !sent()[0].includes(c.id));
  assert.equal(context().state, "stale");
});

test("a late digest receipt cannot invalidate a newer selection, and only new events wake the Owner again", async t => {
  const { root, first, createTask, select, fake, start, sent, change, context, follow, cli, ownerEnv } = resident(t);
  await select(first.id);
  const b = createTask("supervisor");
  const draftFile = join(root, "draft");
  writeFileSync(draftFile, "typing");
  change({ draftFile });
  const engine = start();
  await engine.tick();
  await waitFor(async () => fake.logs(), logs => logs.some(entry => entry.cmd === "send"));
  try {
    const implicit = cli(["task", "show", "--json"], ownerEnv(first));
    assert.notEqual(implicit.status, 0, "a digest can arrive before the send command returns its receipt");
    assert.match(implicit.stderr, /board task use.*--task-id/i);
    assert.equal(cli(["task", "show", "--task-id", first.id, "--json"], ownerEnv(first)).status, 0);
    await select(first.id);
  } finally { rmSync(draftFile, { force: true }); }
  await waitFor(async () => sent(), messages => messages.length === 1);
  await engine.stop();
  assert.equal(context().state, "active");
  const restarted = start();
  await restarted.tick();
  assert.deepEqual((await select(b.id)).unread.map(event => event.kind), ["TASK"]);
  await select(first.id);
  await follow(b.id, "More");
  await waitFor(() => restarted.tick(), () => context().state === "stale");
  assert.equal(sent().length, 2);
  assert.match(sent()[1], /count=1.*TASK_FOLLOWUP/);
});

test("an ambiguous digest receipt survives a restart without resending or consuming the input", async t => {
  const { first, createTask, select, change, start, sent, context } = resident(t);
  await select(first.id);
  const second = createTask("supervisor");
  change({ dropSendReceipt: true });
  const engine = start();
  await engine.tick();
  await waitFor(async () => sent(), messages => messages.length === 1);
  await engine.stop();
  change({ dropSendReceipt: false });
  const restarted = start();
  await restarted.tick();
  const snapshot = await restarted.tick(200);
  assert.equal(snapshot.find(entry => entry.taskId === second.id)?.state, "digest");
  await waitFor(async () => sent(), messages => messages.length === 2);
  assert.match(sent()[1], /^\[HARNESS_NUDGE\]/);
  assert.equal(context().state, "active");
  assert.equal((await select(second.id)).unread.length, 1);
});

test("queued bound reports persist once with file references and settle the Worker without claiming terminal delivery", async t => {
  const { fake, first, home, target, createTask, cli, workerEnv, select, sent, context, start } = resident(t);
  await select(first.id);
  const { id: taskId } = createTask("supervisor");
  for (const outcome of ["blocked", "result"]) {
    const terminalId = `tw-${outcome}`;
    bindTaskWorker({ home, taskId, ownerEpoch: 1, name: "helper", kind: "bot", terminalId,
      reportToTerminalId: target, workspace: home });
    fake.update(state => state.terminals.push({ address: terminalId, state: "live", status: "working",
      labels: { kind: "agent", owner: target, "bots.inbox_seq": "2" } }));
    const reply = cli(["reply", `--${outcome}`, "Worker notes", "--file", "output.txt", "--json"], workerEnv(taskId, terminalId));
    assert.equal(reply.status, 0, reply.stderr);
    const receipt = JSON.parse(reply.stdout);
    assert.equal(receipt.status, "queued");
    const task = readTask(home, taskId);
    const reports = task.timeline.filter(event => event.kind === "reply" && event.outcome === outcome);
    assert.equal(reports.length, 1);
    assert.partialDeepStrictEqual(reports[0], { deliveryId: receipt.id, delivery: "queued", terminalId: target });
    assert.equal(task.roles.at(-1)?.status, outcome === "blocked" ? "blocked" : "completed");
    assert.equal(task.status, "working");
    const sender = fake.readState().terminals.find(n => n.address === terminalId);
    assert.equal(sender.labels["bots.progress_seq"], "2");
    assert.equal(sender.labels["bots.state"], outcome === "blocked" ? "blocked" : "replied");
    assert.deepEqual(sent(), []);
    assert.equal(context().state, "active");
  }
  const engine = start();
  await engine.tick();
  await waitFor(async () => context(), selection => selection.state === "stale");
  assert.match(sent()[0], /^\[TASK_DIGEST\].*count=3.*TASK,BLOCKED,RESULT/s);
  assert.doesNotMatch(sent()[0], /Worker notes|output.txt/);
  const { unread } = await select(taskId);
  assert.deepEqual(unread.map(event => event.kind), ["TASK", "BLOCKED", "RESULT"]);
  for (const event of unread.slice(1)) assert.match(event.text, /Worker notes.*ref=.*output\.txt/s);
});
