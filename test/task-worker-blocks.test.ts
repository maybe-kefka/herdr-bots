import assert from "node:assert/strict";
import { bindTaskWorker, closeTaskWorker, recordTaskWorkerReply } from "@herdr-bots/collab/task-workers";
import test, { type TestContext } from "node:test";
import { planHandoffTaskRecord, reopenTaskRecord, resumeOwnerRecord, appendOwnerLaunchFailure, createTaskRecord, doneTaskRecord, recordTaskWorker, replyTaskRecord } from "@herdr-bots/collab/tasks";
import { readTask, writeTask } from "@herdr-bots/collab/storage";
import { answerBoardItemEntry, createTaskAskEntry } from "@herdr-bots/collab/asks";
import { checkTaskPermission, resolveTaskActor } from "@herdr-bots/collab/permissions";
import type { TaskWorkerRole } from "@herdr-bots/protocol/tasks";
import { fixture } from "./support/task-workers.ts";

function workerTask(t: TestContext) {
  const fx = fixture(t);
  const { home } = fx;
  const task = createTaskRecord({
    home, title: "Review", workspace: home, cwd: home, source: "cli",
    owner: { name: "supervisor", workspace: home, session: "resident", terminalId: "t1" },
  });
  const taskId = task.id;
  const read = () => readTask(home, taskId);
  const bind = (terminalId: string) => bindTaskWorker({
    home, taskId, ownerEpoch: 1, kind: "bot", name: "helper", workspace: home, terminalId, reportToTerminalId: "t1",
  });
  const report = (terminalId: string, outcome: "blocked" | "result") =>
    recordTaskWorkerReply({ home, taskId, terminalId }, outcome, "Worker report");
  const reply = (outcome: "blocked" | "result") =>
    replyTaskRecord({ home, task: read(), actorName: "supervisor", outcome, text: "Owner decision" });
  const ask = (hcTerminalId = "t1") => createTaskAskEntry({ home, env: fx.env() }, {
    taskId, title: "Decision", actor: resolveTaskActor(read(), { hcTerminalId }),
  }).item.id;
  const answer = (id: string) => answerBoardItemEntry(home, id, {}, { noSend: true }).task!;
  const legacyBlock = () => {
    const blocked = report("tw", "blocked")!;
    return writeTask(home, { ...blocked, status: "waiting", timeline: [...blocked.timeline, {
      id: "old-wait", taskId, at: blocked.updatedAt, kind: "status", previous: "working", status: "waiting",
    }] });
  };
  const handoff = (force = false) => writeTask(home, planHandoffTaskRecord({
    task: read(), cwd: home, force, target: { name: "router", workspace: home, session: "per-task", terminalId: "t2" },
  }));
  return { fx, home, read, bind, report, reply, ask, answer, legacyBlock, handoff };
}

test("close settles only successfully removed Workers on the resident Owner's selected task", t => {
  const { fx, bind, report, read } = workerTask(t);
  const task = bind("tw");
  bind("tx");
  report("tw", "blocked");
  report("tx", "blocked");
  fx.fake.update(state => {
    state.terminals.push({ address: "t1", state: "live", labels: {} });
    for (const address of ["tw", "tx"]) {
      state.terminals.push({ address, state: "live", labels: { owner: "t1", task: task.id } });
    }
  });
  const closed = fx.cli(["close", "tw", "tx", "--json"], fx.ownerEnv(task, {
    BOTS_TASK_ID: "other", BOTS_TASK_DIR: fx.taskDir("other"), FAKE_HC_RM_FAIL_ADDRESS: "tx",
  }));
  assert.equal(closed.status, 1, closed.stderr);
  assert.deepEqual(JSON.parse(closed.stdout).map((item: { ok: boolean }) => item.ok), [true, false]);
  assert.deepEqual(read().roles.filter(role => role.role === "worker").map(role => role.status), ["archived", "blocked"]);
  assert.equal(read().status, "working");
});

test("the last answer resumes work after a Worker block, even when the first Ask is answered first", t => {
  const { bind, report, ask, answer, read } = workerTask(t);
  bind("tw");
  bind("tx");
  report("tw", "blocked");
  const first = ask("tx");
  assert.equal(read().roles.find(role => role.role === "worker")?.status, "blocked");
  const second = ask();
  assert.equal(read().roles.find(role => role.role === "worker")?.status, "archived");
  assert.equal(report("tx", "result")?.status, "waiting");
  assert.equal(answer(first).status, "waiting");
  assert.equal(answer(second).status, "working");
});

test("Owner resolution archives a legacy block and preserves its report through a later Ask", t => {
  const { bind, report, reply, read, ask, answer, legacyBlock } = workerTask(t);
  bind("tw");
  legacyBlock();
  const resolved = reply("result");
  assert.equal(resolved.roles.find(role => role.role === "worker")?.status, "archived");
  assert.equal(report("tw", "blocked"), null);
  assert.equal(answer(ask()).status, "working");
  assert.deepEqual(read().timeline.filter(event => event.kind === "reply").map(event => event.text),
    ["Worker report", "Owner decision"]);
  assert.equal(read().timeline.filter(event => event.kind === "worker" && event.action === "archived").length, 1);
});

test("replacement and Owner recovery reject late and duplicate launch failures", t => {
  const { home, read, reply } = workerTask(t);
  const resumed = writeTask(home, resumeOwnerRecord(read(), "t2").task);
  const fail = (terminalId: string) => appendOwnerLaunchFailure(home, resumed, "Exited", "supervisor", { terminalId, exitCode: 1 });
  assert.equal(fail("t1"), null);
  assert.deepEqual(read(), resumed);
  const failed = fail("t2");
  assert.ok(failed);
  assert.partialDeepStrictEqual(failed.timeline.at(-1), {
    kind: "launch_failed", message: "Exited", targetName: "supervisor", epoch: 1, terminalId: "t2", exitCode: 1,
  });
  assert.equal(fail("t2"), null);
  assert.deepEqual(read(), failed);
  const recovered = writeTask(home, resumeOwnerRecord(failed, "t3").task);
  const replied = reply("result");
  assert.equal(appendOwnerLaunchFailure(home, recovered, "Late", "supervisor", { terminalId: "t3" }), null);
  assert.deepEqual(read(), replied);
});

test("replacement and Owner recovery record a failure without a terminal ID only while the task is open", t => {
  const { home, read } = workerTask(t);
  const task = read();
  const failed = appendOwnerLaunchFailure(home, task, "Unavailable");
  assert.ok(failed);
  assert.partialDeepStrictEqual(failed.timeline.at(-1), { kind: "launch_failed", epoch: 1, message: "Unavailable" });
  assert.equal(appendOwnerLaunchFailure(home, task, "Duplicate", "supervisor", { terminalId: "t1" }), null);
  assert.deepEqual(read(), failed);
  const done = doneTaskRecord({ home, task: failed, actorName: "supervisor" });
  assert.equal(appendOwnerLaunchFailure(home, failed, "Too late"), null);
  assert.deepEqual(read(), done);
});

test("replacement and Owner recovery settle current Worker blocks without clearing an Owner escalation", t => {
  const { bind, report, reply } = workerTask(t);
  bind("tw");
  reply("blocked");
  report("tw", "blocked");
  const replacement = bind("tx");
  assert.equal(replacement.status, "waiting");
  assert.deepEqual(replacement.roles.filter(role => role.role === "worker").map(role => role.status), ["archived", "running"]);
  const resumed = resumeOwnerRecord(report("tx", "blocked")!, "t2").task;
  assert.equal(resumed.status, "waiting");
  assert.deepEqual(resumed.roles.filter(role => role.role === "worker").map(role => role.status), ["archived", "archived"]);
});

test("answering two legacy Asks in reverse order clears a Worker-only wait after the last answer", t => {
  const { bind, legacyBlock, ask, answer, read } = workerTask(t);
  bind("tw");
  bind("tx");
  legacyBlock();
  const first = ask("tx");
  const second = ask("tx");
  assert.equal(read().roles.find(role => role.role === "worker")?.status, "blocked");
  assert.equal(answer(second).status, "waiting");
  assert.equal(answer(first).status, "working");
});

test("a Worker can recover from a pre-upgrade block without leaving the Task waiting", t => {
  const { bind, report, read, legacyBlock } = workerTask(t);
  bind("tw");
  legacyBlock();
  assert.equal(report("tw", "result")?.status, "working");
  assert.equal(read().roles.find(role => role.role === "worker")?.status, "completed");
});

test("a Worker block arriving during an Ask cannot keep the Task waiting after the answer", t => {
  const { bind, report, ask, answer } = workerTask(t);
  bind("tw");
  const question = ask();
  assert.equal(report("tw", "blocked")?.status, "waiting");
  assert.equal(answer(question).status, "working");
});

test("late Worker reports and close cannot change a finished Task, and reopening respects remaining Asks", t => {
  const { home, read, bind, report, ask, answer } = workerTask(t);
  bind("tw");
  const first = ask();
  const second = ask();
  report("tw", "blocked");
  const finished = doneTaskRecord({ home, task: read(), actorName: "supervisor" });
  assert.equal(report("tw", "result"), null);
  closeTaskWorker({ home, taskId: finished.id, terminalId: "tw" }, "t1");
  assert.deepEqual(read(), finished);
  assert.equal(answer(first).status, "done");
  const reopened = writeTask(home, reopenTaskRecord(read()));
  assert.equal(reopened.status, "waiting");
  assert.equal(reopened.roles.find(role => role.role === "worker")?.status, "archived");
  assert.equal(answer(second).status, "working");
});

test("handoff fences Owner actions by role, terminal and both task and Owner epochs", t => {
  const { bind, handoff } = workerTask(t);
  const bound = bind("tw");
  const previous = resolveTaskActor(bound, { hcTerminalId: "t1" });
  const worker = resolveTaskActor(bound, { hcTerminalId: "tw" });
  assert.equal(previous.kind, "owner");
  assert.equal(worker.kind, "worker");
  assert.equal(checkTaskPermission(bound, worker, "ask").ok, true);
  const next = handoff(true);
  const current = resolveTaskActor(next, { hcTerminalId: "t2" });
  const stale = resolveTaskActor(next, { hcTerminalId: "t1" });
  const outside = resolveTaskActor(next, { hcTerminalId: "other" });
  assert.equal(current.kind, "owner");
  assert.equal(stale.kind, "stale-owner");
  assert.equal(outside.kind, "unauthorized");
  const denied = { ok: false, code: "forbidden" };
  for (const action of ["dispatch", "handoff", "reply", "done"] as const) {
    assert.deepEqual(checkTaskPermission(next, current, action), { ok: true });
    assert.partialDeepStrictEqual(checkTaskPermission(bound, worker, action), denied, action);
    for (const actor of [previous, stale, outside]) {
      assert.partialDeepStrictEqual(checkTaskPermission(next, actor, action), denied, `${actor.kind}: ${action}`);
    }
  }
  assert.partialDeepStrictEqual(checkTaskPermission(next, worker, "ask"), denied);
  assert.partialDeepStrictEqual(checkTaskPermission(next, { ...current, terminalId: "t1" }, "dispatch"), denied);
  // Keep the terminal fixed to isolate stale snapshots of each side of the handoff.
  const mixed = { ...next, ownerEpoch: 1 };
  for (const actor of [current, { ...previous, terminalId: "t2" }]) {
    assert.deepEqual(checkTaskPermission(mixed, actor, "dispatch"), {
      ok: false, code: "forbidden", error: "Only the current owner may perform this action",
    });
  }
});

test("handoff fences Worker registration by both Owner epoch and report terminal", t => {
  const { home, read, handoff } = workerTask(t);
  const next = handoff();
  const worker: TaskWorkerRole = {
    id: "worker-2", role: "worker", kind: "bot", name: "helper", workspace: home, terminalId: "tw",
    ownerEpoch: 2, reportToTerminalId: "t2", status: "running", assignedAt: next.updatedAt,
  };
  for (const mismatch of [{ ownerEpoch: 1 }, { reportToTerminalId: "t1" }]) {
    assert.throws(() => recordTaskWorker(home, next, { ...worker, ...mismatch }), {
      name: "TaskStoreError", statusCode: 409, message: "Worker must bind to the current owner",
    });
    assert.deepEqual(read(), next);
  }
  const bound = recordTaskWorker(home, next, worker);
  assert.deepEqual(bound.roles, [...next.roles, worker]);
  assert.partialDeepStrictEqual(bound.timeline.at(-1), {
    kind: "worker", action: "assigned", workerId: "worker-2", ownerEpoch: 2, status: "running",
  });
  assert.deepEqual(read(), bound);
  assert.throws(() => recordTaskWorker(home, bound, worker), /Worker already exists: worker-2/);
});

test("handoff fences old Worker reports, close and unanswered Asks from the next term", t => {
  const { home, bind, report, ask, read, answer, handoff } = workerTask(t);
  bind("tw");
  const old = ask();
  assert.ok(report("tw", "blocked"));
  const next = handoff();
  assert.equal(next.status, "working");
  assert.equal(next.roles.find(role => role.role === "worker")?.status, "archived");
  closeTaskWorker({ home, taskId: next.id, terminalId: "tw" }, "t1");
  assert.equal(report("tw", "blocked"), null);
  assert.deepEqual(read(), next);
  const current = ask("t2");
  assert.equal(answer(current).status, "working");
  assert.equal(answer(old).status, "working");
});

test("only a formal Owner result clears an explicit block and it still respects open Asks", t => {
  const { bind, report, reply, ask, answer } = workerTask(t);
  bind("tw");
  const first = ask();
  reply("blocked");
  assert.equal(report("tw", "result")?.status, "waiting");
  assert.equal(answer(first).status, "waiting");
  const second = ask();
  assert.equal(reply("result").status, "waiting");
  assert.equal(answer(second).status, "working");
});
