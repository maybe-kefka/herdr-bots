import assert from "node:assert/strict";
import test from "node:test";
import { createBoardItem, parseFieldSpec } from "../dist/board/store/index.js";
import { installFakeHc } from "./support/fake-hc.mjs";
import {
  cleanEnv, fakeConnectProcessCount, fixture, fullStream, openSse, request, startController, waitFor,
} from "./support/board-server.ts";

test("unified hc connect events.subscribe maintains terminal state, SSE, size, lease reclamation and delivery without polling forks", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const env = fake.env({ ...cleanEnv(), FAKE_HC_CONNECT_EVENTS: "1" });
  fake.update(state => {
    state.terminals.push(
      { address: "t-main", name: "main-one", agent: "pi", cwd: home, state: "live", status: { app: "pi", state: "working" }, cols: 132, rows: 43, labels: { bot: "worker" } },
      { address: "t-fin", name: "finished-one", agent: "bash", cwd: home, state: "finished", exit_code: 0, labels: {} },
      { address: "t-board", name: "board-svc", agent: "node", cwd: home, state: "live", labels: { kind: "board" } },
      { address: "remote/t9", name: "remote-one", agent: "pi", cwd: home, state: "live", labels: {} },
    );
  });
  const { controller, info } = await startController(t, {
    home, hcEnabled: true, pollIntervalMs: 50, deliveryIntervalMs: 5000, env,
  });
  const initial = await request(info, "/api/terminals?scope=all").then(response => response.json());
  assert.equal(initial.available, true);
  assert.equal(initial.events, true);
  assert.equal(initial.total, 2);
  const mainView = initial.terminals.find((terminal: { address: string }) => terminal.address === "t-main");
  assert.equal(mainView.agent, "pi");
  assert.equal(mainView.cols, 132);
  assert.equal(mainView.rows, 43);
  assert.equal(fakeConnectProcessCount(fake.binDir), 1, "one shared connect child serves events");
  fake.clearLogs();
  await new Promise(resolvePromise => setTimeout(resolvePromise, 250));
  assert.equal(fake.logs().filter(entry => entry.cmd === "ls" || entry.cmd === "get").length, 0,
    "subscribed unified mode suppresses the periodic hc ls/get polling");

  const sse = await openSse(info, "/api/events");
  t.after(() => sse.close());
  await sse.nextEvent("terminals", frame => (frame.json as { terminals?: Array<{ address: string }> }).terminals?.some(terminal => terminal.address === "t-main") === true);
  fake.update(state => {
    state.terminals.push({ address: "t-new", name: "new-one", agent: "pi", cwd: home, state: "live", status: { app: "pi", state: "done" }, cols: 100, rows: 30, labels: {} });
  });
  await sse.nextEvent("terminals", frame => (frame.json as { terminals?: Array<{ address: string }> }).terminals?.some(terminal => terminal.address === "t-new") === true, 3000);
  fake.update(state => {
    const terminal = state.terminals.find((entry: { address: string }) => entry.address === "t-new");
    terminal.labels = { bot: "labeled" };
    terminal.status = { app: "pi", state: "working" };
  });
  await sse.nextEvent("terminals", frame => {
    const terminal = (frame.json as { terminals?: Array<{ address: string; labels?: Record<string, string>; status?: string | null }> })
      .terminals?.find(entry => entry.address === "t-new");
    return terminal?.labels?.bot === "labeled" && terminal?.status === "working";
  }, 3000);

  const observe = await openSse(info, "/api/terminals/stream?id=t-main&history=50");
  t.after(() => observe.close());
  const meta = await observe.nextEvent("meta");
  assert.equal((meta.json as { mode: string }).mode, "live");
  fake.update(state => {
    const terminal = state.terminals.find((entry: { address: string }) => entry.address === "t-main");
    terminal.cols = 140;
    terminal.rows = 50;
  });
  const size = await observe.nextEvent("size", frame => (frame.json as { cols?: number; rows?: number }).cols === 140, 3000);
  assert.deepEqual(size.json, { id: "t-main", cols: 140, rows: 50 });

  fake.update(state => {
    state.terminals.push({ address: "t-remove", name: "remove-one", agent: "pi", cwd: home, state: "live", cols: 80, rows: 24, labels: {} });
  });
  await sse.nextEvent("terminals", frame => (frame.json as { terminals?: Array<{ address: string }> }).terminals?.some(terminal => terminal.address === "t-remove") === true, 3000);
  fake.update(state => {
    state.terminals = state.terminals.filter((terminal: { address: string }) => terminal.address !== "t-remove");
  });
  await sse.nextEvent("terminals", frame => (frame.json as { terminals?: Array<{ address: string }> }).terminals?.some(terminal => terminal.address === "t-remove") === false, 3000);

  fake.update(state => {
    state.missedToken = 1;
    const terminal = state.terminals.find((entry: { address: string }) => entry.address === "t-main");
    terminal.cols = 133;
    terminal.rows = 44;
    state.staleEventToken = 1;
    state.staleEventSeq = 1;
    state.staleEvent = {
      type: "created",
      terminal: "t-stale",
      data: { address: "t-stale", name: "stale-one", cwd: home, state: "live", cols: 80, rows: 24, labels: {} },
    };
  });
  await sse.nextEvent("terminals", frame => {
    const terminal = (frame.json as { terminals?: Array<{ address: string; cols?: number; rows?: number }> }).terminals
      ?.find(entry => entry.address === "t-main");
    return terminal?.cols === 133 && terminal?.rows === 44;
  }, 3000);
  await new Promise(resolvePromise => setTimeout(resolvePromise, 250));
  const afterMissed = await request(info, "/api/terminals?scope=all").then(response => response.json());
  assert.equal(afterMissed.terminals.some((terminal: { address: string }) => terminal.address === "t-stale"), false,
    "events at or below the missed snapshot seq are ignored");
  fake.update(state => {
    const terminal = state.terminals.find((entry: { address: string }) => entry.address === "t-main");
    terminal.labels = { ...(terminal.labels || {}), afterMissed: "yes" };
  });
  await sse.nextEvent("terminals", frame => {
    const terminal = (frame.json as { terminals?: Array<{ address: string; labels?: Record<string, string> }> }).terminals
      ?.find(entry => entry.address === "t-main");
    return terminal?.labels?.afterMissed === "yes";
  }, 3000);

  fake.update(state => {
    const terminal = state.terminals.find((entry: { address: string }) => entry.address === "t-main");
    terminal.keep = true;
    state.injectEventToken = 1;
    state.injectEvent = { type: "lost", terminal: "t-main", data: { reason: "holder_lost" } };
  });
  await new Promise(resolvePromise => setTimeout(resolvePromise, 160));
  const afterMetadataEvents = await request(info, "/api/terminals?scope=all").then(response => response.json());
  const metadataView = afterMetadataEvents.terminals.find((terminal: { address: string }) => terminal.address === "t-main");
  assert.equal(metadataView?.state, "live", "keep/lost metadata events merge without removing or finishing the terminal");
  assert.equal(afterMetadataEvents.terminals.filter((terminal: { address: string }) => terminal.address === "t-main").length, 1);

  await request(info, "/api/sessions/acquire", {
    method: "POST", body: JSON.stringify({ sessionId: "s-events", hcTerminal: "t-new", home }),
  });
  assert.equal((await request(info, "/api/health").then(response => response.json())).activeSessions, 1);
  fake.update(state => {
    const terminal = state.terminals.find((entry: { address: string }) => entry.address === "t-new");
    terminal.state = "finished";
    terminal.reason = "exited";
    terminal.exit_code = 0;
  });
  await waitFor(async () => (await request(info, "/api/health").then(response => response.json())).activeSessions, value => value === 0, 3000);

  const item = createBoardItem({
    home, title: "Unified delivery", scope: "unified", replyTo: "t-main",
    fields: [parseFieldSpec("note:text:Note:required")], env,
  });
  await request(info, "/api/items/submit", {
    method: "POST", body: JSON.stringify({ home, id: item.id, answers: { note: "go" } }),
  });
  await waitFor(async () => {
    const data = await request(info, "/api/items").then(response => response.json());
    return data.items.find((entry: { id: string }) => entry.id === item.id)?.delivery?.status;
  }, status => status === "delivering", 2500);
  const deliveredAfter = Date.now();
  fake.update(state => {
    const terminal = state.terminals.find((entry: { address: string }) => entry.address === "t-main");
    terminal.status = { app: "antigravity", state: "done", title: "Finished turn" };
  });
  await waitFor(async () => {
    const data = await request(info, "/api/items").then(response => response.json());
    return data.items.find((entry: { id: string }) => entry.id === item.id)?.delivery?.status;
  }, status => status === "delivered", 2000);
  assert.ok(Date.now() - deliveredAfter < 2000, "status event schedules ask delivery before the 5s delivery interval");
  assert.ok(fake.logs().some(entry => entry.cmd === "send-delivered" && entry.target === "t-main"));
  const afterStatusList = await request(info, "/api/terminals?scope=all").then(response => response.json());
  const mainAfterStatus = afterStatusList.terminals.find((entry: { address: string }) => entry.address === "t-main");
  assert.equal(mainAfterStatus?.state, "live", "flat hc status event must preserve terminal.state as live");
  assert.equal(mainAfterStatus?.status, "done", "flat hc status event must update terminal.status");
  assert.equal(mainAfterStatus?.group, "idle", "live terminal with done agent status must stay idle, not finished");
  const interactiveAfterStatus = await openSse(info, "/api/terminals/stream?id=t-main&history=10&mode=interactive&cols=100&rows=30");
  t.after(() => interactiveAfterStatus.close());
  const interactiveMeta = await interactiveAfterStatus.nextEvent("meta");
  assert.equal((interactiveMeta.json as { mode: string }).mode, "interactive");
  assert.equal((interactiveMeta.json as { state: string }).state, "live");
  interactiveAfterStatus.close();
  assert.equal(fakeConnectProcessCount(fake.binDir), 1);
  await controller.stop();
  await waitFor(async () => fakeConnectProcessCount(fake.binDir), count => count === 0, 3000);
});

test("unified client serves read, kill, rm, interrupt and concurrent interactive/observe streams over one connect child", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const env = fake.env({
    ...cleanEnv(),
    FAKE_HC_CONNECT_EVENTS: "1",
    FAKE_HC_CONNECT_ECHO: "1",
    FAKE_HC_CONNECT_INITIAL: "READY\r\n",
    FAKE_HC_CONNECT_RESIZE_NOTIFY: "1",
  });
  fake.update(state => {
    state.terminals.push(
      { address: "t-read", name: "read-one", agent: "pi", cwd: home, state: "live", cols: 100, rows: 30, labels: {}, output: "unified read text" },
      { address: "t-kill", name: "kill-one", agent: "pi", cwd: home, state: "live", cols: 80, rows: 24, labels: {} },
      { address: "t-rm", name: "rm-one", agent: "bash", cwd: home, state: "finished", exit_code: 0, labels: {} },
      { address: "t-int", name: "int-one", agent: "pi", cwd: home, state: "live", cols: 80, rows: 24, labels: {} },
      { address: "t-stream", name: "stream-one", agent: "pi", cwd: home, state: "live", cols: 100, rows: 30, labels: {} },
      { address: "t-obs", name: "observe-one", agent: "pi", cwd: home, state: "live", cols: 92, rows: 29, labels: {} },
    );
  });
  const { controller, info } = await startController(t, {
    home, hcEnabled: true, pollIntervalMs: 50, deliveryIntervalMs: 5000, env,
    interactiveDetachGraceMs: 100, terminalObserverKillGraceMs: 200,
  });
  fake.clearLogs();
  const post = (path: string, body: unknown) => request(info, path, {
    method: "POST", headers: { Origin: info.url, "Sec-Fetch-Site": "same-origin" }, body: JSON.stringify(body),
  });

  const read = await request(info, "/api/terminals/read?id=t-read&lines=25").then(response => response.json());
  assert.equal(read.output, "unified read text");
  assert.equal(read.complete, true);
  assert.equal(read.cols, 100);
  assert.equal(read.rows, 30);
  assert.ok(fake.logs().some(entry => entry.cmd === "connect-read" && entry.terminal === "t-read" && entry.lines === 25));
  assert.equal(fake.logs().filter(entry => entry.cmd === "get" || entry.cmd === "read").length, 0, "read uses the shared client without CLI forks");

  assert.equal((await post("/api/terminals/kill", { id: "t-kill" })).status, 200);
  assert.equal(fake.readState().terminals.find((entry: { address: string }) => entry.address === "t-kill").state, "finished");
  assert.equal((await post("/api/terminals/rm", { id: "t-rm" })).status, 200);
  assert.equal(fake.readState().terminals.some((entry: { address: string }) => entry.address === "t-rm"), false);
  assert.ok(fake.logs().some(entry => entry.cmd === "connect-kill" && entry.terminal === "t-kill"));
  assert.ok(fake.logs().some(entry => entry.cmd === "connect-rm" && entry.terminal === "t-rm"));
  assert.equal(fake.logs().filter(entry => entry.cmd === "kill" || entry.cmd === "rm").length, 0, "kill/rm use the shared client without CLI forks");

  const interruptResponse = await post("/api/terminals/interrupt", { id: "t-int" });
  assert.equal(interruptResponse.status, 200);
  assert.deepEqual(await interruptResponse.json(), { ok: true, id: "t-int", result: { key: "ctrl+c", outcome: "stopped" } });
  assert.equal(fake.readState().terminals.find((entry: { address: string }) => entry.address === "t-int").state, "live");
  assert.ok(fake.logs().some(entry => entry.cmd === "connect-interrupt" && entry.terminal === "t-int" && entry.timeout === 5));

  const interactive = await openSse(info, "/api/terminals/stream?id=t-stream&mode=interactive&history=10&cols=100&rows=30");
  t.after(() => interactive.close());
  const interactiveMeta = await interactive.nextEvent("meta");
  const metaJson = interactiveMeta.json as { mode: string; streamId: string; cols: number; rows: number };
  assert.equal(metaJson.mode, "interactive");
  assert.equal(metaJson.cols, 100);
  assert.equal(metaJson.rows, 30);
  assert.match(metaJson.streamId, /^[A-Za-z0-9_-]{16,}$/);
  await interactive.nextEvent("chunk", frame => Buffer.from((frame.json as { data: string }).data, "base64").toString("utf8").includes("READY"));
  const observe = await openSse(info, "/api/terminals/stream?id=t-obs&history=10");
  t.after(() => observe.close());
  const observeMeta = await observe.nextEvent("meta");
  assert.equal((observeMeta.json as { mode: string }).mode, "live");
  assert.equal((observeMeta.json as { cols: number }).cols, 92);
  assert.equal((observeMeta.json as { rows: number }).rows, 29);
  await observe.nextEvent("chunk", frame => Buffer.from((frame.json as { data: string }).data, "base64").toString("utf8").includes("READY"));

  const streamId = metaJson.streamId;
  assert.equal((await post("/api/terminals/input", { streamId, data: Buffer.from("shared-input").toString("base64") })).status, 200);
  await interactive.nextEvent("chunk", frame => Buffer.from((frame.json as { data: string }).data, "base64").toString("utf8").includes("ECHO:shared-input"));
  assert.equal((await post("/api/terminals/resize", { streamId, cols: 120, rows: 40 })).status, 200);
  await waitFor(async () => {
    const entry = fake.readState().terminals.find((terminal: { address: string }) => terminal.address === "t-stream");
    return entry.cols === 120 && entry.rows === 40;
  }, value => value === true, 3000);
  await interactive.nextEvent("size", frame => (frame.json as { cols?: number }).cols === 120, 3000);

  const attachLogs = fake.logs().filter(entry => entry.cmd === "connect-attach");
  assert.equal(attachLogs.length, 2, "both streams reuse the shared connection");
  assert.notEqual(attachLogs[0].channel, attachLogs[1].channel);
  assert.equal(fake.logs().filter(entry => entry.cmd === "attach").length, 0, "observe stream uses the shared client instead of spawning hc attach");
  assert.equal(fakeConnectProcessCount(fake.binDir), 1, "only one hc connect child serves all streams");

  interactive.close();
  await waitFor(async () => fake.logs().some(entry => entry.cmd === "connect-frame" && entry.kind === 2 && entry.channel === attachLogs[0].channel), value => value === true, 3000);
  assert.equal(fakeConnectProcessCount(fake.binDir), 1, "closing one stream keeps the shared connect child");
  fake.update(state => {
    const terminal = state.terminals.find((entry: { address: string }) => entry.address === "t-obs");
    terminal.cols = 99;
    terminal.rows = 33;
  });
  await observe.nextEvent("size", frame => (frame.json as { cols?: number }).cols === 99, 3000);
  observe.close();
  await waitFor(async () => fake.logs().some(entry => entry.cmd === "connect-frame" && entry.kind === 2 && entry.channel === attachLogs[1].channel), value => value === true, 3000);
  await controller.stop();
  await waitFor(async () => fakeConnectProcessCount(fake.binDir), count => count === 0, 3000);
});

test("controller.stop sends CLOSE and waits graceful detach on open unified streams before terminating hc connect", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const env = fake.env({
    ...cleanEnv(),
    FAKE_HC_CONNECT_EVENTS: "1",
    FAKE_HC_CONNECT_ECHO: "1",
    FAKE_HC_CONNECT_INITIAL: "READY\r\n",
    FAKE_HC_CONNECT_CLOSE_DELAY_MS: "100",
  });
  fake.update(state => {
    state.terminals.push({ address: "t-stop", name: "stop-one", agent: "pi", cwd: home, state: "live", cols: 90, rows: 28, labels: {} });
  });
  const { controller, info } = await startController(t, {
    home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env,
    interactiveDetachGraceMs: 220, terminalObserverKillGraceMs: 200,
  });
  const stream = await openSse(info, "/api/terminals/stream?id=t-stop&mode=interactive&history=10&cols=100&rows=30");
  t.after(() => stream.close());
  const meta = await stream.nextEvent("meta");
  assert.equal((meta.json as { mode: string }).mode, "interactive");
  await stream.nextEvent("chunk", frame => Buffer.from((frame.json as { data: string }).data, "base64").toString("utf8").includes("READY"));
  const attachLog = fake.logs().find(entry => entry.cmd === "connect-attach");
  assert.ok(attachLog);
  assert.equal(fake.readState().terminals.find((entry: { address: string }) => entry.address === "t-stop").cols, 100);

  await controller.stop();
  const terminal = fake.readState().terminals.find((entry: { address: string }) => entry.address === "t-stop");
  assert.equal(terminal.state, "live");
  assert.equal(terminal.cols, 90, "graceful CLOSE restores the target viewport before SIGTERM");
  assert.equal(terminal.rows, 28);
  assert.ok(fake.logs().some(entry => entry.cmd === "connect-frame" && entry.kind === 2 && entry.channel === attachLog.channel));
  await waitFor(async () => fakeConnectProcessCount(fake.binDir), count => count === 0, 3000);
});

test("unified interactive attach RPC failure falls back to the CLI observe stream", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const raw = Buffer.from("FALLBACK_READY\r\n");
  const env = fake.env({
    ...cleanEnv(),
    FAKE_HC_CONNECT_EVENTS: "1",
    FAKE_HC_CONNECT_ATTACH_ERROR: "finished",
    FAKE_HC_ATTACH_CHUNKS_B64: raw.toString("base64"),
    FAKE_HC_ATTACH_EXIT_CODE: "0",
  });
  fake.update(state => {
    state.terminals.push({ address: "t-fb-rpc", name: "fb-rpc", agent: "pi", cwd: home, state: "live", cols: 90, rows: 28, labels: {} });
  });
  const { info } = await startController(t, {
    home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env,
  });
  const { events } = await fullStream(info, "/api/terminals/stream?id=t-fb-rpc&mode=interactive&cols=100&rows=30");
  const meta = events.find(frame => frame.event === "meta")?.json as Record<string, unknown>;
  assert.equal(meta.mode, "live");
  assert.equal(meta.streamId, null);
  assert.match(String(meta.fallbackReason), /finished/i);
  assert.equal(meta.cols, 90);
  assert.equal(meta.rows, 28);
  const decoded = Buffer.concat(events.filter(frame => frame.event === "chunk").map(frame => Buffer.from((frame.json as { data: string }).data, "base64")));
  assert.deepEqual(decoded, raw);
  const attachLog = fake.logs().find(entry => entry.cmd === "attach");
  assert.ok(attachLog?.args.includes("--observe"));
});
