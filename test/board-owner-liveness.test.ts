import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setImmediate } from "node:timers/promises";
import test, { type TestContext } from "node:test";
import { BoardLivenessEngine } from "../dist/board/server/liveness.js";
import {
  addOwnerMessage, addUserFollowup, answerBoardItemEntry, applyTaskReply, bindTaskWorker, createTaskAskEntry,
  appendTaskAskEvent, createBoardItem, createTaskRecord, finishTask, listBoardItems,
  planHandoffTaskRecord, readTask, recordTaskWorkerReply, resumeOwnerRecord, writeTask,
} from "../dist/board/store/index.js";
import { resolveTaskActor } from "../dist/board/shared/tasks.js";
import { cleanEnv, waitFor } from "./support/board-server.ts";
import { installFakeHc } from "./support/fake-hc.mjs";

function fixture(t: TestContext) {
  const home = mkdtempSync(join(tmpdir(), "hb-owner-liveness-"));
  const fake = installFakeHc(home);
  const owner = { name: "supervisor", workspace: home, session: "resident", terminalId: "t1" } as const;
  const { id } = createTaskRecord({ home, owner, title: "Example", workspace: home, cwd: home, source: "board" });
  const read = () => readTask(home, id);
  const save = (next: ReturnType<typeof read>) => writeTask(home, next);
  const terminal = (address: string) => ({ address, state: "live", status: "idle", labels: { kind: "agent" } });
  fake.writeState({ terminals: [terminal("t1"), terminal("t2"), terminal("t3")] });
  let now = 0;
  const engine = new BoardLivenessEngine({
    env: fake.env(cleanEnv()), idleDebounceMs: 100, checkIntervalMs: 10, now: () => now,
    getWorkspaces: () => [home], getItems: () => listBoardItems(home), getTerminals: () => fake.readState().terminals,
  });
  t.after(async () => {
    await engine.stop();
    rmSync(home, { recursive: true, force: true });
  });
  async function tick(elapsed = 0) {
    now += elapsed;
    engine.tick();
    await setImmediate();
    return engine.snapshot().ownerTasks[0];
  }
  function bind() {
    return bindTaskWorker({
      home, taskId: id, ownerEpoch: 1, terminalId: "tw", kind: "bot", name: "worker", workspace: home,
      reportToTerminalId: "t1",
    });
  }
  return { home, fake, owner, id, read, save, tick, bind };
}

test("legacy events respect handoff order, ignore old workers and identify the asking role from its inbox item", async t => {
  const { bind, read, save, tick, home, owner, id } = fixture(t);
  const task = bind();
  const worker = task.roles.find(role => role.role === "worker")!;
  const ask = (bot: string, replyTo: string) => {
    const item = createBoardItem({ home, title: "Decision", taskId: id, env: { BOTS_CURRENT_BOT: bot }, replyTo });
    appendTaskAskEvent(home, read(), item.id, home);
  };
  ask("worker", "tw");
  assert.equal((await tick()).eventId, task.timeline[1].id);
  ask(owner.name, "t1");
  assert.equal(await tick(), undefined);
  const handoff = planHandoffTaskRecord({ task: read(), target: { ...owner, terminalId: "t2" }, force: true, cwd: home });
  save(handoff);
  const eventId = (await tick()).eventId;
  const base = { taskId: id, at: task.createdAt };
  save({ ...handoff, timeline: [
    ...handoff.timeline,
    { ...base, id: "late", kind: "reply", epoch: 1, workerId: worker.id, name: worker.name, text: "Old", outcome: "result" },
    { ...base, id: "stale", kind: "message", channel: "owner", terminalId: "t1", text: "Old" },
  ] });
  assert.equal((await tick()).eventId, eventId);
  save({ ...read(), timeline: [...read().timeline, { ...base, id: "legacy", kind: "message", channel: "user", text: "Notes" }] });
  assert.equal((await tick()).eventId, "legacy");
});

test("only continuous local idle time counts, and jobs or either direction of queued delivery reset it", async t => {
  const { fake, tick, home, save, read } = fixture(t);
  const owner = { address: "t1", name: "supervisor", status: "idle", state: "live", labels: { kind: "agent" } };
  const seed = (...terminals: unknown[]) => fake.writeState({ terminals });
  const delivered = () => fake.logs().filter(entry => entry.cmd === "send-delivered");
  seed(owner);
  assert.equal((await tick()).state, "idle");
  for (const entry of [{ status: "working" }, { status: "blocked" }, { state: "finished" }, { address: "remote/t1" }]) {
    seed({ ...owner, ...entry });
    assert.equal((await tick(110)).state, entry.status ? "busy" : "offline");
    seed(owner);
    assert.equal((await tick(110)).state, "idle");
  }
  for (const delivery of ["pending", "blocked"]) {
    seed({ ...owner, labels: { ...owner.labels, delivery } });
    assert.equal((await tick(110)).state, "incoming");
  }
  seed(owner, { address: "tj", state: "live", labels: { kind: "job", owner: "supervisor" } });
  assert.equal((await tick(110)).state, "job");
  seed({ ...owner, status: "done" });
  const dir = join(home, ".herdr-bots", "runtime", "deliveries", "example");
  mkdirSync(dir, { recursive: true });
  function journal(target: string, sender?: string, deadline = Date.now() + 60000) {
    writeFileSync(join(dir, "state.json"), JSON.stringify({ sender, target, deadline, sending: false }));
  }
  journal("tw", "t1");
  assert.equal((await tick(110)).state, "outgoing");
  const update = addUserFollowup(read(), "Notes", { delivery: "queued" });
  save(update.task);
  journal("supervisor");
  assert.equal((await tick(110)).state, "incoming");
  journal("t1", "tw");
  assert.equal((await tick(110)).state, "incoming");
  journal("t1", "tw", Date.now() - 10000);
  assert.equal((await tick(110)).state, "idle");
  await tick(99);
  assert.equal(delivered().length, 0);
  await tick(1);
  await waitFor(async () => delivered().length, count => count === 1);
  assert.match(delivered()[0].text, /追信息/);
  seed({ ...owner, status: "working" });
  await tick(200);
  seed(owner);
  await tick(200);
  assert.equal((await tick(200)).state, "nudged");
  assert.equal(delivered().length, 1);
});

test("handoff during the final terminal check discards the old notice and starts a fresh window", async t => {
  const { fake, read, save, owner, home, tick } = fixture(t);
  const sent = () => fake.logs().filter(entry => entry.cmd === "send-delivered");
  await tick();
  await tick(100);
  save(planHandoffTaskRecord({ task: read(), target: { ...owner, terminalId: "t2" }, cwd: home }));
  assert.equal((await tick(100)).target, "t2");
  await tick(100);
  await waitFor(async () => sent(), entries => entries.some(entry => entry.target === "t2"));
  assert.deepEqual(sent().map(entry => entry.target), ["t2"]);
  assert.match(sent()[0].text, /移交/);
});

test("a lost send receipt remains diagnosable and does not cause retries", async t => {
  const { fake, tick } = fixture(t);
  fake.update(state => { state.terminals[0].dropSendReceipt = true; });
  await tick();
  await tick(100);
  await waitFor(async () => fake.logs(), logs => logs.some(entry => entry.cmd === "send-delivered"));
  const status = await waitFor(() => tick(100), entry => entry.state === "unknown", 1000);
  assert.match(status.error, /confirmation/i);
  await tick(500);
  assert.equal(fake.logs().filter(entry => entry.cmd === "send").length, 1);
});

test("a separate worker status and its late reply stay one trigger even across an owner response", async t => {
  const { bind, read, save, tick, id } = fixture(t);
  const task = bind();
  const assignment = task.timeline.find(event => event.kind === "worker");
  assert.ok(assignment);
  const status = { ...assignment, id: "finished", action: "updated" as const, status: "completed" as const };
  save({ ...task, timeline: [...task.timeline, status] });
  assert.equal((await tick()).eventId, "finished");
  const progress = addOwnerMessage(read(), "Reviewed");
  save({ ...progress, timeline: [...progress.timeline, {
    id: "corresponding", taskId: id, at: status.at, kind: "reply", outcome: "result",
    epoch: 1, workerId: status.workerId, name: status.name, text: "Complete",
  }] });
  assert.equal(await tick(), undefined);
  const report = recordTaskWorkerReply({
    home: task.workspace, taskId: id, terminalId: "tw",
    confirmation: { starter: "t1", superseded: true, workerId: status.workerId, ownerEpoch: 1 },
  }, "blocked", "New report");
  assert.equal((await tick()).eventId, report!.timeline.at(-1)!.id);
});

test("a pending crash report to the owner postpones the task reminder", async t => {
  const { fake, tick, home } = fixture(t);
  const draftFile = join(home, "draft");
  writeFileSync(draftFile, "editing");
  fake.update(state => {
    state.terminals[0].draftFile = draftFile;
    state.terminals.push({
      address: "tw", state: "finished", exit_code: 1, labels: { kind: "agent", owner: "t1", "bots.inbox_seq": "1" },
    });
  });
  assert.equal((await tick()).state, "incoming");
  assert.equal((await tick(100)).state, "incoming");
  rmSync(draftFile);
  await waitFor(() => tick(), entry => entry.state === "idle");
  assert.equal(fake.logs().filter(entry => entry.cmd === "send-delivered").length, 1);
});

test("only the asking owner clears a trigger, independently of the reply target and answer time", async t => {
  const { read, save, bind, tick, home, id } = fixture(t);
  const task = bind();
  const ask = (hcTerminalId: string, replyTo: string) => createTaskAskEntry({ home }, {
    taskId: id, title: "Decision", actor: resolveTaskActor(read(), { hcTerminalId }), replyTo,
  }).item;
  const worker = ask("tw", "t1");
  assert.equal((await tick()).eventId, task.timeline[1].id);
  answerBoardItemEntry(home, worker.id, {}, { noSend: true });
  assert.equal((await tick()).eventId, task.timeline[1].id);
  const owner = ask("t1", "tw");
  assert.equal(await tick(), undefined);
  const update = addUserFollowup(read(), "Additional notes", { delivery: "delivered" });
  save(update.task);
  answerBoardItemEntry(home, owner.id, {}, { noSend: true });
  assert.equal((await tick()).eventId, update.eventId);
});

test("owner progress covers a burst of follow-ups while each bound worker report advances the trigger once", async t => {
  const { read, save, bind, tick, home, id, owner } = fixture(t);
  const task = bind();
  assert.equal((await tick()).eventId, task.timeline[1].id);
  save(addOwnerMessage(task, "Dispatched"));
  assert.equal(await tick(), undefined);
  for (const text of ["one", "two"]) {
    const update = addUserFollowup(read(), text, { delivery: "delivered" });
    save(update.task);
    assert.equal((await tick()).eventId, update.eventId);
  }
  save(applyTaskReply(read(), { outcome: "blocked", actorName: "supervisor", text: "Checking" }));
  assert.equal(await tick(), undefined);
  for (const outcome of ["blocked", "result"] as const) {
    const report = recordTaskWorkerReply({ home, taskId: id, terminalId: "tw" }, outcome, "Report");
    const reply = report!.timeline.findLast(event => event.kind === "reply");
    assert.equal((await tick()).eventId, reply!.id);
    save(addOwnerMessage(read(), "Seen"));
    assert.equal(await tick(), undefined);
  }
  const old = read();
  const handoff = planHandoffTaskRecord({ task: old, target: { ...owner, terminalId: "t2" }, cwd: home });
  save(handoff);
  assert.equal((await tick()).eventId, handoff.timeline.findLast(event => event.kind === "owner" && event.action === "handoff")!.id);
  const resumed = resumeOwnerRecord(read(), "t3");
  save(resumed.task);
  assert.equal((await tick()).eventId, resumed.event.id);
  save(finishTask(read(), { actorName: "supervisor" }));
  assert.equal(await tick(), undefined);
});
