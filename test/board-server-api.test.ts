import assert from "node:assert/strict";
import { existsSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createServer } from "node:http";
import test from "node:test";
import { parseFieldSpec } from "@herdr-bots/protocol/fields";
import { BOARD_PREVIEW_LIMIT } from "@herdr-bots/protocol";
import { readBoardServerInfo } from "@herdr-bots/board/client/discovery";
import { createBoardItem, readBoardItem } from "@herdr-bots/collab/asks";
import { createCollaboration } from "@herdr-bots/collab/scoped";
import { stopBoard } from "@herdr-bots/board/lifecycle";
import { installFakeHc } from "./support/fake-hc.mjs";
import {
  attachTestEnv, cleanEnv, fixture, onBoardCleanup, openSse, request, startController, waitFor,
} from "./support/board-server.ts";

test("health is minimal, browser auth exchanges token for an HttpOnly cookie, and api routes require auth", async t => {
  const { home } = fixture(t);
  const { info } = await startController(t, { home, hcEnabled: false, env: cleanEnv() });
  const health = await fetch(`${info.url}/api/health`).then(response => response.json());
  assert.deepEqual(Object.keys(health).sort(), ["activeSessions", "activeWork", "capabilities", "home", "lifecycle", "ok", "pid", "port", "protocolMajor", "sessions", "staleBuild"]);
  assert.equal(health.ok, true);
  assert.equal(health.protocolMajor, 2);
  assert.deepEqual(health.capabilities, ["rest", "sse", "web", "scoped-assets"]);
  assert.equal(health.staleBuild, false);
  assert.deepEqual(health.sessions, []);
  assert.deepEqual(health.lifecycle, {
    activeSessions: 0, sessions: [], staleBuild: false,
    activeWork: { deliveringAsks: 0, activeTasks: 0 },
  });
  assert.equal(health.home, home);
  assert.equal(health.port, info.port);
  assert.equal(health.activeSessions, 0);

  const unauthorized = await fetch(`${info.url}/api/items`);
  assert.equal(unauthorized.status, 401);
  const rootUnauthorized = await fetch(`${info.url}/`);
  assert.equal(rootUnauthorized.status, 401);
  const badToken = await fetch(`${info.url}/?token=wrong`, { redirect: "manual" });
  assert.equal(badToken.status, 401);

  const exchange = await fetch(`${info.url}/?token=${encodeURIComponent(info.token)}`, { redirect: "manual" });
  assert.equal(exchange.status, 302);
  assert.equal(exchange.headers.get("location"), "/");
  const cookie = exchange.headers.get("set-cookie") ?? "";
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /SameSite=Strict/i);
  assert.ok(cookie.includes(`bots_board_token=${encodeURIComponent(info.token)}`));

  const root = await fetch(`${info.url}/`, { headers: { Cookie: cookie.split(";")[0] } });
  assert.equal(root.status, 200);
  assert.match(await root.text(), /herdr-bots board/);
  const app = await fetch(`${info.url}/app.js`);
  assert.equal(app.status, 200);
  assert.match(await app.text(), /EventSource/);
  const styles = await fetch(`${info.url}/styles.css`);
  assert.equal(styles.status, 200);
  assert.match(styles.headers.get("content-type") ?? "", /text\/css/);

  const viaCookie = await fetch(`${info.url}/api/items`, { headers: { Cookie: cookie.split(";")[0] } });
  assert.equal(viaCookie.status, 200);
  const viaBearer = await request(info, "/api/items");
  assert.equal(viaBearer.status, 200);
});

test("mutating API routes enforce Origin and Sec-Fetch-Site while CLI Bearer requests work", async t => {
  const { root, home } = fixture(t);
  const second = join(root, "second");
  mkdirSync(second);
  const { info } = await startController(t, { home, hcEnabled: false, env: cleanEnv() });
  const body = JSON.stringify({ home: second });

  const evil = await request(info, "/api/workspaces/register", {
    method: "POST", body, headers: { Origin: "https://evil.example" },
  });
  assert.equal(evil.status, 403);
  const crossSite = await request(info, "/api/workspaces/register", {
    method: "POST", body, headers: { "Sec-Fetch-Site": "cross-site" },
  });
  assert.equal(crossSite.status, 403);
  const sameOrigin = await request(info, "/api/workspaces/register", {
    method: "POST", body, headers: { Origin: info.url, "Sec-Fetch-Site": "same-origin" },
  });
  assert.equal(sameOrigin.status, 200);
  const cli = await request(info, "/api/workspaces/register", { method: "POST", body });
  assert.equal(cli.status, 200);
  const workspaces = await request(info, "/api/workspaces").then(response => response.json());
  assert.ok(workspaces.workspaces.includes(second));
});

test("multi-workspace cards persist per workspace and file previews enforce the whitelist and size limit", async t => {
  const { root, home } = fixture(t);
  const second = join(root, "second");
  mkdirSync(second);
  const allowedFile = join(root, "allowed.md");
  writeFileSync(allowedFile, "allowed content");
  const outsideFile = join(root, "outside.md");
  writeFileSync(outsideFile, "secret");
  const hugeFile = join(root, "huge.txt");
  writeFileSync(hugeFile, "x".repeat(BOARD_PREVIEW_LIMIT + 10));
  const symlinkFile = join(root, "link.md");
  symlinkSync(allowedFile, symlinkFile);

  const { info, controller } = await startController(t, { home, hcEnabled: false, env: cleanEnv() });
  assert.equal((await request(info, "/api/workspaces/register", { method: "POST", body: JSON.stringify({ home: second }) })).status, 200);
  const itemA = createBoardItem({
    home, title: "Home item", files: [allowedFile, hugeFile], env: cleanEnv(),
    fields: [parseFieldSpec("note:text:Note:required"), parseFieldSpec("pick:select:Pick:a,b:required"), parseFieldSpec("ok:boolean:OK:required")],
  });
  const secondWorkspaceId = createCollaboration({ home: second }).workspace().scope.workspaceId;
  const itemB = createBoardItem({
    home, workspaceId: secondWorkspaceId, title: "Second item", files: [symlinkFile], env: cleanEnv(),
  });
  assert.equal(readBoardItem(home, itemB.id).title, "Second item");

  const items = await request(info, "/api/items").then(response => response.json());
  assert.deepEqual(items.workspaces.sort(), [home, second].sort());
  assert.deepEqual(items.items.map((item: { id: string }) => item.id).sort(), [itemA.id, itemB.id].sort());

  const preview = await request(info, `/api/items/file?home=${encodeURIComponent(home)}&id=${itemA.id}&path=${encodeURIComponent(allowedFile)}`);
  assert.equal(preview.status, 200);
  assert.equal((await preview.json()).content, "allowed content");
  const notListed = await request(info, `/api/items/file?home=${encodeURIComponent(home)}&id=${itemA.id}&path=${encodeURIComponent(outsideFile)}`);
  assert.equal(notListed.status, 403);
  const traversal = await request(info, `/api/items/file?home=${encodeURIComponent(home)}&id=${itemA.id}&path=${encodeURIComponent(join(root, "..", "outside.md"))}`);
  assert.equal(traversal.status, 403);
  const huge = await request(info, `/api/items/file?home=${encodeURIComponent(home)}&id=${itemA.id}&path=${encodeURIComponent(hugeFile)}`);
  assert.equal(huge.status, 413);
  const symlinkPath = await request(info, `/api/items/file?home=${encodeURIComponent(second)}&id=${itemB.id}&path=${encodeURIComponent(symlinkFile)}`);
  assert.equal(symlinkPath.status, 403);
  const canonical = await request(info, `/api/items/file?home=${encodeURIComponent(second)}&id=${itemB.id}&path=${encodeURIComponent(itemB.files[0])}`);
  assert.equal(canonical.status, 200);

  if (process.platform !== "win32") {
    rmSync(allowedFile);
    symlinkSync(outsideFile, allowedFile);
    const swapped = await request(info, `/api/items/file?home=${encodeURIComponent(home)}&id=${itemA.id}&path=${encodeURIComponent(allowedFile)}`);
    assert.equal(swapped.status, 403);
  }
  assert.equal(controller.clientCount(), 0);
});

test("item submit validates answers, saves atomically and SSE pushes item updates", async t => {
  const { home } = fixture(t);
  const { info } = await startController(t, { home, hcEnabled: false, env: cleanEnv() });
  const item = createBoardItem({
    home, title: "Submit me", scope: "s", replyTo: "t1", env: cleanEnv(),
    fields: [parseFieldSpec("note:text:Note:required"), parseFieldSpec("pick:select:Pick:a,b:required"), parseFieldSpec("ok:boolean:OK:required")],
  });
  const abort = new AbortController();
  onBoardCleanup(t, () => abort.abort());
  const streamResponse = await fetch(`${info.url}/api/events`, {
    headers: { Authorization: `Bearer ${info.token}` },
    signal: abort.signal,
  });
  assert.equal(streamResponse.status, 200);
  assert.match(streamResponse.headers.get("content-type") ?? "", /text\/event-stream/);
  const reader = streamResponse.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  async function readUntil(marker: string) {
    const deadline = Date.now() + 4000;
    while (!buffer.includes(marker) && Date.now() < deadline) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
    }
    assert.ok(buffer.includes(marker), `SSE missing ${marker}; got:\n${buffer}`);
  }
  await readUntil("event: ready");
  await readUntil("event: terminals");

  const invalid = await request(info, "/api/items/submit", {
    method: "POST", body: JSON.stringify({ home, id: item.id, answers: { note: "hello", pick: "a" } }),
  });
  assert.equal(invalid.status, 400);
  const wrongOption = await request(info, "/api/items/submit", {
    method: "POST", body: JSON.stringify({ home, id: item.id, answers: { note: "hello", pick: "z", ok: true } }),
  });
  assert.equal(wrongOption.status, 400);
  const notAnswered = createBoardItem({ home, title: "Still open", env: cleanEnv() });
  const deliverOpen = await request(info, "/api/items/deliver", {
    method: "POST", body: JSON.stringify({ home, id: notAnswered.id }),
  });
  assert.equal(deliverOpen.status, 409);

  const valid = await request(info, "/api/items/submit", {
    method: "POST", body: JSON.stringify({ home, id: item.id, answers: { note: "hello", pick: "b", ok: false } }),
  });
  assert.equal(valid.status, 200);
  const saved = await valid.json();
  assert.equal(saved.item.status, "answered");
  assert.deepEqual(saved.item.answers, { note: "hello", pick: "b", ok: false });
  assert.equal(readBoardItem(home, item.id).status, "answered");
  await readUntil('"status":"answered"');

  const failed = await waitFor(async () => {
    const data = await request(info, "/api/items").then(response => response.json());
    return data.items.find((entry: { id: string }) => entry.id === item.id);
  }, (entry: { delivery: { status: string } } | undefined) => entry?.delivery.status === "delivery_failed");
  assert.equal(failed.delivery.status, "delivery_failed");
  assert.match(failed.delivery.error, /hc is not available/);
  abort.abort();
});

test("background delivery queues working terminals, retries blocked/exited targets and forwards", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const env = fake.env(cleanEnv());
  fake.update(state => {
    state.terminals.push(
      { address: "t-idle", name: "idle", cwd: home, state: "live", status: { app: "pi", state: "done" }, labels: {} },
      { address: "t-work", name: "work", cwd: home, state: "live", status: { app: "pi", state: "working" }, labels: {} },
      { address: "t-blocked", name: "blocked", cwd: home, state: "live", status: { app: "pi", state: "blocked" }, labels: {} },
      { address: "t-dead", name: "dead", cwd: home, state: "finished", status: null, labels: {} },
      { address: "t-forward", name: "forward", cwd: home, state: "live", status: { app: "pi", state: "done" }, labels: {} },
    );
  });
  const { info } = await startController(t, { home, hcEnabled: true, deliveryIntervalMs: 80, pollIntervalMs: 5000, env });

  const deliveredItem = createBoardItem({
    home, title: "Idle delivery", scope: "idle", replyTo: "t-idle",
    fields: [parseFieldSpec("note:text:Note:required")], env,
  });
  const submit = await request(info, "/api/items/submit", {
    method: "POST", body: JSON.stringify({ home, id: deliveredItem.id, answers: { note: "ok" } }),
  });
  assert.equal(submit.status, 200);
  const delivered = await waitFor(async () => {
    const data = await request(info, "/api/items").then(response => response.json());
    return data.items.find((entry: { id: string }) => entry.id === deliveredItem.id);
  }, (entry: { delivery?: { status: string } } | undefined) => entry?.delivery?.status === "delivered");
  assert.equal(delivered.delivery.status, "delivered");
  const firstSend = fake.logs().find(entry => entry.cmd === "send-delivered");
  assert.equal(firstSend.target, "t-idle");
  assert.match(firstSend.text, new RegExp(`^\\[BOARD_REPLY\\] id=${deliveredItem.id} scope=idle \\| Idle delivery \\| note=ok$`));

  const workingItem = createBoardItem({
    home, title: "Slow delivery", scope: "work", replyTo: "t-work",
    fields: [parseFieldSpec("note:text:Note:required")], env,
  });
  await request(info, "/api/items/submit", {
    method: "POST", body: JSON.stringify({ home, id: workingItem.id, answers: { note: "later" } }),
  });
  const queued = await waitFor(async () => {
    const data = await request(info, "/api/items").then(response => response.json());
    return data.items.find((entry: { id: string }) => entry.id === workingItem.id);
  }, (entry: { delivery?: { status: string } } | undefined) => entry?.delivery?.status === "delivering");
  assert.equal(queued.delivery.status, "delivering");
  assert.equal(queued.delivery.attempts, 0);
  await new Promise(resolvePromise => setTimeout(resolvePromise, 250));
  const stillQueued = (await request(info, "/api/items").then(response => response.json())).items
    .find((entry: { id: string }) => entry.id === workingItem.id);
  assert.equal(stillQueued.delivery.attempts, 0, "polling a busy terminal must not rewrite attempts");
  assert.equal(fake.logs().filter(entry => entry.cmd === "send-delivered" && entry.target === "t-work").length, 0);
  fake.update(state => {
    const terminal = state.terminals.find((entry: { address: string }) => entry.address === "t-work");
    terminal.status = { app: "pi", state: "done" };
  });
  const workingDone = await waitFor(async () => {
    const data = await request(info, "/api/items").then(response => response.json());
    return data.items.find((entry: { id: string }) => entry.id === workingItem.id);
  }, (entry: { delivery?: { status: string } } | undefined) => entry?.delivery?.status === "delivered");
  assert.equal(workingDone.delivery.status, "delivered");
  assert.equal(workingDone.delivery.attempts, 1);
  assert.equal(fake.logs().filter(entry => entry.cmd === "send-delivered" && entry.target === "t-work").length, 1);

  const blockedItem = createBoardItem({
    home, title: "Retry delivery", scope: "retry", replyTo: "t-blocked",
    fields: [parseFieldSpec("note:text:Note:required")], env,
  });
  await request(info, "/api/items/submit", {
    method: "POST", body: JSON.stringify({ home, id: blockedItem.id, answers: { note: "retry" } }),
  });
  const failed = await waitFor(async () => {
    const data = await request(info, "/api/items").then(response => response.json());
    return data.items.find((entry: { id: string }) => entry.id === blockedItem.id);
  }, (entry: { delivery?: { status: string } } | undefined) => entry?.delivery?.status === "delivery_failed");
  assert.equal(failed.delivery.status, "delivery_failed");
  assert.match(failed.delivery.error, /blocked/);

  const retry = await request(info, "/api/items/deliver", {
    method: "POST", body: JSON.stringify({ home, id: blockedItem.id, replyTo: "t-forward" }),
  });
  assert.equal(retry.status, 200);
  const forwarded = await waitFor(async () => {
    const data = await request(info, "/api/items").then(response => response.json());
    return data.items.find((entry: { id: string }) => entry.id === blockedItem.id);
  }, (entry: { delivery?: { status: string } } | undefined) => entry?.delivery?.status === "delivered");
  assert.equal(forwarded.delivery.target, "t-forward");
  assert.equal(fake.logs().filter(entry => entry.cmd === "send-delivered" && entry.target === "t-forward").length, 1);

  const deadItem = createBoardItem({
    home, title: "Dead delivery", scope: "dead", replyTo: "t-dead",
    fields: [parseFieldSpec("note:text:Note:required")], env,
  });
  await request(info, "/api/items/submit", {
    method: "POST", body: JSON.stringify({ home, id: deadItem.id, answers: { note: "dead" } }),
  });
  const dead = await waitFor(async () => {
    const data = await request(info, "/api/items").then(response => response.json());
    return data.items.find((entry: { id: string }) => entry.id === deadItem.id);
  }, (entry: { delivery?: { status: string } } | undefined) => entry?.delivery?.status === "delivery_failed");
  assert.match(dead.delivery.error, /not live/);
});

test("stop removes server.json and shutdown route closes the instance", async t => {
  const { home } = fixture(t);
  const { controller, info } = await startController(t, { home, hcEnabled: false, env: cleanEnv() });
  assert.equal(readBoardServerInfo(home)?.pid, process.pid);
  const response = await request(info, "/api/shutdown", { method: "POST" });
  assert.equal(response.status, 200);
  await new Promise(resolvePromise => setTimeout(resolvePromise, 150));
  assert.equal(readBoardServerInfo(home), null);
  await controller.stop();
  assert.equal(existsSync(join(home, ".herdr-bots", "runtime", "board", "server.json")), false);
});

test("stop keeps server.json and reports running when the board process refuses to exit", async t => {
  const { home } = fixture(t);
  const token = "hung-token";
  const fakeHealth = { ok: true, pid: process.pid, home, port: 0, protocolMajor: 2, capabilities: ["rest", "sse", "scoped-assets"] };
  const http = createServer((req, res) => {
    if (req.url === "/api/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(fakeHealth));
      return;
    }
    if (req.url === "/api/shutdown") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, pid: process.pid, home }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise<void>(resolvePromise => http.listen(0, "127.0.0.1", resolvePromise));
  const address = http.address();
  const port = typeof address === "object" && address ? address.port : 0;
  fakeHealth.port = port;
  const boardDir = join(home, ".herdr-bots", "runtime", "board");
  mkdirSync(join(boardDir, "items"), { recursive: true });
  const serverFile = join(boardDir, "server.json");
  writeFileSync(serverFile, JSON.stringify({
    token, pid: process.pid, host: "127.0.0.1", port, home,
    publicUrl: null, startedAt: new Date().toISOString(), url: `http://127.0.0.1:${port}`,
  }, null, 2), { mode: 0o600 });
  try {
    const result = await stopBoard({ home, env: cleanEnv(), stopTimeoutMs: 300 });
    assert.equal(result.stopped, false);
    assert.equal(result.running, true);
    assert.equal(result.cleaned, false);
    assert.equal(result.pid, process.pid);
    assert.match(result.error ?? "", /still running/);
    assert.equal(existsSync(serverFile), true, "server.json must be kept while the board still responds");
  } finally {
    http.closeAllConnections?.();
    await new Promise<void>(resolvePromise => http.close(() => resolvePromise()));
    rmSync(serverFile, { force: true });
  }
});

test("SSE frames carry reason reset for initial full snapshots and update for incremental changes", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  const env = attachTestEnv(fake);
  const { info } = await startController(t, { home, hcEnabled: true, pollIntervalMs: 5000, deliveryIntervalMs: 5000, env });
  const sse = await openSse(info, "/api/events", t);
  const ready = await sse.nextEvent("ready");
  assert.equal((ready.json as { reason?: string }).reason, "reset");
  const workspaces = await sse.nextEvent("workspaces");
  assert.equal((workspaces.json as { reason?: string }).reason, "reset");
  const items = await sse.nextEvent("items");
  assert.equal((items.json as { reason?: string }).reason, "reset");
  const terminals = await sse.nextEvent("terminals");
  assert.equal((terminals.json as { reason?: string }).reason, "reset");
  const lifecycle = await sse.nextEvent("lifecycle");
  assert.equal((lifecycle.json as { reason?: string }).reason, "reset");

  const second = join(root, "second-workspace");
  mkdirSync(second, { recursive: true });
  const registered = await request(info, "/api/workspaces/register", {
    method: "POST", headers: { Origin: info.url }, body: JSON.stringify({ home: second }),
  });
  assert.equal(registered.status, 200);
  const updated = await sse.nextEvent("items", frame => (frame.json as { reason?: string }).reason === "update");
  assert.equal((updated.json as { reason?: string }).reason, "update");
  sse.close();
});
