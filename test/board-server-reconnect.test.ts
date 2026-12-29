import assert from "node:assert/strict";
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { readBoardServerInfo } from "../dist/board/store/index.js";
import { createBoardServer } from "../dist/board/server/index.js";
import { installFakeHc } from "./support/fake-hc.mjs";
import {
  attachTestEnv, cleanEnv, fakeConnectProcessCount, fixture, processAlive, request, startController,
  waitFor, waitForPid, waitForProcessExit,
} from "./support/board-server.ts";

test("interactive stream cancels in-flight attach on early disconnect and immediate stop without leaks", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const pidFile = join(root, "inflight.pid");
  const env = attachTestEnv(fake, {
    FAKE_HC_CONNECT_HANG_HANDSHAKE: "1",
    FAKE_HC_CONNECT_PID_FILE: pidFile,
  });
  fake.update(state => {
    state.terminals.push({ address: "t-inflight", name: "inflight-one", cwd: home, state: "live", cols: 80, rows: 24, labels: {} });
  });
  const { controller, info } = await startController(t, {
    home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env,
    interactiveDetachGraceMs: 100, terminalObserverKillGraceMs: 150,
  });
  const findTerminal = () => fake.readState().terminals.find((entry: { address: string }) => entry.address === "t-inflight");

  // Client aborts while the hello handshake is still pending.
  const abortOne = new AbortController();
  const pendingOne = fetch(`${info.url}/api/terminals/stream?id=t-inflight&mode=interactive`, {
    headers: { Authorization: `Bearer ${info.token}` }, signal: abortOne.signal,
  }).then(response => response.text()).catch(() => null);
  const firstPid = await waitForPid(pidFile);
  t.after(() => { if (processAlive(firstPid)) { try { process.kill(firstPid, "SIGKILL"); } catch { /* exited */ } } });
  abortOne.abort();
  await pendingOne;
  await waitForProcessExit(firstPid, 3500);
  assert.equal(findTerminal().state, "live");
  await waitFor(async () => fakeConnectProcessCount(fake.binDir), count => count === 0, 3000);
  assert.equal(fake.logs().filter(entry => entry.cmd === "connect-attach").length, 0, "aborted handshake must never complete attach");

  // Board stop while another handshake is pending must cancel and await it.
  rmSync(pidFile, { force: true });
  const abortTwo = new AbortController();
  const pendingTwo = fetch(`${info.url}/api/terminals/stream?id=t-inflight&mode=interactive`, {
    headers: { Authorization: `Bearer ${info.token}` }, signal: abortTwo.signal,
  }).then(response => response.text()).catch(() => null);
  const secondPid = await waitForPid(pidFile);
  t.after(() => { if (processAlive(secondPid)) { try { process.kill(secondPid, "SIGKILL"); } catch { /* exited */ } } });
  assert.notEqual(secondPid, firstPid);
  await controller.stop();
  assert.equal(processAlive(secondPid), false, "controller.stop must await in-flight attach cleanup");
  abortTwo.abort();
  await pendingTwo;
  await waitForProcessExit(secondPid, 3500);
  await waitFor(async () => fakeConnectProcessCount(fake.binDir), count => count === 0, 3000);
  assert.equal(findTerminal().state, "live");
  assert.equal(fake.logs().filter(entry => entry.cmd === "connect-attach").length, 0, "stopped handshake must never complete attach");
});

test("cancelling a stream during initial subscribe keeps the shared client connected for later polling-free operation", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const env = fake.env({
    ...cleanEnv(),
    FAKE_HC_CONNECT_EVENTS: "1",
    FAKE_HC_CONNECT_HELLO_DELAY_MS: "180",
  });
  fake.update(state => {
    state.terminals.push({ address: "t-boot", name: "boot-one", agent: "pi", cwd: home, state: "live", cols: 90, rows: 28, labels: {} });
  });
  const controller = createBoardServer({
    home, host: "127.0.0.1", port: 0, hcEnabled: true, pollIntervalMs: 50, deliveryIntervalMs: 5000, env,
  });
  t.after(async () => { await controller.stop(); });
  const startPromise = controller.start();
  const serverFile = join(home, ".herdr-bots", "runtime", "board", "server.json");
  await waitFor(async () => existsSync(serverFile), value => value === true, 2000);
  const bootInfo = readBoardServerInfo(home);
  assert.ok(bootInfo);
  const abort = new AbortController();
  const streamPromise = fetch(`${bootInfo.url}/api/terminals/stream?id=t-boot&mode=interactive&cols=80&rows=24`, {
    headers: { Authorization: `Bearer ${bootInfo.token}` }, signal: abort.signal,
  }).then(response => response.text()).catch(() => null);
  await new Promise(resolvePromise => setTimeout(resolvePromise, 30));
  abort.abort();
  await streamPromise;
  await startPromise;

  const listed = await request(bootInfo, "/api/terminals?scope=all").then(response => response.json());
  assert.equal(listed.available, true);
  assert.equal(listed.events, true);
  assert.ok(listed.terminals.some((terminal: { address: string; state: string }) => terminal.address === "t-boot" && terminal.state === "live"));
  assert.equal(fakeConnectProcessCount(fake.binDir), 1, "the shared client survives a stream cancelled during its initial subscribe");
  fake.clearLogs();
  await new Promise(resolvePromise => setTimeout(resolvePromise, 220));
  assert.equal(fake.logs().filter(entry => entry.cmd === "ls" || entry.cmd === "get").length, 0,
    "the board stays in unified mode without resuming CLI polling");
});

test("late subscribe reply after the startup timeout falls back cleanly to CLI polling without mixed unified state", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const env = fake.env({
    ...cleanEnv(),
    FAKE_HC_CONNECT_EVENTS: "1",
    FAKE_HC_CONNECT_SUBSCRIBE_DELAY_MS: "380",
    FAKE_HC_CONNECT_IGNORE_TERM: "1",
  });
  fake.update(state => {
    state.terminals.push({ address: "t-late-start", name: "late-start", agent: "pi", cwd: home, state: "live", cols: 90, rows: 28, labels: {} });
  });
  const { controller, info } = await startController(t, {
    home, hcEnabled: true, pollIntervalMs: 50, deliveryIntervalMs: 5000, env,
    terminalObserverKillGraceMs: 300,
  });
  assert.equal(fakeConnectProcessCount(fake.binDir), 0, "timed-out initial connect child is reaped");
  assert.ok(fake.logs().some(entry => entry.cmd === "events"), "CLI events fallback starts when the initial subscribe times out");
  const listed = await request(info, "/api/terminals?scope=all").then(response => response.json());
  assert.equal(listed.available, true);
  assert.ok(listed.terminals.some((terminal: { address: string }) => terminal.address === "t-late-start"));
  fake.clearLogs();
  await new Promise(resolvePromise => setTimeout(resolvePromise, 180));
  assert.ok(fake.logs().some(entry => entry.cmd === "ls" || entry.cmd === "get"),
    "CLI fallback polling stays active instead of leaving a closed shared client in unified mode");
  assert.ok(fake.logs().some(entry => entry.cmd === "ls" && entry.args.includes("--all")), "fallback snapshot uses hc ls --all");
  await controller.stop();
});

test("snapshot hydration precedes events decoded from the same subscribe stdout chunk in unified mode", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const env = fake.env({
    ...cleanEnv(),
    FAKE_HC_CONNECT_EVENTS: "1",
    FAKE_HC_CONNECT_SUBSCRIBE_IMMEDIATE_EVENT: "1",
  });
  fake.update(state => {
    state.terminals.push({ address: "t-base", name: "base-one", agent: "pi", cwd: home, state: "live", cols: 90, rows: 28, labels: {} });
  });
  const { controller, info } = await startController(t, {
    home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env,
  });
  const listed = await request(info, "/api/terminals?scope=all").then(response => response.json());
  const addresses = listed.terminals.map((terminal: { address: string }) => terminal.address);
  assert.ok(addresses.includes("t-base"));
  assert.ok(addresses.includes("t-immediate"), "event from the same chunk must not be overwritten by the snapshot");
  await controller.stop();
});

test("stop during the startup probe returns cleanly without starting hc events, timers or child processes", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const env = fake.env({
    ...cleanEnv(),
    FAKE_HC_CONNECT_EVENTS: "1",
    FAKE_HC_CONNECT_HELLO_DELAY_MS: "150",
  });
  fake.update(state => {
    state.terminals.push({ address: "t-stop-start", name: "stop-start", agent: "pi", cwd: home, state: "live", cols: 80, rows: 24, labels: {} });
  });
  const controller = createBoardServer({
    home, host: "127.0.0.1", port: 0, hcEnabled: true, pollIntervalMs: 40, deliveryIntervalMs: 5000, env,
  });
  const startPromise = controller.start();
  const serverFile = join(home, ".herdr-bots", "runtime", "board", "server.json");
  await waitFor(async () => existsSync(serverFile), value => value === true, 2000);
  await controller.stop();
  await startPromise;
  fake.clearLogs();
  await new Promise(resolvePromise => setTimeout(resolvePromise, 220));
  assert.equal(fake.logs().some(entry => entry.cmd === "events"), false, "stop during startup must not spawn hc events");
  assert.equal(fake.logs().filter(entry => entry.cmd === "ls" || entry.cmd === "get").length, 0, "stop during startup must not start CLI pollers");
  assert.equal(fakeConnectProcessCount(fake.binDir), 0, "the startup probe child is reaped");
  assert.equal(existsSync(serverFile), false);
});

test("terminal management during reconnect uses CLI lookup instead of the stale unified cache", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const pidFile = join(root, "reconnect-cache.pid");
  const env = fake.env({
    ...cleanEnv(),
    FAKE_HC_CONNECT_EVENTS: "1",
    FAKE_HC_CONNECT_PID_FILE: pidFile,
  });
  fake.update(state => {
    state.terminals.push({ address: "t-gone", name: "gone-one", agent: "pi", cwd: home, state: "live", cols: 80, rows: 24, labels: {} });
  });
  const { controller, info } = await startController(t, {
    home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env,
  });
  const connectPid = await waitForPid(pidFile);
  t.after(() => { if (processAlive(connectPid)) { try { process.kill(connectPid, "SIGKILL"); } catch { /* exited */ } } });
  process.kill(connectPid, "SIGKILL");
  await waitForProcessExit(connectPid, 2000);
  await new Promise(resolvePromise => setTimeout(resolvePromise, 20));
  fake.update(state => {
    state.terminals = state.terminals.filter((terminal: { address: string }) => terminal.address !== "t-gone");
  });
  const response = await request(info, "/api/terminals/kill", {
    method: "POST", headers: { Origin: info.url, "Sec-Fetch-Site": "same-origin" }, body: JSON.stringify({ id: "t-gone" }),
  });
  assert.equal(response.status, 404, "CLI lookup during reconnect must report the removed terminal instead of trusting stale cache");
  await controller.stop();
});

test("session leases acquired during reconnect are not reclaimed from the stale unified cache", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const pidFile = join(root, "reconnect-lease.pid");
  const env = fake.env({
    ...cleanEnv(),
    FAKE_HC_CONNECT_EVENTS: "1",
    FAKE_HC_CONNECT_PID_FILE: pidFile,
  });
  fake.update(state => {
    state.terminals.push({ address: "t-old", name: "old-one", agent: "pi", cwd: home, state: "live", cols: 80, rows: 24, labels: {} });
  });
  const { controller, info } = await startController(t, {
    home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, sessionSweepIntervalMs: 40, env,
  });
  const connectPid = await waitForPid(pidFile);
  t.after(() => { if (processAlive(connectPid)) { try { process.kill(connectPid, "SIGKILL"); } catch { /* exited */ } } });
  process.kill(connectPid, "SIGKILL");
  await waitForProcessExit(connectPid, 2000);
  await new Promise(resolvePromise => setTimeout(resolvePromise, 20));
  fake.update(state => {
    state.terminals.push({ address: "t-new-lease", name: "new-lease", agent: "pi", cwd: home, state: "live", cols: 80, rows: 24, labels: {} });
  });
  const acquired = await request(info, "/api/sessions/acquire", {
    method: "POST", body: JSON.stringify({ sessionId: "s-reconnect", hcTerminal: "t-new-lease", home }),
  });
  assert.equal(acquired.status, 200);
  await new Promise(resolvePromise => setTimeout(resolvePromise, 140));
  const health = await request(info, "/api/health").then(response => response.json());
  assert.equal(health.activeSessions, 1, "reconnect-window leases must be checked against live CLI state, not the stale snapshot");
  await controller.stop();
});

test("terminal stream lookup during reconnect uses CLI instead of the stale unified cache", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const pidFile = join(root, "reconnect-stream.pid");
  const env = fake.env({
    ...cleanEnv(),
    FAKE_HC_CONNECT_EVENTS: "1",
    FAKE_HC_CONNECT_PID_FILE: pidFile,
  });
  fake.update(state => {
    state.terminals.push({ address: "t-stream-gone", name: "stream-gone", agent: "pi", cwd: home, state: "live", cols: 80, rows: 24, labels: {} });
  });
  const { controller, info } = await startController(t, {
    home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env,
  });
  const connectPid = await waitForPid(pidFile);
  t.after(() => { if (processAlive(connectPid)) { try { process.kill(connectPid, "SIGKILL"); } catch { /* exited */ } } });
  process.kill(connectPid, "SIGKILL");
  await waitForProcessExit(connectPid, 2000);
  await new Promise(resolvePromise => setTimeout(resolvePromise, 20));
  fake.update(state => {
    state.terminals = state.terminals.filter((terminal: { address: string }) => terminal.address !== "t-stream-gone");
  });
  const response = await request(info, "/api/terminals/stream?id=t-stream-gone&mode=observe");
  assert.equal(response.status, 404, "reconnect-window stream lookup must report the removed terminal from CLI state");
  await controller.stop();
});
