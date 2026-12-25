import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import {
  createHcFrameDecoder, decodeResizePayload, encodeCreditPayload, encodeHcFrame,
  encodeResizePayload, HC_FRAME_CLOSE, HC_FRAME_CREDIT, HC_FRAME_DATA,
  HC_FRAME_FOCUS, HC_FRAME_HEADER_BYTES, HC_FRAME_RESIZE, HcFramedAttachSession,
} from "../dist/core/board-hc-framed.js";
import { PACKAGE_ROOT } from "../dist/core/paths.js";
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

test("no extra-runtime bridge references remain in source, tests, docs, or built artifacts", () => {
  const roots = [
    join(PACKAGE_ROOT, "src"),
    join(PACKAGE_ROOT, "test"),
    join(PACKAGE_ROOT, "docs"),
  ];
  const files = [
    join(PACKAGE_ROOT, "README.md"),
    join(PACKAGE_ROOT, "README.en.md"),
    join(PACKAGE_ROOT, "skills", "herdr-bots", "references", "board.md"),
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
