import assert from "node:assert/strict";
import { bindTaskWorker, recordTaskWorkerReply } from "@herdr-bots/collab/task-workers";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setImmediate } from "node:timers/promises";
import test, { type TestContext } from "node:test";
import { BoardLivenessEngine } from "@herdr-bots/board/server/liveness";
import { addOwnerMessage, addUserFollowup, applyTaskReply, finishTask, planHandoffTaskRecord, resumeOwnerRecord, appendTaskAskEvent, createTaskRecord } from "@herdr-bots/collab/tasks";
import { listDeliveries } from "@herdr-bots/collab/queue";
import { readTask, writeTask } from "@herdr-bots/collab/storage";
import { replyTaskEntry } from "@herdr-bots/collab/task-service";
import { answerBoardItemEntry, createTaskAskEntry, createBoardItem, listBoardItems } from "@herdr-bots/collab/asks";
import { confirmTaskDelivery } from "@herdr-bots/collab/task-delivery";
import { resolveTaskActor } from "@herdr-bots/collab/permissions";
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
  function reply(ackEventIds?: string[], outcome: "message" | "result" | "blocked" = "message") {
    return replyTaskEntry({ home, catalog: { defaultWorkspace: home, workspaces: [home] }, env: fake.env(cleanEnv()) }, {
      taskId: id, actor: resolveTaskActor(read(), { hcTerminalId: "t1" }), outcome, text: "Reviewed", ackEventIds,
    });
  }
  const pending = () => engine.snapshot().ownerTasks.map(entry => entry.eventId).sort();
  return { home, fake, owner, id, read, save, tick, bind, reply, pending };
}

test("an incomplete explicit receipt list rejects the entire reply", t => {
  const { read, reply } = fixture(t);
  const before = read();
  const ids = new Array<string>(2);
  ids[0] = before.timeline[1].id;
  assert.throws(() => reply(ids), /Expected ackEventIds/);
  assert.deepEqual(read().timeline, before.timeline);
});

test("explicit receipts consume only matching pending events and each remaining event is nudged once", async t => {
  const { home, fake, read, save, tick, reply, pending, id } = fixture(t);
  const assignment = read().timeline[1].id;
  const first = addUserFollowup(read(), "One", { delivery: "delivered" });
  const second = addUserFollowup(first.task, "Two", { delivery: "queued" });
  save(second.task);
  reply([first.eventId, "unknown", first.eventId]);
  assert.deepEqual(read().timeline.findLast(event => event.kind === "message")?.ackEventIds, [first.eventId]);
  reply(["unknown"], "blocked");
  assert.deepEqual(read().timeline.findLast(event => event.kind === "reply")?.ackEventIds, []);
  await tick();
  assert.deepEqual(pending(), [assignment, second.eventId].sort());
  const sent = () => fake.logs().filter(entry => entry.cmd === "send-delivered");
  await waitFor(() => tick(100), () => sent().length === 2);
  for (const eventId of [assignment, second.eventId]) {
    const notice = sent().find(entry => entry.text.includes(`event_id=${eventId}`));
    assert.ok(notice?.text.includes(`board task reply --task-id ${id} --ack ${eventId} --message`));
  }
  await waitFor(() => tick(500), () => listDeliveries(home, "delivered").length === 2);
  assert.equal(sent().length, 2);
  reply([assignment, second.eventId], "result");
  assert.equal(await tick(), undefined);
});

test("automatic receipts and owner Asks require proof before the working turn and never retroactively consume late deliveries", async t => {
  const { fake, home, id, read, save, tick, reply, pending } = fixture(t);
  const assignment = read().timeline[1].id;
  const start = Date.now() - 1000;
  const setTurn = (status_ms: number) => fake.update(state => Object.assign(state.terminals[0], {
    status: { state: "working" }, status_ms, turn: 4,
  }));
  const followup = (delivery: "queued" | "delivered" | "unknown" | "failed", offset?: number) => {
    const update = addUserFollowup(read(), "Please check", { delivery });
    save({ ...update.task, timeline: update.task.timeline.map(event => event.id === update.eventId ? {
      ...event, terminalId: "t1", deliveredAt: offset === undefined ? undefined : new Date(start + offset).toISOString(),
      ...(delivery === "queued" ? { deliveryId: "in-flight" } : {}),
    } : event) });
    return update.eventId;
  };
  const a = followup("delivered", -100);
  const b = followup("delivered", 100);
  const equal = followup("delivered", 0);
  const queued = followup("queued");
  const unknown = followup("unknown", -10);
  const failed = followup("failed", -10);
  const missing = followup("delivered");
  reply();
  await tick();
  assert.ok(pending().includes(a), "no working turn is not proof of delivery");
  setTurn(start);
  reply(["unknown-id"]);
  await tick();
  assert.ok(pending().includes(a), "explicit misses cannot fall back to automatic receipts");
  reply();
  assert.deepEqual(read().timeline.findLast(event => event.kind === "message")?.ackEventIds, [a]);
  await confirmTaskDelivery(home, { id: "in-flight", status: "delivered", target: "t1" }, {
    eventId: queued, ownerTaskId: id, ownerEpoch: 1, target: "t1",
  });
  const settled = read().timeline.find(event => event.id === queued);
  assert.ok(settled?.kind === "message" && settled.deliveredAt);
  await tick();
  assert.deepEqual(pending(), [assignment, b, equal, queued, unknown, failed, missing].sort());
  setTurn(start + 150);
  createTaskAskEntry({ home, env: fake.env(cleanEnv()) }, {
    taskId: id, title: "Decision", actor: resolveTaskActor(read(), { hcTerminalId: "t1" }),
  });
  assert.deepEqual(read().timeline.findLast(event => event.kind === "ask")?.ackEventIds, [b, equal]);
  await tick();
  assert.deepEqual(pending(), [assignment, queued, unknown, failed, missing].sort());
});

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
  const current = read();
  const update = addUserFollowup(addOwnerMessage(current, "Seen", [current.timeline[1].id]), "Notes", { delivery: "queued" });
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
  const progress = addOwnerMessage(read(), "Reviewed", [task.timeline[1].id, status.id]);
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

test("two Worker reports, a queued follow-up and a handoff keep distinct receipt scopes", async t => {
  const { home, read, save, tick, reply, pending, bind, id, owner } = fixture(t);
  const assignment = bind().timeline[1].id;
  bindTaskWorker({ home, taskId: id, ownerEpoch: 1, terminalId: "tx", kind: "bot", name: "other", workspace: home,
    reportToTerminalId: "t1" });
  const first = recordTaskWorkerReply({ home, taskId: id, terminalId: "tw" }, "blocked", "Question")!;
  const second = recordTaskWorkerReply({ home, taskId: id, terminalId: "tx" }, "result", "Complete")!;
  const a = first.timeline.findLast(event => event.kind === "reply")!.id;
  const b = second.timeline.findLast(event => event.kind === "reply")!.id;
  const followup = addUserFollowup(second, "Late question", { delivery: "queued" });
  save(addOwnerMessage(followup.task, "No delivery proof"));
  await tick();
  assert.deepEqual(pending(), [assignment, a, b, followup.eventId].sort());
  reply([assignment, a]);
  await tick();
  assert.deepEqual(pending(), [b, followup.eventId].sort());
  save(planHandoffTaskRecord({ task: read(), target: { ...owner, terminalId: "t2" }, cwd: home }));
  const handoff = (await tick()).eventId;
  replyTaskEntry({ home, catalog: { defaultWorkspace: home, workspaces: [home] } }, {
    taskId: id, actor: resolveTaskActor(read(), { hcTerminalId: "t2" }), outcome: "message", text: "New owner", ackEventIds: [a, b],
  });
  await tick();
  assert.deepEqual(pending(), [handoff]);
  assert.deepEqual(read().timeline.findLast(event => event.kind === "message")?.ackEventIds, []);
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
  const { read, save, bind, tick, home, id, fake } = fixture(t);
  const task = bind();
  const start = Date.now();
  fake.update(state => Object.assign(state.terminals[0], { status: "working", status_ms: start, turn: 1 }));
  const incoming = addUserFollowup(addOwnerMessage(task, "Received", [task.timeline[1].id]), "Check this", { delivery: "delivered" });
  save({ ...incoming.task, timeline: incoming.task.timeline.map(event => event.id === incoming.eventId ? {
    ...event, terminalId: "t1", deliveredAt: new Date(start - 1).toISOString(),
  } : event) });
  const ask = (hcTerminalId: string, replyTo: string) => createTaskAskEntry({ home, env: fake.env(cleanEnv()) }, {
    taskId: id, title: "Decision", actor: resolveTaskActor(read(), { hcTerminalId }), replyTo,
  }).item;
  const worker = ask("tw", "t1");
  assert.equal((await tick()).eventId, incoming.eventId);
  answerBoardItemEntry(home, worker.id, {}, { noSend: true });
  assert.equal((await tick()).eventId, incoming.eventId);
  const owner = ask("t1", "tw");
  assert.equal(await tick(), undefined);
  const update = addUserFollowup(read(), "Additional notes", { delivery: "delivered" });
  save(update.task);
  answerBoardItemEntry(home, owner.id, {}, { noSend: true });
  assert.equal((await tick()).eventId, update.eventId);
});

test("legacy owner responses cover earlier follow-ups and worker reports in timeline order", async t => {
  const { read, save, bind, tick, home, id, owner } = fixture(t);
  const task = bind();
  assert.equal((await tick()).eventId, task.timeline[1].id);
  function saveLegacyResponse(next: ReturnType<typeof read>) {
    const index = next.timeline.findLastIndex(event => event.kind === "message" || event.kind === "reply");
    save({ ...next, timeline: next.timeline.map((event, i) => i === index ? { ...event, ackEventIds: undefined } : event) });
  }
  saveLegacyResponse(addOwnerMessage(task, "Dispatched"));
  assert.equal(await tick(), undefined);
  for (const text of ["one", "two"]) {
    const update = addUserFollowup(read(), text, { delivery: "delivered" });
    save(update.task);
    assert.equal((await tick()).eventId, update.eventId);
  }
  saveLegacyResponse(applyTaskReply(read(), { outcome: "blocked", actorName: "supervisor", text: "Checking" }));
  assert.equal(await tick(), undefined);
  for (const outcome of ["blocked", "result"] as const) {
    const report = recordTaskWorkerReply({ home, taskId: id, terminalId: "tw" }, outcome, "Report");
    const reply = report!.timeline.findLast(event => event.kind === "reply");
    assert.equal((await tick()).eventId, reply!.id);
    saveLegacyResponse(addOwnerMessage(read(), "Seen"));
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
