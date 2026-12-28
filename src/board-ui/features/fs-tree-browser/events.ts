import type { BoardFsEvent, FsWatchPathState, FsWatchState } from "../../entities/fs-tree/types.js";

// 实时文件事件纯模型：租约基线、按 home/展开集合过滤与溢出对账。
export interface FsLiveState {
  readonly home: string | null;
  readonly clientId: string | null;
  readonly lastSeq: number;
  readonly watchStates: Readonly<Record<string, FsWatchState>>;
}

export interface FsEventDecision {
  readonly accepted: boolean;
  readonly refreshDirs: readonly string[];
  readonly overflow: boolean;
  readonly catalogChanged: boolean;
  readonly next: FsLiveState;
}

export function createFsLiveState(home: string | null = null): FsLiveState {
  return { home, clientId: null, lastSeq: 0, watchStates: {} };
}

export function syncFsLiveHome(state: FsLiveState, home: string | null): FsLiveState {
  if (state.home === home) return state;
  return { ...state, home, watchStates: {} };
}

export function attachFsClient(state: FsLiveState, clientId: string, fsSeq: number): FsLiveState {
  const baseline = Number.isFinite(fsSeq) && fsSeq >= 0 ? fsSeq : 0;
  return { ...state, clientId, lastSeq: baseline, watchStates: {} };
}

export function detachFsClient(state: FsLiveState): FsLiveState {
  if (state.clientId === null && Object.keys(state.watchStates).length === 0) return state;
  return { ...state, clientId: null, watchStates: {} };
}

export function acceptFsWatchResponse(
  state: FsLiveState,
  clientId: string,
  home: string,
  response: { paths: readonly FsWatchPathState[] },
): FsLiveState {
  if (state.clientId !== clientId || state.home !== home) return state;
  const watchStates: Record<string, FsWatchState> = {};
  for (const item of response.paths) watchStates[item.path] = item.watchState;
  return { ...state, watchStates };
}

export function declaredFsWatchPaths(expanded: Iterable<string>): string[] {
  const paths = new Set<string>([""]);
  for (const path of expanded) {
    if (typeof path === "string" && !path.includes("\0")) paths.add(path);
  }
  return [...paths].sort();
}

function isExpandedDir(expanded: ReadonlySet<string>, dir: string): boolean {
  return dir === "" || expanded.has(dir);
}

export function decideFsEvent(
  state: FsLiveState,
  event: BoardFsEvent,
  expanded: ReadonlySet<string>,
): FsEventDecision {
  const rejected: FsEventDecision = {
    accepted: false, refreshDirs: [], overflow: false, catalogChanged: false, next: state,
  };
  if (!state.clientId || state.home === null) return rejected;
  if (event.home !== state.home) return rejected;
  if (!Number.isFinite(event.seq) || event.seq <= state.lastSeq) return rejected;
  const next: FsLiveState = { ...state, lastSeq: event.seq };
  if (event.kind === "overflow") {
    const refreshed = new Set<string>([""]);
    for (const dir of expanded) {
      if (typeof dir === "string" && !dir.includes("\0")) refreshed.add(dir);
    }
    return {
      accepted: true,
      refreshDirs: [...refreshed].sort(),
      overflow: true,
      catalogChanged: event.catalogChanged,
      next,
    };
  }
  const seen = new Set<string>();
  const refreshDirs: string[] = [];
  for (const dir of event.dirs) {
    if (typeof dir !== "string" || dir.includes("\0")) continue;
    if (!isExpandedDir(expanded, dir) || seen.has(dir)) continue;
    seen.add(dir);
    refreshDirs.push(dir);
  }
  refreshDirs.sort();
  return {
    accepted: true, refreshDirs, overflow: false, catalogChanged: event.catalogChanged, next,
  };
}

export function fsWatchStateLabel(watchState: FsWatchState): string | null {
  switch (watchState) {
    case "watched": return null;
    case "unwatched-heavy": return "未监听（重目录）";
    case "cap-reached": return "超出监听上限";
    case "unsupported": return "当前平台不支持监听";
    default: return null;
  }
}
