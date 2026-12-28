import type { BoardFsEvent, FsWatchPathState, FsWatchState } from "../../entities/fs-tree/types.js";
import { isValidFsRelativePath } from "../../entities/fs-tree/model.js";

// 实时文件事件纯模型：租约基线、按 home/展开集合过滤与溢出对账。
export interface FsLiveState {
  readonly home: string | null;
  readonly clientId: string | null;
  readonly lastSeq: number;
  readonly watchStates: Readonly<Record<string, FsWatchState>>;
  readonly watchReasons: Readonly<Record<string, string>>;
}

export interface FsEventDecision {
  readonly accepted: boolean;
  readonly refreshDirs: readonly string[];
  readonly overflow: boolean;
  readonly catalogChanged: boolean;
  readonly next: FsLiveState;
}

export function createFsLiveState(home: string | null = null): FsLiveState {
  return { home, clientId: null, lastSeq: 0, watchStates: {}, watchReasons: {} };
}

export function syncFsLiveHome(state: FsLiveState, home: string | null): FsLiveState {
  if (state.home === home) return state;
  return { ...state, home, watchStates: {}, watchReasons: {} };
}

export function attachFsClient(state: FsLiveState, clientId: string, fsSeq: number): FsLiveState {
  const baseline = Number.isFinite(fsSeq) && fsSeq >= 0 ? fsSeq : 0;
  return { ...state, clientId, lastSeq: baseline, watchStates: {}, watchReasons: {} };
}

export function detachFsClient(state: FsLiveState): FsLiveState {
  if (state.clientId === null && Object.keys(state.watchStates).length === 0) return state;
  return { ...state, clientId: null, watchStates: {}, watchReasons: {} };
}

export function acceptFsWatchResponse(
  state: FsLiveState,
  clientId: string,
  home: string,
  response: { paths: readonly FsWatchPathState[] },
): FsLiveState {
  if (state.clientId !== clientId || state.home !== home) return state;
  const watchStates: Record<string, FsWatchState> = {};
  const watchReasons: Record<string, string> = { ...state.watchReasons };
  for (const item of response.paths) {
    watchStates[item.path] = item.watchState;
    if (item.reason) watchReasons[item.path] = item.reason;
  }
  return { ...state, watchStates, watchReasons };
}

export function watchResponseUnusablePaths(response: { paths: readonly FsWatchPathState[] }): string[] {
  return response.paths
    .filter(item => item.watchState === "unsupported" && typeof item.reason === "string" && item.reason !== "platform")
    .map(item => item.path)
    .filter(path => typeof path === "string" && path !== "");
}

export function markFsPathDegraded(
  state: FsLiveState,
  home: string,
  path: string,
  reason: string,
): FsLiveState {
  if (state.home !== home) return state;
  return {
    ...state,
    watchStates: { ...state.watchStates, [path]: "unsupported" },
    watchReasons: { ...state.watchReasons, [path]: reason },
  };
}

export function markFsWatchFailure(state: FsLiveState, reason: string): FsLiveState {
  if (state.home === null) return state;
  return {
    ...state,
    watchStates: { ...state.watchStates, "": "unsupported" },
    watchReasons: { ...state.watchReasons, "": reason },
  };
}

export function clearFsPathDegraded(state: FsLiveState, home: string, path: string): FsLiveState {
  if (state.home !== home || path === "" || !(path in state.watchReasons)) return state;
  const watchReasons = { ...state.watchReasons };
  delete watchReasons[path];
  return { ...state, watchReasons };
}

export function declaredFsWatchPaths(expanded: Iterable<string>): string[] {
  const paths = new Set<string>([""]);
  for (const path of expanded) {
    if (typeof path !== "string" || path === "" || !isValidFsRelativePath(path)) continue;
    paths.add(path);
  }
  return [...paths].sort();
}

export interface FsWatchDeclaration {
  readonly epoch: number;
  readonly seq: number;
  readonly clientId: string;
  readonly home: string;
  readonly paths: readonly string[];
}

export interface FsWatchQueueState {
  readonly epoch: number;
  readonly nextSeq: number;
  readonly latestSeq: number;
  readonly clientId: string | null;
  readonly home: string | null;
  readonly inFlight: FsWatchDeclaration | null;
  readonly pending: FsWatchDeclaration | null;
}

export interface FsWatchDeclarationStep {
  readonly state: FsWatchQueueState;
  readonly request: FsWatchDeclaration | null;
}

export interface FsWatchCompletionStep {
  readonly state: FsWatchQueueState;
  readonly accepted: boolean;
  readonly request: FsWatchDeclaration | null;
}

export function createFsWatchQueue(): FsWatchQueueState {
  return {
    epoch: 1, nextSeq: 1, latestSeq: 0, clientId: null, home: null,
    inFlight: null, pending: null,
  };
}

export function resetFsWatchQueue(
  state: FsWatchQueueState,
  clientId: string | null = null,
  home: string | null = null,
): FsWatchQueueState {
  if (state.clientId === clientId && state.home === home && !state.inFlight && !state.pending) return state;
  return {
    epoch: state.epoch + 1, nextSeq: 1, latestSeq: 0,
    clientId, home, inFlight: null, pending: null,
  };
}

function sameWatchPaths(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

// 每个租约最多只保留一个在途声明；在途期间保留最新待发集合，旧声明响应按序号栅栏丢弃。
export function declareFsWatchPaths(
  state: FsWatchQueueState,
  clientId: string | null,
  home: string | null,
  paths: readonly string[],
): FsWatchDeclarationStep {
  if (!clientId || !home) {
    const reset = resetFsWatchQueue(state, null, null);
    return { state: reset, request: null };
  }
  let base = state.clientId === clientId ? state : resetFsWatchQueue(state, clientId, home);
  if (base.home !== home) base = { ...base, home };
  const desired = [...paths];
  const satisfied = (base.pending !== null && base.pending.home === home && sameWatchPaths(base.pending.paths, desired))
    || (base.pending === null && base.inFlight !== null && base.inFlight.home === home
      && sameWatchPaths(base.inFlight.paths, desired));
  if (satisfied) return { state: base, request: null };
  const declaration: FsWatchDeclaration = {
    epoch: base.epoch, seq: base.nextSeq, clientId, home, paths: desired,
  };
  const next: FsWatchQueueState = {
    ...base, nextSeq: base.nextSeq + 1, latestSeq: declaration.seq,
  };
  if (base.inFlight) return { state: { ...next, pending: declaration }, request: null };
  return { state: { ...next, inFlight: declaration }, request: declaration };
}

export function completeFsWatchRequest(
  state: FsWatchQueueState,
  declaration: FsWatchDeclaration,
): FsWatchCompletionStep {
  const inFlight = state.inFlight;
  if (!inFlight || inFlight.epoch !== declaration.epoch || inFlight.seq !== declaration.seq
      || inFlight.clientId !== declaration.clientId || inFlight.home !== declaration.home) {
    return { state, accepted: false, request: null };
  }
  const accepted = state.epoch === declaration.epoch && state.latestSeq === declaration.seq
    && state.clientId === declaration.clientId && state.home === declaration.home;
  if (state.pending) {
    const pending = state.pending;
    return {
      state: { ...state, inFlight: pending, pending: null },
      accepted,
      request: pending,
    };
  }
  return { state: { ...state, inFlight: null }, accepted, request: null };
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

export function fsWatchStateLabel(watchState: FsWatchState, reason?: string): string | null {
  switch (watchState) {
    case "watched": return null;
    case "unwatched-heavy": return "未监听（重目录）";
    case "cap-reached": return "超出监听上限";
    case "unsupported": return reason && reason !== "platform" ? "目录不可用（未监听）" : "当前平台不支持监听";
    default: return null;
  }
}
