import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { PACKAGE_ROOT } from "../dist/workspace/paths.js";
import {
  acceptDirResponse, applyPreviewRefresh, createFsBrowserState, expandedPaths, failPreviewLoad,
  pruneKnownExpandedDirs, requestContext, restoreExpandedPaths, selectFile, switchHome,
} from "../dist/board-ui/features/fs-tree-browser/model.js";
import {
  FsDirCache, applyDirRefreshResult, hydrateDirsFromCache, markDirCacheDirtyForEvent, sameDirListing,
} from "../dist/board-ui/features/fs-tree-browser/dir-cache.js";
import {
  DEFAULT_PREVIEW_CACHE_LIMIT, FsPreviewCache, invalidatePreviewCacheForEvent, parentFsDir,
  previewCacheKey, previewDirAffectedByEvent,
} from "../dist/board-ui/features/fs-tree-browser/preview-cache.js";
import {
  FS_UI_STORAGE_KEY, FS_UI_STORAGE_VERSION, defaultUiStorage, loadFsUiState, loadHomeExpandedPaths,
  loadLastWorkspace, resolveLastWorkspace, sanitizeExpandedPaths, saveFsUiState, saveHomeExpandedPaths,
  saveLastWorkspace,
} from "../dist/board-ui/features/fs-tree-browser/ui-persistence.js";
import type { BoardFsEvent, FsTreeEntry } from "../dist/board-ui/entities/fs-tree/types.js";

const boardUi = join(PACKAGE_ROOT, "src", "board-ui");

const dirEntry = (path: string, extra: Partial<Record<string, unknown>> = {}): FsTreeEntry => ({
  name: path.split("/").pop() ?? path,
  path,
  kind: "dir",
  symlink: false,
  mtimeMs: 1,
  hidden: false,
  heavy: false,
  ...extra,
} as FsTreeEntry);

const fileEntry = (path: string, extra: Partial<Record<string, unknown>> = {}): FsTreeEntry => ({
  name: path.split("/").pop() ?? path,
  path,
  kind: "file",
  symlink: false,
  size: 4,
  mtimeMs: 1,
  hidden: false,
  heavy: false,
  ...extra,
} as FsTreeEntry);

class MemoryStorage {
  readonly items = new Map<string, string>();
  writes = 0;
  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.writes += 1;
    this.items.set(key, value);
  }
  removeItem(key: string): void {
    this.items.delete(key);
  }
}

const previewResponse = (path: string, content: string, extra: Record<string, unknown> = {}) => ({
  home: "/w/a",
  path,
  kind: "text" as const,
  mime: "text/plain; charset=utf-8",
  size: content.length,
  mtimeMs: 10,
  content,
  ...extra,
});

function dirsEvent(home: string, dirs: string[], seq = 1): BoardFsEvent {
  return { kind: "dirs", seq, home, dirs, catalogChanged: false, changedAt: "2026-01-01T00:00:00.000Z" };
}

test("A15 localStorage persists only per-home expanded paths and the last workspace", () => {
  const storage = new MemoryStorage();
  saveHomeExpandedPaths(storage, "/w/a", ["src", "src/nested"]);
  saveHomeExpandedPaths(storage, "/w/b", ["docs"]);
  saveLastWorkspace(storage, "/w/b");

  assert.deepEqual(loadHomeExpandedPaths(storage, "/w/a"), ["src", "src/nested"]);
  assert.deepEqual(loadHomeExpandedPaths(storage, "/w/b"), ["docs"]);
  assert.deepEqual(loadHomeExpandedPaths(storage, "/w/c"), [], "unknown home starts empty");
  assert.equal(loadLastWorkspace(storage), "/w/b");
  assert.equal(resolveLastWorkspace(storage, ["/w/a", "/w/b"]), "/w/b");
  assert.equal(resolveLastWorkspace(storage, ["/w/a"]), null, "missing workspace is ignored after reload");
  assert.equal(resolveLastWorkspace(storage, ["all", "/w/a"]), null, "unknown stays unresolved");
  saveLastWorkspace(storage, "all");
  assert.equal(resolveLastWorkspace(storage, ["/w/a"]), "all");

  assert.deepEqual([...storage.items.keys()], [FS_UI_STORAGE_KEY]);
  const raw = storage.getItem(FS_UI_STORAGE_KEY) ?? "";
  const parsed = JSON.parse(raw) as Record<string, unknown>;
  assert.equal(parsed.version, FS_UI_STORAGE_VERSION);
  assert.equal("content" in parsed, false, "no file content may be persisted");
  assert.equal(raw.includes("file-content-sentinel"), false);
});

test("A15 corrupt or malformed localStorage falls back safely and filters unsafe paths", () => {
  const storage = new MemoryStorage();
  storage.setItem(FS_UI_STORAGE_KEY, "{not json");
  assert.deepEqual(loadHomeExpandedPaths(storage, "/w/a"), []);
  assert.equal(loadLastWorkspace(storage), null);
  assert.equal(loadFsUiState(storage).version, FS_UI_STORAGE_VERSION);

  storage.setItem(FS_UI_STORAGE_KEY, JSON.stringify({
    version: FS_UI_STORAGE_VERSION,
    lastWorkspace: 42,
    homes: { "/w/a": { expandedPaths: ["src", 9, null, "bad\0path"] }, "/w/b": "broken" },
  }));
  assert.deepEqual(loadHomeExpandedPaths(storage, "/w/a"), ["src"]);
  assert.deepEqual(loadHomeExpandedPaths(storage, "/w/b"), []);
  assert.equal(loadLastWorkspace(storage), null);

  assert.deepEqual(
    sanitizeExpandedPaths(["", "/abs", "a/../b", "src", "src", "orphan/child", "bad\0path"]),
    ["src"],
    "absolute, traversal, orphan, NUL and duplicate paths are dropped",
  );
  saveFsUiState(storage, { version: 99 as 1, lastWorkspace: "x", homes: {} });
  assert.deepEqual(loadFsUiState(storage).homes, {});
});

test("A15 restore rebuilds expansion state per home and silently prunes missing paths", () => {
  const storage = new MemoryStorage();
  saveHomeExpandedPaths(storage, "/w/a", ["src", "src/nested", "gone", "gone/deep"]);

  let state = createFsBrowserState("/w/a");
  state = restoreExpandedPaths(state, loadHomeExpandedPaths(storage, "/w/a"));
  assert.deepEqual(expandedPaths(state), ["gone", "gone/deep", "src", "src/nested"]);
  const ctx = requestContext(state)!;
  state = applyDirRefreshResult(state, ctx, "", {
    status: 200,
    etag: '"e1"',
    data: { entries: [dirEntry("src")], total: 1, truncated: false },
  }, { loadedAt: 100, now: 1000 });
  assert.deepEqual(expandedPaths(state), ["src", "src/nested"], "deleted directories are dropped without errors");
  assert.equal(state.dirs["gone"], undefined, "missing directories never surface an error row");
  assert.equal(state.dirs[""].status, "ready");

  let other = createFsBrowserState("/w/b");
  assert.deepEqual(expandedPaths(other), [], "switching homes restores isolated expansion state");
  other = restoreExpandedPaths(other, loadHomeExpandedPaths(storage, "/w/b"));
  assert.deepEqual(expandedPaths(other), []);
});

test("A15 directory cache isolates homes and applies SWR 304 without state churn", () => {
  const rootEntries = [dirEntry("src"), fileEntry("readme.md")];
  const cache = new FsDirCache();
  cache.putListing("/w/a", "", { entries: rootEntries, total: 2, truncated: false }, { etag: '"a-root"', loadedAt: 100 });
  cache.putListing("/w/b", "", { entries: [fileEntry("other.md")], total: 1, truncated: false }, { etag: '"b-root"', loadedAt: 200 });
  assert.equal(cache.get("/w/a", "")?.etag, '"a-root"');
  assert.equal(cache.get("/w/a", "")?.loadedAt, 100);
  assert.equal(cache.get("/w/b", "")?.total, 1);
  assert.equal(cache.get("/w/a", "src"), undefined);

  let state = createFsBrowserState("/w/a");
  state = switchHome(state, "/w/b");
  state = switchHome(state, "/w/a");
  const ctx = requestContext(state)!;
  let hydrated = hydrateDirsFromCache(state, cache, "/w/a");
  const hydratedRoot = hydrated.dirs[""];
  assert.equal(hydratedRoot.status, "ready");
  assert.equal(hydratedRoot.etag, '"a-root"');
  assert.equal(hydratedRoot.total, 2);
  assert.equal(hydratedRoot.truncated, false);
  assert.equal(hydratedRoot.loadedAt, 100);
  assert.deepEqual(hydratedRoot.entries.map(entry => entry.path), ["src", "readme.md"]);
  assert.equal(hydrated.dirs["other.md"], undefined, "home b cache never leaks into home a");

  const notModified = applyDirRefreshResult(hydrated, ctx, "", { status: 304, etag: '"a-root"' }, { loadedAt: 300 });
  assert.equal(notModified, hydrated, "304 keeps the exact state reference so nothing re-renders or flashes");
  assert.equal(notModified.dirs[""].entries, hydratedRoot.entries);

  const unchanged = applyDirRefreshResult(hydrated, ctx, "", {
    status: 200,
    etag: '"a-root"',
    data: { entries: [...rootEntries], total: 2, truncated: false },
  }, { loadedAt: 400 });
  assert.equal(unchanged, hydrated, "identical listing does not replace state");

  hydrated = applyDirRefreshResult(hydrated, ctx, "", {
    status: 200,
    etag: '"a-root-2"',
    data: { entries: [dirEntry("src"), fileEntry("readme.md", { mtimeMs: 5, size: 8 })], total: 2, truncated: false },
  }, { loadedAt: 500, now: 5000 });
  assert.notEqual(hydrated.dirs[""].etag, '"a-root"');
  assert.equal(hydrated.dirs[""].loadedAt, 500);
  assert.deepEqual(Object.keys(hydrated.flashes), ["readme.md"]);
  assert.equal(sameDirListing(
    { entries: rootEntries, total: 2, truncated: false },
    { entries: [...rootEntries], total: 2, truncated: false },
  ), true);
  assert.equal(sameDirListing(
    { entries: rootEntries, total: 2, truncated: false },
    { entries: rootEntries, total: 3, truncated: false },
  ), false);
});

test("A15 SSE dirs mark dirty caches, overflow reconciles home only and reconnect stays unchanged", () => {
  const cache = new FsDirCache();
  const listing = { entries: [dirEntry("src")], total: 1, truncated: false };
  cache.putListing("/w/a", "", listing, { etag: '"a0"', loadedAt: 1 });
  cache.putListing("/w/a", "src", { entries: [], total: 0, truncated: false }, { etag: '"a-src"', loadedAt: 1 });
  cache.putListing("/w/b", "", listing, { etag: '"b0"', loadedAt: 1 });

  markDirCacheDirtyForEvent(cache, "/w/a", dirsEvent("/w/a", ["src"]));
  assert.equal(cache.get("/w/a", "src")?.dirty, true);
  assert.equal(cache.get("/w/a", "")?.dirty, false);
  assert.equal(cache.get("/w/b", "")?.dirty, false, "events stay isolated per home");
  markDirCacheDirtyForEvent(cache, "/w/a", dirsEvent("/w/b", ["src"]));
  assert.equal(cache.get("/w/b", "")?.dirty, false, "other-home events are ignored");

  markDirCacheDirtyForEvent(cache, "/w/a", {
    kind: "overflow", seq: 2, home: "/w/a", catalogChanged: true, changedAt: "2026-01-01T00:00:01.000Z",
  });
  assert.equal(cache.get("/w/a", "")?.dirty, true);
  assert.equal(cache.get("/w/a", "src")?.dirty, true);
  assert.equal(cache.get("/w/b", "")?.dirty, false, "overflow does not touch other homes");

  cache.putListing("/w/a", "", listing, { etag: '"a0"', loadedAt: 2 });
  assert.equal(cache.get("/w/a", "")?.dirty, false, "fresh listing clears dirty flag");
});

test("A16 preview LRU keys include home, path, mtimeMs and size, and evicts least recently used", () => {
  assert.equal(DEFAULT_PREVIEW_CACHE_LIMIT, 15);
  const cache = new FsPreviewCache();
  assert.notEqual(
    previewCacheKey("/w/a", "src/a.ts", 1, 4),
    previewCacheKey("/w/b", "src/a.ts", 1, 4),
  );
  assert.notEqual(
    previewCacheKey("/w/a", "src/a.ts", 1, 4),
    previewCacheKey("/w/a", "src/a.ts", 2, 4),
  );
  assert.notEqual(
    previewCacheKey("/w/a", "src/a.ts", 1, 4),
    previewCacheKey("/w/a", "src/a.ts", 1, 5),
  );

  const data = previewResponse("src/a.ts", "alpha");
  cache.put("/w/a", "src/a.ts", 1, 5, data);
  assert.equal(cache.get("/w/a", "src/a.ts", 1, 5), data, "exact metadata key hits");
  assert.equal(cache.get("/w/a", "src/a.ts", 2, 5), null, "changed mtime misses");
  assert.equal(cache.get("/w/a", "src/a.ts", 1, 6), null, "changed size misses");
  assert.equal(cache.get("/w/b", "src/a.ts", 1, 5), null, "other home misses");

  for (let index = 0; index < 15; index += 1) {
    cache.put("/w/a", `f${index}.txt`, index, 1, previewResponse(`f${index}.txt`, `content-${index}`));
  }
  assert.equal(cache.size(), 15);
  assert.ok(cache.get("/w/a", "f0.txt", 0, 1), "oldest still present before touching");
  cache.put("/w/a", "f15.txt", 15, 1, previewResponse("f15.txt", "content-15"));
  assert.equal(cache.size(), 15);
  assert.equal(cache.get("/w/a", "f1.txt", 1, 1), null, "least recently used entry was evicted");
  assert.ok(cache.get("/w/a", "f0.txt", 0, 1), "recently used entry survived");
  assert.ok(cache.get("/w/a", "f15.txt", 15, 1));
});

test("A16 directory events invalidate preview cache entries and only the affected home", () => {
  const cache = new FsPreviewCache();
  const a = previewResponse("src/a.ts", "alpha");
  const nested = previewResponse("src/nested/b.ts", "nested", { path: "src/nested/b.ts" });
  const docs = previewResponse("docs/c.md", "docs", { path: "docs/c.md" });
  const otherHome = { ...previewResponse("src/a.ts", "other"), home: "/w/b" };
  cache.put("/w/a", "src/a.ts", 1, 5, a);
  cache.put("/w/a", "src/nested/b.ts", 1, 6, nested);
  cache.put("/w/a", "docs/c.md", 1, 4, docs);
  cache.put("/w/b", "src/a.ts", 1, 5, otherHome);

  assert.equal(parentFsDir("src/a.ts"), "src");
  assert.equal(parentFsDir("readme.md"), "");
  assert.equal(invalidatePreviewCacheForEvent(cache, "/w/a", dirsEvent("/w/a", ["src"])), 1);
  assert.equal(cache.get("/w/a", "src/a.ts", 1, 5), null);
  assert.ok(cache.get("/w/a", "src/nested/b.ts", 1, 6), "other directory preview stays cached");
  assert.ok(cache.get("/w/a", "docs/c.md", 1, 4));
  assert.ok(cache.get("/w/b", "src/a.ts", 1, 5), "other home preview stays cached");

  assert.equal(previewDirAffectedByEvent(dirsEvent("/w/a", ["src"]), "/w/a", "src/a.ts"), true);
  assert.equal(previewDirAffectedByEvent(dirsEvent("/w/a", ["docs"]), "/w/a", "src/a.ts"), false);
  assert.equal(previewDirAffectedByEvent(dirsEvent("/w/b", ["src"]), "/w/a", "src/a.ts"), false);
  assert.equal(previewDirAffectedByEvent({
    kind: "overflow", seq: 9, home: "/w/a", catalogChanged: false, changedAt: "2026-01-01T00:00:00.000Z",
  }, "/w/a", "src/a.ts"), true);

  invalidatePreviewCacheForEvent(cache, "/w/a", {
    kind: "overflow", seq: 10, home: "/w/a", catalogChanged: false, changedAt: "2026-01-01T00:00:01.000Z",
  });
  assert.equal(cache.size(), 1);
  assert.ok(cache.get("/w/b", "src/a.ts", 1, 5), "overflow clears only the active home");
});

test("A16 preview hot refresh updates changed content smoothly and flags deleted files", () => {
  let state = createFsBrowserState("/w/a");
  const ctx = requestContext(state)!;
  state = selectFile(state, "src/a.ts");
  const first = previewResponse("src/a.ts", "one");
  state = applyPreviewRefresh(state, ctx, "src/a.ts", first);
  assert.equal(state.preview?.status, "ready");
  assert.equal(state.preview?.data?.content, "one");

  const unchanged = applyPreviewRefresh(state, ctx, "src/a.ts", { ...first });
  assert.equal(unchanged, state, "identical preview refresh keeps state and scroll untouched");

  const changed = applyPreviewRefresh(state, ctx, "src/a.ts", previewResponse("src/a.ts", "two", { size: 3, mtimeMs: 11 }));
  assert.equal(changed.preview?.status, "ready", "refresh never flips through a loading state");
  assert.equal(changed.preview?.data?.content, "two");

  const stalePath = applyPreviewRefresh(changed, ctx, "src/b.ts", previewResponse("src/b.ts", "other"));
  assert.equal(stalePath, changed, "refresh for a non-open file is ignored");
  const staleHome = applyPreviewRefresh(changed, { home: "/w/b", epoch: ctx.epoch }, "src/a.ts", first);
  assert.equal(staleHome, changed, "refresh from a stale workspace epoch is ignored");

  const missing = failPreviewLoad(changed, ctx, "src/a.ts", "文件不存在或已被删除", { missing: true });
  assert.equal(missing.preview?.status, "error");
  assert.equal(missing.preview?.missing, true);
  assert.equal(missing.preview?.data, null);
  const recovered = applyPreviewRefresh(missing, ctx, "src/a.ts", previewResponse("src/a.ts", "back"));
  assert.equal(recovered.preview?.status, "ready");
  assert.equal(recovered.preview?.missing, undefined);
});

test("A15/A16 wiring keeps browser state in memory, localStorage UI-only and previews recoverable", () => {
  const readUI = (relativePath: string) => readFileSync(join(boardUi, relativePath), "utf8");
  const browser = readUI("features/fs-tree-browser/useFsBrowser.ts");
  const workspace = readUI("widgets/files-workspace/FilesWorkspace.tsx");
  const preview = readUI("widgets/files-workspace/FsPreviewPane.tsx");
  const persistence = readUI("features/fs-tree-browser/ui-persistence.ts");

  for (const marker of [
    "loadHomeExpandedPaths", "saveHomeExpandedPaths", "FsDirCache", "FsPreviewCache",
    "applyDirRefreshResult", "markDirCacheDirtyForEvent", "invalidatePreviewCacheForEvent",
    "previewDirAffectedByEvent", "reconcileLoadedDirs", "ifNoneMatch",
  ]) {
    assert.ok(browser.includes(marker), `useFsBrowser missing ${marker}`);
  }
  assert.match(workspace, /usePersistedFileWorkspace|loadLastWorkspace|saveLastWorkspace/);
  assert.match(preview, /missing/);
  assert.match(preview, /已删除|不存在/);
  assert.match(preview, /重新加载|重试/);
  assert.match(preview, /关闭预览/);
  assert.match(persistence, /localStorage/);

  const walk = (dir: string, result: string[] = []): string[] => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) walk(full, result);
      else result.push(full);
    }
    return result;
  };
  const files = walk(boardUi).filter(file => /\.tsx?$/.test(file));
  for (const file of files) {
    const relativePath = file.slice(boardUi.length + 1).replace(/\\/g, "/");
    const source = readFileSync(file, "utf8");
    assert.equal(/indexedDB/i.test(source), false, `${relativePath} must not use IndexedDB`);
    if (relativePath !== "features/fs-tree-browser/ui-persistence.ts") {
      assert.equal(/\blocalStorage\b/.test(source), false, `${relativePath} must keep storage access in ui-persistence`);
    }
  }
  assert.equal(typeof defaultUiStorage, "function");
});
