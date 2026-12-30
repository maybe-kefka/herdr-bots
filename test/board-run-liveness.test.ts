import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { waitForTerminalDelivery } from "@herdr-bots/hc/delivery";
import { PACKAGE_ROOT } from "@herdr-bots/bots/workspace";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { saveBoardAnswers, createBoardItem } from "@herdr-bots/board/store";
import { createBoardServer, type BoardServerController } from "@herdr-bots/board/server";
import { setupHome } from "@herdr-bots/board/runner";
import { installFakeHc } from "./support/fake-hc.mjs";

type FakeTerminal = Record<string, unknown> & { labels?: Record<string, string> };

const RUN_STALLED_TEXT = (runId: string) =>
  `[RUN_STALLED] run=${runId} | 该团队全部活跃节点均已静止且无进行中任务，可能存在互等停滞，请检查。`;

function cleanEnv(base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base };
  const isolatedBoardPort = base.BOTS_BOARD_PORT;
  for (const key of Object.keys(env)) {
    if (/^BOTS_/i.test(key) || key === "HERDR_BOTS_HOME" || /^HC_/i.test(key)) delete env[key];
  }
  if (isolatedBoardPort) env.BOTS_BOARD_PORT = isolatedBoardPort;
  return env;
}

async function waitUntil<T>(fn: () => T | Promise<T>, predicate: (value: T) => boolean, label: string, timeoutMs = 4000) {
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
  const root = mkdtempSync(join(tmpdir(), "hb-board-run-liveness-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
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
  function update(address: string, patch: Record<string, unknown>, labelPatch: Record<string, string> = {}) {
    fake.update(state => {
      const entry = state.terminals.find((item: FakeTerminal) => item.address === address);
      Object.assign(entry, patch);
      entry.labels = { ...(entry.labels ?? {}), ...labelPatch };
    });
  }
  function labels(address: string): Record<string, string> {
    return fake.readState().terminals.find((entry: FakeTerminal) => entry.address === address)?.labels ?? {};
  }
  function delivered(): Array<{ target: string; text: string }> {
    return fake.logs().filter((entry: FakeTerminal) => entry.cmd === "send-delivered");
  }
  function runStalledFor(runId: string) {
    return delivered().filter(entry => entry.text.startsWith(`[RUN_STALLED] run=${runId} `));
  }
  return { root, home, fake, env, terminal, seed, update, labels, delivered, runStalledFor };
}

async function startBoard(
  t: TestContext,
  options: Parameters<typeof createBoardServer>[0],
): Promise<BoardServerController> {
  const controller = createBoardServer({
    host: "127.0.0.1",
    port: 0,
    hcEnabled: true,
    pollIntervalMs: 5000,
    deliveryIntervalMs: 5000,
    ...options,
  });
  await controller.start();
  t.after(async () => { await controller.stop(); });
  return controller;
}

function runNode(
  fx: ReturnType<typeof fixture>,
  address: string,
  runId: string,
  labels: Record<string, string>,
  overrides: FakeTerminal = {},
) {
  return fx.terminal(address, {
    ...overrides,
    labels: { kind: "agent", run: runId, scope: `scope-${address}`, ...labels },
  });
}

test("a queued reply suppresses worker and run notices until an unknown receipt releases both", async t => {
  const fx = fixture(t);
  const draftFile = join(fx.root, "draft");
  writeFileSync(draftFile, "typing");
  fx.seed([
    fx.terminal("t-root", { draftFile, dropSendReceipt: true }),
    runNode(fx, "t-leader", "draft-run", {
      role: "leader", owner: "t-root", "bots.inbox_seq": "1", "bots.progress_seq": "1", "bots.state": "replied",
    }),
    runNode(fx, "t-worker", "draft-run", { role: "worker", owner: "t-root", "bots.inbox_seq": "1" }),
  ]);
  const cli = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "bots.mjs");
  const reply = spawnSync(process.execPath, [cli, "reply", "--result", "done", "--json"], {
    cwd: fx.home, encoding: "utf8", timeout: 5000,
    env: { ...fx.env, HC_TERMINAL_ID: "t-worker" },
  });
  assert.equal(reply.status, 0, reply.stderr);
  const receipt = JSON.parse(reply.stdout);
  assert.equal(receipt.status, "queued");
  const board = await startBoard(t, {
    home: fx.home, env: fx.env, livenessIdleDebounceMs: 80, livenessCheckIntervalMs: 15,
  });
  try {
    await new Promise(resolve => setTimeout(resolve, 450));
    assert.deepEqual(fx.delivered(), []);
    rmSync(draftFile);
    assert.equal(waitForTerminalDelivery(fx.home, receipt.id, 5000).status, "unknown");
    fx.update("t-root", { dropSendReceipt: false });
    await waitUntil(() => fx.delivered(), messages =>
      ["[HARNESS_NUDGE]", "[STALLED]", "[RUN_STALLED]"].every(prefix => messages.some(m => m.text.startsWith(prefix))),
    "worker and run notices");
    assert.equal(fx.labels("t-worker")["bots.progress_seq"], undefined);
    assert.equal(fx.labels("t-root")["bots.inbox_seq"], undefined);
    assert.equal(fx.delivered().filter(m => m.text.startsWith("[RESULT]")).length, 1);
  } finally {
    rmSync(draftFile, { force: true });
    await board.stop();
  }
});

test("run stall treats internal sends as unclosed, notifies the leader once per signature and survives restart", async t => {
  const fx = fixture(t);
  fx.seed([
    fx.terminal("t-root", { labels: { kind: "agent", role: "leader", scope: "s-root" } }),
    runNode(fx, "r1-leader", "run-one", {
      role: "leader", owner: "t-root", "bots.inbox_seq": "1", "bots.progress_seq": "1", "bots.state": "replied",
    }),
    runNode(fx, "r1-worker", "run-one", {
      role: "worker", owner: "r1-leader", "bots.inbox_seq": "2", "bots.progress_seq": "2", "bots.state": "sent",
    }),
  ]);
  const board = await startBoard(t, {
    home: fx.home, env: fx.env, livenessIdleDebounceMs: 90, livenessCheckIntervalMs: 15,
  });
  await waitUntil(() => fx.runStalledFor("run-one"), entries => entries.length === 1, "first run stalled notice");
  assert.equal(fx.runStalledFor("run-one")[0].target, "r1-leader");
  assert.equal(fx.runStalledFor("run-one")[0].text, RUN_STALLED_TEXT("run-one"));
  const firstSignature = await waitUntil(() => fx.labels("r1-leader")["bots.run_stalled_sig"],
    value => !!value, "persisted first run signature");
  assert.ok(firstSignature);

  await new Promise(resolvePromise => setTimeout(resolvePromise, 260));
  assert.equal(fx.runStalledFor("run-one").length, 1, "same signature must not repeat");

  await board.stop();
  const restarted = await startBoard(t, {
    home: fx.home, env: fx.env, livenessIdleDebounceMs: 90, livenessCheckIntervalMs: 15,
  });
  await new Promise(resolvePromise => setTimeout(resolvePromise, 320));
  assert.equal(fx.runStalledFor("run-one").length, 1, "restart must recover dedup from persisted labels");

  fx.update("r1-worker", {}, { "bots.inbox_seq": "3", "bots.progress_seq": "3", "bots.state": "sent" });
  await waitUntil(() => fx.runStalledFor("run-one"), entries => entries.length === 2, "new signature run stalled");
  await waitUntil(() => fx.labels("r1-leader")["bots.run_stalled_sig"],
    value => !!value && value !== firstSignature, "persisted new run signature");
  assert.notEqual(fx.labels("r1-leader")["bots.run_stalled_sig"], undefined);

  fx.update("r1-worker", {}, { "bots.progress_seq": "3", "bots.state": "replied" });
  await new Promise(resolvePromise => setTimeout(resolvePromise, 320));
  assert.equal(fx.runStalledFor("run-one").length, 2, "closed run must not notify again");
  await restarted.stop();
});

test("run stall routes to owner when the leader is unclosed and ignores busy or single-member runs", async t => {
  const fx = fixture(t);
  fx.seed([
    fx.terminal("t-root", { labels: { kind: "agent", role: "leader", scope: "s-root" } }),
    runNode(fx, "a-leader", "run-owner", {
      role: "leader", owner: "t-root", "bots.inbox_seq": "1", "bots.progress_seq": "1", "bots.state": "sent",
    }),
    runNode(fx, "a-worker", "run-owner", {
      role: "worker", owner: "a-leader", "bots.inbox_seq": "1", "bots.progress_seq": "1", "bots.state": "sent",
    }),
    runNode(fx, "b-leader", "run-busy", {
      role: "leader", owner: "t-root", "bots.inbox_seq": "1", "bots.progress_seq": "1", "bots.state": "replied",
    }),
    runNode(fx, "b-worker", "run-busy", {
      role: "worker", owner: "b-leader", "bots.inbox_seq": "1", "bots.progress_seq": "1", "bots.state": "sent",
    }, { status: { app: "fixture", state: "working" } }),
    runNode(fx, "c-leader", "run-alone", {
      role: "leader", owner: "t-root", "bots.inbox_seq": "1", "bots.progress_seq": "1", "bots.state": "replied",
    }),
  ]);
  await startBoard(t, { home: fx.home, env: fx.env, livenessIdleDebounceMs: 80, livenessCheckIntervalMs: 15 });

  await waitUntil(() => fx.runStalledFor("run-owner"), entries => entries.length === 1, "owner-targeted notice");
  assert.equal(fx.runStalledFor("run-owner")[0].target, "t-root");
  assert.equal(fx.runStalledFor("run-owner")[0].text, RUN_STALLED_TEXT("run-owner"));

  await new Promise(resolvePromise => setTimeout(resolvePromise, 280));
  assert.equal(fx.runStalledFor("run-busy").length, 0, `busy member must suppress run stall: ${JSON.stringify(fx.runStalledFor("run-busy"))}`);
  assert.equal(fx.runStalledFor("run-alone").length, 0, "single member run must be ignored");

  fx.update("b-worker", { status: { app: "fixture", state: "idle" } });
  await waitUntil(() => fx.runStalledFor("run-busy"), entries => entries.length === 1, "busy run stall after idle");
  assert.equal(fx.runStalledFor("run-busy")[0].target, "b-leader");
});

test("live jobs, open asks and external active children suppress run stall until they clear", async t => {
  const fx = fixture(t);
  fx.seed([
    fx.terminal("t-root", { labels: { kind: "agent", role: "leader", scope: "s-root" } }),
    runNode(fx, "j-leader", "run-job", {
      role: "leader", owner: "t-root", "bots.inbox_seq": "1", "bots.progress_seq": "1", "bots.state": "replied",
    }),
    runNode(fx, "j-worker", "run-job", {
      role: "worker", owner: "j-leader", "bots.inbox_seq": "1", "bots.progress_seq": "1", "bots.state": "sent",
    }),
    fx.terminal("j-job", { labels: { kind: "job", owner: "j-worker", run: "run-job" } }),
    runNode(fx, "q-leader", "run-ask", {
      role: "leader", owner: "t-root", "bots.inbox_seq": "1", "bots.progress_seq": "1", "bots.state": "replied",
    }),
    runNode(fx, "q-worker", "run-ask", {
      role: "worker", owner: "q-leader", "bots.inbox_seq": "1", "bots.progress_seq": "1", "bots.state": "sent",
    }),
    runNode(fx, "k-leader", "run-child", {
      role: "leader", owner: "t-root", "bots.inbox_seq": "1", "bots.progress_seq": "1", "bots.state": "replied",
    }),
    runNode(fx, "k-worker", "run-child", {
      role: "worker", owner: "k-leader", "bots.inbox_seq": "1", "bots.progress_seq": "1", "bots.state": "sent",
    }),
    fx.terminal("k-external-child", {
      labels: { kind: "agent", owner: "k-worker", run: "other-run", "bots.inbox_seq": "1" },
    }),
  ]);
  const ask = createBoardItem({ home: fx.home, title: "open ask", replyTo: "q-worker", env: fx.env });
  await startBoard(t, { home: fx.home, env: fx.env, livenessIdleDebounceMs: 80, livenessCheckIntervalMs: 15 });

  await new Promise(resolvePromise => setTimeout(resolvePromise, 320));
  assert.equal(fx.runStalledFor("run-job").length, 0);
  assert.equal(fx.runStalledFor("run-ask").length, 0);
  assert.equal(fx.runStalledFor("run-child").length, 0);

  fx.update("j-job", { state: "finished", exit_code: 0 });
  await waitUntil(() => fx.runStalledFor("run-job"), entries => entries.length === 1, "job wait cleared");
  assert.equal(fx.runStalledFor("run-ask").length, 0);
  assert.equal(fx.runStalledFor("run-child").length, 0);

  saveBoardAnswers(fx.home, ask.id, {}, { noSend: true });
  await waitUntil(() => fx.runStalledFor("run-ask"), entries => entries.length === 1, "ask wait cleared");
  assert.equal(fx.runStalledFor("run-child").length, 0);

  fx.update("k-external-child", { state: "finished", exit_code: 0 });
  await waitUntil(() => fx.runStalledFor("run-child"), entries => entries.length === 1, "child wait cleared");
});

test("crashed members keep leaf crash notices and no longer count as live run members", async t => {
  const fx = fixture(t);
  fx.seed([
    fx.terminal("t-root", { labels: { kind: "agent", role: "leader", scope: "s-root" } }),
    runNode(fx, "c-leader", "run-crash", {
      role: "leader", owner: "t-root", "bots.inbox_seq": "1", "bots.progress_seq": "1", "bots.state": "replied",
    }),
    runNode(fx, "c-worker", "run-crash", {
      role: "worker", owner: "c-leader", "bots.inbox_seq": "1", "bots.progress_seq": "0",
    }),
  ]);
  await startBoard(t, { home: fx.home, env: fx.env, livenessIdleDebounceMs: 1000, livenessCheckIntervalMs: 15 });
  await waitUntil(
    () => ({ nudged: fx.labels("c-worker")["bots.nudged_seq"], sig: fx.labels("c-leader")["bots.run_stalled_sig"] }),
    value => value.nudged === "1" && value.sig !== undefined,
    "leaf nudge and run notice",
    2500,
  );

  fx.update("c-worker", { state: "finished", exit_code: 5 });
  await waitUntil(() => fx.labels("c-worker")["bots.stalled_seq"], value => value === "1", "crash label");
  const crashed = fx.delivered().filter(entry => entry.text.includes(`[CRASHED] scope=scope-c-worker target=c-worker exit=5`));
  assert.equal(crashed.length, 1, JSON.stringify(fx.delivered()));
  assert.equal(crashed[0].target, "c-leader");
});

test("run stall delivery failures are diagnosable once without persisting a stall signature", async t => {
  const fx = fixture(t);
  fx.seed([
    runNode(fx, "f-leader", "run-fail", {
      role: "leader", owner: "t-missing", "bots.inbox_seq": "1", "bots.progress_seq": "1", "bots.state": "sent",
    }),
    runNode(fx, "f-worker", "run-fail", {
      role: "worker", owner: "f-leader", "bots.inbox_seq": "1", "bots.progress_seq": "1", "bots.state": "sent",
    }),
  ]);
  const controller = createBoardServer({
    home: fx.home, env: fx.env, host: "127.0.0.1", port: 0, hcEnabled: true,
    pollIntervalMs: 5000, deliveryIntervalMs: 5000,
    livenessIdleDebounceMs: 80, livenessCheckIntervalMs: 15,
  });
  const info = await controller.start();
  t.after(async () => { await controller.stop(); });
  await waitUntil(async () => {
    const response = await fetch(`${info.url}/api/liveness`, { headers: { Authorization: `Bearer ${info.token}` } });
    return await response.json() as { diagnostics: FakeTerminal[] };
  }, data => data.diagnostics.some((entry: FakeTerminal) =>
    entry.kind === "run_stalled" && entry.address === "f-leader" && entry.target === "t-missing"),
  "run stalled delivery diagnostic");
  assert.equal(fx.labels("f-leader")["bots.run_stalled_sig"], undefined);
  await new Promise(resolvePromise => setTimeout(resolvePromise, 260));
  const attempts = fx.fake.logs().filter((entry: FakeTerminal) =>
    entry.cmd === "send" && Array.isArray(entry.args) && entry.args.includes("t-missing")).length;
  assert.equal(attempts, 1, "failed run stall delivery must not spam retries");
});


test("open asks carrying the run id suppress run stall even when reply_to is external", async t => {
  const fx = fixture(t);
  fx.seed([
    fx.terminal("t-root", { labels: { kind: "agent", role: "leader", scope: "s-root" } }),
    runNode(fx, "x-leader", "run-ask-runid", {
      role: "leader", owner: "t-root", "bots.inbox_seq": "1", "bots.progress_seq": "1", "bots.state": "replied",
    }),
    runNode(fx, "x-worker", "run-ask-runid", {
      role: "worker", owner: "x-leader", "bots.inbox_seq": "1", "bots.progress_seq": "1", "bots.state": "sent",
    }),
  ]);
  const ask = createBoardItem({
    home: fx.home,
    title: "external open ask",
    replyTo: "t-external",
    env: { ...fx.env, BOTS_TEAM_RUN_ID: "run-ask-runid" },
  });
  assert.equal(ask.runId, "run-ask-runid");
  await startBoard(t, { home: fx.home, env: fx.env, livenessIdleDebounceMs: 80, livenessCheckIntervalMs: 15 });
  await new Promise(resolvePromise => setTimeout(resolvePromise, 320));
  assert.equal(fx.runStalledFor("run-ask-runid").length, 0, "run-id open ask must keep the run waiting");
  saveBoardAnswers(fx.home, ask.id, {}, { noSend: true });
  await waitUntil(() => fx.runStalledFor("run-ask-runid"), entries => entries.length === 1, "run-id ask wait cleared");
});
