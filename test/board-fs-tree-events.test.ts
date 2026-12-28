import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { PACKAGE_ROOT } from "../dist/workspace/paths.js";
import {
  FS_HIGHLIGHT_MS, acceptFsWatchResponse, attachFsClient, changedFsEntryPaths, createFsLiveState,
  decideFsEvent, declaredFsWatchPaths, detachFsClient, fsWatchStateLabel, isFsHighlighted, parentFsDir,
  pruneFsHighlights, recordFsHighlights, syncFsLiveHome, type FsLiveState,
} from "../dist/board-ui/features/fs-tree-browser/events.js";
import {
  currentFsConnection, isBoardFsEvent, publishFsConnection, publishFsDisconnect, publishFsEvent,
  resetFsStream, subscribeFsStream, type FsStreamUpdate,
} from "../dist/board-ui/shared/lib/fs-stream.js";
import type { BoardFsEvent } from "../dist/board/shared/fs-tree.js";

const dirEntry = (path: string, extra: Partial<Record<string, unknown>> = {}) => ({
  name: path.split("/").pop() ?? path,
  path,
  kind: "dir" as const,
  symlink: false,
  mtimeMs: 1,
  hidden: false,
  heavy: false,
  ...extra,
});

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
    ],
  };
  const accepted = acceptFsWatchResponse(live, "lease-1", "/ws/a", response);
  assert.deepEqual(accepted.watchStates, {
    "": "watched",
    node_modules: "unwatched-heavy",
    many: "cap-reached",
    weird: "unsupported",
  });
  assert.equal(acceptFsWatchResponse(accepted, "stale-lease", "/ws/a", response), accepted);
  assert.equal(acceptFsWatchResponse(accepted, "lease-1", "/ws/b", response), accepted);

  const detached = detachFsClient(accepted);
  assert.equal(detached.clientId, null);
  assert.deepEqual(detached.watchStates, {});
  assert.equal(detachFsClient(detached), detached);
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

test("fs highlights mark changed entries briefly and prune after expiry", () => {
  assert.equal(FS_HIGHLIGHT_MS, 2600);
  assert.equal(parentFsDir("src/a.ts"), "src");
  assert.equal(parentFsDir("a.ts"), "");
  assert.equal(parentFsDir("src/deep/a.ts"), "src/deep");

  const previous = [
    dirEntry("src"),
    fileEntry("src/a.ts", { mtimeMs: 10, size: 4 }),
    fileEntry("src/b.ts", { mtimeMs: 10, size: 4 }),
  ];
  const next = [
    dirEntry("src"),
    fileEntry("src/a.ts", { mtimeMs: 11, size: 4 }),
    fileEntry("src/b.ts", { mtimeMs: 10, size: 4 }),
    fileEntry("src/c.ts", { mtimeMs: 10, size: 1 }),
  ];
  assert.deepEqual(changedFsEntryPaths(previous, next), ["src/a.ts", "src/c.ts"]);
  assert.deepEqual(changedFsEntryPaths(null, next), []);
  const resized = previous.map(entry => (entry.path === "src/a.ts" ? { ...entry, size: 8 } : entry));
  assert.deepEqual(changedFsEntryPaths(previous, resized), ["src/a.ts"]);

  let live: FsLiveState = createFsLiveState("/ws/a");
  assert.equal(recordFsHighlights(live, [], 1000), live);
  live = recordFsHighlights(live, ["src/a.ts", "src/a.ts"], 1000);
  assert.equal(isFsHighlighted(live, "src/a.ts", 1000), true);
  assert.equal(isFsHighlighted(live, "src/a.ts", 1000 + FS_HIGHLIGHT_MS), false);
  assert.equal(isFsHighlighted(live, "src/other.ts", 1000), false);
  assert.equal(pruneFsHighlights(live, 1000 + FS_HIGHLIGHT_MS - 1), live);
  const pruned = pruneFsHighlights(live, 1000 + FS_HIGHLIGHT_MS);
  assert.equal(isFsHighlighted(pruned, "src/a.ts", 1000 + FS_HIGHLIGHT_MS), false);
});

test("fs live state isolates workspace switches and resets leases on reconnect", () => {
  let live = attachFsClient(createFsLiveState("/ws/a"), "c1", 0);
  live = acceptFsWatchResponse(live, "c1", "/ws/a", {
    paths: [{ path: "src", watchState: "watched" }, { path: "docs", watchState: "unwatched-heavy" }],
  });
  live = recordFsHighlights(live, ["src/a.ts"], 100);

  const switched = syncFsLiveHome(live, "/ws/b");
  assert.equal(switched.home, "/ws/b");
  assert.deepEqual(switched.watchStates, {});
  assert.deepEqual(switched.highlights, {});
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
  publishFsEvent({ ...event, seq: 4, dirs: "not-an-array" } as unknown as BoardFsEvent);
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
  const boardUi = join(PACKAGE_ROOT, "src", "board-ui");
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

  const eventsSource = readUI("features/fs-tree-browser/events.ts");
  assert.match(eventsSource, /FS_HIGHLIGHT_MS\s*=\s*2600/);

  const catalogHook = readUI("entities/workspace-catalog/useWorkspaceCatalog.ts");
  assert.match(catalogHook, /subscribeFsStream/);
  assert.match(catalogHook, /catalogChanged/);

  const view = readUI("features/fs-tree-browser/FsTreeView.tsx");
  assert.match(view, /live\?\.watchStates/);
  assert.match(view, /fs-change-highlight/);
  assert.match(view, /fsWatchStateLabel/);
  assert.match(view, /data-fs-watch-state/);

  const workspace = readUI("widgets/files-workspace/FilesWorkspace.tsx");
  assert.match(workspace, /live=\{browser\.live\}/);

  const indexCss = readUI("app/styles/index.css");
  assert.match(indexCss, /@keyframes fsChangeFlash/);
  assert.match(indexCss, /\.fs-change-highlight/);

  const bundledDir = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "assets", "board");
  const js = readFileSync(join(bundledDir, "app.js"), "utf8");
  const css = readFileSync(join(bundledDir, "styles.css"), "utf8");
  for (const marker of [
    "/api/fs/watch", "fs-change-highlight", "未监听（重目录）", "超出监听上限", "当前平台不支持监听",
  ]) {
    assert.ok(js.includes(marker), `bundled app.js missing ${marker}`);
  }
  assert.ok(css.includes("fsChangeFlash"), "bundled styles.css missing fsChangeFlash keyframes");
});
