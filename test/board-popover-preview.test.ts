import assert from "node:assert/strict";
import {
  mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, truncateSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { createBoardItem } from "../dist/board/store/index.js";
import { createBoardServer } from "../dist/board/server/index.js";
import { setupHome } from "../dist/runner/index.js";
import { installFakeHc } from "./support/fake-hc.mjs";

const TEXT_LIMIT = 2 * 1024 * 1024;
const IMAGE_LIMIT = 32 * 1024 * 1024;

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "hb-board-popover-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, "home");
  setupHome({ homeDir: home });
  return { root, home };
}

function cleanEnv(base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base };
  const isolatedBoardPort = base.BOTS_BOARD_PORT;
  for (const key of Object.keys(env)) {
    if (/^BOTS_/i.test(key) || key === "HERDR_BOTS_HOME" || /^HC_/i.test(key)) delete env[key];
  }
  if (isolatedBoardPort) env.BOTS_BOARD_PORT = isolatedBoardPort;
  return env;
}

async function request(info: { url: string; token: string }, path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  if (!headers.has("Authorization")) headers.set("Authorization", `Bearer ${info.token}`);
  if (init.body !== undefined && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  return fetch(`${info.url}${path}`, { ...init, headers });
}

async function startController(t: TestContext, options: Parameters<typeof createBoardServer>[0]) {
  const controller = createBoardServer({ host: "127.0.0.1", port: 0, ...options });
  const info = await controller.start();
  t.after(async () => { await controller.stop(); });
  return { controller, info };
}

interface SseFrame {
  event: string;
  json: any;
}

async function openSse(info: { url: string; token: string }, t: TestContext) {
  const abort = new AbortController();
  const response = await fetch(`${info.url}/api/events`, {
    headers: { Authorization: `Bearer ${info.token}` },
    signal: abort.signal,
  });
  assert.equal(response.status, 200);
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  const frames: SseFrame[] = [];
  let cursor = 0;
  void (async () => {
    let buffer = "";
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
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
          try { frames.push({ event, json: JSON.parse(data.join("\n")) }); } catch { /* ignore */ }
        }
      }
    } catch { /* aborted */ }
  })();
  t.after(() => abort.abort());
  return {
    async nextEvent(name: string, predicate: (frame: SseFrame) => boolean = () => true, timeoutMs = 4000) {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        while (cursor < frames.length) {
          const frame = frames[cursor++];
          if (frame.event === name && predicate(frame)) return frame;
        }
        await new Promise(resolvePromise => setTimeout(resolvePromise, 15));
      }
      throw new Error(`timed out waiting for SSE ${name}; events=${JSON.stringify(frames)}`);
    },
  };
}

test("lifecycle exposes sanitized session leases across health, items and SSE ready/lifecycle", async t => {
  const { home } = fixture(t);
  const { info } = await startController(t, {
    home, hcEnabled: false, env: cleanEnv(), autoShutdown: false, idleGraceMs: 1000, sessionSweepIntervalMs: 1000,
  });
  const publicInfo = { url: info.url, token: info.token };

  const initialHealth = await fetch(`${info.url}/api/health`);
  assert.equal(initialHealth.status, 200);
  const initial = await initialHealth.json();
  assert.deepEqual(initial.sessions, []);
  assert.equal(initial.activeSessions, 0);

  const sse = await openSse(info, t);
  await sse.nextEvent("ready", frame => frame.json?.lifecycle?.sessions?.length === 0);
  await sse.nextEvent("lifecycle", frame => frame.json?.sessions?.length === 0);

  const acquire = (body: Record<string, unknown>) => request(info, "/api/sessions/acquire", {
    method: "POST", body: JSON.stringify(body),
  });
  assert.equal((await acquire({ sessionId: "s-local", pid: process.pid, home, bot: "helper" })).status, 200);
  assert.equal((await acquire({ sessionId: "s-hc", pid: process.pid, home, hcTerminal: "t-123" })).status, 200);

  const health = await fetch(`${info.url}/api/health`).then(response => response.json());
  assert.equal(health.activeSessions, 2);
  assert.equal(health.sessions.length, 2);
  for (const session of health.sessions) {
    assert.deepEqual(Object.keys(session).sort(), ["acquiredAt", "bot", "hcTerminal", "home", "sessionId"]);
    assert.equal("pid" in session, false, "session projection must not expose pid");
    assert.equal(typeof session.acquiredAt, "string");
    assert.ok(Number.isFinite(Date.parse(session.acquiredAt)));
  }
  assert.deepEqual(health.sessions.map((session: any) => ({
    sessionId: session.sessionId, hcTerminal: session.hcTerminal, bot: session.bot, home: session.home,
  })), [
    { sessionId: "s-local", hcTerminal: null, bot: "helper", home },
    { sessionId: "s-hc", hcTerminal: "t-123", bot: null, home },
  ]);

  const items = await request(info, "/api/items").then(response => response.json());
  assert.deepEqual(items.lifecycle, health.lifecycle);
  assert.equal(items.lifecycle.sessions.length, 2);

  const acquiredFrame = await sse.nextEvent("lifecycle", frame => frame.json?.activeSessions === 2);
  assert.deepEqual(acquiredFrame.json.sessions, health.sessions);
  assert.equal(acquiredFrame.json.reason, "update");

  assert.equal((await acquire({ sessionId: "s-third", pid: process.pid, home, bot: "third" })).status, 200);
  const thirdFrame = await sse.nextEvent("lifecycle", frame => frame.json?.activeSessions === 3);
  assert.equal(thirdFrame.json.sessions.length, 3);
  assert.ok(thirdFrame.json.sessions.some((session: any) => session.sessionId === "s-third" && session.bot === "third"));

  assert.equal((await request(info, "/api/sessions/release", {
    method: "POST", body: JSON.stringify({ sessionId: "s-local" }),
  })).status, 200);
  const releasedFrame = await sse.nextEvent("lifecycle", frame => frame.json?.activeSessions === 2);
  assert.deepEqual(releasedFrame.json.sessions.map((session: any) => session.sessionId), ["s-hc", "s-third"]);

  const stateAfter = await fetch(`${info.url}/api/health`).then(response => response.json());
  assert.equal(stateAfter.activeSessions, 2);
  assert.equal(stateAfter.sessions.some((session: any) => session.sessionId === "s-local"), false);

  // The public health probe stays read-only: releasing a lease still requires auth.
  const unauthRelease = await fetch(`${info.url}/api/sessions/release`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId: "s-hc" }),
  });
  assert.equal(unauthRelease.status, 401);
  assert.equal((await fetch(`${info.url}/api/health`).then(response => response.json())).sessions.length, 2);
});

test("file preview enforces 2 MiB text and 32 MiB image limits with authorized raw image delivery", async t => {
  const { root, home } = fixture(t);
  const allowedMd = join(root, "allowed.md");
  writeFileSync(allowedMd, "# Title\n\nallowed content\n", "utf8");
  const allowedCode = join(root, "sample.ts");
  writeFileSync(allowedCode, "export const answer = 42;\n", "utf8");
  const hugeText = join(root, "huge.txt");
  writeFileSync(hugeText, "");
  truncateSync(hugeText, TEXT_LIMIT + 1);
  const sparseHugeText = join(root, "sparse-huge.txt");
  writeFileSync(sparseHugeText, "");
  truncateSync(sparseHugeText, 3 * 1024 * 1024 * 1024 + 1);
  const hugeImage = join(root, "huge.png");
  writeFileSync(hugeImage, "");
  truncateSync(hugeImage, IMAGE_LIMIT + 1);
  const outsideImage = join(root, "outside.png");
  writeFileSync(outsideImage, "secret-image", "utf8");

  const images: Array<{ ext: string; mime: string; bytes: Buffer }> = [
    { ext: ".png", mime: "image/png", bytes: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]) },
    { ext: ".jpg", mime: "image/jpeg", bytes: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 4, 5]) },
    { ext: ".jpeg", mime: "image/jpeg", bytes: Buffer.from([0xff, 0xd8, 0xff, 0xe1, 6, 7]) },
    { ext: ".webp", mime: "image/webp", bytes: Buffer.from("RIFF0000WEBP", "ascii") },
    { ext: ".gif", mime: "image/gif", bytes: Buffer.from("GIF89a", "ascii") },
    { ext: ".svg", mime: "image/svg+xml", bytes: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', "utf8") },
    { ext: ".bmp", mime: "image/bmp", bytes: Buffer.from("BM", "ascii") },
    { ext: ".ico", mime: "image/x-icon", bytes: Buffer.from([0, 0, 1, 0]) },
    { ext: ".avif", mime: "image/avif", bytes: Buffer.from("ftypavif", "ascii") },
  ];
  const imagePaths = images.map(image => {
    const path = join(root, `sample${image.ext}`);
    writeFileSync(path, image.bytes);
    return path;
  });
  const symlinkImage = join(root, "link.png");
  symlinkSync(imagePaths[0], symlinkImage);
  const missingPath = join(root, "missing.md");
  writeFileSync(missingPath, "temporary", "utf8");

  const { info } = await startController(t, { home, hcEnabled: false, env: cleanEnv() });
  const item = createBoardItem({
    home,
    title: "Preview files",
    files: [allowedMd, allowedCode, hugeText, sparseHugeText, hugeImage, ...imagePaths, symlinkImage, missingPath],
    env: cleanEnv(),
  });
  const filePath = (path: string) => `/api/items/file?home=${encodeURIComponent(home)}&id=${encodeURIComponent(item.id)}&path=${encodeURIComponent(path)}`;
  rmSync(missingPath);

  // Auth boundary applies to both metadata and raw delivery.
  assert.equal((await fetch(`${info.url}${filePath(allowedMd)}`)).status, 401);
  assert.equal((await fetch(`${info.url}${filePath(imagePaths[0])}&raw=1`)).status, 401);

  const textMetaResponse = await request(info, filePath(allowedMd));
  assert.equal(textMetaResponse.status, 200);
  const textMeta = await textMetaResponse.json();
  assert.equal(textMeta.kind, "text");
  assert.equal(textMeta.content, "# Title\n\nallowed content\n");
  assert.equal(textMeta.size, Buffer.byteLength("# Title\n\nallowed content\n"));
  assert.equal(typeof textMeta.path, "string");

  const codeMetaResponse = await request(info, filePath(allowedCode));
  assert.equal(codeMetaResponse.status, 200);
  const codeMeta = await codeMetaResponse.json();
  assert.equal(codeMeta.kind, "text");
  assert.equal(codeMeta.content, "export const answer = 42;\n");

  const rawText = await request(info, `${filePath(allowedMd)}&raw=1`);
  assert.equal(rawText.status, 415);
  const rawHugeText = await request(info, `${filePath(hugeText)}&raw=1`);
  assert.equal(rawHugeText.status, 415, "raw=1 on non-image files is rejected as 415 before size limits");

  for (let index = 0; index < images.length; index += 1) {
    const image = images[index];
    const path = imagePaths[index];
    const metaResponse = await request(info, filePath(path));
    assert.equal(metaResponse.status, 200, `${image.ext} metadata status`);
    const meta = await metaResponse.json();
    assert.equal(meta.kind, "image", `${image.ext} kind`);
    assert.equal(meta.mime, image.mime, `${image.ext} mime`);
    assert.equal(meta.size, image.bytes.length, `${image.ext} size`);
    assert.equal("content" in meta, false, `${image.ext} metadata must not include text content`);
    assert.equal(typeof meta.rawUrl, "string");
    assert.match(meta.rawUrl, /raw=1/);

    const rawResponse = await request(info, meta.rawUrl);
    assert.equal(rawResponse.status, 200, `${image.ext} raw status`);
    assert.equal(rawResponse.headers.get("content-type"), image.mime, `${image.ext} content-type`);
    assert.equal(rawResponse.headers.get("x-content-type-options"), "nosniff");
    assert.equal(rawResponse.headers.get("cache-control"), "no-store");
    const csp = rawResponse.headers.get("content-security-policy") ?? "";
    assert.match(csp, /default-src 'none'/);
    assert.match(csp, /script-src 'none'/);
    assert.match(csp, /sandbox/);
    const bytes = Buffer.from(await rawResponse.arrayBuffer());
    assert.ok(bytes.equals(image.bytes), `${image.ext} raw bytes must match source`);
  }

  const hugeTextResponse = await request(info, filePath(hugeText));
  assert.equal(hugeTextResponse.status, 413);
  const hugeTextError = await hugeTextResponse.json();
  assert.match(hugeTextError.error, /2 MiB/);
  assert.match(hugeTextError.error, /2 MB/);
  assert.equal(hugeTextError.limit, TEXT_LIMIT);

  // A 3 GiB sparse text file must be rejected by the stat check before any full read allocation.
  const sparseTextResponse = await request(info, filePath(sparseHugeText));
  assert.equal(sparseTextResponse.status, 413);
  const sparseTextError = await sparseTextResponse.json();
  assert.match(sparseTextError.error, /2 MiB/);
  assert.equal(sparseTextError.limit, TEXT_LIMIT);
  const sparseRawResponse = await request(info, `${filePath(sparseHugeText)}&raw=1`);
  assert.equal(sparseRawResponse.status, 415);

  for (const suffix of ["", "&raw=1"]) {
    const hugeImageResponse = await request(info, `${filePath(hugeImage)}${suffix}`);
    assert.equal(hugeImageResponse.status, 413);
    const hugeImageError = await hugeImageResponse.json();
    assert.match(hugeImageError.error, /32 MiB/);
    assert.match(hugeImageError.error, /32 MB/);
    assert.equal(hugeImageError.limit, IMAGE_LIMIT);
  }

  assert.equal((await request(info, filePath(outsideImage))).status, 403);
  assert.equal((await request(info, `${filePath(outsideImage)}&raw=1`)).status, 403);
  assert.equal((await request(info, filePath(symlinkImage))).status, 403);
  assert.equal((await request(info, `${filePath(symlinkImage)}&raw=1`)).status, 403);
  assert.equal((await request(info, filePath(missingPath))).status, 404);
  assert.equal((await request(info, `${filePath(missingPath)}&raw=1`)).status, 404);

  if (process.platform !== "win32") {
    rmSync(join(root, "sample.png"));
    symlinkSync(outsideImage, join(root, "sample.png"));
    assert.equal((await request(info, filePath(join(root, "sample.png")))).status, 403);
    assert.equal((await request(info, `${filePath(join(root, "sample.png"))}&raw=1`)).status, 403);
  }

  assert.equal(readFileSync(allowedMd, "utf8"), "# Title\n\nallowed content\n");
});

test("board-link leases expose their visible parent terminal while reclaiming by link terminal liveness", async t => {
  const { root, home } = fixture(t);
  const fake = installFakeHc(root);
  fake.writeState({
    terminals: [
      { address: "t-host-explicit", name: "console-a", cwd: home, state: "live", labels: { kind: "agent", bot: "console" } },
      { address: "t-host-fallback", name: "console-b", cwd: home, state: "live", labels: { kind: "agent", bot: "console" } },
      {
        address: "t-link-explicit",
        name: "bots-board-t-host-explicit",
        cwd: home,
        state: "live",
        parent: "t-host-explicit",
        labels: { kind: "board-link", parent_tab: "t-host-explicit" },
      },
      {
        address: "t-link-fallback",
        name: "bots-board-t-host-fallback",
        cwd: home,
        state: "live",
        parent: "t-host-fallback",
        labels: { kind: "board-link", parent_tab: "t-host-fallback" },
      },
    ],
  });
  const env = fake.env(cleanEnv());
  const { controller, info } = await startController(t, {
    home, hcEnabled: true, env, autoShutdown: false, idleGraceMs: 1000, sessionSweepIntervalMs: 80,
  });

  // Explicit targetTerminal maps immediately, and legacy board-link without targetTerminal maps via hc parent_tab.
  assert.equal((await request(info, "/api/sessions/acquire", {
    method: "POST",
    body: JSON.stringify({ sessionId: "s-explicit", hcTerminal: "t-link-explicit", targetTerminal: "t-host-explicit", bot: "console", home }),
  })).status, 200);
  assert.equal((await request(info, "/api/sessions/acquire", {
    method: "POST",
    body: JSON.stringify({ sessionId: "s-fallback", hcTerminal: "t-link-fallback", bot: "console", home }),
  })).status, 200);
  controller.refreshTerminals("test-sync");

  const health = await fetch(`${info.url}/api/health`).then(res => res.json());
  assert.deepEqual(
    health.sessions.map((entry: any) => ({ sessionId: entry.sessionId, hcTerminal: entry.hcTerminal })),
    [
      { sessionId: "s-explicit", hcTerminal: "t-host-explicit" },
      { sessionId: "s-fallback", hcTerminal: "t-host-fallback" },
    ],
  );

  // Removing the board-link terminal still reclaims the lease even while the host Tab remains live.
  fake.writeState({
    terminals: [
      { address: "t-host-explicit", name: "console-a", cwd: home, state: "live", labels: { kind: "agent", bot: "console" } },
      { address: "t-host-fallback", name: "console-b", cwd: home, state: "live", labels: { kind: "agent", bot: "console" } },
      {
        address: "t-link-fallback",
        name: "bots-board-t-host-fallback",
        cwd: home,
        state: "live",
        parent: "t-host-fallback",
        labels: { kind: "board-link", parent_tab: "t-host-fallback" },
      },
    ],
  });
  const deadline = Date.now() + 3000;
  let afterReclaim = health;
  while (Date.now() < deadline && afterReclaim.activeSessions !== 1) {
    await new Promise(resolvePromise => setTimeout(resolvePromise, 40));
    afterReclaim = await fetch(`${info.url}/api/health`).then(res => res.json());
  }
  assert.equal(afterReclaim.activeSessions, 1);
  assert.deepEqual(afterReclaim.sessions.map((entry: any) => entry.hcTerminal), ["t-host-fallback"]);
});
