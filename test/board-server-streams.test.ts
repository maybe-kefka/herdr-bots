import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { installFakeHc } from "./support/fake-hc.mjs";
import {
  attachTestEnv, cleanEnv, fakeConnectProcessCount, fixture, fullStream, openSse, processAlive, request,
  startController, waitFor, waitForPid, waitForProcessExit,
} from "./support/board-server.ts";

test("terminal stream enforces auth and validation and clamps history", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const env = attachTestEnv(fake, { FAKE_HC_ATTACH_EXIT_CODE: "0" });
  fake.update(state => {
    state.terminals.push({ address: "t1", name: "live-one", cwd: home, state: "live", cols: 132, rows: 43, labels: {} });
  });
  const { info } = await startController(t, { home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env });

  const unauthorized = await fetch(`${info.url}/api/terminals/stream?id=t1`);
  assert.equal(unauthorized.status, 401);
  const invalid = await request(info, "/api/terminals/stream?id=bad%20id");
  assert.equal(invalid.status, 400);
  const malformed = await request(info, "/api/terminals/stream?id=bad!id");
  assert.equal(malformed.status, 400);
  const missing = await request(info, "/api/terminals/stream?id=t-missing");
  assert.equal(missing.status, 404);

  const exchange = await fetch(`${info.url}/?token=${encodeURIComponent(info.token)}`, { redirect: "manual" });
  const cookie = exchange.headers.get("set-cookie")?.split(";")[0] ?? "";
  assert.ok(cookie.includes("bots_board_token="));
  const cookieStream = await fetch(`${info.url}/api/terminals/stream?id=t1&history=42`, { headers: { Cookie: cookie } });
  assert.equal(cookieStream.status, 200);
  assert.match(cookieStream.headers.get("content-type") ?? "", /text\/event-stream/);
  await cookieStream.text();

  const high = await fullStream(info, "/api/terminals/stream?id=t1&history=99999");
  assert.equal(high.response.status, 200);
  assert.match(high.response.headers.get("content-type") ?? "", /text\/event-stream/);
  assert.equal(high.events[0]?.event, "meta");
  const low = await fullStream(info, "/api/terminals/stream?id=t1&history=-9");
  assert.equal(low.response.status, 200);
  const invalidHistory = await fullStream(info, "/api/terminals/stream?id=t1&history=abc");
  assert.equal(invalidHistory.response.status, 200);
  const defaultHistory = await fullStream(info, "/api/terminals/stream?id=t1");
  assert.equal(defaultHistory.response.status, 200);

  const histories = fake.logs()
    .filter(entry => entry.cmd === "attach")
    .map(entry => entry.args[entry.args.indexOf("--history") + 1]);
  assert.deepEqual(histories, ["42", "2000", "0", "200", "200"]);

  const disabled = fixture(t);
  const disabledServer = await startController(t, { home: disabled.home, hcEnabled: false, env: cleanEnv() });
  const unavailable = await request(disabledServer.info, "/api/terminals/stream?id=t1");
  assert.equal(unavailable.status, 503);
});

test("terminal stream live pushes lossless base64 chunks, size updates and heartbeats", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const pidFile = join(root, "observer.pid");
  const first = Buffer.concat([Buffer.from("\x1b[32mhi "), Buffer.from([0xe4, 0xbd])]);
  const second = Buffer.concat([Buffer.from([0xa0]), Buffer.from(" 世界\x1b[0m\r\n")]);
  const raw = Buffer.concat([first, second]);
  const env = attachTestEnv(fake, {
    FAKE_HC_ATTACH_CHUNKS_B64: `${first.toString("base64")},${second.toString("base64")}`,
    FAKE_HC_ATTACH_CHUNK_DELAY_MS: "120",
    FAKE_HC_ATTACH_HOLD: "1",
    FAKE_HC_ATTACH_PID_FILE: pidFile,
  });
  fake.update(state => {
    state.terminals.push({ address: "t-live", name: "live-stream", cwd: home, state: "live", cols: 132, rows: 43, labels: {} });
  });
  const { controller, info } = await startController(t, {
    home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env,
    terminalStreamHeartbeatMs: 40, terminalObserverKillGraceMs: 100,
  });
  const stream = await openSse(info, "/api/terminals/stream?id=t-live&history=150");
  t.after(() => stream.close());
  assert.equal(stream.response.status, 200);
  assert.match(stream.response.headers.get("content-type") ?? "", /text\/event-stream/);

  const meta = await stream.nextEvent("meta");
  assert.deepEqual(meta.json, { id: "t-live", mode: "live", cols: 132, rows: 43, state: "live" });
  const chunks: Buffer[] = [];
  let total = 0;
  while (total < raw.length) {
    const frame = await stream.nextEvent("chunk");
    const bytes = Buffer.from((frame.json as { data: string }).data, "base64");
    chunks.push(bytes);
    total += bytes.length;
  }
  assert.deepEqual(Buffer.concat(chunks), raw, "chunk events must preserve every raw byte including split UTF-8 and ANSI");
  assert.ok(chunks.length >= 2, "split stdout chunks must arrive as base64 chunk events");

  const attachLog = fake.logs().find(entry => entry.cmd === "attach");
  assert.ok(attachLog, "live stream must spawn hc attach");
  assert.ok(attachLog.args.includes("--observe"));
  assert.equal(attachLog.args[attachLog.args.indexOf("--history") + 1], "150");
  assert.equal(attachLog.args[attachLog.args.length - 1], "t-live");

  await stream.waitForPing(1500);
  fake.update(state => {
    const terminal = state.terminals.find((entry: { address: string }) => entry.address === "t-live");
    terminal.cols = 140;
    terminal.rows = 50;
  });
  controller.refreshTerminals("stream-size-test");
  const size = await stream.nextEvent("size");
  assert.deepEqual(size.json, { id: "t-live", cols: 140, rows: 50 });

  const pid = await waitForPid(pidFile);
  t.after(() => { if (processAlive(pid)) { try { process.kill(pid, "SIGKILL"); } catch { /* exited */ } } });
  stream.close();
  await waitForProcessExit(pid, 2500);
});

test("terminal stream ends cleanly when observer exits and falls back to 80x24 dimensions", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const raw = Buffer.from("\x1b[35mbye\x1b[0m\r\n");
  const env = attachTestEnv(fake, {
    FAKE_HC_ATTACH_CHUNKS_B64: raw.toString("base64"),
    FAKE_HC_ATTACH_CHUNK_DELAY_MS: "30",
    FAKE_HC_ATTACH_EXIT_CODE: "0",
  });
  fake.update(state => {
    state.terminals.push({ address: "t-exit", name: "exiting", cwd: home, state: "live", labels: {} });
  });
  const { info } = await startController(t, { home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env });
  const { response, events } = await fullStream(info, "/api/terminals/stream?id=t-exit&history=200");
  assert.equal(response.status, 200);
  const meta = events.find(frame => frame.event === "meta");
  assert.deepEqual(meta?.json, { id: "t-exit", mode: "live", cols: 80, rows: 24, state: "live" });
  const decoded = Buffer.concat(events
    .filter(frame => frame.event === "chunk")
    .map(frame => Buffer.from((frame.json as { data: string }).data, "base64")));
  assert.deepEqual(decoded, raw);
  const end = events.find(frame => frame.event === "end");
  assert.ok(end, "observer exit must emit an end event");
  assert.deepEqual(end.json, { id: "t-exit", reason: "finished" });
  assert.equal(events[events.length - 1]?.event, "end");
});

test("terminal stream returns snapshot meta and end for finished terminals without attaching", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  fake.update(state => {
    state.terminals.push({ address: "t-fin", name: "finished-one", cwd: home, state: "finished", exit_code: 0, cols: 100, rows: 30, output: "done", labels: {} });
  });
  const env = attachTestEnv(fake);
  const { info } = await startController(t, { home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env });
  const { response, events } = await fullStream(info, "/api/terminals/stream?id=t-fin&history=500");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /text\/event-stream/);
  assert.deepEqual(events.map(frame => frame.event), ["meta", "end"]);
  assert.deepEqual(events[0]?.json, { id: "t-fin", mode: "snapshot", cols: 100, rows: 30, state: "finished" });
  assert.deepEqual(events[1]?.json, { id: "t-fin", reason: "finished" });
  assert.equal(fake.logs().filter(entry => entry.cmd === "attach").length, 0, "finished snapshots must not spawn hc attach");
});

test("terminal stream kills observer on client disconnect and controller stop", async t => {
  for (const mode of ["disconnect", "stop"] as const) {
    const { root, home } = fixture(t);
    const fake = installFakeHc(root);
    const pidFile = join(root, `observer-${mode}.pid`);
    const env = attachTestEnv(fake, {
      FAKE_HC_ATTACH_HOLD: "1",
      FAKE_HC_ATTACH_PID_FILE: pidFile,
    });
    fake.update(state => {
      state.terminals.push({ address: "t-live", name: "live-hold", cwd: home, state: "live", cols: 90, rows: 28, labels: {} });
    });
    const { controller, info } = await startController(t, {
      home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env,
      terminalObserverKillGraceMs: 100,
    });
    const stream = await openSse(info, "/api/terminals/stream?id=t-live");
    t.after(() => stream.close());
    await stream.nextEvent("meta");
    const pid = await waitForPid(pidFile);
    t.after(() => { if (processAlive(pid)) { try { process.kill(pid, "SIGKILL"); } catch { /* exited */ } } });
    assert.ok(processAlive(pid));
    if (mode === "disconnect") {
      stream.close();
      await waitForProcessExit(pid, 2500);
    } else {
      await controller.stop();
      await waitForProcessExit(pid, 1000);
      await stream.waitEnded(1500);
    }
  }
});

test("terminal stream escalates observer termination to SIGKILL after the grace timeout", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const pidFile = join(root, "observer-ignore-term.pid");
  const env = attachTestEnv(fake, {
    FAKE_HC_ATTACH_HOLD: "1",
    FAKE_HC_ATTACH_IGNORE_TERM: "1",
    FAKE_HC_ATTACH_PID_FILE: pidFile,
  });
  fake.update(state => {
    state.terminals.push({ address: "t-live", name: "live-stubborn", cwd: home, state: "live", cols: 90, rows: 28, labels: {} });
  });
  const { info } = await startController(t, {
    home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env,
    terminalObserverKillGraceMs: 60,
  });
  const stream = await openSse(info, "/api/terminals/stream?id=t-live");
  t.after(() => stream.close());
  await stream.nextEvent("meta");
  const pid = await waitForPid(pidFile);
  t.after(() => { if (processAlive(pid)) { try { process.kill(pid, "SIGKILL"); } catch { /* exited */ } } });
  assert.ok(processAlive(pid));
  stream.close();
  await waitForProcessExit(pid, 3000);
});

test("interactive stream validates mode/size queries and guards input and resize with auth, CSRF and payload rules", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const env = attachTestEnv(fake);
  fake.update(state => {
    state.terminals.push({ address: "t-guard", name: "guard-one", cwd: home, state: "live", cols: 90, rows: 28, labels: {} });
  });
  const { info } = await startController(t, { home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env });

  const unauthorized = await fetch(`${info.url}/api/terminals/stream?id=t-guard&mode=interactive`);
  assert.equal(unauthorized.status, 401);
  for (const path of [
    "/api/terminals/stream?id=t-guard&mode=bad",
    "/api/terminals/stream?id=t-guard&mode=interactive&cols=1",
    "/api/terminals/stream?id=t-guard&mode=interactive&cols=501",
    "/api/terminals/stream?id=t-guard&mode=interactive&cols=abc",
    "/api/terminals/stream?id=t-guard&mode=interactive&rows=0",
    "/api/terminals/stream?id=t-guard&mode=interactive&rows=301",
    "/api/terminals/stream?id=t-guard&mode=observe&cols=999",
  ]) {
    assert.equal((await request(info, path)).status, 400, path);
  }

  const post = (path: string, body: unknown, headers: Record<string, string> = { Origin: info.url }) =>
    request(info, path, { method: "POST", body: JSON.stringify(body), headers });
  assert.equal((await fetch(`${info.url}/api/terminals/input`, { method: "POST" })).status, 401);
  assert.equal((await post("/api/terminals/input", { streamId: "x", data: "aGk=" }, { Origin: "https://evil.example" })).status, 403);
  assert.equal((await post("/api/terminals/resize", { streamId: "x", cols: 80, rows: 24 }, { "Sec-Fetch-Site": "cross-site" })).status, 403);

  for (const body of [
    {},
    { streamId: "" },
    { streamId: 42, data: "aGk=" },
    { streamId: "x", data: "" },
    { streamId: "x", data: "not base64!" },
    { streamId: "x", data: "A===" },
    { streamId: "x", data: Buffer.alloc(65_537).toString("base64") },
    { streamId: "x", data: Buffer.alloc(70_000).toString("base64") },
  ]) {
    assert.equal((await post("/api/terminals/input", body)).status, 400, JSON.stringify(body).slice(0, 60));
  }
  assert.equal((await post("/api/terminals/input", { streamId: "missing", data: Buffer.from("hi").toString("base64") })).status, 404);

  for (const body of [
    {},
    { streamId: "" },
    { streamId: "missing", cols: 1, rows: 24 },
    { streamId: "missing", cols: 80, rows: 0 },
    { streamId: "missing", cols: 501, rows: 24 },
    { streamId: "missing", cols: 80, rows: 301 },
    { streamId: "missing", cols: 80.5, rows: 24 },
    { streamId: "missing", cols: "80", rows: "24" },
  ]) {
    assert.equal((await post("/api/terminals/resize", body)).status, 400, JSON.stringify(body));
  }
  assert.equal((await post("/api/terminals/resize", { streamId: "missing", cols: 80, rows: 24 })).status, 404);
});

test("interactive stream falls back to observe on hc connect failure or non-manageable targets while observe keeps real dimensions", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const env = attachTestEnv(fake, { FAKE_HC_ATTACH_EXIT_CODE: "0", FAKE_HC_CONNECT_FAIL: "1" });
  fake.update(state => {
    state.terminals.push(
      { address: "t-fb", name: "fallback-one", cwd: home, state: "live", cols: 92, rows: 29, labels: {} },
      { address: "t-link", name: "link-one", cwd: home, state: "live", cols: 92, rows: 29, labels: { kind: "board-link" } },
      { address: "machine/remote", name: "remote-one", cwd: home, state: "live", cols: 92, rows: 29, labels: {} },
      { address: "t-fin-stream", name: "finished-stream", cwd: home, state: "finished", exit_code: 0, cols: 100, rows: 30, labels: {} },
    );
  });
  const { info } = await startController(t, {
    home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env,
  });
  const fallback = await fullStream(info, "/api/terminals/stream?id=t-fb&mode=interactive&cols=110&rows=33");
  assert.equal(fallback.response.status, 200);
  const meta = fallback.events.find(frame => frame.event === "meta")?.json as Record<string, unknown>;
  assert.equal(meta.id, "t-fb");
  assert.equal(meta.mode, "live");
  assert.equal(meta.streamId, null);
  assert.equal(meta.cols, 92, "fallback meta must use the real target dimensions");
  assert.equal(meta.rows, 29);
  assert.equal(meta.state, "live");
  assert.match(String(meta.fallbackReason), /connect|failed|exited|unsupported/i);
  const attach = fake.logs().filter(entry => entry.cmd === "attach").pop();
  assert.ok(attach?.args.includes("--observe"), "fallback must spawn the read-only observer");

  const observe = await fullStream(info, "/api/terminals/stream?id=t-fb&mode=observe&cols=110&rows=33");
  assert.equal(observe.response.status, 200);
  const observeMeta = observe.events.find(frame => frame.event === "meta")?.json as Record<string, unknown>;
  assert.deepEqual(observeMeta, { id: "t-fb", mode: "live", cols: 92, rows: 29, state: "live" });

  for (const [id, reason] of [["t-link", /Board link/], ["machine/remote", /Remote/]] as const) {
    const result = await fullStream(info, `/api/terminals/stream?id=${encodeURIComponent(id)}&mode=interactive&cols=110&rows=33`);
    const fallbackMeta = result.events.find(frame => frame.event === "meta")?.json as Record<string, unknown>;
    assert.equal(fallbackMeta.mode, "live", id);
    assert.equal(fallbackMeta.streamId, null, id);
    assert.equal(fallbackMeta.cols, 92, id);
    assert.equal(fallbackMeta.rows, 29, id);
    assert.match(String(fallbackMeta.fallbackReason), reason, id);
  }

  const finished = await fullStream(info, "/api/terminals/stream?id=t-fin-stream&mode=interactive");
  assert.deepEqual(finished.events.map(frame => frame.event), ["meta", "end"]);
  assert.equal((finished.events[0]?.json as { mode: string }).mode, "snapshot");

  const noFramedEnv = attachTestEnv(fake, { FAKE_HC_ATTACH_EXIT_CODE: "0", FAKE_HC_CONNECT_NO_FRAMED: "1" });
  const noFramed = await startController(t, {
    home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env: noFramedEnv,
  });
  const noFramedStream = await fullStream(noFramed.info, "/api/terminals/stream?id=t-fb&mode=interactive");
  const noFramedMeta = noFramedStream.events.find(frame => frame.event === "meta")?.json as Record<string, unknown>;
  assert.equal(noFramedMeta.mode, "live");
  assert.equal(noFramedMeta.streamId, null);
  assert.equal(noFramedMeta.cols, 92);
  assert.equal(noFramedMeta.rows, 29);
  assert.match(String(noFramedMeta.fallbackReason), /framed/i);
});

test("interactive stream bridges framed hc connect input, credit, resize and clean CLOSE detach leaving the target live", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const inputFile = join(root, "int-input.log");
  const pidFile = join(root, "connect.pid");
  const env = attachTestEnv(fake, {
    FAKE_HC_CONNECT_ECHO: "1",
    FAKE_HC_CONNECT_INITIAL: "READY\r\n",
    FAKE_HC_CONNECT_INPUT_FILE: inputFile,
    FAKE_HC_CONNECT_PID_FILE: pidFile,
    FAKE_HC_CONNECT_RESIZE_NOTIFY: "1",
  });
  fake.update(state => {
    state.terminals.push({ address: "t-int", name: "interactive-one", cwd: home, state: "live", cols: 90, rows: 28, labels: {} });
  });
  const { info } = await startController(t, {
    home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env,
    interactiveDetachGraceMs: 150, terminalObserverKillGraceMs: 250,
  });
  const stream = await openSse(info, "/api/terminals/stream?id=t-int&mode=interactive&history=150&cols=100&rows=30");
  t.after(() => stream.close());
  const meta = await stream.nextEvent("meta");
  const metaJson = meta.json as { id: string; streamId: string; mode: string; cols: number; rows: number; state: string };
  assert.equal(metaJson.id, "t-int");
  assert.equal(metaJson.mode, "interactive");
  assert.equal(metaJson.cols, 100);
  assert.equal(metaJson.rows, 30);
  assert.equal(metaJson.state, "live");
  assert.match(metaJson.streamId, /^[A-Za-z0-9_-]{16,}$/);
  const streamId = metaJson.streamId;

  await stream.nextEvent("chunk", frame => Buffer.from((frame.json as { data: string }).data, "base64").toString("utf8").includes("READY"));
  const connectPid = await waitForPid(pidFile);
  t.after(() => { if (processAlive(connectPid)) { try { process.kill(connectPid, "SIGKILL"); } catch { /* exited */ } } });
  const findTerminal = () => fake.readState().terminals.find((entry: { address: string }) => entry.address === "t-int");
  assert.equal(findTerminal().cols, 100, "attach request must apply viewer initial dimensions");
  assert.equal(findTerminal().rows, 30);

  const post = (path: string, body: unknown) => request(info, path, {
    method: "POST", headers: { Origin: info.url, "Sec-Fetch-Site": "same-origin" }, body: JSON.stringify(body),
  });
  const sendInput = (sid: string, text: string) => post("/api/terminals/input", { streamId: sid, data: Buffer.from(text).toString("base64") });
  assert.equal((await sendInput(streamId, "hello 世界")).status, 200);
  await stream.nextEvent("chunk", frame => Buffer.from((frame.json as { data: string }).data, "base64").toString("utf8").includes("ECHO:hello 世界"));
  assert.equal(readFileSync(inputFile, "utf8"), "hello 世界");
  const maxInput = Buffer.alloc(64 * 1024, 0x61);
  assert.equal((await post("/api/terminals/input", { streamId, data: maxInput.toString("base64") })).status, 200, "64 KiB decoded input must be accepted");

  // The READY credit can already be logged while fake hc is still appending the 64 KiB frame.
  // Its echo is emitted only after the complete frame has been logged.
  const maxEcho = Buffer.concat([Buffer.from("ECHO:"), maxInput]).toString("base64");
  await stream.nextEvent("chunk", frame => (frame.json as { data: string }).data === maxEcho, 3000);
  const credits = fake.logs().filter(entry => entry.cmd === "connect-frame" && entry.kind === 1);
  assert.ok(credits.length > 0, "expected CREDIT after READY");
  const firstCredit = Buffer.from(credits[0].data, "base64");
  assert.equal(firstCredit.readUInt32LE(0), Buffer.byteLength("READY\r\n"), "DATA receipt must replenish consumed bytes through CREDIT frames");

  assert.equal((await post("/api/terminals/resize", { streamId, cols: 120, rows: 40 })).status, 200);
  await waitFor(async () => findTerminal(), entry => entry.cols === 120 && entry.rows === 40, 3000);
  const size = await stream.nextEvent("size");
  assert.deepEqual(size.json, { id: "t-int", cols: 120, rows: 40 });
  assert.equal((await post("/api/terminals/resize", { streamId, cols: 2, rows: 1 })).status, 200, "minimum resize bounds must be accepted");
  await waitFor(async () => findTerminal(), entry => entry.cols === 2 && entry.rows === 1, 3000);
  assert.equal((await post("/api/terminals/resize", { streamId, cols: 500, rows: 300 })).status, 200, "maximum resize bounds must be accepted");
  await waitFor(async () => findTerminal(), entry => entry.cols === 500 && entry.rows === 300, 3000);

  stream.close();
  await waitForProcessExit(connectPid, 3500);
  assert.equal(findTerminal().state, "live", "CLOSE detach must not kill the target terminal");
  assert.equal(findTerminal().cols, 90, "detach restores the target's original viewport size");
  assert.equal(findTerminal().rows, 28);
  await waitFor(async () => (await sendInput(streamId, "late")).status, status => status === 404, 3000);
  await waitFor(async () => fakeConnectProcessCount(fake.binDir), count => count === 0, 3000);
  const frames = fake.logs().filter(entry => entry.cmd === "connect-frame");
  assert.ok(frames.some(entry => entry.kind === 0 && entry.channel === 1 && Buffer.from(entry.data, "base64").toString("utf8") === "hello 世界"));
  assert.ok(frames.some(entry => entry.kind === 3 && entry.channel === 1));
  assert.ok(frames.some(entry => entry.kind === 2 && entry.channel === 1), "disconnect must send a CLOSE frame");
});

test("disconnect followed by immediate stop reaps a stubborn framed hc connect process and leaves the target live", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const pidFile = join(root, "stubborn-connect.pid");
  const env = attachTestEnv(fake, {
    FAKE_HC_CONNECT_ECHO: "1",
    FAKE_HC_CONNECT_INITIAL: "READY\r\n",
    FAKE_HC_CONNECT_PID_FILE: pidFile,
    FAKE_HC_CONNECT_IGNORE_CLOSE: "1",
    FAKE_HC_CONNECT_IGNORE_TERM: "1",
  });
  fake.update(state => {
    state.terminals.push({ address: "t-stubborn", name: "stubborn-one", cwd: home, state: "live", cols: 80, rows: 24, labels: {} });
  });
  const { controller, info } = await startController(t, {
    home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env,
    interactiveDetachGraceMs: 120, terminalObserverKillGraceMs: 300,
  });
  const stream = await openSse(info, "/api/terminals/stream?id=t-stubborn&mode=interactive");
  t.after(() => stream.close());
  const meta = await stream.nextEvent("meta");
  assert.equal((meta.json as { mode: string }).mode, "interactive");
  await stream.nextEvent("chunk", frame => Buffer.from((frame.json as { data: string }).data, "base64").toString("utf8").includes("READY"));
  const connectPid = await waitForPid(pidFile);
  t.after(() => { if (processAlive(connectPid)) { try { process.kill(connectPid, "SIGKILL"); } catch { /* exited */ } } });

  stream.close();
  await controller.stop();
  await waitForProcessExit(connectPid, 4000);
  await waitFor(async () => fakeConnectProcessCount(fake.binDir), count => count === 0, 3000);
  const terminal = fake.readState().terminals.find((entry: { address: string }) => entry.address === "t-stubborn");
  assert.equal(terminal.state, "live");
  assert.equal(terminal.cols, 80);
  assert.equal(terminal.rows, 24);
});
