import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import * as fc from "fast-check";
import { claimAnswer } from "@herdr-bots/collab/delivery";
import { TaskStoreError } from "@herdr-bots/collab/errors";
import { resolveTaskActor } from "@herdr-bots/collab/permissions";
import { listDeliveries } from "@herdr-bots/collab/queue";
import { createCollaboration, taskCapabilities, taskCapabilityHooks } from "@herdr-bots/collab/scoped";
import { readTask, writeTask } from "@herdr-bots/collab/storage";
import { createTaskRecord as makeTask, planHandoffTaskRecord } from "@herdr-bots/collab/tasks";
import type { TaskRecord } from "@herdr-bots/protocol/tasks";
import { withBoardDatabase } from "./support/board-database.ts";
import { localFixture } from "./support/task-handoff.ts";

const run = promisify(execFile);

function taskIn(home: string, title: string): TaskRecord {
  return makeTask({
    home, title, workspace: home, cwd: home, source: "cli",
    owner: { name: "supervisor", workspace: home, session: "resident", terminalId: "t1000" },
  });
}

function ownerActor(task: TaskRecord) {
  return resolveTaskActor(task, { hcTerminalId: "t1000" });
}

const DECISION_FIELD = [{ name: "decision", type: "text" as const, label: "Decision", required: true }];

test("task answer commits ask, task timeline and delivery queue atomically and rolls back on callback failure", t => {
  const { home } = localFixture(t);
  const task = taskIn(home, "Atomic task");
  const collab = createCollaboration({ home });
  const scope = collab.task(task.id, ownerActor(task));
  const ask = scope.asks.create({ title: "Choose", fields: DECISION_FIELD, replyTo: "t1000" });
  assert.equal(readTask(home, task.id).status, "waiting");
  const before = readTask(home, task.id);
  assert.deepEqual(listDeliveries(home), []);

  const hooks = taskCapabilityHooks(home);
  const failing = taskCapabilities({
    home, taskId: task.id, actor: ownerActor(task),
    hooks: {
      ...hooks,
      onAskAnswered() { throw new Error("task callback failed"); },
    },
  });
  assert.throws(() => failing.asks.answer(ask.item.id, { decision: "A" }), /task callback failed/);
  const stillOpen = scope.asks.read(ask.item.id);
  assert.equal(stillOpen.status, "open");
  assert.equal(stillOpen.answers, undefined);
  assert.deepEqual(readTask(home, task.id), before);
  assert.deepEqual(listDeliveries(home), []);

  const answered = scope.asks.answer(ask.item.id, { decision: "B" });
  assert.equal(answered.item.status, "answered");
  assert.deepEqual(answered.item.answers, { decision: "B" });
  assert.equal(answered.item.delivery.status, "delivering");
  assert.equal(answered.item.delivery.target, "t1000");
  assert.ok(answered.task);
  assert.equal(answered.task.status, "working");
  assert.equal(answered.task.revision, before.revision + 1);
  assert.equal(answered.task.timeline.filter(event => event.kind === "ask")[0]?.status, "answered");
  const rows = listDeliveries(home, "queued");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, `ask-${ask.item.id}-0`);
  assert.equal(rows[0].target, "t1000");

  const secondAsk = scope.asks.create({ title: "Queue fault", fields: DECISION_FIELD, replyTo: "t1000" });
  const beforeFault = readTask(home, task.id);
  withBoardDatabase(home, db => db.exec(`
    CREATE TRIGGER answer_queue_fault BEFORE INSERT ON delivery_queue BEGIN
      SELECT RAISE(ABORT, 'queue fault');
    END
  `));
  try {
    assert.throws(() => scope.asks.answer(secondAsk.item.id, { decision: "A" }), /queue fault/);
  } finally {
    withBoardDatabase(home, db => db.exec("DROP TRIGGER answer_queue_fault"));
  }
  assert.equal(scope.asks.read(secondAsk.item.id).status, "open");
  assert.equal(scope.asks.read(secondAsk.item.id).answers, undefined);
  assert.deepEqual(readTask(home, task.id), beforeFault);
  assert.equal(listDeliveries(home).length, 1);
});

test("concurrent duplicate answers from separate processes only commit once", async t => {
  const { home } = localFixture(t);
  const task = taskIn(home, "Concurrent task");
  const collab = createCollaboration({ home });
  const workspaceAsk = collab.workspace().asks.create({
    title: "Race", replyTo: "t-race", fields: DECISION_FIELD,
  });
  const script = `
    import { answerBoardItemEntry } from "@herdr-bots/collab/asks";
    const [home, id] = process.argv.slice(1);
    try {
      const result = answerBoardItemEntry(home, id, { decision: process.argv[3] ?? "A" });
      console.log(JSON.stringify({ ok: true, status: result.item.status }));
    } catch (error) {
      console.log(JSON.stringify({ ok: false, statusCode: error.statusCode ?? 0, message: String(error.message) }));
    }
  `;
  const runAnswer = (decision: string) => run(process.execPath, [
    "--input-type=module", "--eval", script, home, workspaceAsk.id, decision,
  ], { timeout: 10000 }).then(result => JSON.parse(result.stdout) as { ok: boolean; statusCode?: number; message?: string });
  const results = await Promise.all([runAnswer("A"), runAnswer("B")]);
  assert.equal(results.filter(result => result.ok).length, 1, JSON.stringify(results));
  const rejected = results.find(result => !result.ok);
  assert.ok(rejected);
  assert.equal(rejected.statusCode, 409);
  assert.match(rejected.message ?? "", /already answered/);
  assert.equal(collab.workspace().asks.read(workspaceAsk.id).status, "answered");
  const deliveries = listDeliveries(home);
  assert.equal(deliveries.length, 1);
  assert.equal(deliveries[0].id, `ask-${workspaceAsk.id}-0`);
  assert.equal(deliveries[0].target, "t-race");
  assert.equal(readTask(home, task.id).revision, 1);
});

test("old term answers persist without clearing the new term wait or targeting the new owner", t => {
  const { home } = localFixture(t);
  const task = taskIn(home, "Handoff task");
  const collab = createCollaboration({ home });
  const oldScope = collab.task(task.id, ownerActor(task));
  const oldAsk = oldScope.asks.create({ title: "Old question", fields: DECISION_FIELD, replyTo: "t1000" });
  const handed = writeTask(home, planHandoffTaskRecord({
    task: readTask(home, task.id), cwd: home, force: true,
    target: { name: "router", workspace: home, session: "per-task", terminalId: "t2000" },
  }));
  const newOwner = resolveTaskActor(handed, { hcTerminalId: "t2000" });
  const newScope = collab.task(task.id, newOwner);
  const newAsk = newScope.asks.create({ title: "New question", fields: DECISION_FIELD, replyTo: "t2000" });
  const waiting = readTask(home, task.id);
  assert.equal(waiting.status, "waiting");
  assert.equal(waiting.ownerEpoch, 2);

  const answeredOld = oldScope.asks.answer(oldAsk.item.id, { decision: "OLD" });
  assert.equal(answeredOld.item.status, "answered");
  const afterOld = readTask(home, task.id);
  assert.equal(afterOld.status, "waiting");
  assert.equal(afterOld.ownerEpoch, 2);
  assert.equal(afterOld.revision, waiting.revision + 1);
  assert.deepEqual(afterOld.timeline.filter(event => event.kind === "ask").map(event => event.status), ["answered", "open"]);
  const queued = listDeliveries(home, "queued");
  assert.equal(queued.length, 1);
  assert.equal(queued[0].target, "t1000");
  assert.equal((queued[0].data as { ownerEpoch?: number }).ownerEpoch, 1);
  assert.equal(queued.some(row => row.target === "t2000"), false);

  const answeredNew = newScope.asks.answer(newAsk.item.id, { decision: "NEW" });
  assert.equal(answeredNew.item.status, "answered");
  assert.ok(answeredNew.task);
  assert.equal(answeredNew.task.status, "working");
  assert.deepEqual(answeredNew.task.timeline.filter(event => event.kind === "ask").map(event => event.status), ["answered", "answered"]);
});

test("no-send and missing targets never create in-flight delivery records", t => {
  const { home } = localFixture(t);
  const task = taskIn(home, "Quiet task");
  const collab = createCollaboration({ home });
  const workspace = collab.workspace();
  const scope = collab.task(task.id, ownerActor(task));

  const quiet = workspace.asks.create({ title: "No send", replyTo: "t1", fields: DECISION_FIELD });
  const quietAnswer = workspace.asks.answer(quiet.id, { decision: "A" }, { noSend: true });
  assert.equal(quietAnswer.item.delivery.status, "pending");
  assert.equal(quietAnswer.item.delivery.target, "t1");
  assert.deepEqual(listDeliveries(home), []);
  assert.equal(claimAnswer(home, quiet.id, { entry: "/bin/true" }).delivery.status, "pending");
  assert.deepEqual(listDeliveries(home), []);

  const noTarget = workspace.asks.create({ title: "No target", replyTo: null, fields: DECISION_FIELD });
  const noTargetAnswer = workspace.asks.answer(noTarget.id, { decision: "B" });
  assert.equal(noTargetAnswer.item.delivery.status, "pending");
  assert.equal(noTargetAnswer.item.delivery.target, null);
  assert.equal(claimAnswer(home, noTarget.id, { entry: "/bin/true" }).delivery.status, "pending");
  assert.deepEqual(listDeliveries(home), []);

  const taskAsk = scope.asks.create({ title: "Task no send", replyTo: "t1000", fields: DECISION_FIELD });
  const taskAnswer = scope.asks.answer(taskAsk.item.id, { decision: "C" }, { noSend: true });
  assert.equal(taskAnswer.item.delivery.status, "pending");
  assert.ok(taskAnswer.task);
  assert.equal(taskAnswer.task.status, "working");
  assert.deepEqual(listDeliveries(home), []);
});

function isolatedHome() {
  const root = mkdtempSync(join(tmpdir(), "hb-ask-prop-"));
  const home = join(root, "home");
  const task = makeTask({
    home, title: "Property task", workspace: home, cwd: home, source: "cli",
    owner: { name: "supervisor", workspace: home, session: "resident", terminalId: "t1000" },
  });
  return { root, home, task };
}

test("property: repeated answers stay idempotent and enqueue at most one delivery", async () => {
  const scenario = fc.record({
    taskScoped: fc.boolean(),
    noSend: fc.boolean(),
    replyTo: fc.constantFrom<string | null>("t-reply", null),
    first: fc.constantFrom("A", "B", "C"),
    second: fc.constantFrom("X", "Y", "Z"),
  });
  await fc.assert(fc.property(scenario, input => {
    const { root, home, task } = isolatedHome();
    try {
      const collab = createCollaboration({ home });
      const capability = input.taskScoped
        ? collab.task(task.id, ownerActor(task))
        : collab.workspace();
      const created = capability.asks.create({
        title: "Property ask", fields: DECISION_FIELD, replyTo: input.replyTo,
      });
      const item = "item" in created ? created.item : created;
      const first = capability.asks.answer(item.id, { decision: input.first }, { noSend: input.noSend });
      if (first.item.status !== "answered" || first.item.answers?.decision !== input.first) return false;
      let rejected: unknown = null;
      try { capability.asks.answer(item.id, { decision: input.second }, { noSend: input.noSend }); }
      catch (error) { rejected = error; }
      if (!(rejected instanceof TaskStoreError) || rejected.statusCode !== 409 || rejected.code !== "already_answered") return false;
      if (capability.asks.read(item.id).answers?.decision !== input.first) return false;
      const target = input.taskScoped ? input.replyTo ?? "t1000" : input.replyTo;
      const expectedQueue = input.noSend || target === null ? 0 : 1;
      const rows = listDeliveries(home);
      if (rows.length !== expectedQueue) return false;
      if (expectedQueue === 1 && rows[0].target !== target) return false;
      return true;
    } finally { rmSync(root, { recursive: true, force: true }); }
  }), { seed: 20260204, numRuns: 8 });
});
