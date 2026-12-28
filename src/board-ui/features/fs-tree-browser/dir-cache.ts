import type { BoardFsEvent, FsTreeEntry } from "../../entities/fs-tree/types.js";
import {
  acceptDirNotModified, acceptDirResponse, matchesContext, pruneMissingChildDirs,
  type FsBrowserState, type FsDirState, type FsRequestContext, type FsTreeLoadData,
} from "./model.js";

// 目录内存 SWR 缓存：按 home 隔离，保留 entries/etag/truncated/total/loadedAt 与脏标记。
export interface CachedFsDir extends FsTreeLoadData {
  readonly entries: readonly FsTreeEntry[];
  readonly etag: string | null;
  readonly loadedAt: number;
  readonly dirty: boolean;
}

export type FsDirFetchResult =
  | { readonly status: 304; readonly etag: string | null }
  | { readonly status: 200; readonly etag?: string | null; readonly data: FsTreeLoadData };

function entryEqual(a: FsTreeEntry, b: FsTreeEntry): boolean {
  if (a.path !== b.path || a.name !== b.name || a.kind !== b.kind || a.mtimeMs !== b.mtimeMs) return false;
  if (a.hidden !== b.hidden || a.heavy !== b.heavy || a.symlink !== b.symlink) return false;
  if (a.kind === "file" && b.kind === "file") return a.size === b.size;
  return true;
}

export function sameDirListing(
  previous: { readonly entries: readonly FsTreeEntry[]; readonly total: number; readonly truncated: boolean },
  next: FsTreeLoadData,
): boolean {
  if (previous.total !== next.total || previous.truncated !== next.truncated) return false;
  if (previous.entries.length !== next.entries.length) return false;
  for (let index = 0; index < previous.entries.length; index += 1) {
    if (!entryEqual(previous.entries[index]!, next.entries[index]!)) return false;
  }
  return true;
}

export class FsDirCache {
  private readonly homes = new Map<string, Map<string, CachedFsDir>>();

  private homeMap(home: string): Map<string, CachedFsDir> {
    let map = this.homes.get(home);
    if (!map) {
      map = new Map<string, CachedFsDir>();
      this.homes.set(home, map);
    }
    return map;
  }

  get(home: string, path: string): CachedFsDir | undefined {
    return this.homes.get(home)?.get(path);
  }

  putListing(
    home: string,
    path: string,
    data: FsTreeLoadData,
    options: { etag?: string | null; loadedAt?: number } = {},
  ): CachedFsDir {
    const entry: CachedFsDir = {
      entries: [...data.entries],
      total: data.total,
      truncated: data.truncated,
      etag: options.etag ?? null,
      loadedAt: options.loadedAt ?? Date.now(),
      dirty: false,
    };
    this.homeMap(home).set(path, entry);
    return entry;
  }

  markDirty(home: string, paths: readonly string[]): void {
    const map = this.homes.get(home);
    if (!map) return;
    for (const path of paths) {
      const entry = map.get(path);
      if (entry && !entry.dirty) map.set(path, { ...entry, dirty: true });
    }
  }

  markAllDirty(home: string): void {
    const map = this.homes.get(home);
    if (!map) return;
    for (const [path, entry] of map) {
      if (!entry.dirty) map.set(path, { ...entry, dirty: true });
    }
  }

  delete(home: string, path: string): void {
    this.homes.get(home)?.delete(path);
  }

  clear(home: string): void {
    this.homes.delete(home);
  }

  clearAll(): void {
    this.homes.clear();
  }

  keys(home: string): string[] {
    return [...(this.homes.get(home)?.keys() ?? [])];
  }
}

export function hydrateDirsFromCache(state: FsBrowserState, cache: FsDirCache, home: string): FsBrowserState {
  if (state.home !== home) return state;
  const dirs: Record<string, FsDirState> = { ...state.dirs };
  let changed = false;
  for (const path of cache.keys(home)) {
    const cached = cache.get(home, path);
    if (!cached) continue;
    const existing = dirs[path];
    if (existing && existing.status === "ready" && existing.loadedAt !== null && existing.loadedAt >= cached.loadedAt) continue;
    dirs[path] = {
      status: "ready",
      entries: cached.entries,
      total: cached.total,
      truncated: cached.truncated,
      error: null,
      etag: cached.etag,
      loadedAt: cached.loadedAt,
    };
    changed = true;
  }
  return changed ? { ...state, dirs } : state;
}

export function applyDirRefreshResult(
  state: FsBrowserState,
  context: FsRequestContext,
  path: string,
  result: FsDirFetchResult,
  options: { loadedAt?: number; now?: number } = {},
): FsBrowserState {
  if (!matchesContext(state, context)) return state;
  const previous = state.dirs[path];
  if (result.status === 304) {
    if (previous?.status === "ready") return pruneMissingChildDirs(state, context, path);
    if (!previous) return state;
    const next = acceptDirNotModified(state, context, path, result.etag, options.loadedAt);
    return pruneMissingChildDirs(next, context, path);
  }
  if (previous?.status === "ready" && sameDirListing(previous, result.data)) {
    return pruneMissingChildDirs(state, context, path);
  }
  const next = acceptDirResponse(state, context, path, result.data, {
    ...(result.etag !== undefined ? { etag: result.etag } : {}),
    ...(options.loadedAt !== undefined ? { loadedAt: options.loadedAt } : {}),
    ...(options.now !== undefined ? { now: options.now } : {}),
  });
  return pruneMissingChildDirs(next, context, path);
}

export function markDirCacheDirtyForEvent(cache: FsDirCache, home: string, event: BoardFsEvent): void {
  if (event.home !== home) return;
  if (event.kind === "overflow") {
    cache.markAllDirty(home);
    return;
  }
  cache.markDirty(home, event.dirs);
}
