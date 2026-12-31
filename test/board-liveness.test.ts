import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { addUserFollowup, createTaskRecord } from "@herdr-bots/collab/tasks";
import { listDeliveries } from "@herdr-bots/collab/queue";
import { writeTask } from "@herdr-bots/collab/storage";
import { saveBoardAnswers, createBoardItem } from "@herdr-bots/collab/asks";
import { createBoardServer, type BoardServerController } from "@herdr-bots/board/server";
import { setupHome } from "@herdr-bots/board/runner";
import { installFakeHc } from "./support/fake-hc.mjs";
import { onBoardCleanup, temporaryRoot } from "./support/board-server.ts";

type FakeTerminal = Record<string, unknown> & { labels?: Record<string, string> };

function cleanEnv(base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base };
  const isolatedBoardPort = base.BOTS_BOARD_PORT;
  for (const key of Object.keys(env)) {
    if (/^BOTS_/i.test(key) || key === "HERDR_BOTS_HOME" || /^HC_/i.test(key)) delete env[key];
  }
  if (isolatedBoardPort) env.BOTS_BOARD_PORT = isolatedBoardPort;
  return env;
}

async function waitUntil<T>(fn: () => T | Promise<T>, predicate: (value: T) => boolean, label: string, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  let last: T | undefined;
  while (Date.now() < deadline) {
    last = await fn();
    if (predicate(last)) return last;
    await new Promise(resolvePromise => setTimeout(resolvePromise, 25));
  }
  throw new Error(`timed out waiting for ${label}; last=${JSON.stringify(last)}`);
}

function fixture(t: TestContext) {
  const root = temporaryRoot(t, "hb-board-liveness-");
  const home = join(root, "home");
  setupHome({ homeDir: home });
  const fake = installFakeHc(root);
  const env = fake.env({ ...cleanEnv(), FAKE_HC_CONNECT_EVENTS: "1" });
  function terminal(address: string, overrides: FakeTerminal = {}): FakeTerminal {
    return {
      address,
      name: address.replace(/^.*\//, ""),
      cwd: home,
      state: "live",
      status: { app: "fixture", state: "idle" },
      cols: 80,
      rows: 24,
      labels: {},
      ...overrides,
    };
  }
  function seed(terminals: FakeTerminal[]) {
    fake.writeState({ seq: 9000, terminals });
    fake.clearLogs();
  }
  function labels(address: string): Record<string, string> {
    return fake.readState().terminals.find((entry: FakeTerminal) => entry.address === address)?.labels ?? {};
  }
  function delivered(): Array<{ target: string; text: string }> {
    return fake.logs().filter((entry: FakeTerminal) => entry.cmd === "send-delivered");
  }
  function sendAttempts(target: string): number {
    return fake.logs().filter((entry: FakeTerminal) => entry.cmd === "send"
      && Array.isArray(entry.args) && entry.args.includes(target)).length;
  }
  return { root, home, fake, env, terminal, seed, labels, delivered, sendAttempts };
}

async function startBoard(
  t: TestContext,
  options: Parameters<typeof createBoardServer>[0],
): Promise<{ controller: BoardServerController; info: { url: string; token: string } }> {
  const controller = createBoardServer({
    host: "127.0.0.1",
    port: 0,
    hcEnabled: true,
    pollIntervalMs: 5000,
    deliveryIntervalMs: 5000,
    ...options,
  });
  const info = await controller.start();
  onBoardCleanup(t, () => controller.stop());
  return { controller, info };
}

test("board liveness teardown stops board before removing its temporary root", async t => {
  const hooks: Array<() => void | Promise<void>> = [];
  t.mock.method(t, "after", (hook: () => void | Promise<void>) => hooks.push(hook));
  const events: string[] = [];
  const fx = fixture(t);
  const { controller } = await startBoard(t, { home: fx.home, env: fx.env, hcEnabled: false });
  controller.addStopHook(() => {
    assert.equal(existsSync(fx.root), true);
    events.push("stopped");
  });
  try {
    for (const hook of hooks) await hook();
    assert.deepEqual(events, ["stopped"]);
    assert.equal(existsSync(fx.root), false);
  } finally {
    t.mock.restoreAll();
  }
});

interface LivenessInfo extends Record<string, unknown> {
  diagnostics: Array<{ kind: string; address: string; target: string; inboxSeq: number; error: string }>;
  ownerTasks: Array<{ state: string; eventId: string; taskId: string; epoch: number; reason: string }>;
}

async function livenessInfo(info: { url: string; token: string }): Promise<LivenessInfo> {
  const response = await fetch(`${info.url}/api/liveness`, {
    headers: { Authorization: `Bearer ${info.token}` },
  });
  assert.equal(response.status, 200);
  return await response.json() as LivenessInfo;
}

test("resident owner receives one reminder per silent event across board restarts, even with a live child", async t => {
  const fx = fixture(t);
  fx.seed([
    fx.terminal("t-owner", { labels: { kind: "agent" } }),
    fx.terminal("t-worker", { labels: { kind: "agent", owner: "t-owner" } }),
  ]);
  const expected = new Map<string, string>();
  for (const id of ["task-a", "task-b"]) {
    const task = createTaskRecord({
      id, home: fx.home, title: id, workspace: fx.home, cwd: fx.home, source: "board",
      owner: { name: "supervisor", workspace: fx.home, terminalId: "t-owner", session: "resident" },
    });
    expected.set(task.timeline[1].id, id);
    if (id === "task-a") {
      const followup = addUserFollowup(task, "More context", { delivery: "delivered" });
      writeTask(fx.home, followup.task);
      expected.set(followup.eventId, id);
    }
  }
  const options = { home: fx.home, env: fx.env, livenessIdleDebounceMs: 60, livenessCheckIntervalMs: 15 };
  const first = await startBoard(t, options);
  await waitUntil(() => fx.delivered().length, count => count === expected.size, "all silent events");
  for (const [eventId, id] of expected) {
    const notice = fx.delivered().find(entry => entry.text.includes(`event_id=${eventId}`));
    assert.equal(notice?.target, "t-owner");
    assert.match(notice!.text, /^\[HARNESS_NUDGE\].*(接手|追信息)/);
    assert.ok(notice!.text.includes(`board task reply --task-id ${id} --ack ${eventId} --message`));
  }
  await waitUntil(() => livenessInfo(first.info), data =>
    data.ownerTasks?.filter((entry: FakeTerminal) => entry.state === "nudged").length === expected.size, "confirmed owner nudges");
  await first.controller.stop();
  const second = await startBoard(t, options);
  const snapshot = await waitUntil(() => livenessInfo(second.info), data =>
    data.ownerTasks?.filter((entry: FakeTerminal) => entry.state === "nudged").length === expected.size, "persisted owner nudges");
  assert.deepEqual(new Map(snapshot.ownerTasks.map(entry => [entry.eventId, entry.taskId])), expected);
  for (const entry of snapshot.ownerTasks) {
    assert.equal(entry.epoch, 1);
    assert.match(entry.reason, /接手|追信息/);
  }
  await new Promise(resolvePromise => setTimeout(resolvePromise, 200));
  assert.equal(fx.sendAttempts("t-owner"), expected.size);
});

test("liveness options default on, support disabling and stop cleanup", async t => {
  const fx = fixture(t);
  fx.seed([
    fx.terminal("t-owner", { labels: { kind: "agent", role: "leader", scope: "s-owner" } }),
    fx.terminal("t-worker", { labels: { kind: "agent", owner: "t-owner", scope: "s-worker", "bots.inbox_seq": "1" } }),
  ]);

  const defaults = await startBoard(t, { home: fx.home, env: fx.env, hcEnabled: false });
  const defaultInfo = await livenessInfo(defaults.info);
  assert.equal(defaultInfo.enabled, true);
  assert.equal(defaultInfo.idleDebounceMs, 5000);
  assert.equal(defaultInfo.ownerIdleDebounceMs, 9000);
  assert.equal(defaultInfo.checkIntervalMs, 1000);
  await defaults.controller.stop();

  const disabled = await startBoard(t, {
    home: fx.home, env: fx.env, livenessEnabled: false, livenessIdleDebounceMs: 40, livenessCheckIntervalMs: 15,
  });
  const disabledInfo = await livenessInfo(disabled.info);
  assert.equal(disabledInfo.enabled, false);
  await new Promise(resolvePromise => setTimeout(resolvePromise, 180));
  assert.equal(fx.delivered().length, 0);
  assert.equal(fx.labels("t-worker")["bots.nudged_seq"], undefined);
  await disabled.controller.stop();

  const enabled = await startBoard(t, {
    home: fx.home, env: fx.env, livenessIdleDebounceMs: 60, livenessCheckIntervalMs: 15,
  });
  await waitUntil(() => fx.labels("t-worker")["bots.nudged_seq"], value => value === "1", "nudge label");
  await enabled.controller.stop();
  const sendsBeforeStop = fx.delivered().length;
  fx.fake.update(state => {
    const worker = state.terminals.find((entry: FakeTerminal) => entry.address === "t-worker");
    worker.labels["bots.inbox_seq"] = "2";
  });
  await new Promise(resolvePromise => setTimeout(resolvePromise, 220));
  assert.equal(fx.delivered().length, sendsBeforeStop, "stopped board must not keep delivering");
  assert.equal(fx.labels("t-worker")["bots.nudged_seq"], "1");
});

test("dynamic leaf eligibility covers leaf, self-run and finished-summary nodes while excluding non-targets", async t => {
  const fx = fixture(t);
  fx.seed([
    fx.terminal("t-owner", { labels: { kind: "agent", role: "leader", scope: "s-owner" } }),
    fx.terminal("t-leaf", { labels: { kind: "agent", owner: "t-owner", scope: "s-leaf", "bots.inbox_seq": "1" } }),
    fx.terminal("t-self", { labels: { kind: "agent", reply_to: "t-owner", scope: "s-self", "bots.inbox_seq": "1" } }),
    fx.terminal("t-mid", { labels: { kind: "agent", owner: "t-owner", scope: "s-mid", "bots.inbox_seq": "1" } }),
    fx.terminal("t-child-done", {
      labels: { kind: "agent", owner: "t-mid", "bots.inbox_seq": "1", "bots.progress_seq": "1", "bots.state": "replied" },
    }),
    fx.terminal("t-root", { labels: { kind: "agent", scope: "s-root", "bots.inbox_seq": "1" } }),
    fx.terminal("t-remote-owner", { labels: { kind: "agent", owner: "machine/t9", scope: "s-r", "bots.inbox_seq": "1" } }),
    fx.terminal("t-board", { labels: { kind: "board", owner: "t-owner", "bots.inbox_seq": "1" } }),
    fx.terminal("t-watch", { labels: { kind: "watcher", owner: "t-owner", "bots.inbox_seq": "1" } }),
    fx.terminal("t-job-self", { labels: { kind: "job", owner: "t-owner", "bots.inbox_seq": "1" } }),
    fx.terminal("t-noinput", { labels: { kind: "agent", owner: "t-owner", scope: "s-no", "bots.inbox_seq": "1", "bots.progress_seq": "1" } }),
    fx.terminal("t-working", { status: { app: "fixture", state: "working" }, labels: { kind: "agent", owner: "t-owner", scope: "s-work", "bots.inbox_seq": "1" } }),
    fx.terminal("t-blocked", { status: { app: "fixture", state: "blocked" }, labels: { kind: "agent", owner: "t-owner", scope: "s-block", "bots.inbox_seq": "1" } }),
    fx.terminal("t-unknown", { status: null, labels: { kind: "agent", owner: "t-owner", scope: "s-unk", "bots.inbox_seq": "1" } }),
    fx.terminal("machine/t-remote", { labels: { kind: "agent", owner: "t-owner", scope: "s-rem", "bots.inbox_seq": "1" } }),
  ]);

  await startBoard(t, { home: fx.home, env: fx.env, livenessIdleDebounceMs: 80, livenessCheckIntervalMs: 15 });
  await waitUntil(() => ["t-leaf", "t-self", "t-mid"].every(address => fx.labels(address)["bots.nudged_seq"] === "1"),
    value => value, "three nudges");

  const nudge = (scope: string) =>
    `[HARNESS_NUDGE] scope=${scope} | 你已结束当前轮次但尚未向 owner 回报或交棒，请调用 bots reply（或 bots send）回报结果或阻塞原因。`;
  const delivered = fx.delivered();
  assert.equal(delivered.filter(entry => entry.target === "t-leaf").length, 1);
  assert.equal(delivered.find(entry => entry.target === "t-leaf")?.text, nudge("s-leaf"));
  assert.equal(delivered.find(entry => entry.target === "t-self")?.text, nudge("s-self"));
  assert.equal(delivered.find(entry => entry.target === "t-mid")?.text, nudge("s-mid"));

  const excluded = ["t-owner", "t-root", "t-remote-owner", "t-board", "t-watch", "t-job-self",
    "t-noinput", "t-working", "t-blocked", "t-unknown", "machine/t-remote", "t-child-done"];
  for (const address of excluded) {
    assert.equal(fx.labels(address)["bots.nudged_seq"], undefined, `${address} must not be nudged`);
    assert.equal(fx.labels(address)["bots.stalled_seq"], undefined, `${address} must not be stalled`);
    assert.equal(delivered.some(entry => entry.target === address), false, `${address} must not receive any notice`);
  }

  await waitUntil(() => ["t-leaf", "t-self", "t-mid"].every(address => fx.labels(address)["bots.stalled_seq"] === "1"),
    value => value, "three stalled reports");
  const stalledFor = (target: string) => fx.delivered().find(entry =>
    entry.target === "t-owner" && entry.text.includes(` target=${target} `));
  assert.equal(stalledFor("t-leaf")?.text,
    `[STALLED] scope=s-leaf target=t-leaf | 子代理在提醒后仍未回报，当前处于 idle，请检查 hc read t-leaf 或用 bots send 介入。`);
  assert.equal(stalledFor("t-self")?.text,
    `[STALLED] scope=s-self target=t-self | 子代理在提醒后仍未回报，当前处于 idle，请检查 hc read t-self 或用 bots send 介入。`);
  assert.equal(stalledFor("t-mid")?.text,
    `[STALLED] scope=s-mid target=t-mid | 子代理在提醒后仍未回报，当前处于 idle，请检查 hc read t-mid 或用 bots send 介入。`);
  const totalSends = fx.delivered().length;
  assert.equal(totalSends, 6);
  await new Promise(resolvePromise => setTimeout(resolvePromise, 240));
  assert.equal(fx.delivered().length, totalSends, "same input round must not be notified twice");
});

test("active wait sets suppress notices until each dependency clears and non-idle states do not accumulate", async t => {
  const fx = fixture(t);
  fx.seed([
    fx.terminal("t-owner", { labels: { kind: "agent", role: "leader", scope: "s-owner" } }),
    fx.terminal("t-wait-child", { labels: { kind: "agent", owner: "t-owner", scope: "s-wait-child", "bots.inbox_seq": "1" } }),
    fx.terminal("t-live-child", { status: { app: "fixture", state: "working" }, labels: { kind: "agent", owner: "t-wait-child", "bots.inbox_seq": "1" } }),
    fx.terminal("t-wait-job", { labels: { kind: "agent", owner: "t-owner", scope: "s-wait-job", "bots.inbox_seq": "1" } }),
    fx.terminal("t-live-job", { labels: { kind: "job", owner: "t-wait-job", "bots.inbox_seq": "1" } }),
    fx.terminal("t-wait-ask", { labels: { kind: "agent", owner: "t-owner", scope: "s-wait-ask", "bots.inbox_seq": "1" } }),
    fx.terminal("t-status", { status: { app: "fixture", state: "working" }, labels: { kind: "agent", owner: "t-owner", scope: "s-status", "bots.inbox_seq": "1" } }),
  ]);
  const ask = createBoardItem({ home: fx.home, title: "waiting ask", replyTo: "t-wait-ask", env: fx.env });
  await startBoard(t, { home: fx.home, env: fx.env, livenessIdleDebounceMs: 100, livenessCheckIntervalMs: 20 });

  await new Promise(resolvePromise => setTimeout(resolvePromise, 340));
  for (const address of ["t-wait-child", "t-wait-job", "t-wait-ask", "t-status"]) {
    assert.equal(fx.labels(address)["bots.nudged_seq"], undefined, `${address} must wait`);
    assert.equal(fx.delivered().some(entry => entry.target === address), false);
  }

  fx.fake.update(state => {
    const child = state.terminals.find((entry: FakeTerminal) => entry.address === "t-live-child");
    child.state = "finished";
    child.exit_code = 0;
  });
  await waitUntil(() => fx.labels("t-wait-child")["bots.nudged_seq"], value => value === "1", "child wait cleared");
  assert.equal(fx.labels("t-wait-job")["bots.nudged_seq"], undefined);
  assert.equal(fx.labels("t-wait-ask")["bots.nudged_seq"], undefined);

  fx.fake.update(state => {
    const job = state.terminals.find((entry: FakeTerminal) => entry.address === "t-live-job");
    job.state = "finished";
    job.exit_code = 0;
  });
  await waitUntil(() => fx.labels("t-wait-job")["bots.nudged_seq"], value => value === "1", "job wait cleared");
  assert.equal(fx.labels("t-wait-ask")["bots.nudged_seq"], undefined);

  saveBoardAnswers(fx.home, ask.id, {}, { noSend: true });
  await waitUntil(() => fx.labels("t-wait-ask")["bots.nudged_seq"], value => value === "1", "open ask cleared");

  fx.fake.update(state => {
    const node = state.terminals.find((entry: FakeTerminal) => entry.address === "t-status");
    node.status = { app: "fixture", state: "blocked" };
  });
  await new Promise(resolvePromise => setTimeout(resolvePromise, 260));
  assert.equal(fx.labels("t-status")["bots.nudged_seq"], undefined, "working and blocked must not accumulate idle time");
  fx.fake.update(state => {
    const node = state.terminals.find((entry: FakeTerminal) => entry.address === "t-status");
    node.status = { app: "fixture", state: "done" };
  });
  await waitUntil(() => fx.labels("t-status")["bots.nudged_seq"], value => value === "1", "done status nudge");
});

test("crash reports arrive immediately with exit details and restart resumes from persisted labels", async t => {
  const fx = fixture(t);
  fx.seed([
    fx.terminal("t-owner", { labels: { kind: "agent", role: "leader", scope: "s-owner" } }),
    fx.terminal("t-crash", {
      state: "finished", status: null, exit_code: 7, reason: "exited",
      labels: { kind: "agent", owner: "t-owner", scope: "s-crash", "bots.inbox_seq": "1" },
    }),
    fx.terminal("t-error", {
      status: { app: "fixture", state: "error" },
      labels: { kind: "agent", reply_to: "t-owner", scope: "s-err", "bots.inbox_seq": "1" },
    }),
  ]);
  await startBoard(t, { home: fx.home, env: fx.env, livenessIdleDebounceMs: 3000, livenessCheckIntervalMs: 20 });
  await waitUntil(() => fx.labels("t-crash")["bots.stalled_seq"] === "1" && fx.labels("t-error")["bots.stalled_seq"] === "1",
    value => value, "immediate crash reports", 1200);
  const crashTexts = fx.delivered().filter(entry => entry.target === "t-owner").map(entry => entry.text);
  assert.deepEqual(crashTexts.sort(), [
    "[CRASHED] scope=s-err target=t-error exit=error | 子代理在回报前已退出/异常，请检查并处理。",
    "[CRASHED] scope=s-crash target=t-crash exit=7 | 子代理在回报前已退出/异常，请检查并处理。",
  ].sort());
  assert.equal(fx.labels("t-crash")["bots.nudged_seq"], undefined);
  assert.equal(fx.labels("t-error")["bots.nudged_seq"], undefined);
  assert.equal(fx.delivered().some(entry => entry.text.includes("[HARNESS_NUDGE]")), false);
  await new Promise(resolvePromise => setTimeout(resolvePromise, 160));
  assert.equal(fx.delivered().length, 2, "crash reports must not repeat");

  const fx2 = fixture(t);
  fx2.seed([
    fx2.terminal("t-owner", { labels: { kind: "agent", role: "leader", scope: "s-owner" } }),
    fx2.terminal("t-done", { labels: { kind: "agent", owner: "t-owner", scope: "s-done", "bots.inbox_seq": "1", "bots.nudged_seq": "1", "bots.stalled_seq": "1" } }),
    fx2.terminal("t-half", { labels: { kind: "agent", owner: "t-owner", scope: "s-half", "bots.inbox_seq": "1", "bots.nudged_seq": "1" } }),
    fx2.terminal("t-fresh", { labels: { kind: "agent", owner: "t-owner", scope: "s-fresh", "bots.inbox_seq": "1" } }),
  ]);
  await startBoard(t, { home: fx2.home, env: fx2.env, livenessIdleDebounceMs: 80, livenessCheckIntervalMs: 15 });
  await waitUntil(() => fx2.labels("t-half")["bots.stalled_seq"] === "1"
    && fx2.labels("t-fresh")["bots.nudged_seq"] === "1"
    && fx2.labels("t-fresh")["bots.stalled_seq"] === "1", value => value, "restart notices");
  const noticeTargets = fx2.delivered().map(entry => `${entry.target}:${entry.text.split(" ")[0]}`).sort();
  assert.deepEqual(noticeTargets, [
    "t-fresh:[HARNESS_NUDGE]",
    "t-owner:[STALLED]",
    "t-owner:[STALLED]",
  ].sort());
  assert.equal(fx2.delivered().some(entry => entry.text.includes("target=t-done")), false);
  await new Promise(resolvePromise => setTimeout(resolvePromise, 220));
  assert.equal(fx2.delivered().length, 3);
});

test("failed liveness delivery is diagnosable and not retried every tick", async t => {
  const fx = fixture(t);
  fx.seed([
    fx.terminal("t-owner", { labels: { kind: "agent", role: "leader", scope: "s-owner" } }),
    fx.terminal("t-orphan", { labels: { kind: "agent", owner: "t-missing", scope: "s-orphan", "bots.inbox_seq": "1" } }),
  ]);
  const { info } = await startBoard(t, { home: fx.home, env: fx.env, livenessIdleDebounceMs: 70, livenessCheckIntervalMs: 15 });
  await waitUntil(() => fx.labels("t-orphan")["bots.nudged_seq"], value => value === "1", "orphan nudge");
  await waitUntil(async () => {
    const data = await livenessInfo(info);
    return { entries: data.diagnostics ?? [] };
  }, value => value.entries.some((entry: FakeTerminal) => entry.kind === "stalled" && entry.address === "t-orphan"),
  "stalled delivery diagnostic");
  const data = await livenessInfo(info);
  const diagnostic = data.diagnostics.find((entry: FakeTerminal) => entry.kind === "stalled" && entry.address === "t-orphan");
  assert.equal(diagnostic.target, "t-missing");
  assert.equal(diagnostic.inboxSeq, 1);
  assert.match(diagnostic.error, /not_found|not found/i);
  assert.equal(fx.labels("t-orphan")["bots.stalled_seq"], undefined);
  assert.equal(fx.sendAttempts("t-missing"), 1);
  await new Promise(resolvePromise => setTimeout(resolvePromise, 420));
  assert.equal(fx.sendAttempts("t-missing"), 1, "failed delivery must not spam retries");
  const repeats = (await livenessInfo(info)).diagnostics.filter((entry: FakeTerminal) =>
    entry.kind === "stalled" && entry.address === "t-orphan");
  assert.equal(repeats.length, 1);
});

test("new input starts a fresh round and advancing progress stops notifications", async t => {
  const fx = fixture(t);
  fx.seed([
    fx.terminal("t-owner", { labels: { kind: "agent", role: "leader", scope: "s-owner" } }),
    fx.terminal("t-worker", { labels: { kind: "agent", owner: "t-owner", scope: "s-worker", "bots.inbox_seq": "1" } }),
  ]);
  await startBoard(t, { home: fx.home, env: fx.env, livenessIdleDebounceMs: 70, livenessCheckIntervalMs: 15 });
  await waitUntil(() => fx.labels("t-worker")["bots.stalled_seq"] === "1", value => value, "first round stalled");
  fx.fake.update(state => {
    const worker = state.terminals.find((entry: FakeTerminal) => entry.address === "t-worker");
    worker.labels["bots.inbox_seq"] = "2";
  });
  await waitUntil(() => fx.labels("t-worker")["bots.nudged_seq"] === "2", value => value, "second round nudge");
  await waitUntil(() => fx.labels("t-worker")["bots.stalled_seq"] === "2", value => value, "second round stalled");
  assert.equal(fx.delivered().filter(entry => entry.target === "t-worker").length, 2);
  assert.equal(listDeliveries(fx.home, "delivered").filter(row => row.target === "t-worker").length, 2);
  fx.fake.update(state => {
    const worker = state.terminals.find((entry: FakeTerminal) => entry.address === "t-worker");
    worker.labels["bots.progress_seq"] = "2";
    worker.labels["bots.state"] = "replied";
  });
  const sendsAfterReply = fx.delivered().length;
  await new Promise(resolvePromise => setTimeout(resolvePromise, 240));
  assert.equal(fx.delivered().length, sendsAfterReply);
});


test("colons in terminal addresses do not break liveness dedup cleanup", async t => {
  const fx = fixture(t);
  fx.seed([
    fx.terminal("t:owner", { labels: { kind: "agent", role: "leader", scope: "s-owner" } }),
    fx.terminal("t:orphan", { labels: { kind: "agent", owner: "t:missing", scope: "s-colon", "bots.inbox_seq": "1" } }),
  ]);
  const { info } = await startBoard(t, { home: fx.home, env: fx.env, livenessIdleDebounceMs: 60, livenessCheckIntervalMs: 15 });
  await waitUntil(() => fx.labels("t:orphan")["bots.nudged_seq"], value => value === "1", "colon address nudge");
  await waitUntil(async () => {
    const data = await livenessInfo(info);
    return { entries: data.diagnostics ?? [] };
  }, value => value.entries.some((entry: FakeTerminal) =>
    entry.kind === "stalled" && entry.address === "t:orphan" && entry.target === "t:missing"),
  "colon address stalled diagnostic");
  assert.equal(fx.sendAttempts("t:missing"), 1);
  await new Promise(resolvePromise => setTimeout(resolvePromise, 260));
  assert.equal(fx.sendAttempts("t:missing"), 1, "failed notice for colon address must not retry every tick");
});

test("live local reply_to pipeline keeps its waiter in the waiting set until the pipeline ends", async t => {
  const fx = fixture(t);
  fx.seed([
    fx.terminal("t-owner", { labels: { kind: "agent", role: "leader", scope: "s-owner" } }),
    fx.terminal("t-wait-live", { labels: { kind: "agent", owner: "t-owner", scope: "s-wait-live", "bots.inbox_seq": "1" } }),
    fx.terminal("t-pipe-live", {
      status: { app: "fixture", state: "working" },
      labels: { kind: "agent", owner: "t-owner", reply_to: "t-wait-live", scope: "s-pipe-live" },
    }),
    fx.terminal("t-wait-done", { labels: { kind: "agent", owner: "t-owner", scope: "s-wait-done", "bots.inbox_seq": "1" } }),
    fx.terminal("t-pipe-done", {
      state: "finished", status: null, exit_code: 0,
      labels: { kind: "agent", owner: "t-owner", reply_to: "t-wait-done", scope: "s-pipe-done" },
    }),
    fx.terminal("t-wait-remote", { labels: { kind: "agent", owner: "t-owner", scope: "s-wait-remote", "bots.inbox_seq": "1" } }),
    fx.terminal("machine/t-pipe-remote", {
      labels: { kind: "agent", owner: "t-owner", reply_to: "t-wait-remote", scope: "s-pipe-remote" },
    }),
    fx.terminal("t-wait-unrelated", { labels: { kind: "agent", owner: "t-owner", scope: "s-wait-unrelated", "bots.inbox_seq": "1" } }),
    fx.terminal("t-pipe-unrelated", {
      labels: { kind: "agent", owner: "t-owner", reply_to: "t-owner", scope: "s-pipe-unrelated" },
    }),
  ]);
  await startBoard(t, { home: fx.home, env: fx.env, livenessIdleDebounceMs: 100, livenessCheckIntervalMs: 20 });
  const controls = ["t-wait-done", "t-wait-remote", "t-wait-unrelated"];
  await waitUntil(() => controls.every(address => fx.labels(address)["bots.nudged_seq"] === "1"),
    value => value, "control waiters nudged");
  await waitUntil(() => controls.every(address => fx.labels(address)["bots.stalled_seq"] === "1"),
    value => value, "control waiters stalled");
  assert.equal(fx.labels("t-wait-live")["bots.nudged_seq"], undefined, "live local reply_to pipeline must suppress waiter nudge");
  assert.equal(fx.labels("t-wait-live")["bots.stalled_seq"], undefined, "live local reply_to pipeline must suppress waiter stall");
  assert.equal(fx.delivered().some(entry => entry.target === "t-wait-live"), false);
  assert.equal(fx.delivered().some(entry => entry.text.includes("target=t-wait-live")), false);

  fx.fake.update(state => {
    const pipeline = state.terminals.find((entry: FakeTerminal) => entry.address === "t-pipe-live");
    pipeline.state = "finished";
    pipeline.reason = "exited";
    pipeline.exit_code = 0;
  });
  await waitUntil(() => fx.labels("t-wait-live")["bots.nudged_seq"], value => value === "1", "waiter nudged after pipeline ends");
  await waitUntil(() => fx.labels("t-wait-live")["bots.stalled_seq"], value => value === "1", "waiter stalled after pipeline ends");
  assert.equal(fx.delivered().find(entry => entry.target === "t-wait-live")?.text,
    "[HARNESS_NUDGE] scope=s-wait-live | 你已结束当前轮次但尚未向 owner 回报或交棒，请调用 bots reply（或 bots send）回报结果或阻塞原因。");
});
