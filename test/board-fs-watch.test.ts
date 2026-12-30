import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { createBoardServer, type BoardServerController, type CreateBoardServerOptions } from "@herdr-bots/board/server";
import {
  FS_WATCH_CONFIG_DIRS, FS_WATCH_DEFAULT_LIMIT, FS_WATCH_DEBOUNCE_MS, FS_WATCH_OVERFLOW_THRESHOLD,
  type FsWatchStats,
} from "@herdr-bots/board/server/fs-watch";
import { isBoardFsEvent } from "@herdr-bots/board-ui/shared/lib/fs-stream";
import type { BoardFsEvent, FsWatchResponse } from "@herdr-bots/protocol/fs-tree";
import { setupHome } from "@herdr-bots/board/runner";

function cleanEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  const isolatedBoardPort = env.BOTS_BOARD_PORT;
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

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "hb-board-fs-watch-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const boardHome = join(root, "board-home");
  setupHome({ homeDir: boardHome });
  return { root, boardHome };
}

function makeWorkspace(root: string, name: string): string {
  const workspace = join(root, name);
  mkdirSync(workspace, { recursive: true });
  return workspace;
}

async function startBoard(t: TestContext, options: CreateBoardServerOptions) {
  const controller = createBoardServer({ host: "127.0.0.1", port: 0, hcEnabled: false, env: cleanEnv(), ...options });
  const info = await controller.start();
  t.after(async () => { await controller.stop(); });
  return { controller, info };
}

async function register(info: { url: string; token: string }, home: string): Promise<string> {
  const response = await request(info, "/api/workspaces/register", {
    method: "POST",
    body: JSON.stringify({ home }),
  });
  assert.equal(response.status, 200);
  const body = await response.json() as { workspaces: string[] };
  return body.workspaces.find(entry => entry === home) ?? body.workspaces[body.workspaces.length - 1] ?? home;
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => { setTimeout(resolve, ms); });
}

async function waitFor<T>(label: string, probe: () => T | undefined | null | false, timeoutMs = 3000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = probe();
    if (value !== undefined && value !== null && value !== false) return value;
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${label}`);
    await sleep(10);
  }
}

interface SseClient {
  readonly clientId: string;
  readonly fsSeq: number;
  readonly ready: Record<string, unknown>;
  readonly events: BoardFsEvent[];
  close(): void;
}

async function openSse(t: TestContext, info: { url: string; token: string }): Promise<SseClient> {
  const abort = new AbortController();
  const response = await fetch(`${info.url}/api/events`, {
    headers: { Authorization: `Bearer ${info.token}` },
    signal: abort.signal,
  });
  assert.equal(response.status, 200);
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let ready: Record<string, unknown> | null = null;
  const events: BoardFsEvent[] = [];
  const pump = (async () => {
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let index: number;
        while ((index = buffer.indexOf("\n\n")) >= 0) {
          const frame = buffer.slice(0, index);
          buffer = buffer.slice(index + 2);
          let eventName = "message";
          let dataLine = "";
          for (const line of frame.split("\n")) {
            if (line.startsWith("event:")) eventName = line.slice(6).trim();
            else if (line.startsWith("data:")) dataLine += line.slice(5).trim();
          }
          if (!dataLine) continue;
          const data = JSON.parse(dataLine) as Record<string, unknown>;
          if (eventName === "ready") ready = data;
          else if (eventName === "fs" && isBoardFsEvent(data)) events.push(data);
        }
      }
    } catch {
      // aborted by test teardown
    }
  })();
  void pump;
  const readyFrame = await waitFor("SSE ready frame", () => ready, 3000);
  t.after(() => abort.abort());
  return {
    clientId: String(readyFrame.clientId),
    fsSeq: Number(readyFrame.fsSeq),
    ready: readyFrame,
    events,
    close: () => abort.abort(),
  };
}

async function postWatch(
  info: { url: string; token: string },
  body: unknown,
  init: RequestInit = {},
): Promise<Response> {
  return request(info, "/api/fs/watch", { method: "POST", body: JSON.stringify(body), ...init });
}

async function watchPaths(
  info: { url: string; token: string },
  clientId: string,
  home: string,
  paths: string[],
): Promise<FsWatchResponse> {
  const response = await postWatch(info, { clientId, home, paths });
  const text = await response.text();
  assert.equal(response.status, 200, text);
  return JSON.parse(text) as FsWatchResponse;
}

function stateMap(response: FsWatchResponse): Record<string, string> {
  return Object.fromEntries(response.paths.map(entry => [entry.path, entry.watchState]));
}

function watcherCount(controller: BoardServerController, expected: number): Promise<FsWatchStats> {
  return waitFor(`watcher count ${expected}`, () => {
    const stats = controller.fsWatchStats();
    return stats.watchers === expected ? stats : null;
  });
}

test("SSE ready issues unique clientIds with fsSeq baseline and fs watch enforces auth, CSRF and lease", async t => {
  const { boardHome } = fixture(t);
  const { controller, info } = await startBoard(t, { home: boardHome });
  const workspace = makeWorkspace(join(boardHome, ".."), "work-auth");
  await register(info, workspace);

  const first = await openSse(t, info);
  const second = await openSse(t, info);
  assert.match(first.clientId, /^[A-Za-z0-9_-]{8,}$/);
  assert.match(second.clientId, /^[A-Za-z0-9_-]{8,}$/);
  assert.notEqual(first.clientId, second.clientId, "each SSE connection gets a unique clientId");
  assert.equal(first.fsSeq, 0, "fsSeq baseline starts at zero");
  assert.equal(second.fsSeq, 0);
  assert.equal(first.ready.pid, process.pid);
  assert.equal(first.ready.home, boardHome);
  assert.equal(first.ready.hostHome, boardHome);
  assert.equal(typeof first.ready.lifecycle, "object");

  const unauthorized = await fetch(`${info.url}/api/fs/watch`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ clientId: first.clientId, home: workspace, paths: [""] }),
  });
  assert.equal(unauthorized.status, 401);

  const badOrigin = await postWatch(info, { clientId: first.clientId, home: workspace, paths: [""] }, {
    headers: { Origin: "http://evil.example" },
  });
  assert.equal(badOrigin.status, 403);
  const crossSite = await postWatch(info, { clientId: first.clientId, home: workspace, paths: [""] }, {
    headers: { "Sec-Fetch-Site": "cross-site" },
  });
  assert.equal(crossSite.status, 403);
  assert.equal((await request(info, "/api/fs/watch")).status, 405);

  for (const invalid of [
    {},
    { clientId: first.clientId, home: workspace },
    { clientId: first.clientId, home: workspace, paths: "src" },
    { clientId: first.clientId, home: workspace, paths: [1] },
    { clientId: 42, home: workspace, paths: [""] },
    { clientId: first.clientId, home: "", paths: [""] },
    { clientId: first.clientId, home: "bad\0home", paths: [""] },
  ]) {
    assert.equal((await postWatch(info, invalid)).status, 400, `invalid watch body ${JSON.stringify(invalid)}`);
  }
  assert.equal((await postWatch(info, { clientId: "missing-lease", home: workspace, paths: [""] })).status, 404);
  const unregistered = join(boardHome, "..", "unregistered");
  mkdirSync(unregistered, { recursive: true });
  assert.equal((await postWatch(info, { clientId: first.clientId, home: unregistered, paths: [""] })).status, 403);

  assert.equal(controller.fsWatchStats().clients, 2);
  first.close();
  second.close();
  await waitFor("client leases released", () => controller.fsWatchStats().clients === 0 ? true : null);
});

test("fs watch reports invalid paths per entry without poisoning valid watchers", async t => {
  const { root, boardHome } = fixture(t);
  const { controller, info } = await startBoard(t, { home: boardHome });
  const workspace = makeWorkspace(root, "work-boundary");
  const outside = makeWorkspace(root, "outside");
  writeFileSync(join(outside, "secret.txt"), "secret\n");
  mkdirSync(join(workspace, "src"));
  writeFileSync(join(workspace, "notes.txt"), "notes\n");
  symlinkSync(outside, join(workspace, "escape-dir"), "dir");
  symlinkSync(join(workspace, "notes.txt"), join(workspace, "alias.txt"));
  symlinkSync(join(outside, "missing-target"), join(workspace, "dangling-escape-dir"), "dir");
  await register(info, workspace);

  const client = await openSse(t, info);
  const initial = await watchPaths(info, client.clientId, workspace, ["", "src", "escape-dir", "missing", "dangling-escape-dir"]);
  assert.deepEqual(stateMap(initial), {
    "": "watched", src: "watched", "escape-dir": "unsupported", missing: "unsupported", "dangling-escape-dir": "unsupported",
  });
  assert.equal(initial.paths.find(entry => entry.path === "escape-dir")?.reason, "outside-root");
  assert.equal(initial.paths.find(entry => entry.path === "missing")?.reason, "not-found");
  assert.equal(initial.paths.find(entry => entry.path === "dangling-escape-dir")?.reason, "outside-root");
  assert.equal(initial.paths.find(entry => entry.path === "")?.reason, undefined);
  assert.equal(controller.fsWatchStats().watchers, 2, "invalid entries never poison root or valid directories");

  const badCases: Array<[string, string]> = [
    ["/etc/passwd", "invalid-path"],
    ["C:\\Windows\\win.ini", "invalid-path"],
    ["src\\index.ts", "invalid-path"],
    ["..", "outside-root"],
    ["../outside", "outside-root"],
    ["src/../../outside", "outside-root"],
    ["bad\0dir", "invalid-path"],
    ["escape-dir", "outside-root"],
    ["missing", "not-found"],
    ["notes.txt", "invalid-path"],
  ];
  for (const [badPath, reason] of badCases) {
    const mixed = await watchPaths(info, client.clientId, workspace, ["", "src", badPath]);
    assert.equal(stateMap(mixed)[""], "watched");
    assert.equal(stateMap(mixed).src, "watched");
    assert.equal(stateMap(mixed)[badPath], "unsupported", `bad path ${JSON.stringify(badPath)} stays unsupported`);
    assert.equal(mixed.paths.find(entry => entry.path === badPath)?.reason, reason);
    assert.equal(controller.fsWatchStats().watchers, 2, `bad path ${JSON.stringify(badPath)} must not disturb valid watchers`);
  }
});

test("fs watch shares one watcher per real directory, releases on replace/close and reports all states", async t => {
  assert.equal(FS_WATCH_DEFAULT_LIMIT, 64);
  assert.equal(FS_WATCH_DEBOUNCE_MS, 200);
  assert.equal(FS_WATCH_OVERFLOW_THRESHOLD, 32);
  assert.ok(FS_WATCH_CONFIG_DIRS.includes(".herdr-bots"));

  const { root, boardHome } = fixture(t);
  const workspace = makeWorkspace(root, "work-share");
  mkdirSync(join(workspace, "src"));
  mkdirSync(join(workspace, "docs"));
  mkdirSync(join(workspace, ".git"));
  mkdirSync(join(workspace, "node_modules", "pkg"), { recursive: true });
  mkdirSync(join(workspace, "target"));
  const { controller, info } = await startBoard(t, { home: boardHome });
  await register(info, workspace);

  const first = await openSse(t, info);
  const second = await openSse(t, info);
  const requested = ["", "src", ".git", "node_modules/pkg", "target"];
  const firstResponse = await watchPaths(info, first.clientId, workspace, requested);
  assert.deepEqual(firstResponse.clientId, first.clientId);
  assert.equal(firstResponse.home, workspace);
  assert.equal(firstResponse.fsSeq, 0);
  assert.deepEqual(stateMap(firstResponse), {
    "": "watched",
    src: "watched",
    ".git": "unwatched-heavy",
    "node_modules/pkg": "unwatched-heavy",
    target: "unwatched-heavy",
  });
  assert.equal(controller.fsWatchStats().watchers, 2, "root and src share two OS watchers");
  assert.equal(controller.fsWatchStats().configWatchers, 0);

  const shared = await watchPaths(info, second.clientId, workspace, ["", "src"]);
  assert.deepEqual(stateMap(shared), { "": "watched", src: "watched" });
  assert.equal(controller.fsWatchStats().watchers, 2, "a second client shares the existing OS watchers");

  first.close();
  await waitFor("first client released", () => controller.fsWatchStats().clients === 1 ? true : null);
  assert.equal(controller.fsWatchStats().watchers, 2, "shared watchers stay alive while another client references them");
  second.close();
  await waitFor("all watchers released", () => controller.fsWatchStats().watchers === 0 ? true : null);
  assert.equal(controller.fsWatchStats().configWatchers, 0);

  const third = await openSse(t, info);
  await watchPaths(info, third.clientId, workspace, ["src"]);
  assert.equal(controller.fsWatchStats().watchers, 1);
  const replaced = await watchPaths(info, third.clientId, workspace, [""]);
  assert.deepEqual(stateMap(replaced), { "": "watched" });
  assert.equal(controller.fsWatchStats().watchers, 1, "replacing the set releases the dropped directory watcher");
  const cleared = await watchPaths(info, third.clientId, workspace, []);
  assert.deepEqual(cleared.paths, []);
  assert.equal(controller.fsWatchStats().watchers, 0);
  assert.equal(controller.fsWatchStats().configWatchers, 0);

  const limitedHome = join(root, "board-limited");
  setupHome({ homeDir: limitedHome });
  const limited = await startBoard(t, { home: limitedHome, fsWatchLimit: 1 });
  await register(limited.info, workspace);
  const limitedClient = await openSse(t, limited.info);
  const capResponse = await watchPaths(limited.info, limitedClient.clientId, workspace, ["src", "docs"]);
  assert.deepEqual(stateMap(capResponse), { src: "watched", docs: "cap-reached" });
  assert.equal(limited.controller.fsWatchStats().watchers, 1);
  const swapped = await watchPaths(limited.info, limitedClient.clientId, workspace, ["docs"]);
  assert.deepEqual(stateMap(swapped), { docs: "watched" });
  assert.equal(limited.controller.fsWatchStats().watchers, 1, "capacity released by replacement is reusable immediately");

  const unsupportedHome = join(root, "board-unsupported");
  setupHome({ homeDir: unsupportedHome });
  const unsupported = await startBoard(t, { home: unsupportedHome, fsWatchSupported: false });
  await register(unsupported.info, workspace);
  const unsupportedClient = await openSse(t, unsupported.info);
  const unsupportedResponse = await watchPaths(unsupported.info, unsupportedClient.clientId, workspace, ["src"]);
  assert.deepEqual(stateMap(unsupportedResponse), { src: "unsupported" });
  assert.equal(unsupported.controller.fsWatchStats().watchers, 0);
});

test("fs watch empty declaration frees only the clearing client and keeps shared watchers and config watchers", async t => {
  const { root, boardHome } = fixture(t);
  const workspace = makeWorkspace(root, "work-clear-shared");
  mkdirSync(join(workspace, "src"));
  mkdirSync(join(workspace, "docs"));
  mkdirSync(join(workspace, ".herdr-bots"));
  const { controller, info } = await startBoard(t, { home: boardHome });
  const registered = await register(info, workspace);
  const first = await openSse(t, info);
  const second = await openSse(t, info);
  await watchPaths(info, first.clientId, registered, ["", "src"]);
  await watchPaths(info, second.clientId, registered, ["", "src"]);
  const sharedStats = controller.fsWatchStats();
  assert.equal(sharedStats.watchers, 2);
  assert.ok(sharedStats.configWatchers >= 1);
  assert.equal(sharedStats.clients, 2);

  const clearedFirst = await watchPaths(info, first.clientId, registered, []);
  assert.deepEqual(clearedFirst.paths, []);
  assert.equal(controller.fsWatchStats().watchers, 2, "second client still references both shared directory watchers");
  assert.equal(controller.fsWatchStats().configWatchers, sharedStats.configWatchers,
    "shared home config watchers stay alive while another client watches that home");
  assert.equal(controller.fsWatchStats().clients, 2, "clearing a declaration keeps the SSE lease");

  writeFileSync(join(workspace, "src", "shared.ts"), "export const shared = 1;\n");
  const event = await waitFor("second client event while first declares empty", () => second.events[0], 4000);
  assert.equal(event.kind, "dirs");
  if (event.kind === "dirs") assert.ok(event.dirs.includes("src"));

  await watchPaths(info, second.clientId, registered, []);
  const releasedStats = controller.fsWatchStats();
  assert.equal(releasedStats.watchers, 0);
  assert.equal(releasedStats.configWatchers, 0);
  assert.equal(releasedStats.clients, 2);

  await watchPaths(info, first.clientId, registered, ["", "src"]);
  assert.equal(controller.fsWatchStats().watchers, 2, "re-entering the file view re-subscribes the same lease");
  assert.ok(controller.fsWatchStats().configWatchers >= 1);
  writeFileSync(join(workspace, "src", "again.ts"), "export const again = 1;\n");
  const resubscribed = await waitFor("first client event after re-subscribe", () => first.events[0], 4000);
  assert.equal(resubscribed.kind, "dirs");
});

test("fs watch debounces real changes per home and emits monotonic BoardFsEvent batches", async t => {
  const { root, boardHome } = fixture(t);
  const workspace = makeWorkspace(root, "work-events");
  mkdirSync(join(workspace, "src"));
  const { controller, info } = await startBoard(t, { home: boardHome });
  const registered = await register(info, workspace);
  const client = await openSse(t, info);
  await watchPaths(info, client.clientId, registered, ["", "src"]);
  await watcherCount(controller, 2);

  writeFileSync(join(workspace, "alpha.txt"), "one\n");
  writeFileSync(join(workspace, "beta.txt"), "two\n");
  writeFileSync(join(workspace, "src", "index.ts"), "export const x = 1;\n");
  const first = await waitFor("first fs batch", () => client.events[0], 4000);
  assert.equal(first.kind, "dirs");
  assert.equal(first.home, registered);
  assert.equal(first.seq, 1);
  assert.equal(first.catalogChanged, false);
  assert.ok(!Number.isNaN(Date.parse(first.changedAt)));
  if (first.kind !== "dirs") throw new Error("expected dirs");
  assert.deepEqual(first.dirs, ["", "src"]);
  await sleep(320);
  assert.equal(client.events.length, 1, "bursts inside the debounce window coalesce into one batch");

  writeFileSync(join(workspace, "src", "index.ts"), "export const x = 2;\n");
  const second = await waitFor("second fs batch", () => client.events.find(event => event.seq > 1), 4000);
  assert.equal(second.kind, "dirs");
  assert.equal(second.seq, 2);
  assert.equal(second.home, registered);
  if (second.kind !== "dirs") throw new Error("expected dirs");
  assert.deepEqual(second.dirs, ["src"]);
});

test("fs watch folds windows touching more than the overflow threshold into one overflow event", async t => {
  const { root, boardHome } = fixture(t);
  const workspace = makeWorkspace(root, "work-overflow");
  const dirs = Array.from({ length: FS_WATCH_OVERFLOW_THRESHOLD + 1 }, (_, index) => `d${String(index).padStart(2, "0")}`);
  for (const dir of dirs) mkdirSync(join(workspace, dir));
  const { controller, info } = await startBoard(t, { home: boardHome });
  const registered = await register(info, workspace);
  const client = await openSse(t, info);
  const response = await watchPaths(info, client.clientId, registered, dirs);
  assert.equal(response.paths.length, dirs.length);
  assert.ok(response.paths.every(entry => entry.watchState === "watched"));
  assert.equal(controller.fsWatchStats().watchers, dirs.length);

  for (const dir of dirs) writeFileSync(join(workspace, dir, "file.txt"), dir);
  const event = await waitFor("overflow event", () => client.events[0], 5000);
  assert.equal(event.kind, "overflow");
  assert.equal(event.home, registered);
  assert.equal(event.seq, 1);
  assert.equal(event.catalogChanged, false);
  assert.equal("dirs" in event, false, "overflow omits the dir list");
  assert.ok(!Number.isNaN(Date.parse(event.changedAt)));
});

test("fs watch flags catalogChanged for config, bots and teams sources scoped per home", async t => {
  const { root, boardHome } = fixture(t);
  const workspace = makeWorkspace(root, "work-catalog");
  mkdirSync(join(workspace, ".herdr-bots", "bots", "alpha"), { recursive: true });
  mkdirSync(join(workspace, ".herdr-bots", "teams", "squad"), { recursive: true });
  writeFileSync(join(workspace, ".herdr-bots", "config.local.jsonc"), "{}\n");
  writeFileSync(join(workspace, ".herdr-bots", "bots", "alpha", "bot.jsonc"), "{}\n");
  const other = makeWorkspace(root, "work-other");
  const { controller, info } = await startBoard(t, { home: boardHome });
  const registered = await register(info, workspace);
  await register(info, other);
  const client = await openSse(t, info);
  await watchPaths(info, client.clientId, registered, [""]);
  assert.equal(controller.fsWatchStats().watchers, 1);
  assert.equal(controller.fsWatchStats().configWatchers, 5, ".herdr-bots, bots, teams and bot/team child dirs are watched lightly");

  writeFileSync(join(workspace, ".herdr-bots", "config.local.jsonc"), JSON.stringify({ launches: { nightly: { cli: "pi" } } }));
  const first = await waitFor("config catalog event", () => client.events[0], 4000);
  assert.equal(first.kind, "dirs");
  assert.equal(first.home, registered);
  assert.equal(first.catalogChanged, true);
  if (first.kind !== "dirs") throw new Error("expected dirs");
  assert.ok(first.dirs.includes(".herdr-bots"), `expected config dir in ${JSON.stringify(first.dirs)}`);

  const beforeBot = client.events.length;
  writeFileSync(join(workspace, ".herdr-bots", "bots", "alpha", "bot.jsonc"), JSON.stringify({ mode: "rw" }));
  const second = await waitFor("bots catalog event", () => client.events.slice(beforeBot)[0], 4000);
  assert.equal(second.kind, "dirs");
  assert.equal(second.catalogChanged, true);
  if (second.kind !== "dirs") throw new Error("expected dirs");
  assert.ok(second.dirs.some(dir => dir.startsWith(".herdr-bots/bots")), `expected bots dir in ${JSON.stringify(second.dirs)}`);

  const beforeOther = client.events.length;
  writeFileSync(join(other, "other.txt"), "other\n");
  await sleep(350);
  assert.equal(client.events.length, beforeOther, "changes in an unwatched workspace never emit events");

  const otherClient = await openSse(t, info);
  await watchPaths(info, otherClient.clientId, other, [""]);
  assert.equal(controller.fsWatchStats().configWatchers, 5, "workspaces without config dirs add no config watchers");
  writeFileSync(join(other, "other.txt"), "other 2\n");
  const third = await waitFor("other workspace event", () => client.events.slice(beforeOther)[0], 4000);
  assert.equal(third.home, other, "events carry the home that changed");
  assert.equal(third.catalogChanged, false);
});

test("SSE disconnect auto-releases watches and reconnect yields a new clientId with current fsSeq", async t => {
  const { root, boardHome } = fixture(t);
  const workspace = makeWorkspace(root, "work-reconnect");
  mkdirSync(join(workspace, "src"));
  const { controller, info } = await startBoard(t, { home: boardHome });
  const registered = await register(info, workspace);

  const first = await openSse(t, info);
  await watchPaths(info, first.clientId, registered, ["src"]);
  assert.equal(controller.fsWatchStats().watchers, 1);
  first.close();
  await waitFor("disconnect cleanup", () => {
    const stats = controller.fsWatchStats();
    return stats.watchers === 0 && stats.clients === 0 ? true : null;
  });
  assert.equal((await postWatch(info, { clientId: first.clientId, home: registered, paths: ["src"] })).status, 404,
    "expired clientId leases are rejected");

  const second = await openSse(t, info);
  assert.notEqual(second.clientId, first.clientId);
  assert.equal(second.fsSeq, 0);
  await watchPaths(info, second.clientId, registered, ["src"]);
  writeFileSync(join(workspace, "src", "a.ts"), "a\n");
  const event = await waitFor("event before reconnect", () => second.events[0], 4000);
  assert.ok(event.seq >= 1);

  const third = await openSse(t, info);
  assert.notEqual(third.clientId, second.clientId);
  assert.equal(third.fsSeq, event.seq, "reconnect receives the current fsSeq as baseline");

  await watchPaths(info, third.clientId, registered, ["src"]);
  writeFileSync(join(workspace, "src", "b.ts"), "b\n");
  const next = await waitFor("event after reconnect", () => third.events[0], 4000);
  assert.ok(next.seq > third.fsSeq, "new events advance beyond the reconnect baseline");
});

test("stop() closes watchers, config watchers, leases and pending debounce timers", async t => {
  const { root, boardHome } = fixture(t);
  const workspace = makeWorkspace(root, "work-stop");
  mkdirSync(join(workspace, "src"));
  mkdirSync(join(workspace, ".herdr-bots"));
  const { controller, info } = await startBoard(t, { home: boardHome });
  const registered = await register(info, workspace);
  const client = await openSse(t, info);
  await watchPaths(info, client.clientId, registered, ["src"]);
  const before = controller.fsWatchStats();
  assert.equal(before.watchers, 1);
  assert.ok(before.configWatchers >= 1);
  assert.equal(before.clients, 1);

  writeFileSync(join(workspace, "src", "pending.ts"), "pending\n");
  await controller.stop();
  const stats = controller.fsWatchStats();
  assert.equal(stats.watchers, 0);
  assert.equal(stats.configWatchers, 0);
  assert.equal(stats.clients, 0);
  assert.equal(stats.pendingTimers, 0);
  const seqAtStop = stats.seq;
  await sleep(320);
  assert.equal(controller.fsWatchStats().seq, seqAtStop, "cancelled debounce timers never flush after stop");
});
