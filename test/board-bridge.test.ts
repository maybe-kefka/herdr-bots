import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import test from "node:test";
import { promisify } from "node:util";
import { boardBridge } from "@herdr-bots/board/client/board-client";
import { cleanEnv, fixture, onBoardCleanup, startController } from "./support/board-server.ts";
import { installFakeHc } from "./support/fake-hc.mjs";

test("a disabled bridge skips both terminal and HTTP probes, while an offline preview stays detached", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const requests: string[] = [];
  const server = createServer((req, res) => {
    requests.push(`${req.method} ${req.url}`);
    res.writeHead(503).end();
  });
  server.listen(0, "127.0.0.1");
  onBoardCleanup(t, () => { server.close(); });
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const env = fake.env({ ...cleanEnv(), BOTS_BOARD_PORT: String(address.port), HC_TERMINAL_ID: "t1" });
  const options = { home, env, herdrTab: true };
  const disabled = await boardBridge.preview({ ...options, enabled: false });
  assert.equal(disabled.action, "disabled");
  assert.equal(disabled.enabled, false);
  assert.equal((await boardBridge.discover(home, { env, enabled: false })).running, false);
  assert.equal(boardBridge.discoverSync(home, { env, enabled: false }).running, false);
  assert.deepEqual(fake.logs(), []);
  assert.deepEqual(requests, []);

  const offline = await boardBridge.preview(options);
  assert.equal(offline.action, "offline");
  assert.equal(offline.enabled, true);
  for (const preview of [disabled, offline]) {
    assert.equal(preview.running, false);
    assert.equal(preview.url, null);
    assert.equal(preview.hostHome, null);
    assert.equal(preview.mount, null);
    assert.equal(preview.parent, null);
    assert.equal(preview.attach, false);
    assert.equal(preview.attachCommand, null);
    assert.equal(Object.hasOwn(preview, "link"), false);
    assert.equal(Object.hasOwn(preview, "boardParent"), false);
  }
  assert.deepEqual(requests, ["GET /api/health"]);
  assert.ok(fake.logs().length > 0);
  assert.ok(fake.logs().every(call => call.cmd === "ls"));
});

test("preview reuses a healthy Board without registering, exposing its token or launching a terminal", async t => {
  const { root, home } = fixture(t);
  const { home: caller } = fixture(t);
  const fake = installFakeHc(root);
  const { info, controller } = await startController(t, { home, hcEnabled: false });
  const env = fake.env({ ...cleanEnv(), BOTS_BOARD_PORT: String(info.port) });
  const plan = await boardBridge.preview({ home: caller, env });
  assert.equal(plan.action, "reuse");
  assert.equal(plan.source, "port");
  assert.equal(plan.hostHome, home);
  assert.equal(plan.pid, info.pid);
  assert.equal(plan.url, info.url);
  assert.equal(plan.mount, null);
  assert.equal(plan.attach, false);
  assert.ok(!JSON.stringify(plan).includes(info.token));

  fake.writeState({ terminals: [{ address: "t123", state: "live", labels: { kind: "board", board_home: home } }] });
  const attached = await boardBridge.preview({ home: caller, env });
  assert.equal(attached.source, "hc");
  assert.equal(attached.mount, "board");
  assert.equal(attached.parent, "t123");
  assert.equal(attached.attach, true);
  assert.equal(Object.hasOwn(attached, "link"), false);
  assert.equal(Object.hasOwn(attached, "boardParent"), false);
  const background = await boardBridge.preview({ home, env, bg: true });
  assert.equal(background.source, "workspace");
  assert.equal(background.attach, false);
  assert.deepEqual(controller.workspaceSnapshot().workspaces, [home]);
  assert.ok(fake.logs().every(call => ["--version", "ls", "get"].includes(call.cmd)));
});

test("port discovery rejects health from a different listener even when its instance is healthy", async t => {
  const { root, home } = fixture(t);
  const { home: caller } = fixture(t);
  const { info } = await startController(t, { home, hcEnabled: false });
  const health = { ok: true, home, port: info.port, pid: info.pid };
  const server = createServer((_, res) => res.end(JSON.stringify(health)));
  server.listen(0, "127.0.0.1");
  onBoardCleanup(t, () => { server.close(); });
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const env = installFakeHc(root).env({ ...cleanEnv(), BOTS_BOARD_PORT: String(address.port) });
  assert.equal((await boardBridge.preview({ home: caller, env })).action, "offline");
});

test("registration, authenticated requests and foreground leases use the discovered instance", async t => {
  const { root, home } = fixture(t);
  const { home: caller } = fixture(t);
  const { info, controller } = await startController(t, { home, hcEnabled: false });
  const env = installFakeHc(root).env({ ...cleanEnv(), BOTS_BOARD_PORT: String(info.port) });
  const discovery = await boardBridge.discover(caller, { env });
  assert.ok(discovery.info);
  assert.equal(await boardBridge.register(discovery.info, caller), true);
  assert.ok(controller.workspaceSnapshot().workspaces.includes(caller));
  assert.equal((await boardBridge.request(discovery.info, "GET", "/api/workspaces")).ok, true);
  const unauthorized = await boardBridge.request({ ...discovery.info, token: "wrong" }, "GET", "/api/workspaces");
  assert.equal(unauthorized.status, 401);

  // The synchronous runner must live in a separate process from the HTTP event loop.
  const moduleUrl = new URL(import.meta.resolve("@herdr-bots/board/client/board-client"));
  const script = `
    import assert from "node:assert/strict";
    import { boardBridge } from ${JSON.stringify(moduleUrl.href)};
    const [host, home] = process.argv.slice(1);
    const { info } = boardBridge.discoverSync(host);
    assert.ok(info);
    assert.ok(boardBridge.registerSync(info, home));
    const sessionId = "bridge-test";
    const sessions = async () => (await boardBridge.request(info, "GET", "/api/health")).data.activeSessions;
    assert.ok(boardBridge.acquire(host, { home, sessionId, pid: process.pid }));
    assert.equal(await sessions(), 1);
    assert.ok(boardBridge.release(info, sessionId));
    assert.equal(await sessions(), 0);
  `;
  await promisify(execFile)(process.execPath, ["--input-type=module", "-e", script, home, caller], { env, timeout: 20000 });
});
