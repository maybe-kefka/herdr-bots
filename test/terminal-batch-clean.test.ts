import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { createBoardServer } from "../dist/board/server/index.js";
import { HcRequestError } from "../dist/board/hc/index.js";
import { createBatchCleanAdapter } from "../dist/board/server/terminal-batch-adapter.js";
import { runBatchClean } from "../dist/board/server/terminal-batch.js";
import { setupHome } from "../dist/runner/index.js";
import { installFakeHc } from "./support/fake-hc.mjs";

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "hb-batch-clean-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, "home");
  setupHome({ homeDir: home });
  const fake = installFakeHc(root);
  return { root, home, fake };
}

function cleanEnv(base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base };
  const isolatedBoardPort = base.BOTS_BOARD_PORT;
  for (const key of Object.keys(env)) {
    if (/^BOTS_/i.test(key) || key === "HERDR_BOTS_HOME" || /^HC_/i.test(key) || key.startsWith("FAKE_HC_")) delete env[key];
  }
  if (isolatedBoardPort) env.BOTS_BOARD_PORT = isolatedBoardPort;
  return env;
}

async function startBoard(t: TestContext, options: {
  home: string;
  env: NodeJS.ProcessEnv;
  terminalBatchCleanTimeoutMs?: number;
}) {
  const controller = createBoardServer({
    host: "127.0.0.1",
    port: 0,
    hcEnabled: true,
    pollIntervalMs: 5000,
    deliveryIntervalMs: 5000,
    ...options,
  });
  const info = await controller.start();
  t.after(async () => { await controller.stop(); });
  return { controller, info };
}

function post(info: { url: string; token: string }, path: string, body: unknown, headers: Record<string, string> = {}) {
  return fetch(`${info.url}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${info.token}`,
      "Content-Type": "application/json",
      Origin: info.url,
      "Sec-Fetch-Site": "same-origin",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

async function batch(info: { url: string; token: string }, ids: unknown) {
  const response = await post(info, "/api/terminals/batch-clean", { ids });
  return { response, data: await response.json() as Record<string, unknown> };
}

type FakeTerminal = {
  address: string;
  name?: string;
  agent?: string;
  cwd?: string;
  state: string;
  exit_code?: number | null;
  parent?: string | null;
  labels?: Record<string, string>;
};

function seed(fake: ReturnType<typeof installFakeHc>, terminals: FakeTerminal[]) {
  fake.update(state => {
    state.terminals = terminals.map(terminal => ({
      cols: 80, rows: 24, labels: {}, ...terminal,
    }));
  });
}

function commandLogs(fake: ReturnType<typeof installFakeHc>, names: string[]) {
  return fake.logs().filter(entry => names.includes(entry.cmd) && entry.fake !== true);
}

test("CLI fallback batch clean removes finished and live terminals, guards board/missing and reports partial results", async t => {
  const { home, fake } = fixture(t);
  seed(fake, [
    { address: "t-fin", name: "finished-one", agent: "bash", state: "finished", exit_code: 0 },
    { address: "t-live", name: "live-one", agent: "pi", state: "live" },
    { address: "t-board", name: "board", agent: "node", state: "live", labels: { kind: "board", board_home: home } },
    { address: "t-keep", name: "keep-one", agent: "pi", state: "live" },
  ]);
  const env = fake.env({ ...cleanEnv(), FAKE_HC_CONNECT_FAIL: "1" });
  const { info } = await startBoard(t, { home, env });
  fake.clearLogs();

  const { response, data } = await batch(info, ["t-fin", "t-live", "t-board", "t-missing"]);
  assert.equal(response.status, 200);
  assert.equal(data.ok, false);
  assert.equal(data.total, 4);
  assert.equal(data.succeeded, 2);
  assert.equal(data.failed, 2);
  assert.equal(data.live, 2);
  assert.equal(data.finished, 1);
  const results = data.results as Array<Record<string, unknown>>;
  assert.deepEqual(results.map(entry => entry.id), ["t-fin", "t-live", "t-board", "t-missing"]);
  assert.equal(results[0].ok, true);
  assert.equal(results[0].operation, "rm");
  assert.equal(results[0].initialState, "finished");
  assert.equal(results[1].ok, true);
  assert.equal(results[1].operation, "kill+rm");
  assert.equal(results[1].initialState, "live");
  assert.equal(results[2].ok, false);
  assert.equal(results[2].stage, "guard");
  assert.match(String(results[2].error), /board/i);
  assert.equal(results[3].ok, false);
  assert.equal(results[3].stage, "resolve");
  assert.match(String(results[3].error), /not found/i);

  const state = fake.readState();
  assert.equal(state.terminals.some((entry: { address: string }) => entry.address === "t-fin"), false);
  assert.equal(state.terminals.some((entry: { address: string }) => entry.address === "t-live"), false);
  assert.equal(state.terminals.find((entry: { address: string }) => entry.address === "t-board").state, "live");
  assert.equal(state.terminals.find((entry: { address: string }) => entry.address === "t-keep").state, "live");

  const mutations = commandLogs(fake, ["kill", "rm"]);
  assert.deepEqual(mutations.map(entry => `${entry.cmd}:${entry.id}`).sort(), ["kill:t-live", "rm:t-fin", "rm:t-live"]);

  const listed = await fetch(`${info.url}/api/terminals?scope=all`, {
    headers: { Authorization: `Bearer ${info.token}` },
  }).then(response => response.json()) as { terminals: Array<{ address: string }> };
  assert.equal(listed.terminals.some(entry => entry.address === "t-fin" || entry.address === "t-live"), false);
  assert.equal(listed.terminals.some(entry => entry.address === "t-keep"), true);
});

test("CLI fallback batch clean retries rm while a killed terminal is still reported live", async t => {
  const { home, fake } = fixture(t);
  seed(fake, [{ address: "t-race", name: "race-one", agent: "pi", state: "live" }]);
  const env = fake.env({ ...cleanEnv(), FAKE_HC_CONNECT_FAIL: "1", FAKE_HC_RM_LIVE_ADDRESS: "t-race" });
  const { info } = await startBoard(t, { home, env, terminalBatchCleanTimeoutMs: 1500 });
  fake.clearLogs();

  const { response, data } = await batch(info, ["t-race"]);
  assert.equal(response.status, 200);
  assert.equal(data.ok, true);
  assert.equal(data.succeeded, 1);
  assert.equal((data.results as Array<Record<string, unknown>>)[0].operation, "kill+rm");
  const rms = commandLogs(fake, ["rm"]).filter(entry => entry.id === "t-race");
  assert.equal(rms.length, 2, "first rm reports live, second succeeds after waiting");
  assert.equal(fake.readState().terminals.some((entry: { address: string }) => entry.address === "t-race"), false);
});

test("CLI fallback batch clean treats kill finished race as already ended and continues to rm", async t => {
  const { home, fake } = fixture(t);
  seed(fake, [{ address: "t-ended", name: "ended-one", agent: "pi", state: "live" }]);
  const env = fake.env({ ...cleanEnv(), FAKE_HC_CONNECT_FAIL: "1", FAKE_HC_KILL_FINISHED: "1" });
  const { info } = await startBoard(t, { home, env });
  fake.clearLogs();

  const { response, data } = await batch(info, ["t-ended"]);
  assert.equal(response.status, 200);
  assert.equal(data.ok, true);
  const results = data.results as Array<Record<string, unknown>>;
  assert.equal(results[0].operation, "kill+rm");
  assert.ok(commandLogs(fake, ["kill"]).some(entry => entry.id === "t-ended"));
  assert.ok(commandLogs(fake, ["rm"]).some(entry => entry.id === "t-ended"));
  assert.equal(fake.readState().terminals.length, 0);
});

test("CLI fallback batch clean reports rm failures per item after a successful kill", async t => {
  const { home, fake } = fixture(t);
  seed(fake, [
    { address: "t-badrm", name: "bad-rm", agent: "pi", state: "live" },
    { address: "t-ok", name: "ok-fin", agent: "bash", state: "finished", exit_code: 0 },
  ]);
  const env = fake.env({ ...cleanEnv(), FAKE_HC_CONNECT_FAIL: "1", FAKE_HC_RM_FAIL_ADDRESS: "t-badrm" });
  const { info } = await startBoard(t, { home, env });
  fake.clearLogs();

  const { response, data } = await batch(info, ["t-badrm", "t-ok"]);
  assert.equal(response.status, 200);
  assert.equal(data.ok, false);
  assert.equal(data.succeeded, 1);
  assert.equal(data.failed, 1);
  const results = data.results as Array<Record<string, unknown>>;
  assert.equal(results[0].ok, false);
  assert.equal(results[0].stage, "rm");
  assert.match(String(results[0].error), /simulated rm failure/);
  assert.equal(results[1].ok, true);
  const state = fake.readState().terminals as Array<{ address: string; state: string }>;
  assert.equal(state.find(entry => entry.address === "t-badrm")?.state, "finished");
  assert.equal(state.some(entry => entry.address === "t-ok"), false);
});

test("batch clean rejects remote, invalid, oversized and unauthorized requests without side effects", async t => {
  const { home, fake } = fixture(t);
  seed(fake, [{ address: "t1", name: "local-one", agent: "pi", state: "live" }]);
  const env = fake.env({ ...cleanEnv(), FAKE_HC_CONNECT_FAIL: "1" });
  const { info } = await startBoard(t, { home, env });
  fake.clearLogs();

  const unauthorized = await fetch(`${info.url}/api/terminals/batch-clean`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ids: ["t1"] }),
  });
  assert.equal(unauthorized.status, 401);
  const crossSite = await post(info, "/api/terminals/batch-clean", { ids: ["t1"] }, { Origin: "https://evil.example" });
  assert.equal(crossSite.status, 403);
  for (const body of [{}, { ids: [] }, { ids: "t1" }, { ids: ["bad id"] }, { ids: ["machine/t1"] }, { ids: ["t1", "machine/t1"] }]) {
    const response = await post(info, "/api/terminals/batch-clean", body);
    assert.equal(response.status, 400, JSON.stringify(body));
  }
  const tooMany = await post(info, "/api/terminals/batch-clean", {
    ids: Array.from({ length: 101 }, (_, index) => `t${index + 1}`),
  });
  assert.equal(tooMany.status, 400);
  assert.equal(fake.readState().terminals[0].state, "live");
  assert.deepEqual(fake.logs().filter(entry => entry.cmd === "kill" || entry.cmd === "rm"), []);
});

test("batch clean blocks selected live parents with unselected live descendants and cleans children before parents", async t => {
  const { home, fake } = fixture(t);
  seed(fake, [
    { address: "t-parent", name: "parent", agent: "pi", state: "live" },
    { address: "t-child", name: "child", agent: "pi", state: "live", parent: "t-parent" },
    { address: "t-grandchild", name: "grandchild", agent: "pi", state: "live", parent: "t-child" },
    { address: "t-other", name: "other", agent: "pi", state: "live" },
  ]);
  const env = fake.env({ ...cleanEnv(), FAKE_HC_CONNECT_FAIL: "1", FAKE_HC_LS_OMIT_PARENT: "1" });
  const { info } = await startBoard(t, { home, env });
  fake.clearLogs();

  const blocked = await batch(info, ["t-parent"]);
  assert.equal(blocked.response.status, 200);
  assert.equal(blocked.data.ok, false);
  const blockedResult = (blocked.data.results as Array<Record<string, unknown>>)[0];
  assert.equal(blockedResult.stage, "guard");
  assert.match(String(blockedResult.error), /unselected|descendant|child/i);
  assert.deepEqual(commandLogs(fake, ["kill", "rm"]), []);
  assert.equal(fake.readState().terminals.length, 4);

  const cleaned = await batch(info, ["t-parent", "t-child", "t-grandchild"]);
  assert.equal(cleaned.response.status, 200);
  assert.equal(cleaned.data.ok, true);
  const order = commandLogs(fake, ["kill", "rm"])
    .map(entry => `${entry.cmd}:${entry.id}`);
  assert.deepEqual(order, [
    "kill:t-grandchild", "rm:t-grandchild",
    "kill:t-child", "rm:t-child",
    "kill:t-parent", "rm:t-parent",
  ]);
  const remaining = fake.readState().terminals.map((entry: { address: string }) => entry.address);
  assert.deepEqual(remaining, ["t-other"]);
});

test("CLI fallback batch clean times out with per-item failure when a killed terminal stays live", async t => {
  const { home, fake } = fixture(t);
  seed(fake, [{ address: "t-stuck", name: "stuck-one", agent: "pi", state: "live" }]);
  const env = fake.env({ ...cleanEnv(), FAKE_HC_CONNECT_FAIL: "1", FAKE_HC_KILL_STAY_LIVE: "1" });
  const { info } = await startBoard(t, { home, env, terminalBatchCleanTimeoutMs: 200 });
  fake.clearLogs();

  const { response, data } = await batch(info, ["t-stuck"]);
  assert.equal(response.status, 200);
  assert.equal(data.ok, false);
  const result = (data.results as Array<Record<string, unknown>>)[0];
  assert.equal(result.ok, false);
  assert.equal(result.stage, "rm");
  assert.match(String(result.error), /did not become removable|timeout/i);
  assert.equal(fake.readState().terminals[0].state, "live");
  assert.ok(commandLogs(fake, ["kill"]).some(entry => entry.id === "t-stuck"));
  assert.deepEqual(commandLogs(fake, ["rm"]), []);
});

test("CLI fallback batch clean times out with per-item failure when rm keeps reporting live", async t => {
  const { home, fake } = fixture(t);
  seed(fake, [{ address: "t-still-live", name: "still-live", agent: "pi", state: "live" }]);
  const env = fake.env({ ...cleanEnv(), FAKE_HC_CONNECT_FAIL: "1", FAKE_HC_RM_LIVE_ALWAYS_ADDRESS: "t-still-live" });
  const { info } = await startBoard(t, { home, env, terminalBatchCleanTimeoutMs: 200 });
  fake.clearLogs();

  const { response, data } = await batch(info, ["t-still-live"]);
  assert.equal(response.status, 200);
  assert.equal(data.ok, false);
  const result = (data.results as Array<Record<string, unknown>>)[0];
  assert.equal(result.ok, false);
  assert.equal(result.stage, "rm");
  assert.match(String(result.error), /still live/i);
  assert.ok(commandLogs(fake, ["rm"]).filter(entry => entry.id === "t-still-live").length >= 2);
  assert.equal(fake.readState().terminals[0].state, "finished");
});

test("unified-CLI mixed batch path syncs cached terminal state when RPC requests are unsent", async t => {
  const { home, fake } = fixture(t);
  seed(fake, [
    { address: "t-live", name: "mixed-live", agent: "pi", state: "live" },
    { address: "t-fin", name: "mixed-fin", agent: "bash", state: "finished", exit_code: 0 },
  ]);
  const env = fake.env({ ...cleanEnv(), FAKE_HC_CONNECT_FAIL: "1" });
  const live = new Map<string, Record<string, unknown>>();
  for (const terminal of fake.readState().terminals as FakeTerminal[]) {
    live.set(terminal.address, { ...terminal });
  }
  let refreshed = 0;
  const host = {
    hcOptions: { env },
    isUnifiedSubscribed: () => true,
    requestUnified: async (method: string, params: Record<string, unknown>) => {
      if (method === "terminal.list") return { terminals: [...live.values()] };
      if (method === "terminal.get") return live.get(String(params.terminal)) ?? null;
      if (method === "terminal.kill" || method === "terminal.rm") {
        throw new HcRequestError(`hc connect is not connected for ${method}`, "unsent");
      }
      throw new Error(`unexpected method ${method}`);
    },
    cachedTerminal: (id: string) => {
      for (const raw of live.values()) if (raw.address === id || raw.name === id) return raw;
      return null;
    },
    cachedTerminals: () => [...live.values()],
    listLocalCli: () => null,
    markUnifiedFinished: (address: string, raw?: Record<string, unknown> | null) => {
      const existing = live.get(address) ?? {};
      live.set(address, { ...existing, ...(raw ?? {}), address, state: "finished", status: null });
    },
    removeUnifiedTerminal: (address: string) => { live.delete(address); },
    refreshSnapshot: () => { refreshed += 1; },
  };
  fake.clearLogs();
  const outcome = await runBatchClean(["t-live", "t-fin"], createBatchCleanAdapter(host, 500));
  assert.equal(outcome.ok, true);
  assert.equal(outcome.succeeded, 2);
  assert.equal(live.size, 0, "unsent RPC fallback must remove/update unified cache entries");
  assert.equal(refreshed, 1);
  assert.equal(fake.readState().terminals.length, 0);
  assert.ok(commandLogs(fake, ["kill"]).some(entry => entry.id === "t-live"));
  assert.ok(commandLogs(fake, ["rm"]).some(entry => entry.id === "t-live"));
  assert.ok(commandLogs(fake, ["rm"]).some(entry => entry.id === "t-fin"));
});

test("unified disconnected CLI batch path updates stale unified cache before snapshot rebuild", async t => {
  const { home, fake } = fixture(t);
  seed(fake, [{ address: "t-gone", name: "gone-one", agent: "pi", state: "live" }]);
  const env = fake.env({ ...cleanEnv(), FAKE_HC_CONNECT_FAIL: "1" });
  const live = new Map<string, Record<string, unknown>>();
  for (const terminal of fake.readState().terminals as FakeTerminal[]) {
    live.set(terminal.address, { ...terminal });
  }
  let refreshed = 0;
  const host = {
    hcOptions: { env },
    isUnifiedSubscribed: () => false,
    requestUnified: async () => { throw new Error("must not use RPC while disconnected"); },
    cachedTerminal: (id: string) => live.get(id) ?? null,
    cachedTerminals: () => [...live.values()],
    listLocalCli: () => fake.readState().terminals as Array<Record<string, unknown>>,
    markUnifiedFinished: (address: string, raw?: Record<string, unknown> | null) => {
      const existing = live.get(address) ?? {};
      live.set(address, { ...existing, ...(raw ?? {}), address, state: "finished", status: null });
    },
    removeUnifiedTerminal: (address: string) => { live.delete(address); },
    refreshSnapshot: () => { refreshed += 1; },
  };
  const outcome = await runBatchClean(["t-gone"], createBatchCleanAdapter(host, 500));
  assert.equal(outcome.ok, true);
  assert.equal(live.size, 0, "CLI fallback must sync stale unified cache");
  assert.equal(refreshed, 1);
  assert.equal(fake.readState().terminals.length, 0);
});

test("unified batch clean uses RPC kill/rm without CLI forks, respects board guard and updates snapshots", async t => {
  const { home, fake } = fixture(t);
  seed(fake, [
    { address: "t-fin", name: "u-fin", agent: "bash", state: "finished", exit_code: 0 },
    { address: "t-live", name: "u-live", agent: "pi", state: "live" },
    { address: "t-board", name: "u-board", agent: "node", state: "live", labels: { kind: "board", board_home: home } },
    { address: "t-keep", name: "u-keep", agent: "pi", state: "live" },
    { address: "t-parent", name: "u-parent", agent: "pi", state: "live" },
    { address: "t-child", name: "u-child", agent: "pi", state: "live", parent: "t-parent" },
  ]);
  const env = fake.env({ ...cleanEnv(), FAKE_HC_CONNECT_EVENTS: "1" });
  const { info } = await startBoard(t, { home, env });
  fake.clearLogs();

  const { response, data } = await batch(info, ["t-fin", "t-live", "t-board", "t-parent"]);
  assert.equal(response.status, 200);
  assert.equal(data.ok, false);
  assert.equal(data.succeeded, 2);
  assert.equal(data.failed, 2);
  const results = data.results as Array<Record<string, unknown>>;
  assert.equal(results[0].ok, true);
  assert.equal(results[1].ok, true);
  assert.equal(results[2].stage, "guard");
  assert.match(String(results[2].error), /board/i);
  assert.equal(results[3].stage, "guard");
  assert.match(String(results[3].error), /unselected|descendant|child/i);

  const state = fake.readState().terminals as FakeTerminal[];
  assert.equal(state.some(entry => entry.address === "t-fin" || entry.address === "t-live"), false);
  assert.equal(state.find(entry => entry.address === "t-board")?.state, "live");
  assert.equal(state.find(entry => entry.address === "t-parent")?.state, "live");
  assert.equal(state.find(entry => entry.address === "t-keep")?.state, "live");
  assert.equal(state.find(entry => entry.address === "t-child")?.state, "live");
  assert.equal(fake.logs().some(entry => entry.cmd === "connect-kill" && entry.terminal === "t-live"), true);
  assert.equal(fake.logs().some(entry => entry.cmd === "connect-rm" && entry.terminal === "t-live"), true);
  assert.equal(fake.logs().some(entry => entry.cmd === "connect-rm" && entry.terminal === "t-fin"), true);
  assert.deepEqual(commandLogs(fake, ["kill", "rm", "list", "get"]), [], "unified batch actions must not fork CLI management commands");

  const listed = await fetch(`${info.url}/api/terminals?scope=all`, {
    headers: { Authorization: `Bearer ${info.token}` },
  }).then(response => response.json()) as { terminals: Array<{ address: string }> };
  assert.equal(listed.terminals.some(entry => entry.address === "t-fin" || entry.address === "t-live"), false);
  assert.equal(listed.terminals.some(entry => entry.address === "t-keep" || entry.address === "t-parent"), true);
});

test("unified batch clean retries a live rm race and handles kill finished race", async t => {
  const { home, fake } = fixture(t);
  seed(fake, [
    { address: "t-race", name: "u-race", agent: "pi", state: "live" },
    { address: "t-end", name: "u-end", agent: "pi", state: "live" },
  ]);
  const env = fake.env({
    ...cleanEnv(),
    FAKE_HC_CONNECT_EVENTS: "1",
    FAKE_HC_CONNECT_RM_LIVE_ADDRESS: "t-race",
    FAKE_HC_CONNECT_KILL_FINISHED_ADDRESS: "t-end",
  });
  const { info } = await startBoard(t, { home, env, terminalBatchCleanTimeoutMs: 1500 });
  fake.clearLogs();

  // First live terminal exercises the live-rm retry; second exercises the kill-finished race.
  const { response, data } = await batch(info, ["t-race", "t-end"]);
  assert.equal(response.status, 200);
  assert.equal(data.ok, true);
  assert.equal(data.succeeded, 2);
  const rmFailures = fake.logs().filter(entry => entry.cmd === "connect-rm-live" && entry.terminal === "t-race");
  assert.equal(rmFailures.length, 1, "first RPC rm reports live");
  const rms = fake.logs().filter(entry => entry.cmd === "connect-rm" && entry.terminal === "t-race");
  assert.equal(rms.length, 1, "retry succeeds");
  assert.equal(fake.readState().terminals.length, 0);
  assert.deepEqual(commandLogs(fake, ["kill", "rm", "get", "list"]), []);
});

test("unified batch clean reports per-item rm failure after a successful kill while cleaning other items", async t => {
  const { home, fake } = fixture(t);
  seed(fake, [
    { address: "t-badrm", name: "u-badrm", agent: "pi", state: "live" },
    { address: "t-ok", name: "u-ok", agent: "bash", state: "finished", exit_code: 0 },
  ]);
  const env = fake.env({
    ...cleanEnv(),
    FAKE_HC_CONNECT_EVENTS: "1",
    FAKE_HC_CONNECT_RM_FAIL_ADDRESS: "t-badrm",
  });
  const { info } = await startBoard(t, { home, env });
  fake.clearLogs();

  const { response, data } = await batch(info, ["t-badrm", "t-ok"]);
  assert.equal(response.status, 200);
  assert.equal(data.ok, false);
  assert.equal(data.succeeded, 1);
  assert.equal(data.failed, 1);
  const results = data.results as Array<Record<string, unknown>>;
  assert.equal(results[0].ok, false);
  assert.equal(results[0].stage, "rm");
  assert.match(String(results[0].error), /simulated rm failure/);
  assert.equal(results[1].ok, true);
  const remaining = fake.readState().terminals as FakeTerminal[];
  assert.equal(remaining.length, 1);
  assert.equal(remaining[0].address, "t-badrm");
  assert.equal(remaining[0].state, "finished");
  assert.ok(fake.logs().some(entry => entry.cmd === "connect-kill" && entry.terminal === "t-badrm"));
  assert.ok(fake.logs().some(entry => entry.cmd === "connect-rm" && entry.terminal === "t-ok"));
  assert.deepEqual(commandLogs(fake, ["kill", "rm", "get", "list"]), []);
});

test("unified batch clean maps unknown RPC outcomes as failures without falling back to CLI kill", async t => {
  const { home, fake } = fixture(t);
  seed(fake, [{ address: "t-unknown", name: "u-unknown", agent: "pi", state: "live" }]);
  const env = fake.env({
    ...cleanEnv(),
    FAKE_HC_CONNECT_EVENTS: "1",
    FAKE_HC_CONNECT_DROP_ON_METHOD: "terminal.kill",
  });
  const { info } = await startBoard(t, { home, env });
  fake.clearLogs();

  const { response, data } = await batch(info, ["t-unknown"]);
  assert.equal(response.status, 200);
  assert.equal(data.ok, false);
  const result = (data.results as Array<Record<string, unknown>>)[0];
  assert.equal(result.ok, false);
  assert.equal(result.stage, "kill");
  assert.match(String(result.error), /outcome unknown/i);
  assert.equal(commandLogs(fake, ["kill"]).length, 0);
  assert.equal(fake.readState().terminals[0].state, "live");
});
