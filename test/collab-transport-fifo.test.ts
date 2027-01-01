import assert from "node:assert/strict";
import * as fc from "fast-check";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { buildLaunchPlan as buildBoardPlan, setupHome } from "@herdr-bots/board/runner";
import { buildLaunchPlan as buildCorePlan, executeLaunchPlan as executeCorePlan } from "@herdr-bots/bots/runner";
import { answerBoardItemEntry, createBoardItem } from "@herdr-bots/collab/asks";
import { publishDeliveries, tryDeliverBoardItem } from "@herdr-bots/collab/delivery";
import { followupTaskEntry } from "@herdr-bots/collab/task-service";
import { boardTaskPorts } from "@herdr-bots/board/runner/task-ports";
import {
  cleanupTerminalDeliveries, pendingTerminalDeliveries, readTerminalDelivery, submitTerminalDelivery,
  waitForTerminalDelivery, waitForTerminalDeliveryAsync,
} from "@herdr-bots/hc/delivery";
import { runtimeEntries } from "@herdr-bots/board/config";
import { installFakeHc } from "./support/fake-hc.mjs";
import { temporaryRoot, waitForProcessExit } from "./support/board-server.ts";
import { withTempRoot } from "./support/temp-root.ts";
import { writeBot } from "./support/task-handoff.ts";
import { fixture } from "./support/task-workers.ts";

test("transportRoot must be an absolute normalized path without NUL", t => {
  const root = temporaryRoot(t, "hb-transport-validate-");
  const fake = installFakeHc(root);
  const home = join(root, "home");
  const request = { home, entry: runtimeEntries().botsEntry, target: "t42", message: "x", env: fake.env(), waitMs: 0 };
  for (const bad of ["relative/root", "relative/../root", `${home}\0x`, ""]) {
    assert.throws(() => submitTerminalDelivery({ ...request, id: "bad-root", transportRoot: bad }), /transport root/i);
  }
  assert.equal(readTerminalDelivery(home, "missing", undefined).status, "unknown");
  assert.throws(() => readTerminalDelivery(home, "missing", "relative"), /transport root/i);
  assert.throws(() => pendingTerminalDeliveries([home], "relative"), /transport root/i);
  assert.throws(() => cleanupTerminalDeliveries(home, Date.now(), "relative"), /transport root/i);
});

test("different transport roots isolate journals, receipts and pending scans", async t => {
  const root = temporaryRoot(t, "hb-transport-roots-");
  const fake = installFakeHc(root);
  const shared = join(root, "shared-target");
  const first = join(root, "root-a");
  const second = join(root, "root-b");
  fake.writeState({ terminals: [{ address: "t42", state: "live", status: "idle" }] });
  const base = { home: shared, entry: runtimeEntries().botsEntry, target: "t42", env: fake.env(), waitMs: 0 };
  const queued = submitTerminalDelivery({ ...base, transportRoot: first, message: "first" });
  assert.equal(queued.status, "queued");
  assert.equal(readTerminalDelivery(shared, queued.id, first).status, "queued");
  assert.equal(readTerminalDelivery(shared, queued.id, second).status, "unknown");
  assert.equal(readTerminalDelivery(shared, queued.id).status, "unknown");
  assert.equal(pendingTerminalDeliveries([shared], first).targets.has("t42"), true);
  assert.equal(pendingTerminalDeliveries([shared], second).targets.has("t42"), false);
  assert.equal((await waitForTerminalDeliveryAsync(shared, queued.id, 5000, first)).status, "delivered");
  const independent = submitTerminalDelivery({ ...base, transportRoot: second, message: "second" });
  assert.equal((await waitForTerminalDeliveryAsync(shared, independent.id, 5000, second)).status, "delivered");
  const sends = fake.logs().filter(entry => entry.cmd === "send-delivered").map(entry => entry.text);
  assert.deepEqual(sends, ["first", "second"]);
});

test("holder children receive the resolved transport root regardless of caller cwd or env", async t => {
  const root = temporaryRoot(t, "hb-transport-holder-");
  const fake = installFakeHc(root);
  const home = join(root, "borrowed");
  const transportRoot = join(root, "store");
  fake.writeState({ terminals: [{ address: "t42", state: "live", status: "idle" }] });
  const record = join(root, "holder.json");
  const entry = join(root, "holder.mjs");
  writeFileSync(entry, `
    import { writeFileSync } from "node:fs";
    writeFileSync(${JSON.stringify(record)}, JSON.stringify({
      argv: process.argv.slice(3), env: process.env.BOTS_TRANSPORT_ROOT, cwd: process.cwd(),
    }));
    const { runTerminalDeliveryHolder } = await import(${JSON.stringify(import.meta.resolve("@herdr-bots/hc/delivery"))});
    await runTerminalDeliveryHolder({ home: process.argv[3], id: process.argv[4] });
  `);
  const result = submitTerminalDelivery({
    home, transportRoot, entry, target: "t42", message: "routed", waitMs: 5000,
    env: fake.env({ ...process.env, BOTS_TRANSPORT_ROOT: join(root, "stale") }),
  });
  assert.equal(result.status, "delivered");
  const recorded = JSON.parse(readFileSync(record, "utf8"));
  assert.equal(recorded.argv[0], transportRoot);
  assert.equal(recorded.argv[1], result.id);
  assert.equal(recorded.env, transportRoot);
});

test("launch plans inject BOTS_TRANSPORT_ROOT and keep sanitized overrides", async t => {
  const fx = fixture(t);
  const borrowed = join(fx.root, "borrowed");
  const setup = setupHome({ homeDir: borrowed });
  writeFileSync(setup.localConfigFile, `${JSON.stringify({ defaults: { launch: { cli: "pi" }, board: false } })}\n`);
  writeBot(borrowed, "helper", { description: "Borrowed helper" });
  const defaultPlan = await buildCorePlan("helper", {
    homeOpts: fx.home, cwd: fx.work, env: fx.env(), bg: false,
  });
  assert.equal(defaultPlan.childEnvVars.BOTS_TRANSPORT_ROOT, fx.home);
  const override = join(fx.root, "override-root");
  const overridePlan = await buildCorePlan("helper", {
    homeOpts: fx.home, cwd: fx.work, env: fx.env(), bg: false,
    extension: { extraEnv: { BOTS_TRANSPORT_ROOT: override } },
  });
  assert.equal(overridePlan.childEnvVars.BOTS_TRANSPORT_ROOT, override);
  await assert.rejects(buildCorePlan("helper", {
    homeOpts: fx.home, cwd: fx.work, env: fx.env(), bg: false,
    extension: { extraEnv: { BOTS_TRANSPORT_ROOT: "relative/root" } },
  }), /transport root/i);
  const plainBoard = await buildBoardPlan("helper", {
    homeOpts: borrowed, cwd: fx.work, env: fx.env({ HERDR_BOTS_HOME: borrowed }), board: false, bg: false,
  });
  assert.equal(plainBoard.childEnvVars.BOTS_TRANSPORT_ROOT, borrowed);
  const task = fx.createTask();
  const ownerEnv = fx.env({
    BOTS_TASK_ID: task.id, BOTS_TASK_DIR: fx.taskDir(task.id), BOTS_TASK_LAUNCH_ROLE: "owner",
    HERDR_BOTS_HOME: borrowed,
  });
  const taskPlan = await buildBoardPlan("helper", {
    homeOpts: borrowed, cwd: fx.work, env: ownerEnv, board: false, bg: true, taskId: task.id,
  });
  assert.equal(taskPlan.childEnvVars.BOTS_TRANSPORT_ROOT, fx.home);
  assert.equal(taskPlan.taskId, task.id);
  assert.equal(taskPlan.taskDir, fx.taskDir(task.id));
  const plan = overridePlan;
  let captured = "";
  process.env.BOTS_TRANSPORT_ROOT = join(fx.root, "stale-root");
  try {
    const status = executeCorePlan(plan, false, {
      prepareChildEnv(env) { captured = env.BOTS_TRANSPORT_ROOT ?? ""; },
      foreground() { return 0; },
    });
    assert.equal(status, 0);
  } finally {
    delete process.env.BOTS_TRANSPORT_ROOT;
  }
  assert.equal(captured, override);
});

async function waitSettled(home: string, id: string, transportRoot: string, status = "delivered") {
  for (let attempt = 0; attempt < 400; attempt++) {
    const result = readTerminalDelivery(home, id, transportRoot);
    if (result.status === status) return result;
    await delay(25);
  }
  assert.fail(`delivery ${id} did not become ${status}: ${JSON.stringify(readTerminalDelivery(home, id, transportRoot))}`);
}

function boardDelivery(home: string, title: string, target: string, env: NodeJS.ProcessEnv): string {
  const { id } = createBoardItem({ home, title, replyTo: target });
  answerBoardItemEntry(home, id, {});
  const item = tryDeliverBoardItem(home, id, { env, waitMs: 0, entry: runtimeEntries().boardEntry });
  assert.equal(item.delivery.status, "delivering");
  assert.ok(item.delivery.id);
  return item.delivery.id;
}

test("borrowed home and mixed Board/ordinary deliveries share one target FIFO under the transport root", async t => {
  const fx = fixture(t);
  const storeHome = fx.home;
  const borrowed = join(fx.root, "borrowed");
  setupHome({ homeDir: borrowed });
  const target = "t42";
  fx.fake.writeState({ seq: 9000, terminals: [
    { address: target, state: "live", status: "working", labels: { kind: "agent" } },
    { address: "tw", state: "live", status: "working", labels: { kind: "agent", owner: target, "bots.inbox_seq": "1" } },
  ] });
  const boardEnv = fx.env();
  const shellEnv = {
    HERDR_BOTS_HOME: borrowed, BOTS_TRANSPORT_ROOT: storeHome, HC_TERMINAL_ID: "tw", BOTS_NO_BOARD: "1",
  };
  const ids: string[] = [];
  ids.push(boardDelivery(storeHome, "Board One", target, boardEnv));
  const reply = fx.bots(["reply", "--to", target, "--result", "Reply One", "--json"], shellEnv);
  assert.equal(reply.status, 0, reply.stderr);
  const replyReceipt = JSON.parse(reply.stdout);
  assert.equal(replyReceipt.status, "queued");
  ids.push(replyReceipt.id);
  ids.push(boardDelivery(storeHome, "Board Two", target, boardEnv));
  const send = fx.bots(["send", target, "Send One", "--json"], shellEnv);
  assert.equal(send.status, 0, send.stderr);
  const sendReceipt = JSON.parse(send.stdout);
  assert.equal(sendReceipt.status, "queued");
  ids.push(sendReceipt.id);
  const queueFile = join(storeHome, ".herdr-bots", "runtime", "deliveries",
    `.queue-${createHash("sha256").update(target).digest("hex")}.json`);
  assert.deepEqual(JSON.parse(readFileSync(queueFile, "utf8")), ids);
  assert.equal(existsSync(join(borrowed, ".herdr-bots", "runtime", "deliveries")), false);
  assert.deepEqual([...pendingTerminalDeliveries([storeHome], storeHome).senders], ["tw"]);
  assert.equal(pendingTerminalDeliveries([storeHome], storeHome).targets.has(target), true);
  fx.fake.update(state => { state.terminals.find(entry => entry.address === target).status = "idle"; });
  for (const id of ids) await waitSettled(storeHome, id, storeHome);
  const sends = fx.fake.logs().filter(entry => entry.cmd === "send-delivered");
  assert.equal(sends.length, 4);
  assert.deepEqual(sends.map(entry => entry.target), Array(4).fill(target));
  assert.match(sends[0].text, /Board One/);
  assert.match(sends[1].text, /Reply One/);
  assert.match(sends[2].text, /Board Two/);
  assert.match(sends[3].text, /Send One/);
  for (const id of ids) {
    assert.equal(existsSync(join(storeHome, ".herdr-bots", "runtime", "deliveries", id, "receipt.json")), true);
  }
  assert.equal(waitForTerminalDelivery(storeHome, ids[1], 50, storeHome).status, "delivered");
  rmSync(join(storeHome, ".herdr-bots", "runtime", "deliveries", ids[1], "receipt.json"));
  assert.equal(readTerminalDelivery(borrowed, ids[1], storeHome).status, "unknown");
  cleanupTerminalDeliveries(storeHome, Date.now() + 2 * 86_400_000, storeHome);
  for (const id of ids) {
    assert.equal(existsSync(join(storeHome, ".herdr-bots", "runtime", "deliveries", id)), false);
  }
  assert.equal(existsSync(join(borrowed, ".herdr-bots", "runtime", "deliveries")), false);
});


test("independent transport roots never claim or cancel each other for the same target", async t => {
  const root = temporaryRoot(t, "hb-transport-shared-target-");
  const fake = installFakeHc(root);
  const sharedHome = join(root, "workspace");
  const rootA = join(root, "host-a");
  const rootB = join(root, "host-b");
  fake.writeState({ terminals: [{ address: "t42", state: "live", status: "working" }] });
  const base = { home: sharedHome, entry: runtimeEntries().botsEntry, target: "t42", env: fake.env(), waitMs: 0, sender: "a" };
  const a1 = submitTerminalDelivery({ ...base, transportRoot: rootA, id: "shared-id", message: "A one" });
  const a2 = submitTerminalDelivery({ ...base, transportRoot: rootA, sender: "a", message: "A two" });
  const b1 = submitTerminalDelivery({ ...base, transportRoot: rootB, id: "shared-id", sender: "b", message: "B one" });
  assert.equal(a1.id, "shared-id");
  assert.equal(b1.id, "shared-id");
  assert.deepEqual([...pendingTerminalDeliveries([sharedHome], rootA).senders], ["a"]);
  assert.deepEqual([...pendingTerminalDeliveries([sharedHome], rootB).senders], ["b"]);
  fake.update(state => { state.terminals[0].status = "idle"; });
  for (const [root, id] of [[rootA, a1.id], [rootA, a2.id], [rootB, b1.id]] as const) {
    assert.equal((await waitForTerminalDeliveryAsync(sharedHome, id, 5000, root)).status, "delivered");
  }
  const texts = fake.logs().filter(entry => entry.cmd === "send-delivered").map(entry => entry.text);
  assert.equal(texts.length, 3);
  assert.ok(texts.indexOf("A one") < texts.indexOf("A two"));
  assert.ok(texts.includes("B one"));
  cleanupTerminalDeliveries(sharedHome, Date.now() + 86_400_000, rootA);
  assert.equal(readTerminalDelivery(sharedHome, "shared-id", rootB).status, "delivered");
});

test("same-root Board batches stop at ordinary replies and preserve queued order", async t => {
  const fx = fixture(t);
  const storeHome = fx.home;
  const borrowed = join(fx.root, "borrowed");
  setupHome({ homeDir: borrowed });
  const task = fx.createTask();
  const target = fx.ownerOf(task).terminalId!;
  const change = (status: string) => fx.fake.update(state => {
    state.terminals.find(entry => entry.address === target).status = status;
  });
  fx.fake.update(state => state.terminals.push({
    address: "tw", state: "live", status: "working", labels: { kind: "agent", owner: target, "bots.inbox_seq": "1" },
  }));
  change("working");
  const catalog = { defaultWorkspace: storeHome, workspaces: [storeHome] };
  const followup = (message: string) => followupTaskEntry({
    home: storeHome, env: fx.env({ BOTS_TRANSPORT_ROOT: storeHome }), catalog, ports: boardTaskPorts,
  }, { taskId: task.id, message, actor: { kind: "human" } });
  await followup("Batch One");
  await followup("Batch Two");
  const reply = fx.bots(["reply", "--to", target, "--result", "Reply After Batch", "--json"], {
    HERDR_BOTS_HOME: borrowed, BOTS_TRANSPORT_ROOT: storeHome, HC_TERMINAL_ID: "tw", BOTS_NO_BOARD: "1",
  });
  assert.equal(reply.status, 0, reply.stderr);
  const replyId = JSON.parse(reply.stdout).id as string;
  assert.ok(replyId);
  const deliveriesDir = join(storeHome, ".herdr-bots", "runtime", "deliveries");
  const queue = JSON.parse(readFileSync(join(deliveriesDir,
    `.queue-${createHash("sha256").update(target).digest("hex")}.json`), "utf8")) as string[];
  assert.equal(queue.at(-1), replyId);
  assert.equal(queue.length, 3);
  fx.fake.update(state => { state.terminals.find(entry => entry.address === target).status = "idle"; });
  for (const id of queue) await waitSettled(storeHome, id, storeHome);
  const sends = fx.fake.logs().filter(entry => entry.cmd === "send-delivered");
  assert.equal(sends.length, 2);
  assert.match(sends[0].text, /^\[TASK_FOLLOWUP\].*batch_size=2/s);
  assert.match(sends[0].text, /Batch One[\s\S]*Batch Two/);
  assert.match(sends[1].text, /Reply After Batch/);
  assert.equal(existsSync(join(borrowed, ".herdr-bots", "runtime", "deliveries")), false);
});

test("a durable Board holder killed before sending is respawned without changing FIFO order", async t => {
  const fx = fixture(t);
  const storeHome = fx.home;
  const target = "t42";
  fx.fake.writeState({ seq: 9000, terminals: [{ address: target, state: "live", status: "working" }] });
  const first = boardDelivery(storeHome, "First durable", target, fx.env());
  const second = boardDelivery(storeHome, "Second durable", target, fx.env());
  const stateFile = join(storeHome, ".herdr-bots", "runtime", "deliveries", first, "state.json");
  let pid = 0;
  for (let attempt = 0; attempt < 200; attempt++) {
    const value = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, "utf8")) : null;
    if (value?.pid > 1) { pid = value.pid; break; }
    await delay(10);
  }
  assert.ok(pid > 1);
  process.kill(pid, "SIGKILL");
  await waitForProcessExit(pid);
  assert.equal(readTerminalDelivery(storeHome, first, storeHome).status, "retryable");
  publishDeliveries(storeHome, fx.env(), { target, entry: runtimeEntries().boardEntry });
  let resumed = 0;
  for (let attempt = 0; attempt < 200; attempt++) {
    const value = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, "utf8")) : null;
    if (value?.pid > 1 && value.pid !== pid) { resumed = value.pid; break; }
    await delay(10);
  }
  assert.ok(resumed > 1);
  fx.fake.update(state => { state.terminals[0].status = "idle"; });
  await waitSettled(storeHome, first, storeHome);
  await waitSettled(storeHome, second, storeHome);
  const sends = fx.fake.logs().filter(entry => entry.cmd === "send-delivered");
  assert.deepEqual(sends.map(entry => entry.text.replace(/^\[BOARD_REPLY\][^|]*\|\s*/, "")), ["First durable", "Second durable"]);
});


interface QueueItem {
  channel: "plain" | "outbox";
  fault: "none" | "fatal" | "retryable" | "unknown" | "kill";
}

async function runQueueScenario(items: QueueItem[]) {
  // fast-check has no TestContext teardown; the shared helper removes the root after the run.
  return withTempRoot("hb-fifo-prop-", root => runQueueScenarioIn(root, items));
}

async function runQueueScenarioIn(root: string, items: QueueItem[]) {
  const sharedHome = join(root, "shared");
  mkdirSync(sharedHome, { recursive: true });
  const fake = installFakeHc(root);
  const draftFile = join(root, "draft");
  fake.writeState({ terminals: [{ address: "t42", state: "live", status: "working" }] });
  const module = JSON.stringify(import.meta.resolve("@herdr-bots/hc/delivery"));
  const plainEntry = join(root, "plain.mjs");
  const batchEntry = join(root, "batch.mjs");
  writeFileSync(plainEntry, `import { runTerminalDeliveryHolder } from ${module};
await runTerminalDeliveryHolder({ home: process.argv[3], id: process.argv[4],
  canSend: (target, context) => context?.fail !== "fatal" });\n`);
  writeFileSync(batchEntry, `import { runTerminalDeliveryHolder } from ${module};
await runTerminalDeliveryHolder({ home: process.argv[3], id: process.argv[4],
  canSend: (target, context) => context?.fail !== "fatal",
  prepareBatch: queue => {
    const members = [];
    for (const item of queue) {
      if (item.context?.kind !== "outbox" || item.context.fail) break;
      members.push(item);
    }
    const chosen = members.length ? members : [queue[0]];
    const message = chosen.length > 1 ? "[BATCH] " + chosen.map(item => item.message).join(" | ") : chosen[0].message;
    return { count: chosen.length, message, confirm: async () => chosen.map(() => undefined) };
  } });\n`);
  const env = fake.env();
  const ids = items.map((_, i) => `delivery-${i}`);
  const queueFile = join(root, ".herdr-bots", "runtime", "deliveries",
    `.queue-${createHash("sha256").update("t42").digest("hex")}.json`);
  try {
    items.forEach((item, i) => {
      const retryable = item.fault === "retryable";
      submitTerminalDelivery({
        home: sharedHome, transportRoot: root, id: ids[i], target: "t42", message: `m-${i}`,
        entry: item.channel === "outbox" ? batchEntry : plainEntry,
        context: { kind: item.channel === "outbox" ? "outbox" : "collab", id: ids[i],
          ...(item.fault === "none" ? {} : { fail: item.fault }) },
        durable: item.channel === "outbox" && !retryable,
        waitForReady: !retryable, timeoutMs: retryable ? 0 : 30_000, waitMs: 0, env, sender: item.channel,
      });
    });
    const killed = items.findIndex(item => item.fault === "kill");
    if (killed >= 0) {
      const stateFile = join(root, ".herdr-bots", "runtime", "deliveries", ids[killed], "state.json");
      let pid = 0;
      for (let attempt = 0; attempt < 200 && !pid; attempt++) {
        const state = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, "utf8")) : null;
        if (state?.pid > 1) pid = state.pid;
        else await delay(10);
      }
      assert.ok(pid > 1, "kill target holder pid");
      process.kill(pid, "SIGKILL");
      await waitForProcessExit(pid);
      submitTerminalDelivery({
        home: sharedHome, transportRoot: root, id: ids[killed], target: "t42", message: `m-${killed}`,
        entry: batchEntry, context: { kind: "outbox", id: ids[killed], fail: "kill" },
        durable: true, waitForReady: true, timeoutMs: 30_000, waitMs: 0, env, sender: "outbox",
      });
      let resumed = 0;
      for (let attempt = 0; attempt < 200 && !resumed; attempt++) {
        const state = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, "utf8")) : null;
        if (state?.pid > 1 && state.pid !== pid) resumed = state.pid;
        else await delay(10);
      }
      assert.ok(resumed > 1, "respawned durable holder pid");
    }
    const unknown = items.findIndex(item => item.fault === "unknown");
    if (unknown >= 0) {
      writeFileSync(draftFile, "typing");
      fake.update(state => Object.assign(state.terminals[0], { draftFile, dropSendReceipt: true }));
    }
    fake.update(state => { state.terminals[0].status = "idle"; });
    if (unknown >= 0) {
      const stateFile = join(root, ".herdr-bots", "runtime", "deliveries", ids[unknown], "state.json");
      let sending = false;
      for (let attempt = 0; attempt < 400 && !sending; attempt++) {
        const state = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, "utf8")) : null;
        const logged = fake.logs().some(entry => entry.cmd === "send" && Array.isArray(entry.args)
          && entry.args.includes(`m-${unknown}`));
        sending = state?.sending === true && logged;
        if (!sending) await delay(10);
      }
      assert.ok(sending, "unknown delivery reached the send boundary");
      await delay(80);
      fake.update(state => Object.assign(state.terminals[0], { dropSendReceipt: false }));
      rmSync(draftFile, { force: true });
    }
    const expected = items.map(item => item.fault === "fatal" ? "fatal"
      : item.fault === "retryable" ? "retryable"
      : item.fault === "unknown" ? "unknown" : "delivered");
    for (let attempt = 0; attempt < 600; attempt++) {
      if (ids.every((id, i) => readTerminalDelivery(sharedHome, id, root).status === expected[i])) break;
      if (attempt === 599) {
        assert.deepEqual(ids.map(id => readTerminalDelivery(sharedHome, id, root).status), expected);
      }
      await delay(25);
    }
    for (let attempt = 0; attempt < 200; attempt++) {
      if (pendingTerminalDeliveries([sharedHome], root).targets.size === 0 && !existsSync(queueFile)) break;
      await delay(10);
    }
    assert.equal(pendingTerminalDeliveries([sharedHome], root).targets.size, 0);
    assert.equal(existsSync(queueFile), false);
    const sends = fake.logs().filter(entry => entry.cmd === "send-delivered").map(entry => entry.text as string);
    const sent = sends.flatMap(text => [...text.matchAll(/m-(\d+)/g)].map(match => Number(match[1])));
    const expectedSent = items.flatMap((item, i) => item.fault === "fatal" || item.fault === "retryable" ? [] : [i]);
    assert.deepEqual(sent, expectedSent);
    assert.equal(existsSync(join(sharedHome, ".herdr-bots", "runtime", "deliveries")), false);
    return { sawBatch: sends.some(text => text.startsWith("[BATCH] ")) };
  } finally {
    await delay(20);
  }
}

test("property: mixed deliveries keep one per-root FIFO across batches and injected faults", async t => {
  const seed = 20260205;
  const faults = ["none", "fatal", "retryable", "unknown", "kill"] as const;
  const coverage = new Set<string>();
  let sawBatch = false;
  const scenario = fc.array(
    fc.constantFrom<QueueItem["channel"]>("plain", "outbox"), { minLength: 1, maxLength: 2 },
  ).map(tail => ["outbox", "outbox", ...tail] as QueueItem["channel"][]);
  await fc.assert(fc.property(scenario, async channels => {
    for (const fault of faults) {
      const index = fault === "none" ? -1 : fault === "unknown" ? 0 : channels.length - 1;
      const items = channels.map((channel, i): QueueItem => ({
        channel: fault === "kill" && i === index ? "outbox" : channel,
        fault: i === index ? fault : "none",
      }));
      const result = await runQueueScenario(items);
      coverage.add(fault);
      if (result.sawBatch) sawBatch = true;
    }
    return true;
  }), { seed, numRuns: 2 });
  t.diagnostic(`seed=${seed} runs=2x5 faults=${[...coverage].sort().join(",")} batch=${sawBatch}`);
  assert.deepEqual([...coverage].sort(), [...faults].sort());
  assert.ok(sawBatch, "fixed seed must cover a batch send");
});
