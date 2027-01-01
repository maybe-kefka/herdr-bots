import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { dirname, join } from "node:path";
import test, { type TestContext } from "node:test";
import { boardServicePaths } from "@herdr-bots/board/client/paths";
import { assertBoardConnection, connectCommandBoard } from "@herdr-bots/board/client/command-board";
import { boardBridge } from "@herdr-bots/board/client/board-client";
import { assertBoardProtocol, boardProtocolCompatible } from "@herdr-bots/board/client/health";
import { boardStatus, stopBoard } from "@herdr-bots/board/lifecycle";
import { createOnlineBoardTuiSource, resolveBoardTuiSource } from "@herdr-bots/board/tui/data";
import { PACKAGE_ROOT } from "@herdr-bots/bots/workspace";
import {
  cleanEnv, fixture, onBoardCleanup, openSse, startController, temporaryRoot,
} from "./support/board-server.ts";

const BIN = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "board.mjs");

function runCli(args: string[], cwd: string, env: NodeJS.ProcessEnv) {
  return new Promise<{ status: number | null; stdout: string; stderr: string }>((resolvePromise) => {
    const child = spawn(process.execPath, [BIN, ...args], { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", chunk => { stdout += String(chunk); });
    child.stderr.on("data", chunk => { stderr += String(chunk); });
    child.on("close", status => resolvePromise({ status, stdout, stderr }));
  });
}

async function startMockBoard(t: TestContext, home: string, health: Record<string, unknown>) {
  const requests: string[] = [];
  const server: Server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    requests.push(`${req.method} ${url.pathname}`);
    if (url.pathname === "/api/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(health));
      return;
    }
    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "mock route" }));
  });
  await new Promise<void>(resolvePromise => server.listen(0, "127.0.0.1", resolvePromise));
  onBoardCleanup(t, async () => {
    server.closeAllConnections?.();
    await new Promise<void>(resolvePromise => server.close(() => resolvePromise()));
  });
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  const info = {
    token: "mock-board-token", pid: process.pid, host: "127.0.0.1", port, home,
    publicUrl: null, startedAt: new Date().toISOString(), url: `http://127.0.0.1:${port}`,
  };
  health.port = port;
  health.pid = process.pid;
  health.home = home;
  const serverFile = boardServicePaths(home).serverFile;
  mkdirSync(dirname(serverFile), { recursive: true });
  writeFileSync(serverFile, JSON.stringify(info), { mode: 0o600 });
  return { info, requests, port };
}

function envFor(port: number): NodeJS.ProcessEnv {
  return { ...cleanEnv(), BOTS_BOARD_PORT: String(port), PATH: dirname(process.execPath) };
}

test("health and SSE ready announce protocolMajor 2 with scoped-assets and a compatible client connects", async t => {
  const { home } = fixture(t);
  const { info } = await startController(t, { home, hcEnabled: false, env: cleanEnv() });
  const health = await fetch(`${info.url}/api/health`).then(response => response.json()) as Record<string, unknown>;
  assert.equal(health.protocolMajor, 2);
  assert.deepEqual(health.capabilities, ["rest", "sse", "web", "scoped-assets"]);
  assert.equal(boardProtocolCompatible(health), true);
  assert.doesNotThrow(() => assertBoardProtocol(health));
  const sse = await openSse(info, "/api/events", t);
  const ready = await sse.nextEvent("ready");
  assert.equal((ready.json as { protocolMajor?: unknown }).protocolMajor, 2);
  assert.ok((ready.json as { capabilities?: unknown[] }).capabilities?.includes("scoped-assets"));
  sse.close();

  const cli = await runCli(["artifact", "ls", "--home", home, "--json"], home, envFor(info.port));
  assert.equal(cli.status, 0, cli.stderr);
  assert.deepEqual(JSON.parse(cli.stdout), []);
  assert.equal((await connectCommandBoard({ home, bridge: boardBridge })).info?.pid, process.pid);
});

test("an old Board (protocolMajor 1) is rejected by CLI before any write request", async t => {
  const root = temporaryRoot(t, "hb-proto-cli-");
  const home = join(root, "home");
  mkdirSync(join(home, ".herdr-bots"), { recursive: true });
  const { info, requests, port } = await startMockBoard(t, home, {
    ok: true, protocolMajor: 1, capabilities: ["rest", "sse", "web"], activeSessions: 0, lifecycle: { activeSessions: 0 },
  });
  const cli = await runCli(["artifact", "add", "https://example.org", "--name", "docs", "--home", home, "--json"], home, envFor(port));
  assert.notEqual(cli.status, 0);
  assert.match(cli.stderr, /Incompatible Board server: protocolMajor=1, capabilities=\[rest, sse, web\]/);
  assert.match(cli.stderr, /scoped-assets/);
  assert.match(cli.stderr, /board stop/);
  assert.equal(requests.some(route => route === "POST /api/artifacts"), false);
  assert.equal(requests.some(route => route === "POST /api/workspaces/register"), false);
  assert.equal(requests.filter(route => route === "GET /api/health").length >= 1, true);

  const bridge = {
    ...boardBridge,
    request: async () => ({ ok: true, status: 200, data: { ok: true, protocolMajor: 2, capabilities: ["rest", "sse"] } }),
  };
  await assert.rejects(
    assertBoardConnection(bridge, info),
    /protocolMajor=2, capabilities=\[rest, sse\].*scoped-assets/,
  );
});

test("headless and TUI sources reject incompatible Boards without registering or requesting items", async t => {
  const root = temporaryRoot(t, "hb-proto-headless-");
  const home = join(root, "home");
  mkdirSync(join(home, ".herdr-bots"), { recursive: true });
  const { info, requests, port } = await startMockBoard(t, home, {
    ok: true, protocolMajor: 2, capabilities: ["rest", "sse"], activeSessions: 0, lifecycle: { activeSessions: 0 },
  });
  const env = envFor(port);
  await assert.rejects(
    resolveBoardTuiSource({ home, env, registerWorkspace: true }),
    /Incompatible Board server: protocolMajor=2, capabilities=\[rest, sse\].*scoped-assets/,
  );
  assert.equal(requests.some(route => route === "POST /api/workspaces/register"), false);

  const source = createOnlineBoardTuiSource(info, { home });
  await assert.rejects(source.fetchItems(), /Incompatible Board server/);
  const errors: string[] = [];
  const unsubscribe = source.subscribe({
    onEvent: () => { throw new Error("incompatible Board must not deliver events"); },
    onState: () => undefined,
    onError: message => { errors.push(message); },
  });
  const deadline = Date.now() + 2000;
  while (!errors.length && Date.now() < deadline) await new Promise(resolvePromise => setTimeout(resolvePromise, 20));
  assert.match(errors[0] ?? "", /Incompatible Board server/);
  unsubscribe();
  source.close();
  assert.equal(requests.some(route => route === "GET /api/items"), false);
});

test("lifecycle status and stop refuse incompatible Boards before sending writes", async t => {
  const root = temporaryRoot(t, "hb-proto-lifecycle-");
  const home = join(root, "home");
  mkdirSync(join(home, ".herdr-bots"), { recursive: true });
  const { requests, port } = await startMockBoard(t, home, {
    ok: true, protocolMajor: 1, capabilities: ["rest", "sse"], activeSessions: 0, lifecycle: { activeSessions: 0 },
  });
  const env = envFor(port);
  await assert.rejects(boardStatus({ home, env }), /Incompatible Board server: protocolMajor=1/);
  await assert.rejects(stopBoard({ home, env }), /Incompatible Board server: protocolMajor=1/);
  assert.equal(requests.some(route => route === "POST /api/shutdown"), false);
  assert.equal(requests.some(route => route === "POST /api/workspaces/register"), false);
});
