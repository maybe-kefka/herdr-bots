import { useEffect, useRef, useState } from "preact/hooks";
import { fetchFsFile, fetchFsTree, requestFsWatch } from "../../shared/api/endpoints.js";
import { currentFsConnection, subscribeFsStream } from "../../shared/lib/fs-stream.js";
import {
  acceptDirNotModified, acceptDirResponse, acceptPreviewResponse, beginDirLoad, beginPreviewLoad,
  closePreview, collapseDir, createFsBrowserState, expandDir, failDirLoad, failPreviewLoad, isExpanded,
  matchesContext, requestContext, ROOT_DIR, selectFile, switchHome,
  type FsBrowserState, type FsRequestContext,
} from "./model.js";
import {
  acceptFsWatchResponse, attachFsClient, changedFsEntryPaths, createFsLiveState, decideFsEvent,
  declaredFsWatchPaths, detachFsClient, FS_HIGHLIGHT_MS, pruneFsHighlights, recordFsHighlights,
  syncFsLiveHome, type FsLiveState,
} from "./events.js";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function useFsBrowser(home: string | null) {
  const [state, setState] = useState<FsBrowserState>(() => createFsBrowserState(null));
  const stateRef = useRef(state);
  const [live, setLive] = useState<FsLiveState>(() => createFsLiveState(home));
  const liveRef = useRef(live);
  const homeRef = useRef(home);
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  homeRef.current = home;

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

  const scheduleHighlightPrune = () => {
    if (highlightTimerRef.current !== null) clearTimeout(highlightTimerRef.current);
    const timer = setTimeout(() => {
      highlightTimerRef.current = null;
      applyLive(pruneFsHighlights(liveRef.current, Date.now()));
    }, FS_HIGHLIGHT_MS + 20);
    (timer as unknown as { unref?: () => void }).unref?.();
    highlightTimerRef.current = timer;
  };

  const reloadDir = async (
    context: FsRequestContext, path: string, options: { force?: boolean; highlight?: boolean } = {},
  ): Promise<void> => {
    const current = stateRef.current;
    if (!matchesContext(current, context)) return;
    const cached = current.dirs[path];
    if (!options.force && (cached?.status === "ready" || cached?.status === "loading")) return;
    const previousEntries = cached?.entries ?? null;
    const next = beginDirLoad(current, context, path);
    apply(next);
    try {
      const result = await fetchFsTree(context.home, path, { ifNoneMatch: cached?.etag ?? null });
      if (!matchesContext(stateRef.current, context)) return;
      if (result.status === 304) {
        apply(acceptDirNotModified(stateRef.current, context, path, result.etag));
        return;
      }
      if (result.data) {
        apply(acceptDirResponse(stateRef.current, context, path, result.data, { etag: result.etag }));
        if (options.highlight && previousEntries !== null) {
          const changed = changedFsEntryPaths(previousEntries, result.data.entries);
          if (changed.length > 0) {
            applyLive(recordFsHighlights(liveRef.current, changed));
            scheduleHighlightPrune();
          }
        }
      }
    } catch (error) {
      if (!matchesContext(stateRef.current, context)) return;
      apply(failDirLoad(stateRef.current, context, path, errorMessage(error)));
    }
  };

  const loadPreview = async (context: FsRequestContext, path: string): Promise<void> => {
    const next = beginPreviewLoad(stateRef.current, context, path);
    apply(next);
    try {
      const data = await fetchFsFile(context.home, path);
      if (!matchesContext(stateRef.current, context)) return;
      apply(acceptPreviewResponse(stateRef.current, context, path, data));
    } catch (error) {
      if (!matchesContext(stateRef.current, context)) return;
      apply(failPreviewLoad(stateRef.current, context, path, errorMessage(error)));
    }
  };

  const reconcileLoadedDirs = () => {
    const current = stateRef.current;
    const context = requestContext(current);
    if (!context) return;
    for (const path of [...current.expanded].sort()) {
      if (path !== ROOT_DIR && !current.dirs[path]) continue;
      void reloadDir(context, path, { force: true, highlight: true });
    }
  };

  useEffect(() => {
    const switched = switchHome(stateRef.current, home);
    if (switched !== stateRef.current) apply(switched);
    applyLive(syncFsLiveHome(liveRef.current, home));
    const context = requestContext(stateRef.current);
    if (!context) return;
    void reloadDir(context, ROOT_DIR, { force: true });
  }, [home]);

  useEffect(() => {
    const initial = currentFsConnection();
    if (initial) {
      applyLive(attachFsClient(syncFsLiveHome(liveRef.current, homeRef.current), initial.clientId, initial.fsSeq));
    }
    const unsubscribe = subscribeFsStream(update => {
      if (update.type === "connection") {
        const previous = liveRef.current.clientId;
        applyLive(attachFsClient(syncFsLiveHome(liveRef.current, homeRef.current), update.clientId, update.fsSeq));
        if (previous !== null && previous !== update.clientId) reconcileLoadedDirs();
        return;
      }
      if (update.type === "disconnect") {
        applyLive(detachFsClient(liveRef.current));
        return;
      }
      const currentState = stateRef.current;
      const decision = decideFsEvent(liveRef.current, update.event, currentState.expanded);
      if (!decision.accepted) return;
      applyLive(decision.next);
      const context = requestContext(currentState);
      if (!context) return;
      for (const dir of decision.refreshDirs) {
        void reloadDir(context, dir, { force: true, highlight: true });
      }
    });
    return () => {
      unsubscribe();
      if (highlightTimerRef.current !== null) {
        clearTimeout(highlightTimerRef.current);
        highlightTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const clientId = live.clientId;
    if (!clientId || !home || state.home !== home) return;
    const paths = declaredFsWatchPaths(state.expanded);
    void requestFsWatch(clientId, home, paths)
      .then(response => {
        if (liveRef.current.clientId !== clientId) return;
        if (stateRef.current.home !== home) return;
        applyLive(acceptFsWatchResponse(liveRef.current, clientId, home, response));
      })
      .catch(() => {
        // 监听声明失败时保持可浏览，手动刷新仍可用。
      });
  }, [home, live.clientId, state.home, state.expanded]);

  const toggleDir = (path: string) => {
    const current = stateRef.current;
    if (!current.home) return;
    if (isExpanded(current, path)) {
      apply(collapseDir(current, path));
      return;
    }
    const expanded = expandDir(current, path);
    apply(expanded);
    const context = requestContext(expanded);
    if (!context) return;
    const cached = expanded.dirs[path];
    if (!cached || cached.status === "error") void reloadDir(context, path);
  };

  const refreshDir = (path: string) => {
    const current = stateRef.current;
    const context = requestContext(current);
    if (!context) return;
    void reloadDir(context, path, { force: true });
  };

  const openFile = (path: string) => {
    const current = stateRef.current;
    const context = requestContext(current);
    if (!context) return;
    if (current.preview?.path === path && current.preview.status === "ready") return;
    apply(selectFile(current, path));
    void loadPreview(context, path);
  };

  const closeFile = () => {
    apply(closePreview(stateRef.current));
  };

  const retryPreview = () => {
    const current = stateRef.current;
    const context = requestContext(current);
    const previewPath = current.preview?.path;
    if (!context || !previewPath) return;
    void loadPreview(context, previewPath);
  };

  return { state, live, toggleDir, refreshDir, openFile, closeFile, retryPreview };
}
