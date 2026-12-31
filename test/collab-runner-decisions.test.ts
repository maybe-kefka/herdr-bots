import assert from "node:assert/strict";
import test from "node:test";
import { createTaskRecord } from "@herdr-bots/collab/tasks";
import { bindTaskWorker, recordTaskWorkerReply } from "@herdr-bots/collab/task-workers";
import { boardTaskDir } from "@herdr-bots/collab/paths";
import { readTask } from "@herdr-bots/collab/storage";
import { prepareWorkerReport, resolveWorkerReply, workerReplyTarget } from "@herdr-bots/collab/worker-reply";
import { settleClosedWorker } from "@herdr-bots/collab/worker-close";
import { taskWorkers } from "@herdr-bots/protocol/tasks";
import { fixture } from "./support/task-workers.ts";

function boundWorker(t: Parameters<typeof fixture>[0]) {
  const fx = fixture(t);
  const task = createTaskRecord({
    home: fx.home, title: "Ship", workspace: fx.home, cwd: fx.home, source: "cli",
    owner: { name: "supervisor", workspace: fx.home, session: "resident", terminalId: "t1" },
  });
  bindTaskWorker({
    home: fx.home, taskId: task.id, ownerEpoch: 1, kind: "bot", name: "helper",
    workspace: fx.home, terminalId: "tw", reportToTerminalId: "t1",
  });
  const env = fx.workerEnv(task.id, "tw");
  return { fx, task, env, read: () => readTask(fx.home, task.id) };
}

test("worker reply decisions resolve the live binding and refuse non-starter targets", t => {
  const { fx, task, env, read } = boundWorker(t);
  const worker = taskWorkers(read())[0];
  assert.ok(worker);
  const context = resolveWorkerReply("tw", env);
  assert.equal(context.starter, "t1");
  assert.equal(workerReplyTarget(context, undefined), "t1");
  assert.equal(workerReplyTarget(context, "  "), "t1");
  assert.equal(workerReplyTarget(context, " t9 "), "t9");
  const prepared = prepareWorkerReport(context, {
    selfAddress: "tw", targetAddress: "t1", kind: "result", body: "Verified",
  });
  assert.ok(prepared.prefix.startsWith(`task_id=${task.id} | event_id=${prepared.report.eventId} | `));
  assert.match(prepared.report.eventId, /^ev-[a-z0-9]+-[a-z0-9]+$/);
  assert.deepEqual(prepared.report, {
    worker: { home: fx.home, taskId: task.id, terminalId: "tw" },
    workerId: worker.id, ownerEpoch: 1, outcome: "result", body: "Verified",
    eventId: prepared.report.eventId,
  });
  assert.throws(() => prepareWorkerReport(context, {
    selfAddress: "tw", targetAddress: "t9", kind: "result", body: "Wrong target",
  }), /Worker may only report \[RESULT\]\/\[BLOCKED\] to its starter \(t1\)\./);
  assert.throws(() => resolveWorkerReply("other", env), /board reply requires a bound Worker/);
});

test("closed Workers settle blocked roles only for the original task and starter", t => {
  const { fx, task, read } = boundWorker(t);
  recordTaskWorkerReply({ home: fx.home, taskId: task.id, terminalId: "tw" }, "blocked", "Need approval");
  assert.equal(taskWorkers(read())[0].status, "blocked");
  const env = { HERDR_BOTS_HOME: fx.home, BOTS_TASK_ID: "other", BOTS_TASK_DIR: boardTaskDir(fx.home, task.id) };
  settleClosedWorker({ address: "tw", labels: { task: task.id } }, "t9", env);
  assert.equal(taskWorkers(read())[0].status, "blocked");
  settleClosedWorker({ address: "tw", labels: { task: task.id } }, "t1", env);
  assert.equal(taskWorkers(read())[0].status, "archived");
});
