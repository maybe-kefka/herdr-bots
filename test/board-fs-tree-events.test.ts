import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { PACKAGE_ROOT } from "@herdr-bots/bots/workspace";
import {
  acceptFsWatchResponse, attachFsClient, clearFsPathDegraded, completeFsWatchRequest,
  createFsLiveState, createFsWatchQueue, decideFsEvent, declaredFsWatchPaths, declareFsWatchPaths,
  detachFsClient, fsWatchStateLabel, markFsPathDegraded, markFsWatchFailure, resetFsWatchQueue,
  syncFsLiveHome, watchResponseUnusablePaths, type FsLiveState,
} from "@herdr-bots/board-ui/features/fs-tree-browser/events";
import {
  FS_ROW_FLASH_MS, acceptDirResponse, activeFlashPaths, createFsBrowserState, expireFlashes,
  requestContext,
} from "@herdr-bots/board-ui/features/fs-tree-browser/model";
import {
  currentFsConnection, isBoardFsEvent, publishFsConnection, publishFsDisconnect, publishFsEvent,
  resetFsStream, subscribeFsStream, type FsStreamUpdate,
} from "@herdr-bots/board-ui/shared/lib/fs-stream";
import type { BoardFsEvent } from "@herdr-bots/protocol/fs-tree";

const fileEntry = (path: string, extra: Partial<Record<string, unknown>> = {}) => ({
  name: path.split("/").pop() ?? path,
  path,
  kind: "file" as const,
  symlink: false,
  size: 4,
  mtimeMs: 1,
  hidden: false,
  heavy: false,
  ...extra,
});

function dirsEvent(seq: number, home: string, dirs: string[], catalogChanged = false): BoardFsEvent {
  return {
    kind: "dirs", seq, home, dirs, catalogChanged, changedAt: "2026-01-01T00:00:00.000Z",
  };
}

test("fs live state declares expanded paths and applies lease-bound watch responses", () => {
  assert.deepEqual(declaredFsWatchPaths(new Set(["", "src", "src/a"])), ["", "src", "src/a"]);
  assert.deepEqual(declaredFsWatchPaths(new Set(["bad\0path", "docs"])), ["", "docs"]);
  assert.deepEqual(
    declaredFsWatchPaths(new Set(["/abs", "../escape", "win\\path", "a/../b", "ok/dir"])),
    ["", "ok/dir"],
    "declared watch paths drop unsafe syntax before posting",
  );

  let live: FsLiveState = createFsLiveState("/ws/a");
  assert.equal(live.clientId, null);
  assert.equal(live.lastSeq, 0);
  live = attachFsClient(live, "lease-1", 4);
  assert.equal(live.clientId, "lease-1");
  assert.equal(live.lastSeq, 4);

  const response = {
    paths: [
      { path: "", watchState: "watched" as const },
      { path: "node_modules", watchState: "unwatched-heavy" as const },
      { path: "many", watchState: "cap-reached" as const },
      { path: "weird", watchState: "unsupported" as const },
      { path: "escape-dir", watchState: "unsupported" as const, reason: "outside-root" },
      { path: "missing", watchState: "unsupported" as const, reason: "not-found" },
    ],
  };
  const accepted = acceptFsWatchResponse(live, "lease-1", "/ws/a", response);
  assert.deepEqual(accepted.watchStates, {
    "": "watched",
    node_modules: "unwatched-heavy",
    many: "cap-reached",
    weird: "unsupported",
    "escape-dir": "unsupported",
    missing: "unsupported",
  });
  assert.deepEqual(accepted.watchReasons, { "escape-dir": "outside-root", missing: "not-found" });
  assert.deepEqual(watchResponseUnusablePaths(response), ["escape-dir", "missing"],
    "only path-specific unsupported rejections are pruned from expanded state");
  assert.deepEqual(watchResponseUnusablePaths({ paths: [{ path: "src", watchState: "unsupported" }] }), [],
    "platform-wide unsupported keeps browsable expanded paths");

  const degraded = markFsPathDegraded(accepted, "/ws/a", "src", "outside-root");
  assert.equal(degraded.watchStates.src, "unsupported");
  assert.equal(degraded.watchReasons.src, "outside-root");
  assert.equal(markFsPathDegraded(accepted, "/ws/b", "src", "outside-root"), accepted, "other home is ignored");
  const cleared = clearFsPathDegraded(degraded, "/ws/a", "src");
  assert.equal(cleared.watchReasons.src, undefined);
  const failed = markFsWatchFailure(cleared, "HTTP 503");
  assert.equal(failed.watchStates[""], "unsupported");
  assert.equal(failed.watchReasons[""], "HTTP 503");
  assert.equal(acceptFsWatchResponse(accepted, "stale-lease", "/ws/a", response), accepted);
  assert.equal(acceptFsWatchResponse(accepted, "lease-1", "/ws/b", response), accepted);

  const detached = detachFsClient(accepted);
  assert.equal(detached.clientId, null);
  assert.deepEqual(detached.watchStates, {});
  assert.equal(detachFsClient(detached), detached);
});

test("fs watch queue serializes declarations, converges to latest paths and fences stale completions", () => {
  let queue = createFsWatchQueue();
  const firstStep = declareFsWatchPaths(queue, "lease-1", "/ws/a", [""]);
  queue = firstStep.state;
  const first = firstStep.request!;
  assert.ok(first);
  assert.deepEqual(first.paths, [""]);

  const secondStep = declareFsWatchPaths(queue, "lease-1", "/ws/a", ["", "src"]);
  queue = secondStep.state;
  assert.equal(secondStep.request, null, "a newer declaration waits for the in-flight request");
  const thirdStep = declareFsWatchPaths(queue, "lease-1", "/ws/a", ["", "src", "docs"]);
  queue = thirdStep.state;
  assert.equal(thirdStep.request, null, "only the latest pending declaration is kept");
  const repeated = declareFsWatchPaths(queue, "lease-1", "/ws/a", ["", "src", "docs"]);
  assert.equal(repeated.request, null);
  assert.equal(repeated.state.latestSeq, queue.latestSeq, "re-declaring the pending set does not churn sequence numbers");

  const premature = completeFsWatchRequest(queue, queue.pending!);
  assert.equal(premature.accepted, false);
  assert.equal(premature.request, null);
  assert.equal(premature.state, queue);

  const firstDone = completeFsWatchRequest(queue, first);
  queue = firstDone.state;
  assert.equal(firstDone.accepted, false, "the superseded response cannot update watch states");
  assert.ok(firstDone.request);
  assert.deepEqual(firstDone.request.paths, ["", "src", "docs"]);
  const lateFirst = completeFsWatchRequest(queue, first);
  assert.equal(lateFirst.accepted, false);
  assert.equal(lateFirst.request, null);
  assert.equal(lateFirst.state, queue);

  const latestDone = completeFsWatchRequest(queue, firstDone.request!);
  assert.equal(latestDone.accepted, true);
  assert.equal(latestDone.request, null);
  assert.equal(latestDone.state.inFlight, null);
});

test("fs watch queue serializes home switches and discards old leases and responses", () => {
  let queue = createFsWatchQueue();
  let live = attachFsClient(createFsLiveState("/ws/a"), "lease-1", 0);
  const firstStep = declareFsWatchPaths(queue, "lease-1", "/ws/a", [""]);
  queue = firstStep.state;
  const first = firstStep.request!;

  const switched = declareFsWatchPaths(queue, "lease-1", "/ws/b", ["", "src"]);
  queue = switched.state;
  assert.equal(switched.request, null, "home switch waits for the old in-flight request to finish");
  const oldDone = completeFsWatchRequest(queue, first);
  queue = oldDone.state;
  assert.equal(oldDone.accepted, false, "old home response is superseded");
  assert.equal(oldDone.request?.home, "/ws/b");
  assert.deepEqual(oldDone.request?.paths, ["", "src"]);

  live = attachFsClient(syncFsLiveHome(live, "/ws/b"), "lease-1", 0);
  const fresh = acceptFsWatchResponse(live, "lease-1", "/ws/b", {
    paths: [{ path: "", watchState: "watched" }, { path: "src", watchState: "cap-reached" }],
  });
  assert.equal(fresh.watchStates.src, "cap-reached");
  assert.equal(acceptFsWatchResponse(fresh, "lease-1", "/ws/a", {
    paths: [{ path: "", watchState: "watched" }],
  }), fresh, "late old-home response cannot overwrite the new home watch states");

  queue = resetFsWatchQueue(queue, null, null);
  const stale = completeFsWatchRequest(queue, oldDone.request!);
  assert.equal(stale.accepted, false);
  assert.equal(stale.request, null);
  assert.equal(stale.state, queue);
  const newLease = declareFsWatchPaths(queue, "lease-2", "/ws/b", ["", "src"]);
  assert.equal(newLease.request?.clientId, "lease-2");
  assert.deepEqual(newLease.request?.paths, ["", "src"]);
});

test("fs event decisions filter by home, lease seq and expanded directories", () => {
  const base = attachFsClient(createFsLiveState("/ws/a"), "c1", 3);
  const expanded = new Set(["", "src", "src/deep"]);

  const stale = decideFsEvent(base, dirsEvent(3, "/ws/a", ["src"]), expanded);
  assert.equal(stale.accepted, false);
  assert.equal(stale.next, base);
  assert.equal(decideFsEvent(base, dirsEvent(4, "/ws/b", ["src"]), expanded).accepted, false);
  assert.equal(decideFsEvent(createFsLiveState("/ws/a"), dirsEvent(4, "/ws/a", ["src"]), expanded).accepted, false);

  const accepted = decideFsEvent(
    base,
    dirsEvent(4, "/ws/a", ["src", "docs", "src", "src/deep"], true),
    expanded,
  );
  assert.equal(accepted.accepted, true);
  assert.equal(accepted.overflow, false);
  assert.equal(accepted.catalogChanged, true);
  assert.deepEqual(accepted.refreshDirs, ["src", "src/deep"], "only expanded dirs are refreshed and deduped");
  assert.equal(accepted.next.lastSeq, 4);
  assert.equal(decideFsEvent(accepted.next, dirsEvent(4, "/ws/a", ["src"]), expanded).accepted, false);

  const overflow = decideFsEvent(
    accepted.next,
    { kind: "overflow", seq: 5, home: "/ws/a", catalogChanged: false, changedAt: "2026-01-01T00:00:01.000Z" },
    new Set(["docs", "src/deep"]),
  );
  assert.equal(overflow.accepted, true);
  assert.equal(overflow.overflow, true);
  assert.deepEqual(overflow.refreshDirs, ["", "docs", "src/deep"], "overflow reconciles every expanded directory once");
  assert.equal(overflow.next.lastSeq, 5);
});

test("fs event refreshes flash changed entries briefly and prune after expiry", () => {
  assert.equal(FS_ROW_FLASH_MS, 2600);
  let browser = createFsBrowserState("/ws/a");
  const ctx = requestContext(browser)!;
  browser = acceptDirResponse(browser, ctx, "", {
    entries: [fileEntry("src/a.ts", { mtimeMs: 10, size: 4 }), fileEntry("src/b.ts", { mtimeMs: 10, size: 4 })],
    total: 2,
    truncated: false,
  }, { loadedAt: 100, now: 1000 });
  assert.deepEqual(browser.flashes, {}, "initial load never flashes every row");
  browser = acceptDirResponse(browser, ctx, "", {
    entries: [
      fileEntry("src/a.ts", { mtimeMs: 11, size: 4 }),
      fileEntry("src/b.ts", { mtimeMs: 10, size: 4 }),
      fileEntry("src/c.ts", { mtimeMs: 10, size: 1 }),
    ],
    total: 3,
    truncated: false,
  }, { loadedAt: 200, now: 2000 });
  assert.deepEqual(Object.keys(browser.flashes).sort(), ["src/a.ts", "src/c.ts"]);
  assert.equal(activeFlashPaths(browser, 2000).has("src/a.ts"), true);
  assert.equal(activeFlashPaths(browser, 2000 + FS_ROW_FLASH_MS - 1).has("src/a.ts"), true);
  assert.equal(activeFlashPaths(browser, 2000 + FS_ROW_FLASH_MS).has("src/a.ts"), false);
  const expired = expireFlashes(browser, 2000 + FS_ROW_FLASH_MS);
  assert.deepEqual(expired.flashes, {});
});

test("fs live state isolates workspace switches and resets leases on reconnect", () => {
  let live = attachFsClient(createFsLiveState("/ws/a"), "c1", 0);
  live = acceptFsWatchResponse(live, "c1", "/ws/a", {
    paths: [{ path: "src", watchState: "watched" }, { path: "docs", watchState: "unwatched-heavy" }],
  });

  const switched = syncFsLiveHome(live, "/ws/b");
  assert.equal(switched.home, "/ws/b");
  assert.deepEqual(switched.watchStates, {});
  assert.equal(decideFsEvent(switched, dirsEvent(1, "/ws/a", [""]), new Set(["", "src"])).accepted, false);

  const reconnected = attachFsClient(live, "c2", 9);
  assert.equal(reconnected.clientId, "c2");
  assert.equal(reconnected.lastSeq, 9);
  assert.deepEqual(reconnected.watchStates, {});
  assert.equal(decideFsEvent(reconnected, dirsEvent(9, "/ws/a", [""]), new Set([""])).accepted, false);
  assert.equal(decideFsEvent(reconnected, dirsEvent(10, "/ws/a", [""]), new Set([""])).accepted, true);

  assert.equal(fsWatchStateLabel("watched"), null);
  const labels = new Set([
    fsWatchStateLabel("unwatched-heavy"),
    fsWatchStateLabel("cap-reached"),
    fsWatchStateLabel("unsupported"),
  ]);
  assert.equal(labels.size, 3);
  assert.equal(labels.has(null), false);
  assert.equal(fsWatchStateLabel("unsupported", "outside-root"), "目录不可用（未监听）");
  assert.equal(fsWatchStateLabel("unsupported", "platform"), "当前平台不支持监听");
});

test("fs stream bus publishes connection, validated events and disconnects to subscribers", () => {
  resetFsStream();
  assert.equal(currentFsConnection(), null);
  const updates: FsStreamUpdate[] = [];
  const unsubscribe = subscribeFsStream(update => updates.push(update));
  publishFsConnection("lease-a", 2);
  assert.deepEqual(currentFsConnection(), { clientId: "lease-a", fsSeq: 2 });
  const event = dirsEvent(3, "/ws/a", ["src"], true);
  publishFsEvent(event);
  publishFsEvent({ ...event, seq: -1 });
  assert.equal(isBoardFsEvent({ ...event, seq: 4, dirs: "not-an-array" }), false);
  publishFsDisconnect();
  publishFsDisconnect();
  assert.equal(currentFsConnection(), null);
  assert.equal(updates.length, 3);
  assert.deepEqual(updates.map(update => update.type), ["connection", "event", "disconnect"]);
  unsubscribe();
  publishFsConnection("lease-b", 0);
  assert.equal(updates.length, 3);
  assert.equal(isBoardFsEvent(event), true);
  assert.equal(isBoardFsEvent({ kind: "overflow", seq: 1, home: "/w", catalogChanged: false, changedAt: "t" }), true);
  assert.equal(isBoardFsEvent({ ...event, home: "" }), false);
  assert.equal(isBoardFsEvent({ ...event, dirs: [1] }), false);
  assert.equal(isBoardFsEvent(null), false);
  resetFsStream();
});

test("files workspace wiring consumes fs watch leases, events and catalog refresh markers", () => {
  const boardUi = join(PACKAGE_ROOT, "packages", "board-ui", "src");
  const readUI = (relativePath: string) => readFileSync(join(boardUi, relativePath), "utf8");
  const endpoints = readUI("shared/api/endpoints.ts");
  assert.match(endpoints, /\/api\/fs\/watch/);
  assert.match(endpoints, /requestFsWatch/);
  assert.match(endpoints, /clientId, home, paths/);

  const stream = readUI("app/providers/useBoardStream.ts");
  assert.match(stream, /addEventListener\("fs"/);
  assert.match(stream, /publishFsConnection/);
  assert.match(stream, /publishFsDisconnect/);
  assert.match(stream, /clientId/);
  assert.match(stream, /fsSeq/);

  const browser = readUI("features/fs-tree-browser/useFsBrowser.ts");
  assert.match(browser, /requestFsWatch/);
  assert.match(browser, /subscribeFsStream/);
  assert.match(browser, /decideFsEvent/);
  assert.match(browser, /declaredFsWatchPaths/);
  assert.match(browser, /reconcileLoadedDirs/);

  const catalogHook = readUI("entities/workspace-catalog/useWorkspaceCatalog.ts");
  assert.match(catalogHook, /subscribeFsStream/);
  assert.match(catalogHook, /catalogChanged/);

  const view = readUI("features/fs-tree-browser/FsTreeView.tsx");
  assert.match(view, /watchStates/);
  assert.match(view, /fs-row-flash/);
  assert.match(view, /fsWatchStateLabel/);
  assert.match(view, /data-fs-watch-state/);

  const workspace = readUI("widgets/files-workspace/FilesWorkspace.tsx");
  assert.match(workspace, /live=\{browser\.live\}/);

  const indexCss = readUI("app/styles/index.css");
  assert.match(indexCss, /@keyframes fsRowFlash/);
  assert.match(indexCss, /\.fs-row-flash/);

  const bundledDir = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "assets", "board");
  const js = readFileSync(join(bundledDir, "app.js"), "utf8");
  const css = readFileSync(join(bundledDir, "styles.css"), "utf8");
  for (const marker of [
    "/api/fs/watch", "fs-row-flash", "未监听（重目录）", "超出监听上限", "当前平台不支持监听",
  ]) {
    assert.ok(js.includes(marker), `bundled app.js missing ${marker}`);
  }
  assert.ok(css.includes("fsRowFlash"), "bundled styles.css missing fsRowFlash keyframes");
});
