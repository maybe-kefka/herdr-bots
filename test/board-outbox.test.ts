import { createLegacyDatabase, withBoardDatabase } from "./support/board-database.ts";
import { useTaskContext } from "@herdr-bots/collab/task-context";
import { bindTaskWorker } from "@herdr-bots/collab/task-workers";
import { commitDelivery, settleDelivery, enqueueDelivery, listDeliveries } from "@herdr-bots/collab/queue";
import { migrateBoard } from "@herdr-bots/collab/maintenance";
import { readTask } from "@herdr-bots/collab/storage";
import assert from "node:assert/strict";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { boardItemFile, boardPaths, boardTaskFile } from "@herdr-bots/collab/paths";
import { readTerminalDelivery } from "@herdr-bots/hc/delivery";
import { addUserFollowup, createTask, createTaskRecord } from "@herdr-bots/collab/tasks";
import { atomicWriteJson } from "@herdr-bots/board/client/io";
import { boardTaskPorts } from "@herdr-bots/board/runner/task-ports";
import { followupTaskEntry } from "@herdr-bots/collab/task-service";
import { publishDeliveries, tryDeliverBoardItem } from "@herdr-bots/collab/delivery";
import { runtimeEntries } from "@herdr-bots/board/config";
import { answerBoardItemEntry, createBoardItem, createTaskAskEntry, readBoardItem, saveBoardAnswers } from "@herdr-bots/collab/asks";
import { localFixture, startServer } from "./support/task-handoff.ts";
import { waitFor, waitForProcessExit } from "./support/board-server.ts";
import { fixture } from "./support/task-workers.ts";

test("delivery commits use the configured connection settings", t => {
  const { home } = localFixture(t);
  withBoardDatabase(home, db => db.exec(`
    CREATE TABLE settings(timeout, synchronous, foreign_keys);
    CREATE TRIGGER capture AFTER INSERT ON delivery_queue BEGIN
      INSERT INTO settings SELECT timeout, synchronous, foreign_keys
      FROM pragma_busy_timeout, pragma_synchronous, pragma_foreign_keys;
    END;
  `));
  commitDelivery(home, () => enqueueDelivery(home, "probe", { target: "t1000" }));
  withBoardDatabase(home, db => {
    assert.deepEqual({ ...db.prepare("SELECT * FROM settings").get() }, { timeout: 5000, synchronous: 1, foreign_keys: 1 });
  });
});

test("answer and raw Ask delivery commit together before the first probe", t => {
  const { home } = fixture(t);
  const { id } = createBoardItem({ home, title: "Confirm?", replyTo: "t1" });
  assert.throws(() => commitDelivery(home, (...args) => {
    assert.deepEqual(args, []);
    answerBoardItemEntry(home, id, {});
    assert.equal(listDeliveries(home, "queued").length, 1);
    throw new Error("rollback");
  }), /rollback/);
  assert.equal(readBoardItem(home, id).status, "open");
  assert.deepEqual(listDeliveries(home), []);
  answerBoardItemEntry(home, id, {});
  assert.partialDeepStrictEqual(listDeliveries(home), [{ target: "t1", status: "queued", data: {
    message: `[BOARD_REPLY] id=${id} scope=- | Confirm?`,
  } }]);
});

test("a working Owner receives a single ordered envelope including a real bound report and answer", async t => {
  const { home, createTask, fake, env, ownerOf, workerEnv, cli } = fixture(t);
  const task = createTask();
  const owner = ownerOf(task);
  const target = owner.terminalId!;
  const taskId = task.id;
  const change = (status: string) => fake.update(state => {
    state.terminals.find(n => n.address === target).status = status;
  });
  bindTaskWorker({ home, taskId, ownerEpoch: 1, name: "helper", kind: "bot", terminalId: "tw",
    reportToTerminalId: target, workspace: home });
  fake.update(state => state.terminals.push({ address: "tw", state: "live", status: "working",
    labels: { kind: "agent", owner: target, "bots.inbox_seq": "2" } }));
  change("working");
  const { item } = createTaskAskEntry({ home, env: env() }, {
    taskId, title: "Approval", actor: { kind: "owner", epoch: 1, workspace: home, terminalId: target, name: owner.name },
  });
  try {
    const next = await followupTaskEntry({ home, env: env(), catalog: { defaultWorkspace: home, workspaces: [home] }, ports: boardTaskPorts },
      { taskId, message: "Read first", actor: { kind: "human" } });
    answerBoardItemEntry(home, item.id, {});
    tryDeliverBoardItem(home, item.id, { env: env(), waitMs: 0, entry: runtimeEntries().boardEntry });
    const result = cli(["reply", "--result", "Read last", "--json"], workerEnv(taskId, "tw"));
    assert.equal(result.status, 0, result.stderr);
    const queued = listDeliveries(home, "queued");
    assert.equal(queued.length, 3);
    assert.equal(queued[0].id, next.timeline.findLast(event => event.kind === "message")?.deliveryId);
    assert.equal(queued[2].id, JSON.parse(result.stdout).id);
    change("idle");
    await waitFor(async () => listDeliveries(home, "delivered"), rows => rows.length === 3, 5000);
    const sends = fake.logs().filter(entry => entry.cmd === "send-delivered");
    assert.equal(sends.length, 1, JSON.stringify(sends));
    assert.match(sends[0].text, /^\[BATCH\].*\[TASK_FOLLOWUP\].*Read first.*\[BOARD_REPLY\].*Approval.*<hc from="tw">\[RESULT\].*Read last<\/hc>$/s);
    assert.equal(readBoardItem(home, item.id).delivery.status, "delivered");
    const updated = readTask(home, taskId);
    const reply = updated.timeline.findLast(event => event.kind === "reply");
    assert.equal(reply?.delivery, "delivered");
    assert.equal(reply?.deliveredAt, updated.timeline.findLast(event => event.kind === "message")?.deliveredAt);
    assert.equal(updated.roles.at(-1)?.status, "completed");
    assert.equal(fake.readState().terminals.find(n => n.address === "tw").labels["bots.progress_seq"], "2");
  } finally { change("idle"); }
});

for (const sending of [false, true]) {
  test(`restart after SIGKILL ${sending ? "at" : "before"} the send boundary`, async t => {
    const { home, createTask, fake, env, ownerOf, root } = fixture(t);
    const task = createTask();
    const target = ownerOf(task).terminalId!;
    const draftFile = join(root, "typing");
    writeFileSync(draftFile, "draft");
    const update = (patch: object) => fake.update(state => Object.assign(state.terminals.find(n => n.address === target), patch));
    update(sending ? { status: "idle", draftFile } : { status: "working" });
    try {
      const next = await followupTaskEntry({ home, env: env(), catalog: { defaultWorkspace: home, workspaces: [home] }, ports: boardTaskPorts },
        { taskId: task.id, message: "Survive restart", actor: { kind: "human" } });
      const id = next.timeline.findLast(event => event.kind === "message")!.deliveryId!;
      const journal = join(home, ".herdr-bots", "runtime", "deliveries", id, "state.json");
      const state = await waitFor(async () => JSON.parse(readFileSync(journal, "utf8")), row => row.sending === sending);
      if (sending) await waitFor(async () => fake.logs(), logs => logs.some(entry => entry.cmd === "send"));
      assert.ok(state.pid > 1 && state.pid !== process.pid);
      process.kill(state.pid, "SIGKILL");
      await waitForProcessExit(state.pid);
      assert.equal(readTerminalDelivery(home, id).status, sending ? "unknown" : "retryable");
      update({ status: "idle" });
      rmSync(draftFile);
      const { controller } = await startServer(t, { home, env: env(), deliveryIntervalMs: 50 });
      const expected = sending ? "unknown" : "delivered";
      await waitFor(async () => listDeliveries(home, expected), rows => rows.some(row => row.id === id));
      controller.processDeliveries();
      assert.equal(readTask(home, task.id).timeline.findLast(event => event.kind === "message")?.delivery, expected);
      const sends = fake.logs().filter(entry => entry.cmd === "send" && entry.args.includes(target));
      assert.equal(sends.length, 1);
    } finally { rmSync(draftFile, { force: true }); }
  });
}

test("ordinary bots replies split a Board backlog and cannot overtake its first answer", async t => {
  const { home, fake, bots, env } = fixture(t);
  const target = "t42";
  fake.writeState({ terminals: [
    { address: target, state: "live", status: "working", labels: { kind: "agent" } },
    { address: "tw", state: "live", status: "working", labels: { kind: "agent", owner: target } },
  ] });
  const send = (title: string) => {
    const { id } = createBoardItem({ home, title, replyTo: target });
    answerBoardItemEntry(home, id, {});
    return tryDeliverBoardItem(home, id, { env: env(), waitMs: 0, entry: runtimeEntries().boardEntry }).delivery.id!;
  };
  const first = send("First");
  const plain = bots(["reply", "--result", "Second", "--json"], { HERDR_BOTS_HOME: home, HC_TERMINAL_ID: "tw" });
  assert.equal(plain.status, 0, plain.stderr);
  const last = send("Third");
  fake.update(state => { state.terminals[0].status = "idle"; });
  for (const id of [first, JSON.parse(plain.stdout).id, last]) {
    await waitFor(async () => readTerminalDelivery(home, id), result => result.status === "delivered");
  }
  assert.deepEqual(fake.logs().filter(log => log.cmd === "send-delivered").map(log => log.text.split(" ").at(-1)),
    ["First", "Second", "Third"]);
});

test("the server publishes outstanding answers in commit order, even without a CLI claim", async t => {
  const { home, fake, env } = fixture(t);
  fake.writeState({ terminals: [{ address: "t42", state: "live", status: "idle" }] });
  for (const title of ["First", "Second", "Third"]) {
    const { id } = createBoardItem({ home, title, replyTo: "t42" });
    answerBoardItemEntry(home, id, {});
    await new Promise(resolve => setTimeout(resolve, 5));
  }
  await startServer(t, { home, env: env(), deliveryIntervalMs: 50 });
  await waitFor(async () => listDeliveries(home, "delivered"), rows => rows.length === 3);
  assert.deepEqual(fake.logs().filter(log => log.cmd === "send-delivered").map(log => log.text.split(" ").at(-1)),
    ["First", "Second", "Third"]);
});

test("queued reminders keep the latest text and cannot absorb an unknown attempt or an old term", async t => {
  const { home, fake, env, createTask, ownerOf } = fixture(t);
  const task = createTask();
  const target = ownerOf(task).terminalId!;
  const eventId = task.timeline[1].id;
  const change = (status: string) => fake.update(state => {
    state.terminals.find(n => n.address === target).status = status;
  });
  change("working");
  try {
    commitDelivery(home, () => {
      for (const id of ["early", "latest", "uncertain", "obsolete"]) {
        const context = { kind: "nudge", taskId: task.id, eventId, ownerEpoch: id === "obsolete" ? 2 : 1 };
        enqueueDelivery(home, id, { target, message: `[HARNESS_NUDGE] ${id}`, context });
      }
      settleDelivery(home, "uncertain", "unknown");
    });
    publishDeliveries(home, env(), { entry: runtimeEntries().boardEntry });
    publishDeliveries(home, env(), { entry: runtimeEntries().boardEntry });
    change("idle");
    await waitFor(async () => listDeliveries(home, "queued"), rows => !rows.length);
    assert.deepEqual(listDeliveries(home).map(row => row.status), ["delivered", "delivered", "unknown", "failed"]);
    assert.deepEqual(fake.logs().filter(entry => entry.cmd === "send-delivered").map(entry => entry.text), ["[HARNESS_NUDGE] latest"]);
  } finally { change("idle"); }
});

test("a draft waiting for submission cannot leak a body after a resident changes tasks", async t => {
  const { root, home, fake, env, createTask, ownerOf } = fixture(t);
  const task = createTask("supervisor");
  const target = ownerOf(task).terminalId!;
  await useTaskContext(home, target, task.id);
  const other = createTask("supervisor");
  const draftFile = join(root, "draft");
  writeFileSync(draftFile, "typing");
  fake.update(state => Object.assign(state.terminals.find(n => n.address === target), { draftFile, status: "idle" }));
  try {
    const next = await followupTaskEntry({ home, env: env(), catalog: { defaultWorkspace: home, workspaces: [home] }, ports: boardTaskPorts },
      { taskId: task.id, message: "Private body", actor: { kind: "human" } });
    const id = next.timeline.findLast(event => event.kind === "message")!.deliveryId!;
    await waitFor(async () => fake.logs(), logs => logs.some(entry => entry.cmd === "send"));
    await useTaskContext(home, target, other.id);
    await waitFor(async () => readTerminalDelivery(home, id), receipt => receipt.status === "unknown", 3000);
    assert.ok(!fake.logs().some(entry => entry.cmd === "send-delivered"));
    assert.equal(listDeliveries(home, "unknown")[0].id, id);
  } finally { rmSync(draftFile, { force: true }); }
});

function residentTask(home: string) {
  return createTaskRecord({
    home, title: "Legacy", workspace: home, cwd: home, source: "cli",
    owner: { name: "supervisor", workspace: home, session: "resident", terminalId: "t1000" },
  });
}

test("explicit migration upgrades a version-one Board preserving originals without inferring batches", t => {
  const { home } = localFixture(t);
  for (const suffix of ["", "-wal", "-shm"]) rmSync(boardPaths(home).database + suffix, { force: true });
  const task = createTask({
    title: "Legacy", workspace: home, cwd: home, source: "cli",
    owner: { name: "supervisor", workspace: home, session: "resident", terminalId: "t1000" },
  });
  createLegacyDatabase(home, 1, db => {
    db.prepare("INSERT INTO tasks(id,data) VALUES (?,?)").run(task.id, JSON.stringify(task));
    db.prepare("INSERT INTO delivery_queue(id,data) VALUES (?,?)")
      .run("prior", JSON.stringify({ target: "t1000", message: "Original" }));
  });
  assert.throws(() => readTask(home, task.id), /Unsupported Board database version 1/);
  const report = migrateBoard(home);
  assert.equal(report.from, 1);
  assert.equal(report.to, 3);
  assert.deepEqual(readTask(home, task.id), task);
  assert.partialDeepStrictEqual(listDeliveries(home), [{ id: "prior", data: { message: "Original" } }]);
  withBoardDatabase(home, db => {
    assert.equal(db.prepare("PRAGMA user_version").get()?.user_version, 3);
    assert.deepEqual(db.prepare("SELECT * FROM delivery_batches").all(), []);
  });
});

test("the server resumes a migrated claim and Ask without replaying uncertain messages", async t => {
  const { home, second, fake } = localFixture(t);
  const target = "t1000";
  const root = join(boardPaths(home).dir, "..", "deliveries");
  let task = residentTask(second);
  for (const id of ["waiting", "sending", "missing", "mixed"]) {
    const next = addUserFollowup(task, "Text " + id, { delivery: "queued", deliveryId: id, terminalId: target });
    task = next.task;
    if (id === "missing") continue;
    atomicWriteJson(join(root, id, "state.json"), { target, sending: id === "sending", pid: 2147483647 });
    atomicWriteJson(join(root, id, id === "mixed" ? "request.json" : "claimed.json"), {
      target, message: "Raw " + id,
      context: { ownerTaskId: task.id, ownerEpoch: task.ownerEpoch, eventId: id === "mixed" ? "unrelated" : next.eventId, target },
    });
  }
  atomicWriteJson(boardTaskFile(home, task.id), task);
  const ask = createBoardItem({ home: second, title: "Send", replyTo: target });
  const answered = saveBoardAnswers(second, ask.id, {}, { noSend: true });
  atomicWriteJson(boardItemFile(home, ask.id), { ...answered, home,
    delivery: { ...answered.delivery, status: "delivering", id: "ask-send" } });
  atomicWriteJson(join(root, "ask-send", "state.json"), { target, sending: false });
  atomicWriteJson(join(root, "ask-send", "request.json"), { message: "Ask", target, context: { askId: ask.id } });
  migrateBoard(home);
  assert.deepEqual(listDeliveries(home, "queued").map(row => row.id), ["waiting", "ask-send"]);
  fake.writeState({ terminals: [{ address: target, state: "live", status: "idle" }] });
  const { controller } = await startServer(t, { home, env: fake.env(), deliveryIntervalMs: 50 });
  await waitFor(async () => listDeliveries(home, "queued"), entries => !entries.length);
  controller.processDeliveries();
  assert.deepEqual(listDeliveries(home, "delivered").map(row => row.id), ["waiting", "ask-send"]);
  assert.deepEqual(fake.logs().filter(log => log.cmd === "send-delivered").map(log => log.text), ["Raw waiting", "Ask"]);
  assert.equal(readBoardItem(home, ask.id).delivery.status, "delivered");
  assert.deepEqual(readTask(home, task.id).timeline.filter(event => event.kind === "message")
    .map(event => event.delivery), ["delivered", "unknown", "unknown", "unknown"]);
});

test("a legacy digest without a holder wakes its resident with an index only", async t => {
  const { home, second, fake } = localFixture(t);
  const first = residentTask(second);
  const other = residentTask(second);
  const { task, eventId } = addUserFollowup(other, "Private legacy input", {
    deliveryId: "digest-old", delivery: "queued", terminalId: "t1000",
  });
  atomicWriteJson(boardTaskFile(home, first.id), first);
  atomicWriteJson(boardTaskFile(home, other.id), task);
  migrateBoard(home);
  fake.writeState({ terminals: [{ address: "t1000", labels: { kind: "agent" }, state: "live", status: "idle" }] });
  await useTaskContext(home, "t1000", first.id);
  await startServer(t, { home, env: fake.env(), deliveryIntervalMs: 50, livenessCheckIntervalMs: 50 });
  await waitFor(async () => listDeliveries(home, "delivered"), entries => entries.length === 1);
  const [send] = fake.logs().filter(log => log.cmd === "send-delivered");
  assert.match(send.text, /^\[TASK_DIGEST\].*TASK_FOLLOWUP/s);
  assert.doesNotMatch(send.text, /Private legacy input/);
  const { unread } = await useTaskContext(home, "t1000", other.id);
  assert.ok(unread.some(input => input.eventId === eventId && input.text === "Private legacy input"));
});
