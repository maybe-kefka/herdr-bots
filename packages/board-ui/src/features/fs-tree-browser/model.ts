import type { FsFilePreviewResponse, FsTreeEntry } from "../../entities/fs-tree/types.js";
import { isValidFsRelativePath } from "../../entities/fs-tree/model.js";

// 文件浏览器纯状态模型：展开态、目录缓存（含 ETag）、预览态与工作区切换隔离。
export const ROOT_DIR = "";

export interface FsDirState {
  readonly status: "loading" | "ready" | "error";
  readonly entries: readonly FsTreeEntry[];
  readonly total: number;
  readonly truncated: boolean;
  readonly error: string | null;
  readonly etag: string | null;
  readonly loadedAt: number | null;
}

export interface FsPreviewState {
  readonly path: string;
  readonly status: "loading" | "ready" | "error";
  readonly data: FsFilePreviewResponse | null;
  readonly error: string | null;
  readonly missing?: boolean;
}

export interface FsBrowserState {
  readonly home: string | null;
  readonly epoch: number;
  readonly expanded: ReadonlySet<string>;
  readonly dirs: Readonly<Record<string, FsDirState>>;
  readonly preview: FsPreviewState | null;
  readonly flashes: Readonly<Record<string, number>>;
}

export const FS_ROW_FLASH_MS = 2600;

export interface VisibleTreeRowBase {
  readonly key: string;
  readonly depth: number;
  readonly path: string;
  readonly parentPath: string | null;
}

export interface VisibleTreeEntryRow extends VisibleTreeRowBase {
  readonly kind: "entry";
  readonly entry: FsTreeEntry;
  readonly expanded: boolean;
}

export interface VisibleTreeNoticeRow extends VisibleTreeRowBase {
  readonly kind: "notice";
  readonly notice: string;
  readonly tone: "muted" | "error" | "warn";
}

export type VisibleTreeRow = VisibleTreeEntryRow | VisibleTreeNoticeRow;

export interface FsRequestContext {
  readonly home: string;
  readonly epoch: number;
}

export interface FsTreeLoadData {
  readonly entries: readonly FsTreeEntry[];
  readonly total: number;
  readonly truncated: boolean;
}

export function createFsBrowserState(home: string | null): FsBrowserState {
  return {
    home,
    epoch: 0,
    expanded: new Set([ROOT_DIR]),
    dirs: {},
    preview: null,
    flashes: {},
  };
}

export function switchHome(state: FsBrowserState, home: string | null): FsBrowserState {
  if (state.home === home) return state;
  return {
    home,
    epoch: state.epoch + 1,
    expanded: new Set([ROOT_DIR]),
    dirs: {},
    preview: null,
    flashes: {},
  };
}

export function requestContext(state: FsBrowserState): FsRequestContext | null {
  return state.home ? { home: state.home, epoch: state.epoch } : null;
}

export function matchesContext(state: FsBrowserState, context: FsRequestContext): boolean {
  return state.home === context.home && state.epoch === context.epoch;
}

export function isExpanded(state: FsBrowserState, path: string): boolean {
  return path === ROOT_DIR || state.expanded.has(path);
}

export function expandDir(state: FsBrowserState, path: string): FsBrowserState {
  if (!path || path === ROOT_DIR || state.expanded.has(path)) return state;
  const expanded = new Set(state.expanded);
  expanded.add(path);
  return { ...state, expanded };
}

export function collapseDir(state: FsBrowserState, path: string): FsBrowserState {
  if (!path || path === ROOT_DIR || !state.expanded.has(path)) return state;
  const expanded = new Set<string>();
  const prefix = `${path}/`;
  for (const key of state.expanded) {
    if (key === path || key.startsWith(prefix)) continue;
    expanded.add(key);
  }
  return { ...state, expanded };
}

export function dropDirSubtree(
  state: FsBrowserState,
  context: FsRequestContext,
  path: string,
): FsBrowserState {
  if (!matchesContext(state, context) || !path || path === ROOT_DIR) return state;
  const collapsed = collapseDir(state, path);
  const prefix = `${path}/`;
  const dirs: Record<string, FsDirState> = { ...collapsed.dirs };
  let removedDir = false;
  for (const key of Object.keys(dirs)) {
    if (key !== path && !key.startsWith(prefix)) continue;
    delete dirs[key];
    removedDir = true;
  }
  if (collapsed === state && !removedDir) return state;
  return { ...collapsed, dirs };
}

export function toggleDir(state: FsBrowserState, path: string): FsBrowserState {
  return isExpanded(state, path) ? collapseDir(state, path) : expandDir(state, path);
}

export function beginDirLoad(state: FsBrowserState, context: FsRequestContext, path: string): FsBrowserState {
  if (!matchesContext(state, context)) return state;
  const previous = state.dirs[path];
  const next: FsDirState = {
    status: "loading",
    entries: previous?.entries ?? [],
    total: previous?.total ?? 0,
    truncated: previous?.truncated ?? false,
    error: null,
    etag: previous?.etag ?? null,
    loadedAt: previous?.loadedAt ?? null,
  };
  return { ...state, dirs: { ...state.dirs, [path]: next } };
}

export function acceptDirResponse(
  state: FsBrowserState,
  context: FsRequestContext,
  path: string,
  data: FsTreeLoadData,
  options: { etag?: string | null; loadedAt?: number; now?: number } = {},
): FsBrowserState {
  if (!matchesContext(state, context)) return state;
  const previous = state.dirs[path];
  const next: FsDirState = {
    status: "ready",
    entries: [...data.entries],
    total: data.total,
    truncated: data.truncated,
    error: null,
    etag: options.etag ?? previous?.etag ?? null,
    loadedAt: options.loadedAt ?? Date.now(),
  };
  let flashes = state.flashes;
  if (previous && previous.loadedAt !== null) {
    const changed = diffFsEntries(previous.entries, data.entries);
    if (changed.length > 0) {
      const now = options.now ?? Date.now();
      const updated = { ...flashes };
      for (const changedPath of changed) updated[changedPath] = now;
      flashes = updated;
    }
  }
  return { ...state, flashes, dirs: { ...state.dirs, [path]: next } };
}

export function acceptDirNotModified(
  state: FsBrowserState,
  context: FsRequestContext,
  path: string,
  etag: string | null,
  loadedAt = Date.now(),
): FsBrowserState {
  if (!matchesContext(state, context)) return state;
  const previous = state.dirs[path];
  if (!previous) return state;
  const next: FsDirState = {
    ...previous,
    status: "ready",
    error: null,
    etag: etag ?? previous.etag,
    loadedAt,
  };
  return { ...state, dirs: { ...state.dirs, [path]: next } };
}

export function failDirLoad(
  state: FsBrowserState,
  context: FsRequestContext,
  path: string,
  message: string,
): FsBrowserState {
  if (!matchesContext(state, context)) return state;
  const previous = state.dirs[path];
  const next: FsDirState = previous
    ? { ...previous, status: "error", error: message }
    : { status: "error", entries: [], total: 0, truncated: false, error: message, etag: null, loadedAt: null };
  return { ...state, dirs: { ...state.dirs, [path]: next } };
}

export function selectFile(state: FsBrowserState, path: string): FsBrowserState {
  return { ...state, preview: { path, status: "loading", data: null, error: null } };
}

export function beginPreviewLoad(state: FsBrowserState, context: FsRequestContext, path: string): FsBrowserState {
  if (!matchesContext(state, context)) return state;
  const previous = state.preview?.path === path ? state.preview.data : null;
  return {
    ...state,
    preview: { path, status: "loading", data: previous, error: null },
  };
}

export function acceptPreviewResponse(
  state: FsBrowserState,
  context: FsRequestContext,
  path: string,
  data: FsFilePreviewResponse,
): FsBrowserState {
  if (!matchesContext(state, context)) return state;
  if (state.preview?.path !== path) return state;
  return { ...state, preview: { path, status: "ready", data, error: null } };
}

export function failPreviewLoad(
  state: FsBrowserState,
  context: FsRequestContext,
  path: string,
  message: string,
  options: { missing?: boolean } = {},
): FsBrowserState {
  if (!matchesContext(state, context)) return state;
  if (state.preview?.path !== path) return state;
  return {
    ...state,
    preview: {
      path,
      status: "error",
      data: null,
      error: message,
      ...(options.missing ? { missing: true } : {}),
    },
  };
}

export function previewDataEqual(a: FsFilePreviewResponse, b: FsFilePreviewResponse): boolean {
  if (a === b) return true;
  if (a.kind !== b.kind || a.mime !== b.mime || a.size !== b.size) return false;
  if ((a.mtimeMs ?? null) !== (b.mtimeMs ?? null)) return false;
  if (a.kind === "text") return (a.content ?? "") === (b.content ?? "");
  return (a.rawUrl ?? "") === (b.rawUrl ?? "");
}

export function applyPreviewRefresh(
  state: FsBrowserState,
  context: FsRequestContext,
  path: string,
  data: FsFilePreviewResponse,
): FsBrowserState {
  if (!matchesContext(state, context)) return state;
  if (state.preview?.path !== path) return state;
  const previous = state.preview;
  if (previous.status === "ready" && previous.data && previewDataEqual(previous.data, data)) return state;
  return { ...state, preview: { path, status: "ready", data, error: null } };
}

export function closePreview(state: FsBrowserState): FsBrowserState {
  if (!state.preview) return state;
  return { ...state, preview: null };
}

export function dirNotice(dir: FsDirState | undefined): { text: string; tone: "muted" | "error" | "warn" } | null {
  if (!dir) return { text: "加载中…", tone: "muted" };
  if (dir.status === "error") {
    return { text: `加载失败：${dir.error ?? "未知错误"}`, tone: "error" };
  }
  if (dir.status === "loading") {
    return { text: dir.entries.length > 0 ? "刷新中…" : "加载中…", tone: "muted" };
  }
  if (dir.total === 0) return { text: "空目录", tone: "muted" };
  if (dir.truncated) {
    return { text: `已截断：显示 ${dir.entries.length} / 共 ${dir.total} 项`, tone: "warn" };
  }
  return null;
}

function entrySignature(entry: FsTreeEntry): string {
  const shared = `${entry.symlink}:${entry.heavy}:${entry.hidden}:${entry.mtimeMs}`;
  return entry.kind === "dir" ? `dir:${shared}` : `file:${shared}:${entry.size}`;
}

export function diffFsEntries(previous: readonly FsTreeEntry[], next: readonly FsTreeEntry[]): string[] {
  const old = new Map(previous.map(entry => [entry.path, entrySignature(entry)]));
  return next.filter(entry => old.get(entry.path) !== entrySignature(entry)).map(entry => entry.path);
}

export function activeFlashPaths(state: FsBrowserState, now: number): ReadonlySet<string> {
  const active = new Set<string>();
  for (const [path, at] of Object.entries(state.flashes)) {
    if (now - at < FS_ROW_FLASH_MS) active.add(path);
  }
  return active;
}

export function expireFlashes(state: FsBrowserState, now: number): FsBrowserState {
  const entries = Object.entries(state.flashes);
  const kept = entries.filter(([, at]) => now - at < FS_ROW_FLASH_MS);
  if (kept.length === entries.length) return state;
  const flashes: Record<string, number> = {};
  for (const [path, at] of kept) flashes[path] = at;
  return { ...state, flashes };
}

export function buildVisibleRows(state: FsBrowserState): VisibleTreeRow[] {
  const rows: VisibleTreeRow[] = [];
  const pushNotice = (path: string, depth: number, notice: string, tone: "muted" | "error" | "warn") => {
    rows.push({ kind: "notice", key: `notice:${path}:${notice}`, depth, path, parentPath: null, notice, tone });
  };
  const visit = (dirPath: string, depth: number): void => {
    const dir = state.dirs[dirPath];
    if (!dir) {
      pushNotice(dirPath, depth, "加载中…", "muted");
      return;
    }
    const hasEntries = dir.entries.length > 0;
    if (dir.status === "error") {
      pushNotice(dirPath, depth, `加载失败：${dir.error ?? "未知错误"}`, "error");
      if (!hasEntries) return;
    } else if (dir.status === "loading") {
      pushNotice(dirPath, depth, hasEntries ? "刷新中…" : "加载中…", "muted");
      if (!hasEntries) return;
    } else if (!hasEntries && dir.total === 0) {
      pushNotice(dirPath, depth, "空目录", "muted");
      return;
    }
    for (const entry of dir.entries) {
      const expanded = entry.kind === "dir" && isExpanded(state, entry.path);
      rows.push({
        kind: "entry",
        key: `entry:${entry.path}`,
        depth,
        path: entry.path,
        parentPath: dirPath === ROOT_DIR ? null : dirPath,
        entry,
        expanded,
      });
      if (entry.kind === "dir" && expanded) visit(entry.path, depth + 1);
    }
    if (dir.status === "ready" && dir.truncated) {
      pushNotice(dirPath, depth, `已截断：显示 ${dir.entries.length} / 共 ${dir.total} 项`, "warn");
    }
  };
  visit(ROOT_DIR, 0);
  return rows;
}

export function expandedPaths(state: FsBrowserState): string[] {
  return [...state.expanded].filter(path => path !== ROOT_DIR).sort();
}

export function restoreExpandedPaths(state: FsBrowserState, paths: readonly string[]): FsBrowserState {
  const valid = new Set<string>();
  for (const path of paths) {
    if (typeof path === "string" && isValidFsRelativePath(path)) valid.add(path);
  }
  const expanded = new Set<string>([ROOT_DIR]);
  for (const path of valid) {
    const parent = parentPath(path);
    if (parent && !valid.has(parent)) continue;
    expanded.add(path);
  }
  return { ...state, expanded };
}

function parentPath(path: string): string {
  const index = path.lastIndexOf("/");
  return index < 0 ? ROOT_DIR : path.slice(0, index);
}

function pruneExpandedAgainstDir(state: FsBrowserState, dirPath: string): FsBrowserState {
  const dir = state.dirs[dirPath];
  if (!dir || dir.status !== "ready" || dir.truncated) return state;
  const childDirs = new Set<string>();
  for (const entry of dir.entries) {
    if (entry.kind === "dir") childDirs.add(entry.path);
  }
  const missing = new Set<string>();
  for (const path of state.expanded) {
    if (!path || path === ROOT_DIR) continue;
    if (parentPath(path) === dirPath && !childDirs.has(path)) missing.add(path);
  }
  if (missing.size === 0) return state;
  const expanded = new Set<string>([ROOT_DIR]);
  for (const path of state.expanded) {
    if (!path || path === ROOT_DIR || missing.has(path)) continue;
    let dropped = false;
    for (const root of missing) {
      if (path.startsWith(`${root}/`)) {
        dropped = true;
        break;
      }
    }
    if (!dropped) expanded.add(path);
  }
  return { ...state, expanded };
}

export function pruneMissingChildDirs(
  state: FsBrowserState,
  context: FsRequestContext,
  dirPath: string,
): FsBrowserState {
  if (!matchesContext(state, context)) return state;
  return pruneExpandedAgainstDir(state, dirPath);
}

export function pruneKnownExpandedDirs(state: FsBrowserState): FsBrowserState {
  let next = state;
  for (const dirPath of Object.keys(next.dirs)) {
    next = pruneExpandedAgainstDir(next, dirPath);
  }
  return next;
}
