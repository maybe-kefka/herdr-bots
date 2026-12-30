import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { createSessionProvider } from "../dist/runner/session-provider.js";
import { createBoardItem } from "../dist/board/store/index.js";
import { installFakeHc } from "./support/fake-hc.mjs";
import {
  attachTestEnv, cleanEnv, fakeConnectProcessCount, fixture, request, startController, waitFor,
} from "./support/board-server.ts";

test("terminal snapshots group live hc terminals, filter the current workspace and expose actions", async t => {
  const { root, home } = fixture(t);
  const outside = join(root, "outside-cwd");
  mkdirSync(outside);
  const fake = installFakeHc(root);
  const env = fake.env(cleanEnv());
  fake.update(state => {
    state.terminals.push(
      { address: "t1", name: "working-one", agent: "pi", cwd: home, state: "live", status: { app: "pi", state: "working" }, cols: 132, rows: 43, labels: { bot: "worker" } },
      { address: "t2", name: "blocked-one", agent: "pi", cwd: home, state: "live", status: { app: "pi", state: "blocked" }, labels: {} },
      { address: "t3", name: "outside-one", agent: "pi", cwd: outside, state: "live", status: { app: "pi", state: "done" }, labels: {} },
      { address: "t4", name: "finished-one", agent: "bash", cwd: home, state: "finished", status: null, exit_code: 0, labels: {} },
      { address: "t5", name: "delivery-blocked", agent: "pi", cwd: home, state: "live", status: { app: "pi", state: "done" }, labels: { delivery: "blocked" } },
      { address: "t6", name: "asked-one", agent: "pi", cwd: home, state: "live", status: { app: "pi", state: "done" }, labels: {} },
      { address: "t7", name: "board-service", agent: "node", cwd: home, state: "live", status: null, labels: { kind: "board" } },
      { address: "machine/t8", name: "remote", agent: "pi", cwd: home, state: "live", status: "working", labels: {} },
      { address: "t9", name: "idle-one", agent: "pi", cwd: home, state: "live", status: { app: "pi", state: "done" }, labels: { bot: "idle-bot" } },
    );
  });
  const { info } = await startController(t, { home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env });
  createBoardItem({ home, title: "Waiting on asked-one", replyTo: "t6", env });

  const current = await request(info, "/api/terminals").then(response => response.json());
  assert.equal(current.available, true);
  assert.equal(current.scope, "current");
  assert.equal(current.total, 7);
  assert.equal(current.terminals.length, 6);
  const byGroup = (data: typeof current, group: string) => data.terminals.filter((terminal: { group: string }) => terminal.group === group).map((terminal: { address: string }) => terminal.address).sort();
  assert.deepEqual(byGroup(current, "working"), ["t1"]);
  assert.deepEqual(byGroup(current, "needs_attention"), ["t2", "t5", "t6"]);
  assert.deepEqual(byGroup(current, "idle"), ["t9"]);
  assert.deepEqual(byGroup(current, "finished"), ["t4"]);
  assert.ok(current.terminals.every((terminal: { workspaceMatch: boolean }) => terminal.workspaceMatch));
  const t1 = current.terminals.find((terminal: { address: string }) => terminal.address === "t1");
  assert.equal(t1.labels.bot, "worker");
  assert.equal(t1.name, "working-one");
  assert.equal(t1.status, "working");
  assert.equal(t1.cols, 132);
  assert.equal(t1.rows, 43);
  const t2View = current.terminals.find((terminal: { address: string }) => terminal.address === "t2");
  assert.equal(t2View.cols, null);
  assert.equal(t2View.rows, null);

  const all = await request(info, "/api/terminals?scope=all").then(response => response.json());
  assert.equal(all.scope, "all");
  assert.equal(all.total, 7);
  assert.equal(all.terminals.length, 7);
  assert.deepEqual(byGroup(all, "idle"), ["t3", "t9"]);
  assert.equal(all.terminals.find((terminal: { address: string }) => terminal.address === "t3").workspaceMatch, false);
  assert.equal(all.terminals.some((terminal: { address: string }) => terminal.address === "t7"), false);
  assert.equal(all.terminals.some((terminal: { address: string }) => terminal.address === "machine/t8"), false);

  const output = await request(info, "/api/terminals/read?id=t1&lines=50").then(response => response.json());
  assert.equal(output.output, "fake output for t1");
  assert.equal(output.cols, 132);
  assert.equal(output.rows, 43);
  const outputWithoutDims = await request(info, "/api/terminals/read?id=t2&lines=50").then(response => response.json());
  assert.equal(outputWithoutDims.output, "fake output for t2");
  assert.equal(outputWithoutDims.cols, null);
  assert.equal(outputWithoutDims.rows, null);
  const kill = await request(info, "/api/terminals/kill", {
    method: "POST", headers: { Origin: info.url }, body: JSON.stringify({ id: "t2" }),
  });
  assert.equal(kill.status, 200);
  assert.equal(fake.readState().terminals.find((terminal: { address: string }) => terminal.address === "t2").state, "finished");
  const rm = await request(info, "/api/terminals/rm", {
    method: "POST", headers: { Origin: info.url }, body: JSON.stringify({ id: "t3" }),
  });
  assert.equal(rm.status, 200);
  assert.equal(fake.readState().terminals.some((terminal: { address: string }) => terminal.address === "t3"), false);
  const boardKill = await request(info, "/api/terminals/kill", {
    method: "POST", headers: { Origin: info.url }, body: JSON.stringify({ id: "t7" }),
  });
  assert.equal(boardKill.status, 403);
  const remoteRm = await request(info, "/api/terminals/rm", {
    method: "POST", headers: { Origin: info.url }, body: JSON.stringify({ id: "machine/t8" }),
  });
  assert.equal(remoteRm.status, 400);
  const missingKill = await request(info, "/api/terminals/kill", {
    method: "POST", headers: { Origin: info.url }, body: JSON.stringify({ id: "t999" }),
  });
  assert.equal(missingKill.status, 404);
  assert.equal(fake.readState().terminals.find((terminal: { address: string }) => terminal.address === "t7").state, "live");
  assert.ok(fake.readState().terminals.some((terminal: { address: string }) => terminal.address === "machine/t8"));
});

test("POST /api/terminals/interrupt enforces auth, CSRF, manageability, finished state and hc availability", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const env = fake.env({ ...cleanEnv(), FAKE_HC_CONNECT_EVENTS: "1" });
  fake.update(state => {
    state.terminals.push(
      { address: "t-live", name: "live-one", agent: "pi", cwd: home, state: "live", cols: 80, rows: 24, labels: {} },
      { address: "t-fin", name: "fin-one", agent: "bash", cwd: home, state: "finished", exit_code: 0, labels: {} },
      { address: "t-board", name: "board-svc", agent: "node", cwd: home, state: "live", labels: { kind: "board" } },
      { address: "t-link", name: "link-svc", agent: "node", cwd: home, state: "live", labels: { kind: "board-link" } },
      { address: "machine/remote", name: "remote-one", agent: "pi", cwd: home, state: "live", labels: {} },
    );
  });
  const { controller, info } = await startController(t, {
    home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env,
  });
  const post = (body: unknown, headers: Record<string, string> = { Origin: info.url, "Sec-Fetch-Site": "same-origin" }) =>
    request(info, "/api/terminals/interrupt", { method: "POST", body: JSON.stringify(body), headers });
  const unauth = await fetch(`${info.url}/api/terminals/interrupt`, {
    method: "POST", headers: { Origin: info.url, "Content-Type": "application/json" }, body: JSON.stringify({ id: "t-live" }),
  });
  assert.equal(unauth.status, 401);
  assert.equal((await post({ id: "t-live" }, { Origin: "https://evil.example", "Sec-Fetch-Site": "same-origin" })).status, 403);
  assert.equal((await post({ id: "t-live" }, { "Sec-Fetch-Site": "cross-site" })).status, 403);
  assert.equal((await post({ id: "bad id" })).status, 400);
  assert.equal((await post({ id: "machine/remote" })).status, 400);
  assert.equal((await post({ id: "t-board" })).status, 403);
  assert.equal((await post({ id: "t-link" })).status, 403);
  assert.equal((await post({ id: "t-missing" })).status, 404);
  assert.equal((await post({ id: "t-fin" })).status, 409);
  const ok = await post({ id: "t-live" });
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { ok: true, id: "t-live", result: { key: "ctrl+c", outcome: "stopped" } });
  assert.equal(fakeConnectProcessCount(fake.binDir), 1);
  await controller.stop();
  await waitFor(async () => fakeConnectProcessCount(fake.binDir), count => count === 0, 3000);

  const endedFixture = fixture(t);
  const endedFake = installFakeHc(endedFixture.root);
  const endedEnv = endedFake.env({ ...cleanEnv(), FAKE_HC_CONNECT_EVENTS: "1", FAKE_HC_CONNECT_INTERRUPT_ERROR: "finished" });
  endedFake.update(state => {
    state.terminals.push({ address: "t-race", name: "race-one", agent: "pi", cwd: endedFixture.home, state: "live", cols: 80, rows: 24, labels: {} });
  });
  const ended = await startController(t, {
    home: endedFixture.home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env: endedEnv,
  });
  const race = await request(ended.info, "/api/terminals/interrupt", {
    method: "POST", headers: { Origin: ended.info.url }, body: JSON.stringify({ id: "t-race" }),
  });
  assert.equal(race.status, 409);
  await ended.controller.stop();

  const disabledFixture = fixture(t);
  const disabled = await startController(t, { home: disabledFixture.home, hcEnabled: false, env: cleanEnv() });
  const disabledRes = await request(disabled.info, "/api/terminals/interrupt", {
    method: "POST", headers: { Origin: disabled.info.url }, body: JSON.stringify({ id: "t-live" }),
  });
  assert.equal(disabledRes.status, 503);

  const missingFixture = fixture(t);
  const emptyBin = join(missingFixture.root, "empty-bin");
  mkdirSync(emptyBin, { recursive: true });
  const missingEnv = { ...cleanEnv(), PATH: emptyBin };
  const missing = await startController(t, { home: missingFixture.home, hcEnabled: true, env: missingEnv });
  const unavailable = await request(missing.info, "/api/terminals/interrupt", {
    method: "POST", headers: { Origin: missing.info.url }, body: JSON.stringify({ id: "t-live" }),
  });
  assert.equal(unavailable.status, 503);
});

test("POST /api/terminals/interrupt falls back to hc interrupt CLI with timeout 5 and JSON output", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const env = attachTestEnv(fake, { FAKE_HC_INTERRUPT_OUTCOME: "still_working" });
  fake.update(state => {
    state.terminals.push(
      { address: "t-cli", name: "cli-one", agent: "pi", cwd: home, state: "live", cols: 80, rows: 24, labels: {} },
      { address: "t-cli-fin", name: "cli-fin", agent: "bash", cwd: home, state: "finished", exit_code: 0, labels: {} },
    );
  });
  const { controller, info } = await startController(t, {
    home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env,
  });
  const post = (body: unknown) => request(info, "/api/terminals/interrupt", {
    method: "POST", headers: { Origin: info.url, "Sec-Fetch-Site": "same-origin" }, body: JSON.stringify(body),
  });
  const ok = await post({ id: "t-cli" });
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { ok: true, id: "t-cli", result: { key: "ctrl+c", outcome: "still_working" } });
  const interruptLogs = fake.logs().filter(entry => entry.cmd === "interrupt");
  const interruptLog = interruptLogs.find(entry => entry.fake !== true);
  const wrapperLog = interruptLogs.find(entry => entry.fake === true);
  assert.ok(interruptLog, "CLI fallback invokes hc interrupt");
  assert.equal(interruptLog.target, "t-cli");
  assert.equal(interruptLog.timeout, "5");
  assert.ok(wrapperLog?.args.includes("--json"));
  assert.equal(wrapperLog?.args[wrapperLog.args.indexOf("--timeout") + 1], "5");
  assert.equal(fake.readState().terminals.find((entry: { address: string }) => entry.address === "t-cli").state, "live");
  assert.equal((await post({ id: "t-cli-fin" })).status, 409);
  assert.equal((await post({ id: "t-none" })).status, 404);
  await controller.stop();
});

test("unified terminal lookup maps RPC failures and updates the resolved address on cache misses", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const env = fake.env({ ...cleanEnv(), FAKE_HC_CONNECT_EVENTS: "1" });
  fake.update(state => {
    state.terminals.push(
      { address: "t-hidden-kill", name: "hidden-kill", agent: "pi", cwd: home, state: "live", cols: 80, rows: 24, labels: {}, skipSubscribe: true },
      { address: "t-hidden-rm", name: "hidden-rm", agent: "bash", cwd: home, state: "finished", exit_code: 0, labels: {}, skipSubscribe: true },
    );
  });
  const { controller, info } = await startController(t, {
    home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env,
  });
  const post = (path: string, body: unknown) => request(info, path, {
    method: "POST", headers: { Origin: info.url, "Sec-Fetch-Site": "same-origin" }, body: JSON.stringify(body),
  });
  assert.equal((await post("/api/terminals/kill", { id: "hidden-kill" })).status, 200);
  let listed = await request(info, "/api/terminals?scope=all").then(response => response.json());
  const killedView = listed.terminals.find((terminal: { address: string }) => terminal.address === "t-hidden-kill");
  assert.equal(killedView?.state, "finished");
  assert.equal(listed.terminals.some((terminal: { address: string }) => terminal.address === "hidden-kill"), false,
    "kill updates liveTerminals by the resolved address, not the name input");
  assert.equal((await post("/api/terminals/rm", { id: "hidden-rm" })).status, 200);
  listed = await request(info, "/api/terminals?scope=all").then(response => response.json());
  assert.equal(listed.terminals.some((terminal: { address: string }) => terminal.address === "t-hidden-rm" || terminal.address === "hidden-rm"), false);
  await controller.stop();

  const errFixture = fixture(t);
  const errFake = installFakeHc(errFixture.root);
  const errEnv = errFake.env({ ...cleanEnv(), FAKE_HC_CONNECT_EVENTS: "1", FAKE_HC_CONNECT_GET_ERROR: "unavailable" });
  errFake.update(state => {
    state.terminals.push({ address: "t-known", name: "known-one", agent: "pi", cwd: errFixture.home, state: "live", cols: 80, rows: 24, labels: {} });
  });
  const err = await startController(t, {
    home: errFixture.home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env: errEnv,
  });
  const errPost = (path: string, body: unknown) => request(err.info, path, {
    method: "POST", headers: { Origin: err.info.url, "Sec-Fetch-Site": "same-origin" }, body: JSON.stringify(body),
  });
  assert.equal((await errPost("/api/terminals/kill", { id: "t-missing" })).status, 503,
    "non-not_found RPC errors keep their status instead of becoming 404");
  assert.equal((await errPost("/api/terminals/rm", { id: "t-missing" })).status, 503);
  await err.controller.stop();
});

test("unified kill returns 502 without CLI retry when the RPC outcome is unknown", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const env = fake.env({
    ...cleanEnv(),
    FAKE_HC_CONNECT_EVENTS: "1",
    FAKE_HC_CONNECT_DROP_ON_METHOD: "terminal.kill",
  });
  fake.update(state => {
    state.terminals.push({ address: "t-unk-kill", name: "unk-kill", agent: "pi", cwd: home, state: "live", cols: 80, rows: 24, labels: {} });
  });
  const { controller, info } = await startController(t, {
    home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env,
  });
  fake.clearLogs();
  const response = await request(info, "/api/terminals/kill", {
    method: "POST", headers: { Origin: info.url, "Sec-Fetch-Site": "same-origin" }, body: JSON.stringify({ id: "t-unk-kill" }),
  });
  assert.equal(response.status, 502);
  assert.match(String((await response.json()).error), /outcome unknown/i);
  assert.equal(fake.logs().filter(entry => entry.cmd === "kill").length, 0, "unknown RPC outcome must not repeat kill through the CLI");
  await controller.stop();
});

test("unified interrupt returns 502 without CLI retry when the RPC outcome is unknown", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const env = fake.env({
    ...cleanEnv(),
    FAKE_HC_CONNECT_EVENTS: "1",
    FAKE_HC_CONNECT_DROP_ON_METHOD: "terminal.interrupt",
  });
  fake.update(state => {
    state.terminals.push({ address: "t-unk-int", name: "unk-int", agent: "pi", cwd: home, state: "live", cols: 80, rows: 24, labels: {} });
  });
  const { controller, info } = await startController(t, {
    home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env,
  });
  fake.clearLogs();
  const response = await request(info, "/api/terminals/interrupt", {
    method: "POST", headers: { Origin: info.url, "Sec-Fetch-Site": "same-origin" }, body: JSON.stringify({ id: "t-unk-int" }),
  });
  assert.equal(response.status, 502);
  assert.match(String((await response.json()).error), /outcome unknown/i);
  assert.equal(fake.logs().filter(entry => entry.cmd === "interrupt").length, 0, "unknown RPC outcome must not repeat interrupt through the CLI");
  await controller.stop();
});

test("unified rm returns 502 without CLI retry when the RPC outcome is unknown", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const env = fake.env({
    ...cleanEnv(),
    FAKE_HC_CONNECT_EVENTS: "1",
    FAKE_HC_CONNECT_DROP_ON_METHOD: "terminal.rm",
  });
  fake.update(state => {
    state.terminals.push({ address: "t-unk-rm", name: "unk-rm", agent: "bash", cwd: home, state: "finished", exit_code: 0, labels: {} });
  });
  const { controller, info } = await startController(t, {
    home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env,
  });
  fake.clearLogs();
  const response = await request(info, "/api/terminals/rm", {
    method: "POST", headers: { Origin: info.url, "Sec-Fetch-Site": "same-origin" }, body: JSON.stringify({ id: "t-unk-rm" }),
  });
  assert.equal(response.status, 502);
  assert.match(String((await response.json()).error), /outcome unknown/i);
  assert.equal(fake.logs().filter(entry => entry.cmd === "rm").length, 0, "unknown RPC outcome must not repeat rm through the CLI");
  await controller.stop();
});

test("GET /api/terminals/transcript enforces auth, ID checks and whitelisted Pi JSONL parsing", async t => {
  const { root, home } = fixture(t);
  const sessionDir = join(home, ".herdr-bots", "runtime", "sessions", "bot");
  mkdirSync(sessionDir, { recursive: true });
  const id = "23ac4ecf-9bbe-447c-81ee-15a55c0c4c9e";
  const lines = [
    JSON.stringify({ type: "session", version: 3, id, cwd: home }),
    JSON.stringify({ type: "model_change", provider: "demo-provider", modelId: "demo-model" }),
    JSON.stringify({ type: "thinking_level_change", thinkingLevel: "high" }),
    JSON.stringify({ type: "message", message: { role: "user", content: [{ type: "text", text: "任务" }] } }),
    JSON.stringify({
      type: "message",
      message: {
        role: "assistant",
        content: [
          { type: "text", text: "处理中" },
          { type: "toolCall", id: "call-1", name: "bash", arguments: { command: "echo hi" } },
        ],
        usage: { input: 10, output: 5, cacheRead: 1, totalTokens: 16, cost: { total: 0.001 } },
      },
    }),
    JSON.stringify({ type: "message", message: { role: "toolResult", toolCallId: "call-1", toolName: "bash", isError: true, durationMs: 12, content: "boom" } }),
  ].join("\n");
  writeFileSync(join(sessionDir, `session_${id}.jsonl`), lines, "utf8");
  writeFileSync(join(sessionDir, "newer.jsonl"), lines.replace(id, "foreign"), "utf8");
  const labels = { kind: "agent", "bots.cli": "pi", "bots.home": home, "bots.launch_id": id };
  const outside = join(root, "outside-session");
  mkdirSync(outside, { recursive: true });
  const fake = installFakeHc(root);
  const env = attachTestEnv(fake);
  fake.update(state => {
    state.terminals.push(
      { address: "t-pi", name: "pi-one", agent: "pi", cwd: home, state: "live", argv: ["env", "PATH=/usr/bin", "pi", "--session-dir", sessionDir, "--session-id", id], labels },
      { address: "t-unbound", cwd: home, state: "live", argv: ["pi", "--session-dir", sessionDir, "--session-id", id], labels: {} },
      { address: "t-conflict", cwd: home, state: "live", argv: ["pi", "--session-dir", sessionDir, "--session-id", id], status: { app: "other" }, labels },
      { address: "t-bash", name: "bash-one", agent: "bash", cwd: home, state: "live", argv: ["bash", "-lc", "sleep 10"], labels: {} },
      { address: "t-out", name: "pi-outside", agent: "pi", cwd: home, state: "live", argv: ["pi", "--session-dir", outside, "--session-id", id], labels },
    );
  });
  const { info } = await startController(t, { home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env,
    sessionProvider: createSessionProvider(),
  });

  assert.equal((await fetch(`${info.url}/api/terminals/transcript?id=t-pi`)).status, 401);
  assert.equal((await request(info, "/api/terminals/transcript?id=bad!id")).status, 400);
  assert.equal((await request(info, "/api/terminals/transcript?id=machine/t-pi")).status, 400);
  assert.equal((await request(info, "/api/terminals/transcript?id=t-missing")).status, 404);

  const full = await request(info, "/api/terminals/transcript?id=t-pi&limit=60").then(response => response.json());
  assert.equal(full.available, true);
  assert.equal(full.cli, "pi");
  assert.equal(full.sessionId, id);
  assert.equal(full.model, "demo-model");
  assert.equal(full.provider, "demo-provider");
  assert.equal(full.thinkingLevel, "high");
  assert.equal(full.cwd, home);
  assert.equal(full.totals.turns, 1);
  assert.equal(full.totals.inputTokens, 10);
  assert.equal(full.totals.totalTokens, 16);
  assert.ok(Math.abs(full.totals.costUsd - 0.001) < 1e-9);
  const tool = full.entries.find((entry: { kind: string }) => entry.kind === "tool");
  assert.equal(tool.toolName, "bash");
  assert.equal(tool.isError, true);
  assert.equal(tool.durationMs, 12);
  assert.equal(tool.output, "boom");

  const limited = await request(info, "/api/terminals/transcript?id=t-pi&limit=1").then(response => response.json());
  assert.equal(limited.entries.length, 1);
  assert.equal(limited.truncated, true);
  const clampedHigh = await request(info, "/api/terminals/transcript?id=t-pi&limit=9999").then(response => response.json());
  assert.ok(clampedHigh.entries.length <= 200);
  const invalidLimit = await request(info, "/api/terminals/transcript?id=t-pi&limit=abc").then(response => response.json());
  assert.equal(invalidLimit.available, true);

  const bash = await request(info, "/api/terminals/transcript?id=t-bash").then(response => response.json());
  assert.equal(bash.available, false);
  assert.equal(bash.cli, null);
  assert.deepEqual(bash.entries, []);
  const outsideResult = await request(info, "/api/terminals/transcript?id=t-out").then(response => response.json());
  assert.equal(outsideResult.available, false);
  assert.equal(outsideResult.entries.length, 0);
  for (const terminal of ["t-unbound", "t-conflict"]) {
    const result = await request(info, `/api/terminals/transcript?id=${terminal}`).then(response => response.json());
    assert.equal(result.available, false);
  }
  for (const invalid of [lines.replace(id, "wrong"), lines.replace(JSON.stringify(home), '"outside"'), `${lines}\n${lines}`]) {
    writeFileSync(join(sessionDir, `session_${id}.jsonl`), invalid);
    const mismatched = await request(info, "/api/terminals/transcript?id=t-pi").then(response => response.json());
    assert.deepEqual(mismatched.entries, []);
  }
  writeFileSync(join(sessionDir, `session_${id}.jsonl`), lines);
  writeFileSync(join(sessionDir, `duplicate_${id}.jsonl`), lines);
  const ambiguous = await request(info, "/api/terminals/transcript?id=t-pi").then(response => response.json());
  assert.deepEqual(ambiguous.entries, []);
});
