import { useEffect, useRef, useState } from "preact/hooks";
import { fetchFsFile, fetchFsTree, requestFsWatch } from "../../shared/api/endpoints.js";
import { apiErrorStatus } from "../../shared/api/client.js";
import { currentFsConnection, subscribeFsStream } from "../../shared/lib/fs-stream.js";
import type { FsFilePreviewResponse } from "../../entities/fs-tree/types.js";
import {
  FS_ROW_FLASH_MS, acceptPreviewResponse, applyPreviewRefresh, beginDirLoad, beginPreviewLoad,
  closePreview, collapseDir, createFsBrowserState, dropDirSubtree, expandDir, expandedPaths, expireFlashes,
  failDirLoad, failPreviewLoad, isExpanded, matchesContext, pruneKnownExpandedDirs, requestContext,
  restoreExpandedPaths, ROOT_DIR, selectFile, switchHome,
  type FsBrowserState, type FsDirState, type FsRequestContext, type FsTreeLoadData,
} from "./model.js";
import {
  attachFsClient, clearFsPathDegraded, createFsLiveState, decideFsEvent,
  declaredFsWatchPaths, detachFsClient, markFsPathDegraded, syncFsLiveHome, type FsLiveState,
} from "./events.js";
import {
  applyDirRefreshResult, FsDirCache, hydrateDirsFromCache, markDirCacheDirtyForEvent, sameDirListing,
} from "./dir-cache.js";
import {
  FsPreviewCache, invalidatePreviewCacheForEvent, parentFsDir, previewDirAffectedByEvent,
} from "./preview-cache.js";
import { defaultUiStorage } from "../../shared/lib/ui-persistence.js";
import { loadHomeExpandedPaths, saveHomeExpandedPaths } from "./ui-persistence.js";
import { openFsWatchLease, resetSharedFsWatch, type FsWatchLease } from "./watch-sync.js";

type DirLoadMode = "initial" | "revalidate" | "manual";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function pathsKey(paths: readonly string[]): string {
  return paths.join("\u0000");
}

function fileMetaForPath(state: FsBrowserState, path: string): { mtimeMs: number; size: number } | null {
  const dir = state.dirs[parentFsDir(path)];
  if (!dir) return null;
  const entry = dir.entries.find(item => item.path === path && item.kind === "file");
  if (!entry || entry.kind !== "file") return null;
  return { mtimeMs: entry.mtimeMs, size: entry.size };
}

export function useFsBrowser(home: string | null) {
  const [state, setState] = useState<FsBrowserState>(() => createFsBrowserState(null));
  const stateRef = useRef(state);
  const [live, setLive] = useState<FsLiveState>(() => createFsLiveState(home));
  const liveRef = useRef(live);
  const homeRef = useRef(home);
  homeRef.current = home;
  const dirCacheRef = useRef(new FsDirCache());
  const previewCacheRef = useRef(new FsPreviewCache());
  const dirTokensRef = useRef(new Map<string, number>());
  const previewRequestRef = useRef(0);
  const storageRef = useRef(defaultUiStorage());
  const persistedKeysRef = useRef(new Map<string, string>());
  const persistRef = useRef<{ home: string; paths: string[]; timer: ReturnType<typeof setTimeout> | null }>({
    home: "", paths: [], timer: null,
  });

  const apply = (next: FsBrowserState) => {
    if (next === stateRef.current) return;
    stateRef.current = next;
    setState(next);
  };

  const applyLive = (next: FsLiveState) => {
    if (next === liveRef.current) return;
    liveRef.current = next;
    setLive(next);
  };

  const watchLeaseRef = useRef<FsWatchLease | null>(null);
  if (!watchLeaseRef.current) {
    watchLeaseRef.current = openFsWatchLease({
      liveRef, stateRef, applyLive: next => applyLive(next), apply: next => apply(next),
    }, requestFsWatch);
  }

  const flushPersistedPaths = () => {
    const pending = persistRef.current;
    if (pending.timer !== null) {
      clearTimeout(pending.timer);
      pending.timer = null;
    }
    if (!pending.home) return;
    const key = pathsKey(pending.paths);
    if (persistedKeysRef.current.get(pending.home) !== key) {
      saveHomeExpandedPaths(storageRef.current, pending.home, pending.paths);
      persistedKeysRef.current.set(pending.home, key);
    }
    pending.home = "";
    pending.paths = [];
  };

  const schedulePersistPaths = (targetHome: string, paths: readonly string[]) => {
    if (!targetHome) return;
    const key = pathsKey(paths);
    if (persistedKeysRef.current.get(targetHome) === key) return;
    const pending = persistRef.current;
    if (pending.home && pending.home !== targetHome) flushPersistedPaths();
    pending.home = targetHome;
    pending.paths = [...paths];
    if (pending.timer !== null) return;
    pending.timer = setTimeout(() => {
      pending.timer = null;
      const pendingHome = pending.home;
      if (!pendingHome) return;
      const pendingKey = pathsKey(pending.paths);
      if (persistedKeysRef.current.get(pendingHome) !== pendingKey) {
        saveHomeExpandedPaths(storageRef.current, pendingHome, pending.paths);
        persistedKeysRef.current.set(pendingHome, pendingKey);
      }
      pending.home = "";
      pending.paths = [];
    }, 150);
  };

  const ensureExpandedDirs = (context: FsRequestContext) => {
    const current = stateRef.current;
    if (!matchesContext(current, context)) return;
    const ordered = [...current.expanded]
      .filter(path => path !== ROOT_DIR)
      .sort((a, b) => a.split("/").length - b.split("/").length || (a < b ? -1 : a > b ? 1 : 0));
    for (const path of ordered) {
      const latest = stateRef.current;
      if (!matchesContext(latest, context) || !latest.expanded.has(path)) continue;
      if (latest.dirs[path]) continue;
      const parent = latest.dirs[parentFsDir(path)];
      if (!parent || parent.status !== "ready") continue;
      if (!parent.truncated && !parent.entries.some(entry => entry.kind === "dir" && entry.path === path)) continue;
      void fetchAndApplyDir(context, path, "initial");
    }
  };

  async function fetchAndApplyDir(
    context: FsRequestContext,
    path: string,
    mode: DirLoadMode,
    options: { revalidatePreview?: boolean } = {},
  ): Promise<void> {
    const current = stateRef.current;
    if (!matchesContext(current, context)) return;
    const stateDir = current.dirs[path];
    const cacheEntry = dirCacheRef.current.get(context.home, path);
    const cachedReady = stateDir?.status === "ready" || (!stateDir && cacheEntry !== undefined);
    const silent = mode === "revalidate" && cachedReady;
    if (!silent) apply(beginDirLoad(stateRef.current, context, path));
    const ifNoneMatch = stateDir?.etag ?? cacheEntry?.etag ?? null;
    const tokenKey = `${context.home}\u0000${context.epoch}\u0000${path}`;
    const token = (dirTokensRef.current.get(tokenKey) ?? 0) + 1;
    dirTokensRef.current.set(tokenKey, token);
    try {
      const result = await fetchFsTree(context.home, path, { ifNoneMatch });
      if (!matchesContext(stateRef.current, context)) return;
      if (dirTokensRef.current.get(tokenKey) !== token) return;
      const now = Date.now();
      const latest = stateRef.current;
      applyLive(clearFsPathDegraded(liveRef.current, context.home, path));
      if (result.status === 304) {
        const previous = latest.dirs[path];
        dirCacheRef.current.putListing(context.home, path, {
          entries: previous?.entries ?? cacheEntry?.entries ?? [],
          total: previous?.total ?? cacheEntry?.total ?? 0,
          truncated: previous?.truncated ?? cacheEntry?.truncated ?? false,
        }, { etag: result.etag ?? cacheEntry?.etag ?? null, loadedAt: now });
        const next = applyDirRefreshResult(latest, context, path, { status: 304, etag: result.etag }, { loadedAt: now });
        if (next !== latest) apply(next);
        ensureExpandedDirs(context);
        return;
      }
      if (result.data) {
        const previousDir = latest.dirs[path];
        dirCacheRef.current.putListing(context.home, path, result.data, { etag: result.etag, loadedAt: now });
        const next = applyDirRefreshResult(latest, context, path, {
          status: 200, etag: result.etag, data: result.data,
        }, { loadedAt: now, now });
        if (next !== latest) apply(next);
        if (options.revalidatePreview !== false) {
          revalidatePreviewForDirChange(context, path, previousDir, result.data);
        }
        ensureExpandedDirs(context);
      }
    } catch (error) {
      if (!matchesContext(stateRef.current, context)) return;
      if (dirTokensRef.current.get(tokenKey) !== token) return;
      const status = apiErrorStatus(error);
      if (path !== ROOT_DIR && (status === 400 || status === 403 || status === 404)) {
        const prefix = `${path}/`;
        for (const cachedPath of dirCacheRef.current.keys(context.home)) {
          if (cachedPath === path || cachedPath.startsWith(prefix)) dirCacheRef.current.delete(context.home, cachedPath);
        }
        const latest = stateRef.current;
        const next = dropDirSubtree(latest, context, path);
        if (status !== 404) {
          applyLive(markFsPathDegraded(liveRef.current, context.home, path, status === 403 ? "outside-root" : "invalid-path"));
        }
        if (next !== latest) apply(next);
        ensureExpandedDirs(context);
        return;
      }
      if (!silent) apply(failDirLoad(stateRef.current, context, path, errorMessage(error)));
      else dirCacheRef.current.markDirty(context.home, [path]);
    }
  }

  const revalidatePreviewForDirChange = (
    context: FsRequestContext,
    dirPath: string,
    previous: FsDirState | undefined,
    data: FsTreeLoadData,
  ): void => {
    const preview = stateRef.current.preview;
    if (!preview || parentFsDir(preview.path) !== dirPath) return;
    const listingChanged = previous?.status !== "ready" || !sameDirListing(previous, data);
    const entry = data.entries.find(item => item.path === preview.path && item.kind === "file");
    if (!entry && !data.truncated) {
      previewCacheRef.current.invalidatePath(context.home, preview.path);
      const failed = failPreviewLoad(
        stateRef.current, context, preview.path, "文件不存在或已被删除", { missing: true },
      );
      if (failed !== stateRef.current) apply(failed);
      return;
    }
    if (!listingChanged) return;
    previewCacheRef.current.invalidateDir(context.home, dirPath);
    void refreshOpenPreview(context, preview.path);
  };

  const lookupPreviewCache = (context: FsRequestContext, path: string): FsFilePreviewResponse | null => {
    const meta = fileMetaForPath(stateRef.current, path);
    if (!meta) return null;
    return previewCacheRef.current.get(context.home, path, meta.mtimeMs, meta.size);
  };

  const rememberPreview = (homeKey: string, path: string, data: FsFilePreviewResponse) => {
    const meta = fileMetaForPath(stateRef.current, path);
    const mtimeMs = typeof data.mtimeMs === "number" ? data.mtimeMs : meta?.mtimeMs ?? 0;
    const size = typeof data.size === "number" ? data.size : meta?.size ?? 0;
    previewCacheRef.current.put(homeKey, path, mtimeMs, size, data);
  };

  const loadPreviewForeground = async (context: FsRequestContext, path: string): Promise<void> => {
    const current = stateRef.current;
    if (!matchesContext(current, context)) return;
    apply(beginPreviewLoad(current, context, path));
    const seq = ++previewRequestRef.current;
    try {
      const data = await fetchFsFile(context.home, path);
      if (!matchesContext(stateRef.current, context) || previewRequestRef.current !== seq) return;
      if (stateRef.current.preview?.path !== path) return;
      apply(acceptPreviewResponse(stateRef.current, context, path, data));
      rememberPreview(context.home, path, data);
    } catch (error) {
      if (!matchesContext(stateRef.current, context) || previewRequestRef.current !== seq) return;
      if (stateRef.current.preview?.path !== path) return;
      const missing = apiErrorStatus(error) === 404;
      if (missing) previewCacheRef.current.invalidatePath(context.home, path);
      apply(failPreviewLoad(
        stateRef.current, context, path,
        missing ? "文件不存在或已被删除" : errorMessage(error),
        missing ? { missing: true } : {},
      ));
    }
  };

  const refreshOpenPreview = async (context: FsRequestContext, path: string): Promise<void> => {
    if (!matchesContext(stateRef.current, context)) return;
    const seq = ++previewRequestRef.current;
    try {
      const data = await fetchFsFile(context.home, path);
      if (!matchesContext(stateRef.current, context) || previewRequestRef.current !== seq) return;
      const latest = stateRef.current;
      if (latest.preview?.path !== path) return;
      const next = applyPreviewRefresh(latest, context, path, data);
      if (next !== latest) apply(next);
      rememberPreview(context.home, path, data);
    } catch (error) {
      if (!matchesContext(stateRef.current, context) || previewRequestRef.current !== seq) return;
      if (stateRef.current.preview?.path !== path) return;
      const latest = stateRef.current;
      if (apiErrorStatus(error) === 404) {
        previewCacheRef.current.invalidatePath(context.home, path);
        apply(failPreviewLoad(latest, context, path, "文件不存在或已被删除", { missing: true }));
      } else if (latest.preview?.status === "loading") {
        apply(failPreviewLoad(latest, context, path, errorMessage(error)));
      }
    }
  };

  const reconcileLoadedDirs = () => {
    const current = stateRef.current;
    const context = requestContext(current);
    if (!context) return;
    for (const path of [...current.expanded].sort()) {
      if (path !== ROOT_DIR && !current.dirs[path]) continue;
      const ready = current.dirs[path]?.status === "ready" ||
        Boolean(dirCacheRef.current.get(context.home, path));
      void fetchAndApplyDir(context, path, ready ? "revalidate" : "initial");
    }
  };

  useEffect(() => {
    flushPersistedPaths();
    previewRequestRef.current += 1;
    const switched = switchHome(stateRef.current, home);
    if (switched !== stateRef.current) {
      let next = switched;
      if (home) {
        const saved = loadHomeExpandedPaths(storageRef.current, home);
        next = restoreExpandedPaths(next, saved);
        next = hydrateDirsFromCache(next, dirCacheRef.current, home);
        next = pruneKnownExpandedDirs(next);
        persistedKeysRef.current.set(home, pathsKey(saved));
      }
      apply(next);
    }
    applyLive(syncFsLiveHome(liveRef.current, home));
    const context = requestContext(stateRef.current);
    if (!context) return;
    const rootReady = stateRef.current.dirs[ROOT_DIR]?.status === "ready" ||
      Boolean(dirCacheRef.current.get(context.home, ROOT_DIR));
    void fetchAndApplyDir(context, ROOT_DIR, rootReady ? "revalidate" : "initial");
    for (const path of [...stateRef.current.expanded]) {
      if (path === ROOT_DIR) continue;
      if (stateRef.current.dirs[path]?.status === "ready") {
        void fetchAndApplyDir(context, path, "revalidate");
      }
    }
    ensureExpandedDirs(context);
  }, [home]);

  useEffect(() => {
    if (!home || state.home !== home) return;
    schedulePersistPaths(home, expandedPaths(state));
  }, [home, state.home, state.expanded]);

  useEffect(() => () => {
    flushPersistedPaths();
    watchLeaseRef.current?.release();
  }, []);

  useEffect(() => {
    const times = Object.values(state.flashes);
    if (times.length === 0) return;
    const nextExpiry = Math.min(...times) + FS_ROW_FLASH_MS;
    const timer = setTimeout(() => {
      apply(expireFlashes(stateRef.current, Date.now()));
    }, Math.max(0, nextExpiry - Date.now()) + 30);
    return () => clearTimeout(timer);
  }, [state.flashes]);

  const seenClientRef = useRef<string | null>(null);
  useEffect(() => {
    const initial = currentFsConnection();
    if (initial) {
      seenClientRef.current = initial.clientId;
      applyLive(attachFsClient(syncFsLiveHome(liveRef.current, homeRef.current), initial.clientId, initial.fsSeq));
    }
    const unsubscribe = subscribeFsStream(update => {
      if (update.type === "connection") {
        const previous = seenClientRef.current;
        seenClientRef.current = update.clientId;
        applyLive(attachFsClient(syncFsLiveHome(liveRef.current, homeRef.current), update.clientId, update.fsSeq));
        if (previous !== null) reconcileLoadedDirs();
        return;
      }
      if (update.type === "disconnect") {
        applyLive(detachFsClient(liveRef.current));
        resetSharedFsWatch();
        return;
      }
      const currentState = stateRef.current;
      const decision = decideFsEvent(liveRef.current, update.event, currentState.expanded);
      if (!decision.accepted) return;
      applyLive(decision.next);
      const context = requestContext(currentState);
      if (!context || !matchesContext(currentState, context)) return;
      const event = update.event;
      markDirCacheDirtyForEvent(dirCacheRef.current, context.home, event);
      invalidatePreviewCacheForEvent(previewCacheRef.current, context.home, event);
      const preview = currentState.preview;
      const previewAffected = preview !== null && previewDirAffectedByEvent(event, context.home, preview.path);
      const parentWillRefresh = previewAffected && event.kind !== "overflow"
        && decision.refreshDirs.includes(parentFsDir(preview.path));
      if (previewAffected && !parentWillRefresh) {
        void refreshOpenPreview(context, preview.path);
      }
      for (const dir of decision.refreshDirs) {
        const latest = stateRef.current;
        const ready = latest.dirs[dir]?.status === "ready" ||
          Boolean(dirCacheRef.current.get(context.home, dir));
        void fetchAndApplyDir(context, dir, ready ? "revalidate" : "initial", {
          revalidatePreview: !(event.kind === "overflow" && previewAffected),
        });
      }
    });
    return () => { unsubscribe(); };
  }, []);

  useEffect(() => {
    const lease = watchLeaseRef.current;
    if (!lease || !live.clientId) return;
    if (!home) {
      lease.declare(live.clientId, null, []);
      return;
    }
    if (state.home !== home) return;
    lease.declare(live.clientId, home, declaredFsWatchPaths(state.expanded));
  }, [home, live.clientId, state.home, state.expanded]);

  const toggleDir = (path: string) => {
    const current = stateRef.current;
    if (!current.home) return;
    if (isExpanded(current, path)) {
      apply(collapseDir(current, path));
      return;
    }
    let expanded = expandDir(current, path);
    if (!expanded.dirs[path] && dirCacheRef.current.get(current.home, path)) {
      expanded = hydrateDirsFromCache(expanded, dirCacheRef.current, current.home);
    }
    apply(expanded);
    const context = requestContext(expanded);
    if (!context) return;
    const cached = expanded.dirs[path];
    const hasCache = cached?.status === "ready" || Boolean(dirCacheRef.current.get(current.home, path));
    void fetchAndApplyDir(context, path, hasCache ? "revalidate" : "initial");
  };

  const refreshDir = (path: string) => {
    const current = stateRef.current;
    const context = requestContext(current);
    if (!context) return;
    void fetchAndApplyDir(context, path, "manual");
  };

  const refreshTree = () => {
    const current = stateRef.current;
    const context = requestContext(current);
    if (!context) return;
    const paths = new Set<string>([ROOT_DIR]);
    for (const path of current.expanded) {
      if (path === ROOT_DIR) continue;
      if (current.dirs[path] || dirCacheRef.current.get(context.home, path)) paths.add(path);
    }
    const ordered = [...paths].sort(
      (left, right) => left.split("/").length - right.split("/").length || (left < right ? -1 : left > right ? 1 : 0),
    );
    for (const path of ordered) void fetchAndApplyDir(context, path, "manual");
  };

  const openFile = (path: string) => {
    const current = stateRef.current;
    const context = requestContext(current);
    if (!context) return;
    if (current.preview?.path === path) {
      if (current.preview.status === "ready") void refreshOpenPreview(context, path);
      else void loadPreviewForeground(context, path);
      return;
    }
    previewRequestRef.current += 1;
    const cached = lookupPreviewCache(context, path);
    if (cached) {
      const selected = selectFile(current, path);
      apply(applyPreviewRefresh(selected, context, path, cached));
      return;
    }
    apply(selectFile(current, path));
    void loadPreviewForeground(context, path);
  };

  const closeFile = () => {
    previewRequestRef.current += 1;
    apply(closePreview(stateRef.current));
  };

  const retryPreview = () => {
    const current = stateRef.current;
    const context = requestContext(current);
    const previewPath = current.preview?.path;
    if (!context || !previewPath) return;
    void loadPreviewForeground(context, previewPath);
  };

  return { state, live, toggleDir, refreshDir, refreshTree, openFile, closeFile, retryPreview };
}
