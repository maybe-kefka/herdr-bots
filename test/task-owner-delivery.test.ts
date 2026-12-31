import assert from "node:assert/strict";
import { useTaskContext } from "@herdr-bots/collab/task-context";
import { spawnSync } from "node:child_process";
import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import test, { type TestContext } from "node:test";
import { pendingTerminalDeliveries, readTerminalDelivery } from "@herdr-bots/hc/delivery";
import { OwnerNudges } from "@herdr-bots/collab/liveness-owner";
import { toTerminal } from "@herdr-bots/collab/liveness-state";
import { boardLivenessPorts } from "@herdr-bots/board/server/liveness-ports";
import { addUserFollowup } from "@herdr-bots/collab/tasks";
import { readTask } from "@herdr-bots/collab/storage";
import { callJson, localFixture, startServer } from "./support/task-handoff.ts";

function fixture(t: TestContext) {
  const fx = localFixture(t);
  const task = (...args: string[]) => fx.cliOnline(["task", ...args, "--home", fx.home, "--json"], {});
  const create = (handler = "supervisor") => task("create", "--title", "Owner delivery", "--handler", handler);
  const followup = (id: string, message: string) => task("followup", id, "--message", message);
  function change(target: string, patch: object) {
    fx.fake.update(state => Object.assign(state.terminals.find(terminal => terminal.address === target), patch));
  }
  const launches = () => fx.fake.logs().filter(entry => entry.cmd === "run").length;
  const sends = () => fx.fake.logs().filter(entry => entry.cmd === "send-delivered");
  return { ...fx, create, followup, change, launches, sends };
}

async function eventually(check: () => boolean) {
  for (let i = 0; i < 200; i++) {
    if (check()) return;
    await delay(25);
  }
  assert.fail("Timed out waiting for delivery");
}

test("reply API rejects malformed receipts and persists only matching IDs in the current epoch", async t => {
  const fx = fixture(t);
  const task = await fx.create();
  const assignment = task.timeline[1].id;
  const actor = { agent: true, hcTerminalId: fx.activeOwner(task).terminalId };
  const { info } = await startServer(t, { home: fx.home, env: fx.fake.env(process.env) });
  const post = (ackEventIds: unknown, outcome = "message") => callJson(info, `/api/tasks/${task.id}/reply`, {
    method: "POST", body: { actor, [outcome]: "Seen", ackEventIds },
  });
  for (const ids of [null, [], [""], [" "], ["a,b"], [assignment, 3], assignment]) {
    assert.equal((await post(ids)).status, 400, JSON.stringify(ids));
  }
  for (const outcome of ["message", "blocked", "result"]) {
    const result = await post([assignment, "unknown", assignment], outcome);
    assert.equal(result.status, 200, result.text);
    const last = readTask(fx.home, task.id).timeline.findLast(event => event.kind === "reply" || event.kind === "message");
    assert.deepEqual(last?.ackEventIds, outcome === "message" ? [assignment] : []);
  }
});

test("only the matching launch watcher confirms delivery and a later working turn can acknowledge it", async t => {
  const fx = fixture(t);
  const task = await fx.create("router");
  const target = fx.activeOwner(task).terminalId;
  const assignment = task.timeline[1];
  const watcher = fx.fake.readState().terminals.find(entry => entry.labels?.target === target);
  assert.ok(watcher);
  assert.equal(assignment.deliveredAt, undefined);
  fx.change(target, { status: "idle" });
  const delivered = spawnSync(watcher.argv[0], watcher.argv.slice(1), {
    cwd: fx.root, encoding: "utf8", timeout: 10000,
    env: fx.fake.env({ ...process.env, HC_TERMINAL_ID: watcher.address, FAKE_HC_WAIT_IDLE: "1", FAKE_HC_SEND_STARTED: "1" }),
  });
  assert.equal(delivered.status, 0, delivered.stderr);
  const terminal = fx.fake.readState().terminals.find(entry => entry.address === target);
  assert.ok(terminal.lastSent.includes(`event_id=${assignment.id} |`));
  const labels = terminal.labels;
  assert.equal(labels["bots.delivery_watcher"], watcher.address);
  const start = Date.now();
  fx.change(target, { status: "working", status_ms: start, turn: 2, labels: { ...labels, "bots.delivery_watcher": "wrong" } });
  const { info, controller } = await startServer(t, {
    home: fx.home, env: fx.fake.env({ ...process.env, FAKE_HC_CONNECT_FAIL: "1" }),
  });
  const respond = async () => {
    const result = await callJson(info, `/api/tasks/${task.id}/reply`, {
      method: "POST", body: { actor: { agent: true, hcTerminalId: target }, message: "Received" },
    });
    assert.equal(result.status, 200, result.text);
    return result.task.timeline.at(-1).ackEventIds;
  };
  assert.deepEqual(await respond(), []);
  fx.change(target, { labels, turn: 1 });
  controller.refreshTerminals();
  await eventually(() => readTask(fx.home, task.id).timeline.some(event =>
    event.kind === "owner" && event.id === assignment.id && event.delivery === "delivered" && !!event.deliveredAt));
  assert.deepEqual(await respond(), [], "same-turn receipt is not enough");
  fx.change(target, { turn: 2 });
  assert.deepEqual(await respond(), [assignment.id]);
  const record = readTask(fx.home, task.id).timeline[1];
  assert.ok(record.kind === "owner" && record.delivery === "delivered" && record.deliveredAt);
});

test("follow-up ID identifies the user message among repeated follow-ups", async t => {
  const task = await fixture(t).create();
  const first = addUserFollowup(task, "Continue", { delivery: "queued" });
  const second = addUserFollowup(first.task, "Continue", { delivery: "queued" });
  assert.notEqual(first.eventId, second.eventId);
  for (const { eventId } of [first, second]) {
    const event = second.task.timeline.find(item => item.id === eventId);
    assert.equal(event?.kind, "message");
    assert.equal(event.channel, "user");
    assert.equal(event.text, "Continue");
    assert.equal(event.delivery, "queued");
  }
});

test("a busy Owner receives a queued follow-up once after becoming ready", async t => {
  const fx = fixture(t);
  const task = await fx.create();
  const target = fx.activeOwner(task).terminalId;
  const launches = fx.launches();
  fx.change(target, { status: "working" });
  const result = await fx.followup(task.id, "Please continue");
  const event = result.timeline.at(-1);
  assert.equal(event.delivery, "queued");
  assert.ok(event.deliveryId);
  assert.equal(event.terminalId, target);
  assert.equal(fx.sends().length, 0);
  fx.change(target, { status: "idle" });
  await eventually(() => readTask(fx.home, task.id).timeline.some(item =>
    item.id === event.id && item.kind === "message" && item.delivery === "delivered"));
  assert.deepEqual(fx.sends().map(send => send.target), [target]);
  assert.ok(fx.sends()[0].text.includes(`event_id=${event.id} |`));
  assert.equal(fx.launches(), launches);
});

test("a busy Owner keeps the entire ordered batch queued past ten minutes", async t => {
  const fx = fixture(t);
  const task = await fx.create();
  const target = fx.activeOwner(task).terminalId;
  fx.change(target, { status: "working" });
  const clock = join(fx.root, "clock.cjs");
  const advance = join(fx.root, "advance");
  const elapsed = 11 * 60_000;
  writeFileSync(clock, `
    if (process.argv.includes("--internal-terminal-deliver")) {
      const now = Date.now;
      const { existsSync } = require("node:fs");
      Date.now = () => now() + (existsSync(${JSON.stringify(advance)}) ? ${elapsed} : 0);
    }
  `);
  for (const message of ["first", "second"]) {
    await fx.cliOnline(["task", "followup", task.id, "--message", message, "--home", fx.home, "--json"], {
      NODE_OPTIONS: `--require="${clock}"`,
    });
  }
  const events = () => readTask(fx.home, task.id).timeline.filter(event => event.kind === "message");
  const receipts = () => events().map(event => readTerminalDelivery(fx.home, event.deliveryId!).status);
  const now = Date.now;
  t.mock.method(Date, "now", () => now() + elapsed);
  writeFileSync(advance, "");
  try {
    const probes = () => fx.fake.logs().filter(entry => entry.cmd === "get").length;
    const before = probes();
    await eventually(() => probes() > before || receipts().includes("retryable"));
    assert.deepEqual(receipts(), ["queued", "queued"]);
    assert.ok(pendingTerminalDeliveries([fx.home]).targets.has(target));
    assert.deepEqual(events().map(event => event.delivery), ["queued", "queued"]);
  } finally { fx.change(target, { status: "idle" }); }
  await eventually(() => receipts().every(status => status === "delivered"));
  assert.equal(fx.sends().length, 1);
  assert.match(fx.sends()[0].text, /first.*second/s);
  assert.deepEqual(events().map(event => event.delivery), ["delivered", "delivered"]);
});

test("three concurrent CLI follow-ups leave a busy Owner as one ordered send with three receipts", async t => {
  const fx = fixture(t);
  const task = await fx.create();
  const target = fx.activeOwner(task).terminalId;
  fx.change(target, { status: "working" });
  await Promise.all(["alpha", "beta", "gamma"].map(message => fx.followup(task.id, message)));
  const events = () => readTask(fx.home, task.id).timeline.filter(event => event.kind === "message");
  const queued = events();
  assert.deepEqual(queued.map(event => event.delivery), ["queued", "queued", "queued"]);
  assert.equal(fx.sends().length, 0);
  fx.change(target, { status: "idle" });
  await eventually(() => {
    const snapshot = events();
    assert.equal(new Set(snapshot.map(event => event.delivery)).size, 1, "Timeline exposed a partial batch");
    return snapshot.every(event => event.delivery === "delivered" && event.deliveryId &&
      readTerminalDelivery(fx.home, event.deliveryId).status === "delivered");
  });
  assert.equal(fx.sends().length, 1);
  const [send] = fx.sends();
  assert.match(send.text, /^\[TASK_FOLLOWUP\]/);
  const delivered = events();
  assert.ok(delivered[0].deliveredAt);
  let cursor = 0;
  for (const event of delivered) {
    const index = send.text.indexOf(`event_id=${event.id} |`, cursor);
    assert.ok(index >= cursor, send.text);
    cursor = send.text.indexOf(event.text, index);
    assert.ok(cursor > index, send.text);
    assert.equal(event.deliveredAt, delivered[0].deliveredAt);
    assert.equal(event.deliveredTurn, 0);
    assert.ok(event.deliveryId);
    const receipt = readTerminalDelivery(fx.home, event.deliveryId);
    assert.equal(receipt.status, "delivered");
    assert.equal(receipt.deliveredAt, event.deliveredAt);
    assert.equal(receipt.deliveredTurn, event.deliveredTurn);
  }
});

test("a resident backlog is rechecked at each send and a digest fences later bodies", async t => {
  const fx = fixture(t);
  const a = await fx.create();
  const b = await fx.create();
  const target = fx.activeOwner(a).terminalId;
  assert.equal(fx.activeOwner(b).terminalId, target);
  fx.change(target, { status: "working" });
  const ids = [];
  for (const [task, message] of [[a, "first"], [b, "interrupt"], [a, "third"], [a, "fourth"]] as const) {
    if (message !== "fourth") await useTaskContext(fx.home, target, task.id);
    const event = (await fx.followup(task.id, message)).timeline.at(-1);
    assert.equal(event.delivery, "queued");
    ids.push(event.id);
  }
  fx.change(target, { status: "idle" });
  await eventually(() => fx.sends().length === 3);
  const [direct, other, stale] = fx.sends();
  assert.ok(direct.text.includes(`event_id=${ids[0]}`));
  assert.match(other.text, /^\[TASK_DIGEST\].*count=1/s);
  assert.ok(other.text.includes(b.id));
  assert.match(stale.text, /^\[TASK_DIGEST\].*count=2/s);
  assert.ok(stale.text.includes(a.id));
  assert.doesNotMatch(other.text + stale.text, /interrupt|third|fourth/);
  await eventually(() => readTask(fx.home, a.id).timeline.filter(event =>
    event.kind === "message" && event.deliveryId?.startsWith("digest-")).length === 2);
  const { unread } = await useTaskContext(fx.home, target, a.id);
  assert.deepEqual(unread.map(input => input.eventId), ids.slice(2));
});

test("closing tasks releases their waiting followers and head even while the Owner stays busy", async t => {
  const fx = fixture(t);
  const first = await fx.create();
  const second = await fx.create();
  const target = fx.activeOwner(first).terminalId;
  fx.change(target, { status: "working" });
  const queue = async (task: typeof first) => {
    await useTaskContext(fx.home, target, task.id);
    const event = (await fx.followup(task.id, "waiting")).timeline.at(-1);
    assert.equal(event.delivery, "queued");
    return () => readTerminalDelivery(fx.home, event.deliveryId).status;
  };
  const close = (task: typeof first) => fx.cliOnline(["task", "done", "--task-id", task.id, "--json"], fx.ownerEnv(task));
  const head = await queue(first);
  const follower = await queue(second);
  try {
    await close(second);
    await eventually(() => follower() === "fatal");
    assert.equal(head(), "queued");
    await close(first);
    await eventually(() => head() === "fatal");
    assert.ok(!pendingTerminalDeliveries([fx.home]).targets.has(target));
  } finally { fx.change(target, { status: "idle" }); }
  assert.equal(fx.sends().length, 0);
});

test("an ambiguous batch is settled once for all members and never replayed", async t => {
  const fx = fixture(t);
  const task = await fx.create("router");
  const target = fx.activeOwner(task).terminalId;
  fx.change(target, { status: "working", dropSendReceipt: true });
  await Promise.all(["uncertain one", "uncertain two"].map(message => fx.followup(task.id, message)));
  const messages = () => readTask(fx.home, task.id).timeline.filter(event => event.kind === "message");
  assert.equal(messages().length, 2);
  fx.change(target, { status: "idle" });
  await eventually(() => messages().every(event => event.delivery === "unknown" && event.deliveryId &&
    readTerminalDelivery(fx.home, event.deliveryId).status === "unknown"));
  fx.change(target, { dropSendReceipt: false });
  await fx.followup(task.id, "next input");
  await eventually(() => messages().at(-1)?.delivery === "delivered");
  assert.deepEqual(messages().map(event => event.delivery), ["unknown", "unknown", "delivered"]);
  assert.equal(fx.sends().length, 2);
  assert.match(fx.sends()[0].text, /batch_size=2/);
  assert.match(fx.sends()[1].text, /next input$/);
});

test("probe failure, blocked and ambiguous sends keep the existing Owner", async t => {
  const fx = fixture(t);
  const task = await fx.create("router");
  const target = fx.activeOwner(task).terminalId;
  const launches = fx.launches();
  for (const patch of [
    { state: null }, { state: "live", status: "blocked" }, { status: "error" },
    { status: "idle", dropSendReceipt: true },
  ]) {
    fx.change(target, patch);
    const result = await fx.followup(task.id, "Continue once");
    assert.equal(fx.activeOwner(result).terminalId, target);
    assert.equal(fx.launches(), launches);
    assert.equal(result.timeline.at(-1).delivery, patch.dropSendReceipt ? "unknown" : "failed");
  }
  assert.deepEqual(fx.sends().map(send => send.target), [target]);
  const last = readTask(fx.home, task.id).timeline.at(-1);
  assert.ok(last?.kind === "message" && last.error?.includes("unknown"));
});

test("without an explicit selection a busy resident gets one digest for assignment and handoff", async t => {
  const fx = fixture(t);
  const resident = await fx.create();
  const old = await fx.create("router");
  const target = fx.activeOwner(resident).terminalId;
  const launches = fx.launches();
  fx.change(target, { status: "working" });
  const second = await fx.create();
  const next = await fx.cliOnline([
    "task", "handoff", "supervisor", "--task-id", old.id, "--json",
  ], fx.ownerEnv(old));
  for (const task of [second, next]) {
    const event = task.timeline.find(item => item.kind === "owner" && item.epoch === task.ownerEpoch);
    assert.equal(event.delivery, "queued");
    assert.equal(event.terminalId, target);
    assert.equal(fx.activeOwner(task).terminalId, target);
    assert.equal(event.reused, true);
  }
  assert.equal(fx.sends().length, 0);
  fx.change(target, { status: "idle" });
  const nudges = new OwnerNudges(9000, () => [fx.home], boardLivenessPorts());
  const tick = () => nudges.tick([fx.home], {
    terminals: fx.fake.readState().terminals.map(raw => toTerminal(raw)), items: [], targets: new Set(),
  }, Date.now());
  assert.deepEqual(tick(), []);
  const labels = fx.fake.readState().terminals.find(terminal => terminal.address === target).labels;
  fx.change(target, { status: "idle", labels: { ...labels, delivery: "sent" } });
  const notices = tick();
  assert.equal(notices.length, 1);
  await nudges.deliver(notices[0], fx.fake.env(process.env), new AbortController().signal);
  assert.deepEqual(fx.sends().map(send => send.target), [target]);
  assert.match(fx.sends()[0].text, /^\[TASK_DIGEST\]/);
  for (const task of [second, next]) {
    const assignment = readTask(fx.home, task.id).timeline.findLast(event => event.kind === "owner" && event.epoch === task.ownerEpoch);
    assert.ok(assignment?.kind === "owner" && !assignment.deliveredAt);
    assert.ok(fx.sends()[0].text.includes(`task_id=${task.id}`));
    const { unread } = await useTaskContext(fx.home, target, task.id);
    assert.deepEqual(unread.map(event => event.eventId), [assignment.id]);
  }
  assert.equal(fx.launches(), launches);
});

test("concurrent follow-ups recover a missing Owner once and retry requires confirmed exit", async t => {
  const fx = fixture(t);
  const original = await fx.create("router");
  fx.fake.update(state => { state.terminals = []; });
  let launches = 0;
  const { info } = await startServer(t, {
    home: fx.home, env: fx.fake.env({ ...process.env, FAKE_HC_CONNECT_FAIL: "1" }),
    async launchExecutor() {
      const target = "t" + (++launches + 8100);
      await delay(150);
      fx.fake.update(state => state.terminals.push({ address: target, state: "live", status: "idle" }));
      return { status: 0, stdout: JSON.stringify({ target }), stderr: "" };
    },
  });
  const post = (action: string, body = {}) => callJson(info, `/api/tasks/${original.id}/${action}`, { method: "POST", body });
  const results = await Promise.all(["one", "two"].map(message => post("followup", {
    message,
    attachments: [1, 2].map(index => ({
      name: "_notes.txt", mime: "text/plain", data: Buffer.from(message + index).toString("base64"),
    })),
  })));
  for (const result of results) assert.equal(result.status, 200, result.text);
  assert.equal(launches, 1);
  const messages = readTask(fx.home, original.id).timeline.filter(item => item.kind === "message");
  assert.deepEqual(messages.map(item => item.text).sort(), ["one", "two"]);
  for (const [index, result] of results.entries()) {
    const sent = messages.find(item => item.id === result.json.followupEventId);
    assert.equal(sent?.text, ["one", "two"][index]);
  }
  assert.deepEqual(messages.map(item => item.delivery), ["resumed", "delivered"]);
  const sent = fx.sends().find(entry => entry.target === "t8101")?.text;
  assert.match(sent, /^\[TASK_FOLLOWUP\].*_notes.txt/s);
  const names = new Set<string>();
  for (const event of messages) {
    assert.equal(event.attachments?.length, 2);
    for (const [index, file] of event.attachments!.entries()) {
      names.add(file.storageName);
      const response = await fetch(`${info.url}/api/tasks/${original.id}/files/${file.storageName}`, {
        headers: { Authorization: `Bearer ${info.token}` },
      });
      assert.equal(response.status, 200);
      assert.equal(await response.text(), event.text + (index + 1));
      const path = join(fx.home, ".herdr-bots", "runtime", "board", "tasks", original.id, "files", file.storageName);
      assert.equal(sent.includes(path), event.delivery === "delivered");
    }
  }
  assert.equal(names.size, 4);
  for (const patch of [{ status: "working" }, { status: "blocked" }, { state: null }]) {
    fx.change("t8101", patch);
    assert.equal((await post("retry")).status, 409);
    assert.equal(launches, 1);
  }
  fx.change("t8101", { state: "finished" });
  assert.equal((await post("retry")).status, 200);
  assert.equal(launches, 2);
});

test("an exited Owner releases an in-flight draft and queued follow-ups without replay", async t => {
  const fx = fixture(t);
  const task = await fx.create();
  const target = fx.activeOwner(task).terminalId;
  const draftFile = join(fx.root, "draft");
  writeFileSync(draftFile, "typing");
  fx.change(target, { status: "idle", draftFile });
  try {
    const first = (await fx.followup(task.id, "draft")).timeline.at(-1);
    await eventually(() => fx.fake.logs().some(log => log.cmd === "send"));
    const second = (await fx.followup(task.id, "waiting")).timeline.at(-1);
    fx.change(target, { state: "finished" });
    await eventually(() => readTerminalDelivery(fx.home, first.deliveryId).status === "unknown");
    await eventually(() => readTerminalDelivery(fx.home, second.deliveryId).status === "fatal");
    assert.equal(fx.fake.logs().filter(log => log.cmd === "send").length, 1);
    assert.equal(fx.sends().length, 0);
  } finally { rmSync(draftFile); }
});

test("forced handoff preserves later events and prevents a waiting send to the old Owner", async t => {
  const fx = fixture(t);
  const task = await fx.create("router");
  const target = fx.activeOwner(task).terminalId;
  const draftFile = join(fx.root, "draft");
  writeFileSync(draftFile, "typing");
  fx.change(target, { status: "idle", draftFile });
  const draft = (await fx.followup(task.id, "draft")).timeline.at(-1);
  assert.equal(draft.delivery, "queued");
  await eventually(() => fx.fake.logs().some(entry => entry.cmd === "send" && entry.args.at(-1).includes("draft")));
  fx.change(target, { status: "working" });
  const queued = (await fx.followup(task.id, "busy")).timeline.at(-1);
  assert.equal(queued.delivery, "queued");
  const successor = await fx.cliOnline([
    "task", "handoff", "supervisor", "--task-id", task.id, "--force", "--json",
  ], fx.ownerEnv(task));
  assert.equal(successor.ownerEpoch, 2);
  const next = await fx.followup(task.id, "next");
  await eventually(() => readTerminalDelivery(fx.home, draft.deliveryId).status === "unknown");
  await eventually(() => readTerminalDelivery(fx.home, queued.deliveryId).status === "fatal");
  rmSync(draftFile);
  fx.change(target, { status: "idle" });
  assert.deepEqual(readTask(fx.home, task.id), next);
  assert.equal(fx.sends().filter(entry => entry.target === target).length, 0);
  assert.equal(fx.sends().filter(entry => entry.target === fx.activeOwner(successor).terminalId).length, 1);
});

test("overlapping draft follow-ups retain individual receipts and show queued ids in the CLI", async t => {
  const fx = fixture(t);
  const task = await fx.create();
  const target = fx.activeOwner(task).terminalId;
  const launches = fx.launches();
  const draftFile = join(fx.root, "draft");
  writeFileSync(draftFile, "typing");
  fx.change(target, { status: "idle", draftFile });
  const messages = ["alpha", "beta", "gamma"];
  try {
    await Promise.all(messages.map(message => fx.followup(task.id, message)));
    const queued = readTask(fx.home, task.id).timeline.filter(event => event.kind === "message");
    assert.equal(queued.length, messages.length);
    assert.equal(new Set(queued.map(event => event.deliveryId)).size, messages.length);
    const now = Date.now;
    t.mock.method(Date, "now", () => now() + 11 * 60_000);
    const shown = fx.cli(["task", "show", task.id, "--home", fx.home]);
    assert.equal(shown.status, 0, shown.stderr);
    for (const event of queued) {
      assert.equal(event.delivery, "queued");
      assert.ok(event.deliveryId);
      assert.equal(readTerminalDelivery(fx.home, event.deliveryId).status, "queued");
      assert.ok(shown.stdout.includes(`delivery=queued id=${event.deliveryId}`), shown.stdout);
    }
  } finally {
    rmSync(draftFile, { force: true });
  }
  await eventually(() => readTask(fx.home, task.id).timeline.filter(event =>
    event.kind === "message" && event.delivery === "delivered").length === messages.length);
  const delivered = readTask(fx.home, task.id).timeline.filter(event => event.kind === "message");
  const received = fx.sends().flatMap(entry => [...entry.text.matchAll(/event_id=([\w.-]+) \| (alpha|beta|gamma)/g)]
    .map(match => [match[1], match[2]]));
  assert.deepEqual(received, delivered.map(event => [event.id, event.text]));
  assert.equal(fx.launches(), launches);
});
