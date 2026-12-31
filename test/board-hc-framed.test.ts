import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import {
  createHcFrameDecoder, decodeResizePayload, encodeCreditPayload, encodeHcFrame,
  encodeResizePayload, HC_FRAME_CLOSE, HC_FRAME_CREDIT, HC_FRAME_DATA,
  HC_FRAME_FOCUS, HC_FRAME_HEADER_BYTES, HC_FRAME_RESIZE, HcFramedAttachSession, HcFramedClient,
  type HcEventNotification, type HcEventSnapshot,
} from "@herdr-bots/hc";
import { hcTerminalsByAnyLabel } from "@herdr-bots/hc/cli";
import { hcBoardTerminals } from "@herdr-bots/board/client/discovery";
import { PACKAGE_ROOT } from "@herdr-bots/bots/workspace";
import { installFakeHc } from "./support/fake-hc.mjs";

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "hb-hc-framed-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return { root };
}

function cleanEnv(base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base };
  const port = base.BOTS_BOARD_PORT;
  for (const key of Object.keys(env)) {
    if (/^BOTS_/i.test(key) || key === "HERDR_BOTS_HOME" || /^HC_/i.test(key) || /^FAKE_HC_/i.test(key)) delete env[key];
  }
  if (port) env.BOTS_BOARD_PORT = port;
  return env;
}

function fakeEnv(fake: ReturnType<typeof installFakeHc>, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  return fake.env({ ...cleanEnv(), ...extra });
}

async function waitFor(predicate: () => boolean | Promise<boolean>, timeoutMs = 4000, label = "condition"): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await predicate()) return;
    await new Promise(resolvePromise => setTimeout(resolvePromise, 20));
  }
  throw new Error(`timed out waiting for ${label}`);
}

function processAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function waitForPidChange(pidFile: string, previousPid: number, timeoutMs = 3000): Promise<number> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const raw = readFileSync(pidFile, "utf8").trim();
      if (/^\d+$/.test(raw) && Number(raw) !== previousPid) return Number(raw);
    } catch { /* not written yet */ }
    await new Promise(resolvePromise => setTimeout(resolvePromise, 20));
  }
  throw new Error(`timed out waiting for pid change in ${pidFile} after ${previousPid}`);
}

async function waitPidExit(pid: number, timeoutMs = 4000): Promise<void> {
  await waitFor(() => !processAlive(pid), timeoutMs, `process ${pid} exit`);
}

function waitForPidFile(pidFile: string, timeoutMs = 3000): number {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (existsSync(pidFile)) {
      const raw = readFileSync(pidFile, "utf8").trim();
      if (/^\d+$/.test(raw)) return Number(raw);
    }
    // The fake hc writes its pid synchronously; keep this helper async-friendly via busy short sleep.
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
  }
  throw new Error(`timed out waiting for pid file ${pidFile}`);
}

test("Board discovery combines background and foreground labels once per terminal", t => {
  const { root } = fixture(t);
  const fake = installFakeHc(root);
  fake.update(state => state.terminals.push(
    { address: "t1", labels: { kind: "board" } },
    { address: "t2", labels: { kind: "board", board_mode: "foreground" } },
    { address: "t3", labels: { kind: "agent", board_mode: "foreground" } },
    { address: "t4", labels: { kind: "agent" } },
  ));
  const options = { env: fakeEnv(fake) };
  assert.deepEqual(hcBoardTerminals(options)?.map(t => t.address), ["t1", "t2", "t3"]);
  assert.deepEqual(hcTerminalsByAnyLabel(["kind=agent"], options)?.map(t => t.address), ["t3", "t4"]);
});

test("frame encoder/decoder round-trips headers, split buffers and all frame kinds", () => {
  assert.equal(HC_FRAME_DATA, 0);
  assert.equal(HC_FRAME_CREDIT, 1);
  assert.equal(HC_FRAME_CLOSE, 2);
  assert.equal(HC_FRAME_RESIZE, 3);
  assert.equal(HC_FRAME_FOCUS, 4);
  assert.equal(HC_FRAME_HEADER_BYTES, 9);

  const frames = [
    encodeHcFrame(0, HC_FRAME_DATA, Buffer.from("{\"jsonrpc\":\"2.0\"}")),
    encodeHcFrame(1, HC_FRAME_CREDIT, encodeCreditPayload(256 * 1024)),
    encodeHcFrame(1, HC_FRAME_RESIZE, encodeResizePayload(120, 40)),
    encodeHcFrame(1, HC_FRAME_FOCUS, Buffer.alloc(0)),
    encodeHcFrame(1, HC_FRAME_CLOSE, Buffer.alloc(0)),
  ];
  const wire = Buffer.concat(frames);
  assert.equal(wire.readUInt32LE(0), 0);
  assert.equal(wire.readUInt8(4), HC_FRAME_DATA);
  assert.equal(wire.readUInt32LE(5), frames[0].length - 9);

  for (let split = 1; split < wire.length; split += 1) {
    const decoder = createHcFrameDecoder();
    const first = decoder.push(wire.subarray(0, split));
    const second = decoder.push(wire.subarray(split));
    const decoded = [...first, ...second];
    assert.equal(decoded.length, frames.length, `split at byte ${split}`);
    assert.equal(decoded[0].channel, 0);
    assert.equal(decoded[0].kind, HC_FRAME_DATA);
    assert.deepEqual(decoded[0].payload, Buffer.from("{\"jsonrpc\":\"2.0\"}"));
    assert.equal(decoded[1].channel, 1);
    assert.equal(decoded[1].kind, HC_FRAME_CREDIT);
    assert.equal(decoded[1].payload.readUInt32LE(0), 256 * 1024);
    assert.deepEqual(decodeResizePayload(decoded[2].payload), { cols: 120, rows: 40 });
    assert.equal(decoded[3].kind, HC_FRAME_FOCUS);
    assert.equal(decoded[4].kind, HC_FRAME_CLOSE);
    assert.equal(decoder.pendingBytes(), 0);
  }

  const byteDecoder = createHcFrameDecoder();
  const oneByOne = [];
  for (let index = 0; index < wire.length; index += 1) oneByOne.push(...byteDecoder.push(wire.subarray(index, index + 1)));
  assert.equal(oneByOne.length, frames.length);
  assert.equal(byteDecoder.pendingBytes(), 0);

  assert.equal(decodeResizePayload(Buffer.alloc(3)), null);
  assert.throws(() => encodeResizePayload(-1, 24), RangeError);
  assert.throws(() => encodeResizePayload(80, 70000), RangeError);
  assert.throws(() => encodeCreditPayload(-5), RangeError);
  assert.throws(() => encodeHcFrame(-1, 0), RangeError);
});

test("HcFramedAttachSession performs the framed handshake, attach, input/credit, resize, close and detach", async t => {
  const { root } = fixture(t);
  const fake = installFakeHc(root);
  const inputFile = join(root, "session-input.log");
  const pidFile = join(root, "session.pid");
  const env = fakeEnv(fake, {
    FAKE_HC_CONNECT_ECHO: "1",
    FAKE_HC_CONNECT_INITIAL: "READY\r\n",
    FAKE_HC_CONNECT_INPUT_FILE: inputFile,
    FAKE_HC_CONNECT_PID_FILE: pidFile,
    FAKE_HC_CONNECT_RESIZE_NOTIFY: "1",
  });
  fake.update(state => {
    state.terminals.push({ address: "t-frame", name: "framed-one", cwd: root, state: "live", cols: 90, rows: 28, labels: {} });
  });
  const session = new HcFramedAttachSession({ env });
  const data: Buffer[] = [];
  const resizes: Array<{ cols: number; rows: number }> = [];
  const closes: unknown[] = [];
  const errors: Error[] = [];
  const result = await session.attach({ terminal: "t-frame", cols: 100, rows: 30, history: 120, observe: false, resizeNotifications: true });
  session.on("data", (chunk: Buffer) => data.push(chunk));
  session.on("resize", (size: { cols: number; rows: number }) => resizes.push(size));
  session.on("close", (info: unknown) => closes.push(info));
  session.on("error", (error: Error) => errors.push(error));

  assert.equal(result.channel, 1);
  assert.equal(result.cols, 100);
  assert.equal(result.rows, 30);
  assert.equal(result.automaticInput, true);
  assert.equal(result.resizeNotifications, false);
  const fakeTerminal = () => fake.readState().terminals.find((entry: { address: string }) => entry.address === "t-frame");
  assert.equal(fakeTerminal().cols, 100);
  assert.equal(fakeTerminal().rows, 30);
  const connectPid = waitForPidFile(pidFile);
  t.after(() => { if (processAlive(connectPid)) { try { process.kill(connectPid, "SIGKILL"); } catch { /* exited */ } } });

  await waitFor(() => Buffer.concat(data).toString("utf8").includes("READY"), 3000, "initial framed data");
  assert.equal(session.sendInput(Buffer.from("hello 世界")), true);
  await waitFor(() => Buffer.concat(data).toString("utf8").includes("ECHO:hello 世界"), 3000, "echo data");
  assert.equal(readFileSync(inputFile, "utf8"), "hello 世界");
  await waitFor(() => fake.logs().some(entry => entry.cmd === "connect-frame" && entry.kind === HC_FRAME_CREDIT), 3000, "credit frame");
  const creditFrames = fake.logs().filter(entry => entry.cmd === "connect-frame" && entry.kind === HC_FRAME_CREDIT);
  const creditSizes = creditFrames.map(entry => Buffer.from(entry.data, "base64").readUInt32LE(0));
  assert.ok(creditSizes.includes(Buffer.byteLength("READY\r\n")), "credit must replenish the consumed DATA payload bytes");

  assert.equal(session.sendResize(120, 40), true);
  await waitFor(() => resizes.length > 0, 3000, "resize notification");
  assert.deepEqual(resizes[0], { cols: 120, rows: 40 });
  await waitFor(() => fakeTerminal().cols === 120 && fakeTerminal().rows === 40, 3000, "fake terminal resize");
  assert.equal(errors.length, 0);

  assert.equal(session.detach(), true);
  assert.equal(session.sendInput(Buffer.from("late")), false);
  assert.equal(session.sendResize(80, 24), false);
  assert.equal(session.detach(), false);
  await waitFor(() => closes.length > 0, 3000, "close frame");
  assert.deepEqual((closes[0] as { graceful: boolean }).graceful, true);
  const loggedFrames = fake.logs().filter(entry => entry.cmd === "connect-frame");
  assert.ok(loggedFrames.some(entry => entry.kind === HC_FRAME_DATA && entry.channel === 1));
  assert.ok(loggedFrames.some(entry => entry.kind === HC_FRAME_RESIZE && entry.channel === 1));
  assert.ok(loggedFrames.some(entry => entry.kind === HC_FRAME_CLOSE && entry.channel === 1));
  await session.terminate({ detachWaitMs: 50, killGraceMs: 100 });
  assert.equal(session.child, null);
  await waitPidExit(connectPid);
});

test("HcFramedAttachSession reports handshake, framed-mode and attach errors cleanly", async t => {
  const { root } = fixture(t);
  const fake = installFakeHc(root);
  fake.update(state => {
    state.terminals.push(
      { address: "t-err", name: "error-one", cwd: root, state: "live", cols: 80, rows: 24, labels: {} },
      { address: "t-fin", name: "finished-one", cwd: root, state: "finished", cols: 80, rows: 24, labels: {} },
    );
  });

  async function expectAttachFailure(extra: Record<string, string>, terminal: string, pattern: RegExp) {
    const env = fakeEnv(fake, extra);
    const session = new HcFramedAttachSession({ env, handshakeTimeoutMs: 1500, requestTimeoutMs: 1500 });
    await assert.rejects(
      session.attach({ terminal, cols: 80, rows: 24, history: 10 }),
      pattern,
    );
    const child = session.child;
    await session.terminate({ detachWaitMs: 50, killGraceMs: 100 });
    assert.equal(session.child, null);
    if (child?.pid) await waitPidExit(child.pid, 2000);
  }

  await expectAttachFailure({ FAKE_HC_CONNECT_FAIL: "1" }, "t-err", /exited|unsupported/i);
  await expectAttachFailure({ FAKE_HC_CONNECT_NO_FRAMED: "1" }, "t-err", /framed/i);
  await expectAttachFailure({ FAKE_HC_CONNECT_NO_FRAMED: "1", FAKE_HC_CONNECT_IGNORE_TERM: "1" }, "t-err", /framed/i);
  await expectAttachFailure({ FAKE_HC_CONNECT_ATTACH_ERROR: "finished", FAKE_HC_CONNECT_IGNORE_TERM: "1" }, "t-err", /finished/i);
  await expectAttachFailure({}, "t-fin", /finished/i);
  await expectAttachFailure({}, "missing-terminal", /not_found/i);

  // A missing hc binary rejects rather than hangs or crashes.
  const missing = new HcFramedAttachSession({ env: fakeEnv(fake, { PATH: join(root, "empty-bin") }), command: join(root, "no-such-hc") });
  await assert.rejects(missing.attach({ terminal: "t-err", cols: 80, rows: 24, history: 10 }), /no-such-hc|ENOENT/i);
  await missing.terminate({ killGraceMs: 50 });
  assert.equal(missing.child, null);
});

test("HcFramedAttachSession terminate cancels an in-flight attach and reaps the child", async t => {
  const { root } = fixture(t);
  const fake = installFakeHc(root);
  const pidFile = join(root, "hang.pid");
  const env = fakeEnv(fake, {
    FAKE_HC_CONNECT_HANG_HANDSHAKE: "1",
    FAKE_HC_CONNECT_IGNORE_TERM: "1",
    FAKE_HC_CONNECT_PID_FILE: pidFile,
  });
  fake.update(state => {
    state.terminals.push({ address: "t-hang", name: "hang-one", cwd: root, state: "live", cols: 80, rows: 24, labels: {} });
  });
  const session = new HcFramedAttachSession({ env, handshakeTimeoutMs: 5000, requestTimeoutMs: 5000 });
  const attachPromise = session.attach({ terminal: "t-hang", cols: 80, rows: 24, history: 10 });
  const connectPid = waitForPidFile(pidFile);
  const termination = session.terminate({ detachWaitMs: 100, killGraceMs: 120 });
  await assert.rejects(attachPromise, /terminated/i);
  await termination;
  assert.equal(session.child, null);
  await waitPidExit(connectPid, 3000);
});

const hasHc = (() => {
  try {
    return spawnSync(process.platform === "win32" ? "where" : "which", ["hc"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).status === 0;
  } catch {
    return false;
  }
})();

test("real hc connect framed session echoes input, resizes the terminal and detaches cleanly", { skip: !hasHc ? "hc is absent from PATH" : false }, async t => {
  const { root } = fixture(t);
  const env = cleanEnv();
  const name = `hb-fr-${process.pid}-${Date.now().toString(36)}`.slice(0, 32).toLowerCase();
  const script = `let b="";process.stdin.setEncoding("utf8");process.stdin.on("data",d=>{b+=d;let i;while((i=b.indexOf("\\n"))>=0){const line=b.slice(0,i);b=b.slice(i+1);process.stdout.write("FRAMED_GOT:"+line+"\\r\\n");}});setInterval(()=>{},60000);`;
  const run = spawnSync("hc", ["run", "--bg", "--json", "--name", name, "--cwd", root, "--", process.execPath, "-e", script], {
    env, encoding: "utf8", timeout: 15000,
  });
  assert.equal(run.status, 0, `hc run failed: ${run.stderr}\n${run.stdout}`);
  const terminalId = JSON.parse(run.stdout).address as string;
  t.after(() => {
    spawnSync("hc", ["kill", terminalId], { env, timeout: 5000 });
    spawnSync("hc", ["rm", terminalId], { env, timeout: 5000 });
  });

  const session = new HcFramedAttachSession({ env, handshakeTimeoutMs: 4000, requestTimeoutMs: 5000 });
  const data: Buffer[] = [];
  let closeEvent: unknown = null;
  try {
    const result = await session.attach({ terminal: terminalId, cols: 100, rows: 30, history: 200, observe: false, resizeNotifications: true });
    assert.ok(result.channel >= 1);
    assert.equal(result.cols, 100);
    assert.equal(result.rows, 30);
    session.on("data", (chunk: Buffer) => data.push(chunk));
    session.on("close", (info: unknown) => { closeEvent = info; });
    session.on("error", () => { /* covered by assertions */ });

    assert.equal(session.sendInput(Buffer.from("hello real 世界\n")), true);
    await waitFor(() => Buffer.concat(data).toString("utf8").includes("FRAMED_GOT:hello real 世界"), 4000, "real hc echo");

    assert.equal(session.sendResize(120, 40), true);
    await waitFor(() => {
      const got = spawnSync("hc", ["get", terminalId, "--json"], { env, encoding: "utf8", timeout: 3000 });
      if (got.status !== 0) return false;
      const terminal = JSON.parse(got.stdout) as { cols?: number; rows?: number };
      return terminal.cols === 120 && terminal.rows === 40;
    }, 4000, "real terminal resize");

    assert.equal(session.detach(), true);
    await waitFor(() => closeEvent !== null, 3000, "real close frame");
    assert.equal((closeEvent as { graceful: boolean }).graceful, true);
    const live = spawnSync("hc", ["get", terminalId, "--json"], { env, encoding: "utf8", timeout: 3000 });
    assert.equal(live.status, 0, live.stderr);
    assert.equal((JSON.parse(live.stdout) as { state?: string }).state, "live");
  } finally {
    const child = session.child;
    if (child && child.exitCode === null && child.signalCode === null) {
      session.kill("SIGKILL");
      if (child.pid) await waitPidExit(child.pid, 3000);
    }
    session.dispose();
  }
});

function fakeConnectProcessCount(binDir: string): number {
  if (process.platform === "win32") return 0;
  const result = spawnSync("ps", ["-ww", "-eo", "pid=,args="], { encoding: "utf8" });
  if (result.status !== 0) return 0;
  return result.stdout.split("\n").filter(line =>
    line.includes(binDir) && /\bconnect\b/.test(line),
  ).length;
}

test("HcFramedClient fails initial subscribe promptly with child diagnostics when the child exits after hello", async t => {
  const { root } = fixture(t);
  const fake = installFakeHc(root);
  const env = fakeEnv(fake, {
    FAKE_HC_CONNECT_EVENTS: "1",
    FAKE_HC_CONNECT_EXIT_BEFORE_SUBSCRIBE_REPLY: "1",
  });
  fake.update(state => {
    state.terminals.push({ address: "t-sub-exit", name: "sub-exit", agent: "pi", cwd: root, state: "live", cols: 80, rows: 24, labels: {} });
  });
  const client = new HcFramedClient({ env, handshakeTimeoutMs: 1500, requestTimeoutMs: 1500 });
  t.after(async () => { await client.close().catch(() => undefined); });
  const started = Date.now();
  await assert.rejects(client.start(), /exited before subscribe.*code 1.*fake subscribe crash/i);
  assert.ok(Date.now() - started < 800, "initial subscribe failure must reject from the child exit instead of waiting for the request timeout");
  assert.equal(client.isSubscribed(), false);
  assert.equal(client.child, null);
});

test("HcFramedClient reaps live children from failed reconnect attempts before retrying", async t => {
  const { root } = fixture(t);
  const fake = installFakeHc(root);
  const pidFile = join(root, "reconnect-cleanup.pid");
  const env = fakeEnv(fake, {
    FAKE_HC_CONNECT_EVENTS: "1",
    FAKE_HC_CONNECT_PID_FILE: pidFile,
  });
  fake.update(state => {
    state.terminals.push({ address: "t-reap", name: "reap-one", agent: "pi", cwd: root, state: "live", cols: 80, rows: 24, labels: {} });
  });
  const client = new HcFramedClient({
    env, reconnectMinMs: 60, reconnectMaxMs: 120, handshakeTimeoutMs: 140, requestTimeoutMs: 140,
    detachWaitMs: 60, killGraceMs: 80, killWaitMs: 160,
  });
  t.after(async () => { await client.close().catch(() => undefined); });
  const snapshots: HcEventSnapshot[] = [];
  client.on("snapshot", (snapshot: HcEventSnapshot) => snapshots.push(snapshot));
  await client.start();
  const initialPid = waitForPidFile(pidFile);
  t.after(() => { if (processAlive(initialPid)) { try { process.kill(initialPid, "SIGKILL"); } catch { /* exited */ } } });

  // A reconnect attempt whose subscribe times out leaves a live child unless it is reaped.
  env.FAKE_HC_CONNECT_HANG_SUBSCRIBE = "1";
  process.kill(initialPid, "SIGKILL");
  await waitPidExit(initialPid, 2000);
  const subscribeHangPid = await waitForPidChange(pidFile, initialPid, 2500);
  t.after(() => { if (processAlive(subscribeHangPid)) { try { process.kill(subscribeHangPid, "SIGKILL"); } catch { /* exited */ } } });
  await waitPidExit(subscribeHangPid, 2500);
  delete env.FAKE_HC_CONNECT_HANG_SUBSCRIBE;
  await waitFor(() => client.isSubscribed() && snapshots.length >= 2, 4000, "reconnect after subscribe timeout");
  const afterSubscribePid = waitForPidFile(pidFile);
  assert.notEqual(afterSubscribePid, subscribeHangPid);
  assert.equal(processAlive(afterSubscribePid), true);

  // A reconnect attempt whose hello handshake times out must reap that child as well.
  env.FAKE_HC_CONNECT_HANG_HANDSHAKE = "1";
  process.kill(afterSubscribePid, "SIGKILL");
  await waitPidExit(afterSubscribePid, 2000);
  const handshakeHangPid = await waitForPidChange(pidFile, afterSubscribePid, 2500);
  t.after(() => { if (processAlive(handshakeHangPid)) { try { process.kill(handshakeHangPid, "SIGKILL"); } catch { /* exited */ } } });
  await waitPidExit(handshakeHangPid, 2500);
  delete env.FAKE_HC_CONNECT_HANG_HANDSHAKE;
  await waitFor(() => client.isSubscribed() && snapshots.length >= 3, 4000, "reconnect after handshake timeout");
  const finalPid = waitForPidFile(pidFile);
  assert.notEqual(finalPid, handshakeHangPid);
  assert.equal(processAlive(finalPid), true);
  assert.equal(processAlive(subscribeHangPid), false);
  assert.equal(processAlive(handshakeHangPid), false);
  assert.equal(fakeConnectProcessCount(fake.binDir), 1, "only the current reconnected child remains alive");
  await client.close();
  await waitPidExit(finalPid, 2000);
  assert.equal(fakeConnectProcessCount(fake.binDir), 0);
});

test("HcFramedClient abortInitialConnect rejects a pending subscribe and ignores late subscribe replies", async t => {
  const { root } = fixture(t);
  const fake = installFakeHc(root);
  const env = fakeEnv(fake, {
    FAKE_HC_CONNECT_EVENTS: "1",
    FAKE_HC_CONNECT_SUBSCRIBE_DELAY_MS: "140",
    FAKE_HC_CONNECT_IGNORE_TERM: "1",
  });
  fake.update(state => {
    state.terminals.push({ address: "t-late-sub", name: "late-sub", agent: "pi", cwd: root, state: "live", cols: 80, rows: 24, labels: {} });
  });
  const client = new HcFramedClient({ env, handshakeTimeoutMs: 500, requestTimeoutMs: 500, killGraceMs: 240, killWaitMs: 160 });
  t.after(async () => { await client.close().catch(() => undefined); });
  const snapshots: HcEventSnapshot[] = [];
  client.on("snapshot", (snapshot: HcEventSnapshot) => snapshots.push(snapshot));
  const startPromise = client.start();
  await new Promise(resolvePromise => setTimeout(resolvePromise, 30));
  await client.abortInitialConnect();
  await assert.rejects(startPromise, /cancel|closed|abort/i);
  await new Promise(resolvePromise => setTimeout(resolvePromise, 180));
  assert.equal(snapshots.length, 0, "late subscribe replies after abort must not activate unified state");
  assert.equal(client.isSubscribed(), false);
  assert.equal(client.currentState(), "closed");
  assert.equal(client.child, null);
  assert.equal(fakeConnectProcessCount(fake.binDir), 0);
});

test("HcFramedClient emits the subscribe snapshot before events arriving in the same stdout chunk", async t => {
  const { root } = fixture(t);
  const fake = installFakeHc(root);
  const env = fakeEnv(fake, {
    FAKE_HC_CONNECT_EVENTS: "1",
    FAKE_HC_CONNECT_SUBSCRIBE_IMMEDIATE_EVENT: "1",
  });
  fake.update(state => {
    state.terminals.push({ address: "t-snap-base", name: "snap-base", agent: "pi", cwd: root, state: "live", cols: 80, rows: 24, labels: {} });
  });
  const client = new HcFramedClient({ env });
  t.after(async () => { await client.close().catch(() => undefined); });
  const order: string[] = [];
  client.on("snapshot", (snapshot: HcEventSnapshot) => order.push(`snapshot:${snapshot.terminals.map(entry => entry.address).join(",")}`));
  client.on("event", (notification: HcEventNotification) => order.push(`event:${notification.type}:${notification.terminal}`));
  await client.start();
  await waitFor(() => order.some(entry => entry === "event:created:t-immediate"), 2000, "immediate event");
  assert.equal(order[0], "snapshot:t-snap-base");
  assert.equal(order[1], "event:created:t-immediate", "snapshot must precede events decoded from the same stdout chunk");
  await client.close();
});

test("HcFramedClient closes orphaned attach channels after late replies to aborted or timed out attaches", async t => {
  for (const mode of ["abort", "timeout"] as const) {
    const { root } = fixture(t);
    const fake = installFakeHc(root);
    const env = fakeEnv(fake, {
      FAKE_HC_CONNECT_EVENTS: "1",
      FAKE_HC_CONNECT_ATTACH_DELAY_MS: "160",
      FAKE_HC_CONNECT_INITIAL: "ORPHAN_READY\r\n",
    });
    fake.update(state => {
      state.terminals.push({ address: "t-orphan", name: "orphan-one", agent: "pi", cwd: root, state: "live", cols: 90, rows: 28, labels: {} });
    });
    const client = new HcFramedClient({ env, requestTimeoutMs: 2000 });
    t.after(async () => { await client.close().catch(() => undefined); });
    await client.start();
    const controller = new AbortController();
    const attachPromise = client.attach(
      { terminal: "t-orphan", cols: 100, rows: 30, history: 10, observe: false },
      { signal: controller.signal, timeoutMs: mode === "timeout" ? 80 : 2000 },
    );
    if (mode === "abort") {
      await waitFor(() => fake.logs().some(entry => entry.cmd === "connect-attach"), 1000, "attach request sent");
      controller.abort();
      await assert.rejects(attachPromise, /aborted/i);
    } else {
      await assert.rejects(attachPromise, /timed out/i);
    }
    const attachLog = fake.logs().find(entry => entry.cmd === "connect-attach");
    assert.ok(attachLog, `${mode}: attach request reached the core`);
    const channel = Number(attachLog.channel);
    await waitFor(() => fake.logs().some(entry => entry.cmd === "connect-frame" && entry.kind === HC_FRAME_CLOSE && entry.channel === channel),
      3000, `${mode}: late attach reply must be closed`);
    await waitFor(() => fake.logs().some(entry => entry.cmd === "connect-frame" && entry.kind === HC_FRAME_CREDIT && entry.channel === channel),
      3000, `${mode}: orphan DATA must be credited`);
    await waitFor(() => {
      const terminal = fake.readState().terminals.find((entry: { address: string }) => entry.address === "t-orphan");
      return terminal.cols === 90 && terminal.rows === 28;
    }, 3000, `${mode}: closing the orphan restores terminal dimensions`);
    assert.equal(client.isSubscribed(), true, `${mode}: shared connection stays healthy`);
    await client.close();
  }
});

test("HcFramedClient multiplexes concurrent RPCs, events and multiple attach channels on one connect process", async t => {
  const { root } = fixture(t);
  const fake = installFakeHc(root);
  const pidFile = join(root, "unified.pid");
  const env = fakeEnv(fake, {
    FAKE_HC_CONNECT_EVENTS: "1",
    FAKE_HC_CONNECT_ECHO: "1",
    FAKE_HC_CONNECT_INITIAL: "READY\r\n",
    FAKE_HC_CONNECT_RESIZE_NOTIFY: "1",
    FAKE_HC_CONNECT_PID_FILE: pidFile,
    FAKE_HC_CONNECT_HEARTBEAT_MS: "80",
  });
  fake.update(state => {
    state.terminals.push(
      { address: "t-a", name: "alpha", agent: "pi", cwd: root, state: "live", cols: 90, rows: 28, labels: { bot: "a" }, output: "alpha output" },
      { address: "t-b", name: "beta", agent: "pi", cwd: root, state: "live", cols: 91, rows: 29, labels: {}, output: "beta output" },
    );
  });
  const client = new HcFramedClient({ env, reconnectMinMs: 60, reconnectMaxMs: 200, detachWaitMs: 80, killGraceMs: 120 });
  t.after(async () => { await client.close().catch(() => undefined); });
  const snapshots: HcEventSnapshot[] = [];
  const events: HcEventNotification[] = [];
  const misses: HcEventSnapshot[] = [];
  let heartbeats = 0;
  client.on("snapshot", (snapshot: HcEventSnapshot) => snapshots.push(snapshot));
  client.on("event", (notification: HcEventNotification) => events.push(notification));
  client.on("missed", (snapshot: HcEventSnapshot) => misses.push(snapshot));
  client.on("heartbeat", () => { heartbeats += 1; });

  const initial = await client.start();
  assert.equal(client.isSubscribed(), true);
  assert.equal(initial.terminals.length, 2);
  assert.equal(snapshots.length, 1);
  assert.equal(fake.logs().filter(entry => entry.cmd === "connect").length, 1, "one connect child serves the whole client");
  const connectPid = waitForPidFile(pidFile);
  t.after(() => { if (processAlive(connectPid)) { try { process.kill(connectPid, "SIGKILL"); } catch { /* exited */ } } });

  const [readA, readB, getB, listed] = await Promise.all([
    client.request("terminal.read", { terminal: "t-a", lines: 10 }),
    client.request("terminal.read", { terminal: "t-b", lines: 10 }),
    client.request("terminal.get", { terminal: "t-b" }),
    client.request("terminal.list", { all: true }),
  ]);
  assert.match(String((readA as { text?: string }).text), /alpha output/);
  assert.match(String((readB as { text?: string }).text), /beta output/);
  assert.equal((getB as { address?: string }).address, "t-b");
  assert.equal((listed as { terminals?: unknown[] }).terminals?.length, 2);
  assert.equal(fake.logs().filter(entry => entry.cmd === "connect-read").length, 2);

  fake.update(state => {
    state.terminals.push({ address: "t-new", name: "new-one", agent: "pi", cwd: root, state: "live", cols: 88, rows: 26, labels: {} });
  });
  await waitFor(() => events.some(entry => entry.type === "created" && entry.terminal === "t-new"), 3000, "created event");
  fake.update(state => {
    const terminal = state.terminals.find(entry => entry.address === "t-new");
    terminal.status = { app: "pi", state: "working" };
    terminal.labels = { bot: "updated" };
    terminal.turn = 2;
    terminal.title = "new title";
    terminal.cols = 100;
    terminal.rows = 30;
  });
  await waitFor(() => ["status", "labels", "turn", "title", "size"].every(type => events.some(entry => entry.terminal === "t-new" && entry.type === type)),
    3000, "incremental events");
  await waitFor(() => heartbeats > 0, 3000, "heartbeat notification");

  const dataA: Buffer[] = [];
  const dataB: Buffer[] = [];
  const resizesB: Array<{ cols: number; rows: number }> = [];
  const closesA: unknown[] = [];
  const observeA = await client.attach({ terminal: "t-a", cols: 90, rows: 28, history: 10, observe: true });
  observeA.on("data", (chunk: Buffer) => dataA.push(chunk));
  observeA.on("close", (info: unknown) => closesA.push(info));
  const interactiveB = await client.attach({ terminal: "t-b", cols: 100, rows: 30, history: 10, observe: false, resizeNotifications: true });
  interactiveB.on("data", (chunk: Buffer) => dataB.push(chunk));
  interactiveB.on("resize", (size: { cols: number; rows: number }) => resizesB.push(size));
  assert.ok(observeA.channel >= 1);
  assert.ok(interactiveB.channel >= 1);
  assert.notEqual(observeA.channel, interactiveB.channel);
  await waitFor(() => Buffer.concat(dataA).toString("utf8").includes("READY") && Buffer.concat(dataB).toString("utf8").includes("READY"),
    3000, "initial data on both attach channels");
  assert.equal(fake.logs().filter(entry => entry.cmd === "connect").length, 1, "attaches reuse the single connect child");
  assert.equal(fake.logs().filter(entry => entry.cmd === "connect-attach").length, 2);

  assert.equal(interactiveB.sendInput(Buffer.from("only-b")), true);
  await waitFor(() => Buffer.concat(dataB).toString("utf8").includes("ECHO:only-b"), 3000, "echo on interactive channel");
  assert.equal(Buffer.concat(dataA).toString("utf8").includes("ECHO:only-b"), false, "input must stay on its own channel");
  assert.equal(interactiveB.sendResize(120, 40), true);
  await waitFor(() => resizesB.length > 0, 3000, "resize notification");
  assert.deepEqual(resizesB[0], { cols: 120, rows: 40 });
  await waitFor(() => {
    const terminal = fake.readState().terminals.find((entry: { address: string }) => entry.address === "t-b");
    return terminal.cols === 120 && terminal.rows === 40;
  }, 3000, "fake terminal resized");
  await waitFor(() => fake.logs().filter(entry => entry.cmd === "connect-frame" && entry.kind === HC_FRAME_CREDIT && entry.channel === interactiveB.channel).length > 0,
    3000, "attach credit frame");

  assert.equal(observeA.detach(), true);
  await waitFor(() => closesA.length > 0, 3000, "observe channel close");
  assert.deepEqual((closesA[0] as { graceful: boolean }).graceful, true);
  assert.equal(client.isSubscribed(), true, "closing one attach channel keeps the shared connection");
  assert.equal(interactiveB.isDetached, false);
  assert.equal(interactiveB.sendInput(Buffer.from("still-alive")), true);
  await waitFor(() => Buffer.concat(dataB).toString("utf8").includes("ECHO:still-alive"), 3000, "remaining channel keeps working");
  assert.equal(interactiveB.detach(), true);
  await waitFor(() => fake.logs().some(entry => entry.cmd === "connect-frame" && entry.kind === HC_FRAME_CLOSE && entry.channel === observeA.channel), 3000, "observe CLOSE frame logged");
  await waitFor(() => fake.logs().some(entry => entry.cmd === "connect-frame" && entry.kind === HC_FRAME_CLOSE && entry.channel === interactiveB.channel), 3000, "interactive CLOSE frame logged");

  fake.update(state => {
    state.missedToken = 1;
    const terminal = state.terminals.find(entry => entry.address === "t-a");
    terminal.cols = 130;
    terminal.rows = 44;
    state.staleEventToken = 1;
    state.staleEventSeq = 1;
    state.staleEvent = {
      type: "created",
      terminal: "t-stale",
      data: { address: "t-stale", name: "stale-one", cwd: root, state: "live", cols: 80, rows: 24, labels: {} },
    };
  });
  await waitFor(() => misses.length > 0, 3000, "missed snapshot");
  const missedA = misses[misses.length - 1].terminals.find(terminal => terminal.address === "t-a") as { cols?: number; rows?: number };
  assert.equal(missedA.cols, 130);
  assert.equal(missedA.rows, 44);
  await new Promise(resolvePromise => setTimeout(resolvePromise, 160));
  assert.equal(events.some(entry => entry.terminal === "t-stale"), false, "events at or below the missed snapshot seq must be ignored");
  fake.update(state => {
    const terminal = state.terminals.find(entry => entry.address === "t-a");
    terminal.title = "after-missed";
  });
  await waitFor(() => events.some(entry => entry.terminal === "t-a" && entry.type === "title"), 3000, "event above missed seq");

  await client.close();
  assert.equal(client.child, null);
  assert.equal(client.currentState(), "closed");
  await waitPidExit(connectPid, 3000);
  assert.equal(fakeConnectProcessCount(fake.binDir), 0);
});

test("HcFramedClient receives events.subscribe notifications on channel 0 when the core assigns channel 0", async t => {
  const { root } = fixture(t);
  const fake = installFakeHc(root);
  const env = fakeEnv(fake, { FAKE_HC_CONNECT_EVENTS: "1", FAKE_HC_CONNECT_EVENTS_CHANNEL: "0" });
  fake.update(state => {
    state.terminals.push({ address: "t-zero", name: "zero-one", agent: "pi", cwd: root, state: "live", cols: 80, rows: 24, labels: {} });
  });
  const client = new HcFramedClient({ env });
  t.after(async () => { await client.close().catch(() => undefined); });
  const events: HcEventNotification[] = [];
  client.on("event", (notification: HcEventNotification) => events.push(notification));
  const initial = await client.start();
  assert.equal(initial.terminals.length, 1);
  fake.update(state => {
    state.terminals.push({ address: "t-zero-new", name: "zero-new", agent: "pi", cwd: root, state: "live", cols: 80, rows: 24, labels: {} });
  });
  await waitFor(() => events.some(entry => entry.type === "created" && entry.terminal === "t-zero-new"), 3000, "channel 0 event notification");
  await waitFor(() => fake.logs().some(entry => entry.cmd === "connect-frame" && entry.channel === 0 && entry.kind === HC_FRAME_CREDIT), 3000, "channel 0 event credit");
  await client.close();
  assert.equal(client.child, null);
});

test("HcFramedClient resolves concurrent attaches after initial subscribe and rejects public requests while connecting", async t => {
  const { root } = fixture(t);
  const fake = installFakeHc(root);
  const env = fakeEnv(fake, {
    FAKE_HC_CONNECT_EVENTS: "1",
    FAKE_HC_CONNECT_HELLO_DELAY_MS: "120",
    FAKE_HC_CONNECT_INITIAL: "READY\r\n",
  });
  fake.update(state => {
    state.terminals.push({ address: "t-early", name: "early-one", agent: "pi", cwd: root, state: "live", cols: 80, rows: 24, labels: {} });
  });
  const client = new HcFramedClient({ env, handshakeTimeoutMs: 2000, requestTimeoutMs: 2000 });
  t.after(async () => { await client.close().catch(() => undefined); });
  const startPromise = client.start();
  assert.equal(client.isConnecting(), true);
  await assert.rejects(client.request("terminal.get", { terminal: "t-early" }), /not subscribed|not connected/i);
  const data: Buffer[] = [];
  const attachPromise = client.attach({ terminal: "t-early", cols: 90, rows: 28, history: 10, observe: true }).then(session => {
    session.on("data", (chunk: Buffer) => data.push(chunk));
    return session;
  });
  const [snapshot, session] = await Promise.all([startPromise, attachPromise]);
  assert.equal(snapshot.terminals.length, 1);
  assert.equal(session.cols, 90);
  assert.equal(session.rows, 28);
  await waitFor(() => Buffer.concat(data).toString("utf8").includes("READY"), 2000, "attach data after delayed subscribe");
  assert.equal(client.isSubscribed(), true);
  await client.close();
});

test("HcFramedClient terminates a live child after a transport error before reconnecting", async t => {
  const { root } = fixture(t);
  const fake = installFakeHc(root);
  const pidFile = join(root, "transport-error.pid");
  const env = fakeEnv(fake, {
    FAKE_HC_CONNECT_EVENTS: "1",
    FAKE_HC_CONNECT_PID_FILE: pidFile,
  });
  fake.update(state => {
    state.terminals.push({ address: "t-err-live", name: "err-live", agent: "pi", cwd: root, state: "live", cols: 80, rows: 24, labels: {} });
  });
  const client = new HcFramedClient({ env, reconnectMinMs: 60, reconnectMaxMs: 120, handshakeTimeoutMs: 300, requestTimeoutMs: 300, detachWaitMs: 50, killGraceMs: 80, killWaitMs: 150 });
  t.after(async () => { await client.close().catch(() => undefined); });
  const snapshots: HcEventSnapshot[] = [];
  client.on("snapshot", (snapshot: HcEventSnapshot) => snapshots.push(snapshot));
  await client.start();
  const oldPid = waitForPidFile(pidFile);
  t.after(() => { if (processAlive(oldPid)) { try { process.kill(oldPid, "SIGKILL"); } catch { /* exited */ } } });
  const child = client.child;
  assert.ok(child, "live connect child must be available");
  child.emit("error", new Error("synthetic transport error"));
  await waitPidExit(oldPid, 2500);
  await waitFor(() => client.isSubscribed() && snapshots.length >= 2, 4000, "reconnect after transport error");
  const newPid = waitForPidFile(pidFile);
  t.after(() => { if (processAlive(newPid)) { try { process.kill(newPid, "SIGKILL"); } catch { /* exited */ } } });
  assert.notEqual(newPid, oldPid);
  assert.equal(processAlive(oldPid), false);
  assert.equal(fakeConnectProcessCount(fake.binDir), 1, "the erroring live child is reaped before the replacement child starts");
  await client.close();
  await waitPidExit(newPid, 2000);
  assert.equal(fakeConnectProcessCount(fake.binDir), 0);
});

test("HcFramedClient drops pending work, reconnects with bounded backoff and re-subscribes a fresh snapshot", async t => {
  const { root } = fixture(t);
  const fake = installFakeHc(root);
  const pidFile = join(root, "reconnect.pid");
  const env = fakeEnv(fake, {
    FAKE_HC_CONNECT_EVENTS: "1",
    FAKE_HC_CONNECT_INITIAL: "READY\r\n",
    FAKE_HC_CONNECT_PID_FILE: pidFile,
  });
  fake.update(state => {
    state.terminals.push({ address: "t-r", name: "reconnect-one", agent: "pi", cwd: root, state: "live", cols: 80, rows: 24, labels: {} });
  });
  const client = new HcFramedClient({ env, reconnectMinMs: 70, reconnectMaxMs: 140, detachWaitMs: 80, killGraceMs: 150 });
  t.after(async () => { await client.close().catch(() => undefined); });
  const snapshots: HcEventSnapshot[] = [];
  const attachCloses: unknown[] = [];
  client.on("snapshot", (snapshot: HcEventSnapshot) => snapshots.push(snapshot));
  await client.start();
  const firstPid = waitForPidFile(pidFile);
  t.after(() => { if (processAlive(firstPid)) { try { process.kill(firstPid, "SIGKILL"); } catch { /* exited */ } } });
  const session = await client.attach({ terminal: "t-r", cols: 90, rows: 28, history: 10, observe: true });
  session.on("close", (info: unknown) => attachCloses.push(info));
  session.on("error", () => { /* close is asserted below */ });
  const pending = client.request("unknown.method", {}, { timeoutMs: 5000 });
  const pendingOutcome = assert.rejects(pending, /exited|disconnected|closed|connect/i);
  env.FAKE_HC_CONNECT_FAIL = "1";
  try {
    process.kill(firstPid, "SIGKILL");
  } catch { /* already exited */ }
  await pendingOutcome;
  await waitFor(() => attachCloses.length > 0, 3000, "attach channel closed on drop");
  assert.equal((attachCloses[0] as { graceful: boolean }).graceful, false);
  await waitFor(() => client.currentState() === "reconnecting", 3000, "reconnecting state");
  await new Promise(resolvePromise => setTimeout(resolvePromise, 120));
  fake.update(state => {
    state.terminals.push({ address: "t-after", name: "after-drop", agent: "pi", cwd: root, state: "live", cols: 77, rows: 22, labels: {} });
  });
  delete env.FAKE_HC_CONNECT_FAIL;
  await waitFor(() => client.isSubscribed() && snapshots.length >= 2, 4000, "reconnected subscription");
  const refreshed = snapshots[snapshots.length - 1];
  assert.ok(refreshed.terminals.some(terminal => terminal.address === "t-after"), "reconnect refresh includes the full snapshot");
  assert.notEqual(waitForPidFile(pidFile), firstPid);
  assert.equal(fakeConnectProcessCount(fake.binDir), 1, "only the reconnected shared child remains");
  await client.close();
  assert.equal(client.child, null);
  await waitPidExit(firstPid, 2000);
  await new Promise(resolvePromise => setTimeout(resolvePromise, 120));
  assert.equal(client.child, null, "close clears reconnect timers and spawns nothing further");
  assert.equal(fakeConnectProcessCount(fake.binDir), 0);
});

test("HcFramedClient close sends CLOSE on open attach channels and escalates SIGTERM to SIGKILL for stubborn children", async t => {
  const { root } = fixture(t);
  const fake = installFakeHc(root);
  const pidFile = join(root, "stubborn-client.pid");
  const env = fakeEnv(fake, {
    FAKE_HC_CONNECT_EVENTS: "1",
    FAKE_HC_CONNECT_INITIAL: "READY\r\n",
    FAKE_HC_CONNECT_PID_FILE: pidFile,
    FAKE_HC_CONNECT_IGNORE_TERM: "1",
    FAKE_HC_CONNECT_IGNORE_CLOSE: "1",
  });
  fake.update(state => {
    state.terminals.push({ address: "t-s", name: "stubborn-client", agent: "pi", cwd: root, state: "live", cols: 85, rows: 25, labels: {} });
  });
  const client = new HcFramedClient({ env, detachWaitMs: 60, killGraceMs: 80, killWaitMs: 200 });
  t.after(async () => { await client.close().catch(() => undefined); });
  await client.start();
  const connectPid = waitForPidFile(pidFile);
  t.after(() => { if (processAlive(connectPid)) { try { process.kill(connectPid, "SIGKILL"); } catch { /* exited */ } } });
  const session = await client.attach({ terminal: "t-s", cols: 85, rows: 25, history: 10, observe: true });
  const closes: unknown[] = [];
  session.on("close", (info: unknown) => closes.push(info));
  await client.close();
  assert.equal(client.child, null);
  await waitPidExit(connectPid, 3000);
  assert.equal(fakeConnectProcessCount(fake.binDir), 0);
  assert.equal(fake.logs().some(entry => entry.cmd === "connect-frame" && entry.kind === HC_FRAME_CLOSE && entry.channel === session.channel), true);
  const terminal = fake.readState().terminals.find((entry: { address: string }) => entry.address === "t-s");
  assert.equal(terminal.state, "live");
  assert.equal(processAlive(connectPid), false);
  await client.close();
  assert.equal(client.currentState(), "closed");
});

test("no extra-runtime bridge references remain in source, tests, docs, or built artifacts", () => {
  const roots = [
    ...["hc", "protocol", "bots", "cli", "collab", "board", "board-ui"].map(name => join(PACKAGE_ROOT, "packages", name, "src")),
    join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "board-chunks"),
    join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "chunks"),
    join(PACKAGE_ROOT, "test"),
    join(PACKAGE_ROOT, "docs"),
  ];
  const files = [
    join(PACKAGE_ROOT, "README.md"),
    join(PACKAGE_ROOT, "README.en.md"),
    join(PACKAGE_ROOT, "skills", "herdr-bots", "references", "board.md"),
    join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "board.mjs"),
    join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "bots.mjs"),
    join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "assets", "board", "app.js"),
    join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "assets", "board", "styles.css"),
  ];
  function walk(dir: string): void {
    for (const entry of readdirSync(dir)) {
      const path = join(dir, entry);
      if (statSync(path).isDirectory()) walk(path);
      else files.push(path);
    }
  }
  for (const root of roots) if (existsSync(root)) walk(root);
  const offenders: string[] = [];
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    const forbidden = new RegExp(["py" + "thon3", "board-" + "pty", ["pty", "openpty"].join("\\."), "TIOC" + "SWINSZ"].join("|"), "i");
    if (forbidden.test(text)) offenders.push(file);
  }
  assert.deepEqual(offenders, []);
});
