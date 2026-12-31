import { records } from "./support/board-server.ts";
import { createTaskRecord } from "@herdr-bots/collab/tasks";
import assert from "node:assert/strict";
import { renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { listDeliveries } from "@herdr-bots/collab/queue";
import { answerBoardItemEntry, createBoardItem, readBoardItem } from "@herdr-bots/collab/asks";
import { callJson, localFixture, startServer } from "./support/task-handoff.ts";

function gatedFixture(t: TestContext) {
  const fixture = localFixture(t);
  const { scriptPath } = fixture.fake;
  renameSync(scriptPath, scriptPath + ".cjs");
  writeFileSync(scriptPath, String.raw`#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");
const command = process.argv[2];
const args = process.argv.slice(3);
const log = entry => fs.appendFileSync(process.env.FAKE_HC_LOG, JSON.stringify(entry) + "\n");
const gate = process.env.FAKE_HC_GATE_DIR && path.join(process.env.FAKE_HC_GATE_DIR, command);
if (gate && fs.existsSync(gate)) {
  log({ cmd: "waiting", command, args, pid: process.pid });
  const deadline = Date.now() + 4000;
  while (fs.existsSync(gate) && Date.now() < deadline) {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);
  }
  log({ cmd: "released", command, pid: process.pid });
}

require("./hc.cjs");
`, { mode: 0o755 });
  return fixture;
}

async function eventually(check: () => boolean, label: string) {
  const deadline = Date.now() + 3000;
  while (!check()) {
    if (Date.now() >= deadline) assert.fail(`Timed out waiting for ${label}`);
    await delay(10);
  }
}

async function slowBoard(t: TestContext, command: string, count = 1) {
  const { root, home, fake } = gatedFixture(t);
  const gate = join(root, command);
  writeFileSync(gate, "hold");
  const env = fake.env({ ...process.env, FAKE_HC_CONNECT_EVENTS: "1", FAKE_HC_GATE_DIR: root });
  const terminals = Array.from({ length: count }, (_, i) => ({
    address: `worker-${i}`, cwd: home, state: "live", status: { app: "fixture", state: "idle" },
    labels: { kind: "agent", owner: "owner", "bots.inbox_seq": "1" },
  }));
  fake.writeState({ seq: 9000, terminals: [...terminals, { address: "owner", cwd: home, state: "live" }] });
  const board = await startServer(t, {
    home, env, hcEnabled: true, livenessCheckIntervalMs: 10, livenessIdleDebounceMs: 60,
  });
  const waiting = () => fake.logs().filter(entry => entry.cmd === "waiting" && entry.command === command);
  await eventually(() => waiting().length > 0, `hc ${command}`);
  return { ...board, home, fake, waiting, release: () => rmSync(gate) };
}

for (const command of ["send", "label"]) {
  test(`health, live SSE and stop complete while liveness hc ${command} is held`, async t => {
    const { home, controller, info, fake, waiting } = await slowBoard(t, command);
    const stream = await fetch(`${info.url}/api/events`, {
      headers: { Authorization: `Bearer ${info.token}` }, signal: AbortSignal.timeout(2500),
    });
    const reader = stream.body!.getReader();
    const item = createBoardItem({ home, title: "During slow hc", replyTo: "owner" });
    const health = await callJson(info, "/api/health");
    assert.equal(health.json.ok, true);
    const notify = await callJson(info, "/api/items/notify", { method: "POST", body: { home, id: item.id } });
    assert.equal(notify.status, 200, notify.text);
    let events = "";
    while (!events.includes(item.id)) {
      const { value, done } = await reader.read();
      assert.equal(done, false);
      events += new TextDecoder().decode(value);
    }
    assert.match(events, /event: items/);
    await delay(80);
    assert.equal(waiting().length, 1);
    assert.equal(fake.logs().some(entry => entry.cmd === "released"), false);
    const pid = waiting()[0].pid;
    assert.equal(process.kill(pid, 0), true);
    const start = Date.now();
    await controller.stop();
    assert.ok(Date.now() - start < 1500);
    assert.throws(() => process.kill(pid, 0), { code: "ESRCH" });
    assert.equal(fake.logs().some(entry => entry.cmd === "released"), false);
    assert.equal(controller.clientCount(), 0);
  });
}

test("stop isolates held agent and Owner nudges from an unrelated durable answer", async t => {
  const { home, controller, fake, waiting, release } = await slowBoard(t, "send");
  fake.update(state => state.terminals.push({
    address: "resident", cwd: home, state: "live", status: "idle", labels: { kind: "agent" },
  }));
  createTaskRecord({
    home, title: "Silent event", workspace: home, cwd: home, source: "board",
    owner: { name: "supervisor", workspace: home, session: "resident", terminalId: "resident" },
  });
  await eventually(() => waiting().length === 2, "Owner nudge");
  const nudges = waiting();
  assert.ok(nudges[1].args.includes("resident"));
  const item = createBoardItem({ home, title: "Still pending", replyTo: "owner" });
  answerBoardItemEntry(home, item.id, {});
  controller.processDeliveries();
  try {
    await eventually(() => waiting().length === 3, "independent answer");
    const answer = waiting()[2];
    assert.ok(answer.args.includes("owner"));
    await delay(450); // The Owner nudge must outlive the foreground receipt window.
    await controller.stop();
    for (const nudge of nudges) assert.throws(() => process.kill(nudge.pid, 0), { code: "ESRCH" });
    assert.equal(process.kill(answer.pid, 0), true);
    assert.deepEqual(listDeliveries(home, "unknown").map(row => row.target).sort(), ["resident", "worker-0"]);
  } finally { release(); }
  await eventually(() => readBoardItem(home, item.id).delivery.status === "delivered", "durable answer");
});

test("repeated checks cap concurrent notices, recheck overflow and deliver each input round once", async t => {
  const { fake, waiting, release } = await slowBoard(t, "send", 7);
  await eventually(() => waiting().length >= 4, "first batch");
  await delay(100);
  const held = new Set(waiting().map(({ args }) => {
    const target = args[args.indexOf("--") - 1];
    assert.match(target, /^worker-[0-6]$/);
    return target;
  }));
  assert.equal(waiting().length, 4);
  assert.equal(held.size, 4);
  const [changed] = held;
  const skipped = fake.readState().terminals.find(entry => entry.address !== "owner" && !held.has(entry.address)).address;
  fake.update(state => {
    state.terminals.find(entry => entry.address === changed).labels["bots.inbox_seq"] = "2";
    state.terminals.find(entry => entry.address === skipped).labels["bots.progress_seq"] = "1";
  });
  await delay(100);
  release();
  const workers = () => fake.readState().terminals.filter(entry => entry.address !== "owner" && entry.address !== skipped);
  await eventually(() => workers().every(entry => entry.labels["bots.stalled_seq"] === (entry.address === changed ? "2" : "1")),
    "each outstanding round to escalate");
  const sends = fake.logs().filter(entry => entry.cmd === "send-delivered");
  assert.equal(sends.filter(entry => entry.target === "owner").length, 6);
  assert.equal(sends.filter(entry => entry.target === changed).length, 2);
  assert.equal(sends.filter(entry => entry.target === skipped).length, 0);
  assert.equal(sends.length, 13);
});

test("Board serves health and returns a prompt Task receipt released by another request", async t => {
  const { root, home, fake, cliOnline } = gatedFixture(t);
  const task = await cliOnline(["task", "create", "--title", "Health", "--handler", "router", "--home", home, "--json"], {});
  const gate = join(root, "send");
  writeFileSync(gate, "hold");
  const env = fake.env({ ...process.env, FAKE_HC_CONNECT_EVENTS: "1", FAKE_HC_GATE_DIR: root });
  const { info } = await startServer(t, { home, env, hcEnabled: true, livenessEnabled: false });
  const pending = callJson(info, `/api/tasks/${task.id}/followup`, {
    method: "POST", body: { message: "Check progress" },
  });
  try {
    await eventually(() => fake.logs().some(entry => entry.cmd === "waiting" && entry.command === "send"), "held follow-up");
    const health = await callJson(info, "/api/health");
    assert.equal(health.json.ok, true);
    assert.equal(fake.logs().some(entry => entry.cmd === "released"), false);
  } finally {
    rmSync(gate);
  }
  const result = await pending;
  assert.equal(result.status, 200, result.text);
  await eventually(() => fake.logs().some(entry => entry.cmd === "send-delivered"), "follow-up");
  assert.equal(result.task.timeline.at(-1).delivery, "delivered");
});

test("a failed label is diagnosed once per notice and the next sequence can still escalate", async t => {
  const { home, fake } = localFixture(t);
  const env = fake.env({ ...process.env, FAKE_HC_CONNECT_EVENTS: "1", FAKE_HC_LABEL_FAIL: "1" });
  fake.writeState({ seq: 9000, terminals: [
    { address: "owner", cwd: home, state: "live" },
    { address: "worker", cwd: home, state: "live", status: { app: "fixture", state: "idle" },
      labels: { kind: "agent", owner: "owner", "bots.inbox_seq": "1" } },
  ] });
  const { info } = await startServer(t, {
    home, env, hcEnabled: true, livenessCheckIntervalMs: 10, livenessIdleDebounceMs: 50,
  });
  const sent = () => fake.logs().filter(entry => entry.cmd === "send-delivered");
  await eventually(() => sent().length >= 2, "first escalation");
  fake.update(state => { state.terminals[1].labels["bots.inbox_seq"] = "2"; });
  await eventually(() => fake.logs().filter(entry => entry.cmd === "label").length >= 4, "second escalation");
  await delay(100);
  assert.deepEqual(sent().map(entry => entry.target), ["worker", "owner", "worker", "owner"]);
  const { json } = await callJson(info, "/api/liveness");
  const diagnostics = records(json.diagnostics);
  assert.deepEqual(diagnostics.map(entry => [entry.kind, entry.inboxSeq]),
    [["nudge", 1], ["stalled", 1], ["nudge", 2], ["stalled", 2]]);
  for (const entry of diagnostics) {
    assert.ok(typeof entry.error === "string");
    assert.match(entry.error, /label failed/);
  }
});

test("CLI fallback coalesces slow liveness snapshots and stops the active probe", async t => {
  const { home, root, fake } = gatedFixture(t);
  const env = fake.env({ ...process.env, FAKE_HC_CONNECT_FAIL: "1", FAKE_HC_GATE_DIR: root });
  fake.writeState({ seq: 9000, terminals: [{ address: "owner", cwd: home, state: "live" }] });
  const { controller, info } = await startServer(t, { home, env, hcEnabled: true, livenessCheckIntervalMs: 10 });
  writeFileSync(join(root, "get"), "hold");
  const probes = () => fake.logs().filter(entry => entry.cmd === "waiting" && entry.command === "get");
  await eventually(() => probes().length > 0, "fallback probe");
  const stream = await fetch(`${info.url}/api/events`, {
    headers: { Authorization: `Bearer ${info.token}` }, signal: AbortSignal.timeout(1500),
  });
  assert.equal(stream.status, 200);
  await delay(100);
  assert.equal((await callJson(info, "/api/health")).json.ok, true);
  assert.equal(probes().length, 1);
  const pid = probes()[0].pid;
  assert.equal(process.kill(pid, 0), true);
  await controller.stop();
  assert.throws(() => process.kill(pid, 0), { code: "ESRCH" });
});
