import type { BoardFsEvent, FsFilePreviewResponse } from "../../entities/fs-tree/types.js";

// 文件预览内存 LRU：键包含 home/path/mtimeMs/size，内容绝不进入持久存储。
export const DEFAULT_PREVIEW_CACHE_LIMIT = 15;

export interface FsPreviewCacheEntry {
  readonly home: string;
  readonly path: string;
  readonly mtimeMs: number;
  readonly size: number;
  readonly data: FsFilePreviewResponse;
}

export function previewCacheKey(home: string, path: string, mtimeMs: number, size: number): string {
  return JSON.stringify([home, path, mtimeMs, size]);
}

export function parentFsDir(path: string): string {
  const index = path.lastIndexOf("/");
  return index < 0 ? "" : path.slice(0, index);
}

export class FsPreviewCache {
  private readonly entries = new Map<string, FsPreviewCacheEntry>();
  private readonly limit: number;

  constructor(limit: number = DEFAULT_PREVIEW_CACHE_LIMIT) {
    this.limit = Number.isFinite(limit) && limit >= 1 ? Math.floor(limit) : DEFAULT_PREVIEW_CACHE_LIMIT;
  }

  get(home: string, path: string, mtimeMs: number, size: number): FsFilePreviewResponse | null {
    const key = previewCacheKey(home, path, mtimeMs, size);
    const entry = this.entries.get(key);
    if (!entry) return null;
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.data;
  }

  put(home: string, path: string, mtimeMs: number, size: number, data: FsFilePreviewResponse): void {
    for (const [key, entry] of this.entries) {
      if (entry.home === home && entry.path === path) this.entries.delete(key);
    }
    const next: FsPreviewCacheEntry = { home, path, mtimeMs, size, data };
    this.entries.set(previewCacheKey(home, path, mtimeMs, size), next);
    while (this.entries.size > this.limit) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
  }

  invalidatePath(home: string, path: string): number {
    let removed = 0;
    for (const [key, entry] of this.entries) {
      if (entry.home === home && entry.path === path) {
        this.entries.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  invalidateDir(home: string, dir: string): number {
    let removed = 0;
    for (const [key, entry] of this.entries) {
      if (entry.home === home && parentFsDir(entry.path) === dir) {
        this.entries.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  invalidateAll(home: string): number {
    let removed = 0;
    for (const [key, entry] of this.entries) {
      if (entry.home === home) {
        this.entries.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  clear(): void {
    this.entries.clear();
  }

  size(): number {
    return this.entries.size;
  }
}

export function invalidatePreviewCacheForEvent(
  cache: FsPreviewCache,
  home: string,
  event: BoardFsEvent,
): number {
  if (event.home !== home) return 0;
  if (event.kind === "overflow") return cache.invalidateAll(home);
  let removed = 0;
  const seen = new Set<string>();
  for (const dir of event.dirs) {
    if (typeof dir !== "string" || seen.has(dir)) continue;
    seen.add(dir);
    removed += cache.invalidateDir(home, dir);
  }
  return removed;
}

export function previewDirAffectedByEvent(event: BoardFsEvent, home: string, filePath: string): boolean {
  if (event.home !== home) return false;
  if (event.kind === "overflow") return true;
  const parent = parentFsDir(filePath);
  return event.dirs.some(dir => typeof dir === "string" && dir === parent);
}
