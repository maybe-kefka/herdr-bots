import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test, { type TestContext } from "node:test";
import { createBoardServer } from "../dist/board/server/index.js";
import { lifecycleFromHealth } from "../dist/board/lifecycle/index.js";
import { readBoardServerInfo } from "../dist/board/store/index.js";
import { setupHome } from "../dist/runner/index.js";
import { PACKAGE_ROOT } from "../dist/workspace/paths.js";

const BIN = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "bots.mjs");
const SKILL_DIR = join(PACKAGE_ROOT, "skills", "herdr-bots");

function cleanEnv(base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base };
  for (const key of Object.keys(env)) {
    if (/^BOTS_/i.test(key) || key === "HERDR_BOTS_HOME" || /^HC_/i.test(key)) delete env[key];
  }
  return env;
}

function fixture(t: TestContext, assetContent: Record<string, string> = {
  "index.html": "<!doctype html><title>board-v1</title><div id=\"app-root\"></div>",
  "app.js": "console.log('board-app-v1');",
  "styles.css": "body { color: #111; }",
}) {
  const root = mkdtempSync(join(tmpdir(), "hb-board-stale-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, "home");
  setupHome({ homeDir: home });
  const assetsDir = join(root, "assets");
  mkdirSync(assetsDir, { recursive: true });
  for (const [name, content] of Object.entries(assetContent)) writeFileSync(join(assetsDir, name), content);
  const backendFile = join(root, "backend-entry.mjs");
  writeFileSync(backendFile, "export const backend = 'v1';\n");
  return { root, home, assetsDir, backendFile };
}

async function startBoard(t: TestContext, options: Parameters<typeof createBoardServer>[0]) {
  const controller = createBoardServer({ host: "127.0.0.1", port: 0, hcEnabled: false, ...options });
  const info = await controller.start();
  t.after(async () => { await controller.stop(); });
  return { controller, info };
}

function authFetch(info: { url: string; token: string }, path: string): Promise<Response> {
  return fetch(`${info.url}${path}`, { headers: { Authorization: `Bearer ${info.token}` } });
}

async function healthOf(info: { url: string }): Promise<Record<string, unknown>> {
  const response = await fetch(`${info.url}/api/health`, { signal: AbortSignal.timeout(1000) });
  assert.equal(response.status, 200);
  return await response.json() as Record<string, unknown>;
}

async function waitFor<T>(fn: () => Promise<T> | T, predicate: (value: T) => boolean, timeoutMs = 3000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let last = await fn();
  while (!predicate(last) && Date.now() < deadline) {
    await new Promise(resolvePromise => setTimeout(resolvePromise, 30));
    last = await fn();
  }
  assert.ok(predicate(last), `condition not met before ${timeoutMs}ms; last=${JSON.stringify(last)}`);
  return last;
}

interface SseFrame { event: string; json: Record<string, unknown> }

async function openSse(info: { url: string; token: string }) {
  const abort = new AbortController();
  const response = await fetch(`${info.url}/api/events`, {
    headers: { Authorization: `Bearer ${info.token}` },
    signal: abort.signal,
  });
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  const frames: SseFrame[] = [];
  let buffer = "";
  let ended = false;
  const consume = () => {
    let index: number;
    while ((index = buffer.indexOf("\n\n")) >= 0) {
      const block = buffer.slice(0, index);
      buffer = buffer.slice(index + 2);
      let event = "message";
      const data: string[] = [];
      for (const line of block.split("\n")) {
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
      }
      if (!data.length) continue;
      try { frames.push({ event, json: JSON.parse(data.join("\n")) as Record<string, unknown> }); } catch { /* ignore */ }
    }
  };
  void (async () => {
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) { ended = true; return; }
        buffer += decoder.decode(value, { stream: true });
        consume();
      }
    } catch { /* aborted or closed */ }
  })();
  return {
    frames,
    get ended() { return ended; },
    async waitForEvent(name: string, predicate: (frame: SseFrame) => boolean = () => true, timeoutMs = 4000) {
      const deadline = Date.now() + timeoutMs;
      let scanned = 0;
      while (Date.now() < deadline) {
        while (scanned < frames.length) {
          const frame = frames[scanned++];
          if (frame.event === name && predicate(frame)) return frame;
        }
        await new Promise(resolvePromise => setTimeout(resolvePromise, 15));
      }
      throw new Error(`timed out waiting for SSE ${name}; frames=${JSON.stringify(frames)} ended=${ended}`);
    },
    close() { try { abort.abort(); } catch { /* closed */ } },
  };
}

function runCli(args: string[], cwd: string, env: NodeJS.ProcessEnv) {
  return new Promise<{ status: number | null; stdout: string; stderr: string }>((resolvePromise) => {
    const child = spawn(process.execPath, [BIN, ...args], { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => { child.kill("SIGKILL"); }, 15000);
    child.stdout.on("data", chunk => { stdout += chunk; });
    child.stderr.on("data", chunk => { stderr += chunk; });
    child.on("close", status => { clearTimeout(timer); resolvePromise({ status, stdout, stderr }); });
  });
}

test("each board server snapshots assets at startup, keeps serving snapshot bytes after disk changes and reports staleBuild", async t => {
  const first = fixture(t);
  const second = fixture(t, {
    "index.html": "<!doctype html><title>board-v2</title>",
    "app.js": "console.log('board-app-v2');",
    "styles.css": "body { color: #222; }",
  });
  const a = await startBoard(t, {
    home: first.home, env: cleanEnv(), buildAssetsDir: first.assetsDir, buildWatchFiles: [first.backendFile],
    buildCheckTtlMs: 0, buildMonitorIntervalMs: 20,
  });
  const b = await startBoard(t, {
    home: second.home, env: cleanEnv(), buildAssetsDir: second.assetsDir, buildWatchFiles: [second.backendFile],
    buildCheckTtlMs: 0, buildMonitorIntervalMs: 20,
  });

  for (const [server, expected] of [
    [a, { html: "board-v1", js: "board-app-v1", css: "#111" }],
    [b, { html: "board-v2", js: "board-app-v2", css: "#222" }],
  ] as const) {
    const html = await (await authFetch(server.info, "/")).text();
    const js = await (await authFetch(server.info, "/app.js")).text();
    const css = await (await authFetch(server.info, "/styles.css")).text();
    assert.ok(html.includes(expected.html));
    assert.ok(js.includes(expected.js));
    assert.ok(css.includes(expected.css));
    const health = await healthOf(server.info);
    assert.equal(health.staleBuild, false);
    assert.equal((health.lifecycle as Record<string, unknown>).staleBuild, false);
  }

  writeFileSync(join(first.assetsDir, "app.js"), "console.log('board-app-v2-upgraded-and-longer');\n");
  writeFileSync(join(first.assetsDir, "styles.css"), "body { color: #333; }\n");
  writeFileSync(join(first.assetsDir, "index.html"), "<!doctype html><title>board-v2-upgraded</title>");

  const jsAfter = await (await authFetch(a.info, "/app.js")).text();
  const cssAfter = await (await authFetch(a.info, "/styles.css")).text();
  const htmlAfter = await (await authFetch(a.info, "/")).text();
  assert.equal(jsAfter, "console.log('board-app-v1');");
  assert.equal(cssAfter, "body { color: #111; }");
  assert.ok(htmlAfter.includes("board-v1"));
  assert.ok(!htmlAfter.includes("board-v2-upgraded"));

  const health = await waitFor(() => healthOf(a.info), value => value.staleBuild === true);
  assert.equal((health.lifecycle as Record<string, unknown>).staleBuild, true);
  const items = await (await authFetch(a.info, "/api/items")).json() as { lifecycle: Record<string, unknown> };
  assert.equal(items.lifecycle.staleBuild, true);

  // The second instance keeps its own snapshot and stays fresh.
  assert.equal(await (await authFetch(b.info, "/app.js")).text(), "console.log('board-app-v2');");
  assert.equal((await healthOf(b.info)).staleBuild, false);
});

test("missing startup asset keeps the original 404 body while later appearance only flips staleBuild", async t => {
  const { root, home, assetsDir, backendFile } = fixture(t, {
    "index.html": "<!doctype html><title>board-v1</title>",
    "app.js": "console.log('board-app-v1');",
  });
  const { info } = await startBoard(t, {
    home, env: cleanEnv(), buildAssetsDir: assetsDir, buildWatchFiles: [backendFile],
    buildCheckTtlMs: 0, buildMonitorIntervalMs: 20,
  });
  const missing = await fetch(`${info.url}/styles.css`);
  assert.equal(missing.status, 404);
  assert.equal(await missing.text(), "Board asset missing. Run npm run build.\n");
  assert.equal((await healthOf(info)).staleBuild, false);

  writeFileSync(join(assetsDir, "styles.css"), "body { color: #111; }");
  await waitFor(() => healthOf(info), value => value.staleBuild === true);
  const stillMissing = await fetch(`${info.url}/styles.css`);
  assert.equal(stillMissing.status, 404);
  assert.equal(await stillMissing.text(), "Board asset missing. Run npm run build.\n");
  assert.ok(root.length > 0);
});

test("deleting or replacing monitored assets and backend entry flips staleBuild safely", async t => {
  const first = fixture(t);
  const replaceServer = await startBoard(t, {
    home: first.home, env: cleanEnv(), buildAssetsDir: first.assetsDir, buildWatchFiles: [first.backendFile],
    buildCheckTtlMs: 0, buildMonitorIntervalMs: 20,
  });
  writeFileSync(first.backendFile, "export const backend = 'v2-replaced';\n");
  await waitFor(() => healthOf(replaceServer.info), value => value.staleBuild === true);

  const deletedRoot = mkdtempSync(join(tmpdir(), "hb-board-stale-delete-"));
  t.after(() => rmSync(deletedRoot, { recursive: true, force: true }));
  const deletedHome = join(deletedRoot, "home");
  setupHome({ homeDir: deletedHome });
  const deletedAssets = join(deletedRoot, "assets");
  mkdirSync(deletedAssets, { recursive: true });
  writeFileSync(join(deletedAssets, "index.html"), "<!doctype html><title>delete-v1</title>");
  writeFileSync(join(deletedAssets, "app.js"), "console.log('delete-app-v1');");
  writeFileSync(join(deletedAssets, "styles.css"), "body{}");
  const backend = join(deletedRoot, "backend-entry.mjs");
  writeFileSync(backend, "export const backend = 'v1';\n");
  const deleteServer = await startBoard(t, {
    home: deletedHome, env: cleanEnv(), buildAssetsDir: deletedAssets, buildWatchFiles: [backend],
    buildCheckTtlMs: 0, buildMonitorIntervalMs: 20,
  });
  assert.equal((await healthOf(deleteServer.info)).staleBuild, false);
  unlinkSync(join(deletedAssets, "app.js"));
  unlinkSync(backend);
  const health = await waitFor(() => healthOf(deleteServer.info), value => value.staleBuild === true);
  assert.equal(health.ok, true);
  const app = await fetch(`${deleteServer.info.url}/app.js`);
  assert.equal(app.status, 200);
  assert.equal(await app.text(), "console.log('delete-app-v1');");
});

test("connected SSE client learns about drift through a lifecycle frame without reconnecting", async t => {
  const { home, assetsDir, backendFile } = fixture(t);
  const { controller, info } = await startBoard(t, {
    home, env: cleanEnv(), buildAssetsDir: assetsDir, buildWatchFiles: [backendFile],
    buildCheckTtlMs: 0, buildMonitorIntervalMs: 20,
  });
  const sse = await openSse(info);
  t.after(() => sse.close());

  const ready = await sse.waitForEvent("ready");
  assert.equal((ready.json.lifecycle as Record<string, unknown>).staleBuild, false);
  const initialLifecycle = await sse.waitForEvent("lifecycle");
  assert.equal(initialLifecycle.json.staleBuild, false);

  writeFileSync(join(assetsDir, "app.js"), "console.log('board-app-v2-drift');\n");
  const drifted = await sse.waitForEvent("lifecycle", frame => frame.json.staleBuild === true, 3000);
  assert.equal(drifted.json.staleBuild, true);
  assert.equal(drifted.json.reason, "update");
  assert.equal(sse.ended, false, "SSE stream must stay open across drift updates");
  assert.equal(await (await fetch(`${info.url}/app.js`)).text(), "console.log('board-app-v1');");
  await controller.stop();
  await controller.stop();
});

test("bots board status exposes staleBuild in JSON and prints the restart hint only when stale", async t => {
  const { home, assetsDir, backendFile } = fixture(t);
  const nodeOnly = cleanEnv(process.env);
  const { info } = await startBoard(t, {
    home, env: nodeOnly, buildAssetsDir: assetsDir, buildWatchFiles: [backendFile],
    buildCheckTtlMs: 0, buildMonitorIntervalMs: 20,
  });

  const freshJson = await runCli(["board", "status", "--home", home, "--json"], home, nodeOnly);
  assert.equal(freshJson.status, 0, freshJson.stderr);
  const freshReport = JSON.parse(freshJson.stdout) as Record<string, unknown>;
  assert.equal(freshReport.running, true);
  assert.equal(freshReport.staleBuild, false);
  const freshText = await runCli(["board", "status", "--home", home], home, nodeOnly);
  assert.equal(freshText.status, 0, freshText.stderr);
  assert.match(freshText.stdout, /board:\s+running/);
  assert.doesNotMatch(freshText.stdout, /^update:/m);
  assert.doesNotMatch(freshText.stdout, /bots board stop && bots board --bg/);

  writeFileSync(join(assetsDir, "app.js"), "console.log('board-app-v2-drift');\n");
  await waitFor(() => healthOf(info), value => value.staleBuild === true);

  const staleJson = await runCli(["board", "status", "--home", home, "--json"], home, nodeOnly);
  assert.equal(staleJson.status, 0, staleJson.stderr);
  const staleReport = JSON.parse(staleJson.stdout) as Record<string, unknown>;
  assert.equal(staleReport.staleBuild, true);
  const staleText = await runCli(["board", "status", "--home", home], home, nodeOnly);
  assert.equal(staleText.status, 0, staleText.stderr);
  assert.match(staleText.stdout, /update:\s+available \(restart board: bots board stop && bots board --bg\)/);

  // Health payloads from older boards without staleBuild stay compatible.
  const legacy = lifecycleFromHealth({ autoShutdown: false, activeSessions: 2 });
  assert.equal(legacy.activeSessions, 2);
  assert.equal(legacy.staleBuild, undefined);
  const modern = lifecycleFromHealth({ autoShutdown: true, activeSessions: 1, staleBuild: true });
  assert.equal(modern.staleBuild, true);
});

test("packaged skill snapshots assets and monitors its actual bundled server chunk", async t => {
  const root = mkdtempSync(join(tmpdir(), "hb-board-stale-packaged-"));
  let child: ReturnType<typeof spawn> | null = null;
  t.after(() => {
    if (child && child.exitCode === null) {
      try { child.kill("SIGKILL"); } catch { /* already gone */ }
    }
    rmSync(root, { recursive: true, force: true });
  });
  const skill = join(root, "herdr-bots");
  cpSync(SKILL_DIR, skill, { recursive: true });
  const home = join(root, "home");
  setupHome({ homeDir: home });
  const env = cleanEnv(process.env);
  const serverChunkDir = join(skill, "scripts", "chunks");
  const staleChunks = readdirSync(serverChunkDir).filter(file => file.endsWith(".mjs") &&
    readFileSync(join(serverChunkDir, file), "utf8").includes("staleBuild"));
  assert.ok(staleChunks.length >= 1, "packaged server chunk must contain the build monitor");

  child = spawn(process.execPath, [
    join(skill, "scripts", "bots.mjs"), "board", "start", "--home", home, "--port", "0", "--internal-serve", "--json",
  ], { cwd: home, env, stdio: ["ignore", "pipe", "pipe"] });
  let stderr = "";
  child.stderr!.on("data", chunk => { stderr += chunk; });
  const info = await waitFor(() => readBoardServerInfo(home), value => Boolean(value), 8000);
  assert.ok(info, `packaged board did not start: ${stderr}`);
  const base = `http://127.0.0.1:${info!.port}`;
  const originalApp = readFileSync(join(skill, "scripts", "assets", "board", "app.js"), "utf8");
  const served = await (await fetch(`${base}/app.js`)).text();
  assert.equal(served, originalApp);
  const initial = await (await fetch(`${base}/api/health`)).json() as Record<string, unknown>;
  assert.equal(initial.staleBuild, false);

  // Simulate an in-place upgrade that replaces the running module on disk.
  for (const file of staleChunks) {
    writeFileSync(join(serverChunkDir, file), `${readFileSync(join(serverChunkDir, file), "utf8")}\n// upgraded-in-place\n`);
  }
  const drifted = await waitFor(async () => {
    try { return await (await fetch(`${base}/api/health`)).json() as Record<string, unknown>; } catch { return {}; }
  }, value => value.staleBuild === true, 5000);
  assert.equal(drifted.staleBuild, true);

  // Disk asset replacement must not leak into the running process snapshot.
  writeFileSync(join(skill, "scripts", "assets", "board", "app.js"), `${originalApp}\n// upgraded assets\n`);
  const afterAssetChange = await (await fetch(`${base}/app.js`)).text();
  assert.equal(afterAssetChange, originalApp);

  child.kill("SIGTERM");
  const exited = await waitFor(() => child!.exitCode !== null, Boolean, 5000).catch(() => false);
  if (!exited) {
    child.kill("SIGKILL");
    await waitFor(() => child!.exitCode !== null, Boolean, 3000);
  }
  assert.equal(existsSync(join(home, ".herdr-bots", "runtime", "board", "server.json")), false);
  assert.ok(dirname(join(skill, "scripts", "bots.mjs")).length > 0);
});
