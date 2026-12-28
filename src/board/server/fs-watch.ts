import { randomBytes } from "node:crypto";
import { readdirSync, watch as fsWatch, type FSWatcher } from "node:fs";
import type {
  BoardFsEvent, FsWatchPathState, FsWatchResponse, FsWatchState,
} from "../shared/fs-tree.js";
import { resolveFsWatchDirectory } from "./fs-tree.js";

// 按展开目录引用计数共享的非递归 fs.watch 中心：租约绑定 SSE clientId，事件按 home 防抖合并。
export const FS_WATCH_DEFAULT_LIMIT = 64;
export const FS_WATCH_DEBOUNCE_MS = 200;
export const FS_WATCH_OVERFLOW_THRESHOLD = 32;
export const FS_WATCH_CONFIG_DIRS = [
  ".herdr-bots",
  ".herdr-bots/bots",
  ".herdr-bots/bots.local",
  ".herdr-bots/teams",
  ".herdr-bots/teams.local",
] as const;

export interface FsWatchStats {
  readonly watchers: number;
  readonly configWatchers: number;
  readonly clients: number;
  readonly pendingTimers: number;
  readonly seq: number;
}

export interface FsWatchHubOptions {
  readonly limit?: number;
  readonly supported?: boolean;
  readonly overflowThreshold?: number;
  readonly emit: (event: BoardFsEvent) => void;
}

interface WatcherEntry {
  readonly watcher: FSWatcher;
  readonly refs: Set<string>;
  readonly home: string;
  readonly relative: string;
}

interface ClientEntry {
  home: string | null;
  entries: Map<string, { path: string; home: string }>;
}

interface PendingBatch {
  readonly dirs: Set<string>;
  catalogChanged: boolean;
  readonly timer: NodeJS.Timeout | undefined;
}

interface ConfigEntry {
  readonly watcher: FSWatcher;
  readonly relative: string;
}

function watchError(message: string, statusCode: number): Error {
  return Object.assign(new Error(message), { statusCode });
}

function safeClose(watcher: FSWatcher): void {
  try { watcher.close(); } catch { /* already closed */ }
}

function watcherKey(home: string, dirReal: string): string {
  return `${home}\0${dirReal}`;
}

export class BoardFsWatchHub {
  private readonly limit: number;
  private readonly supported: boolean;
  private readonly overflowThreshold: number;
  private readonly emit: (event: BoardFsEvent) => void;
  private readonly watchers = new Map<string, WatcherEntry>();
  private readonly configWatchers = new Map<string, Map<string, ConfigEntry>>();
  private readonly clients = new Map<string, ClientEntry>();
  private readonly pending = new Map<string, PendingBatch>();
  private seqCounter = 0;
  private stopped = false;

  constructor(options: FsWatchHubOptions) {
    this.limit = Math.max(1, Math.floor(options.limit ?? FS_WATCH_DEFAULT_LIMIT));
    this.supported = options.supported !== false;
    this.overflowThreshold = Math.max(1, Math.floor(options.overflowThreshold ?? FS_WATCH_OVERFLOW_THRESHOLD));
    this.emit = options.emit;
  }

  currentSeq(): number {
    return this.seqCounter;
  }

  openClient(): string {
    let id: string;
    do {
      id = randomBytes(12).toString("base64url");
    } while (this.clients.has(id));
    this.clients.set(id, { home: null, entries: new Map() });
    return id;
  }

  updateWatch(clientId: string, home: string, rawPaths: readonly string[]): FsWatchResponse {
    const client = this.clients.get(clientId);
    if (!client) throw watchError("Unknown or expired watch clientId", 404);
    const deduped = new Map<string, { path: string; key: string; heavy: boolean }>();
    for (const raw of rawPaths) {
      const target = resolveFsWatchDirectory(home, raw);
      if (deduped.has(target.relative)) continue;
      deduped.set(target.relative, {
        path: target.relative,
        key: watcherKey(home, target.dirReal),
        heavy: target.heavy,
      });
    }
    const items = [...deduped.values()];
    const wantedKeys = new Set(
      this.supported ? items.filter(item => !item.heavy).map(item => item.key) : [],
    );
    for (const key of [...client.entries.keys()]) {
      if (wantedKeys.has(key)) continue;
      client.entries.delete(key);
      this.removeRef(key, clientId);
    }
    const paths: FsWatchPathState[] = [];
    for (const item of items) {
      paths.push({ path: item.path, watchState: this.acquire(clientId, client, home, item) });
    }
    client.home = home;
    this.refreshHomeWatchers();
    return { clientId, home, paths, fsSeq: this.seqCounter };
  }

  releaseClient(clientId: string): void {
    const client = this.clients.get(clientId);
    if (!client) return;
    this.clients.delete(clientId);
    for (const key of [...client.entries.keys()]) this.removeRef(key, clientId);
    client.entries.clear();
    this.refreshHomeWatchers();
  }

  stats(): FsWatchStats {
    let configWatchers = 0;
    for (const map of this.configWatchers.values()) configWatchers += map.size;
    return {
      watchers: this.watchers.size,
      configWatchers,
      clients: this.clients.size,
      pendingTimers: this.pending.size,
      seq: this.seqCounter,
    };
  }

  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    for (const batch of this.pending.values()) {
      if (batch.timer) clearTimeout(batch.timer);
    }
    this.pending.clear();
    for (const entry of this.watchers.values()) safeClose(entry.watcher);
    this.watchers.clear();
    for (const map of this.configWatchers.values()) {
      for (const entry of map.values()) safeClose(entry.watcher);
    }
    this.configWatchers.clear();
    this.clients.clear();
  }

  private acquire(
    clientId: string,
    client: ClientEntry,
    home: string,
    item: { path: string; key: string; heavy: boolean },
  ): FsWatchState {
    if (item.heavy) return "unwatched-heavy";
    if (!this.supported) return "unsupported";
    const existing = this.watchers.get(item.key);
    if (existing) {
      existing.refs.add(clientId);
      client.entries.set(item.key, { path: item.path, home });
      return "watched";
    }
    if (this.watchers.size >= this.limit) return "cap-reached";
    const target = resolveFsWatchDirectory(home, item.path);
    try {
      const watcher = fsWatch(target.dirReal, { persistent: false, recursive: false }, () => {
        this.onDirectoryEvent(item.key);
      });
      watcher.unref?.();
      watcher.on("error", () => this.dropWatcher(item.key));
      this.watchers.set(item.key, {
        watcher,
        refs: new Set([clientId]),
        home,
        relative: item.path,
      });
      client.entries.set(item.key, { path: item.path, home });
      return "watched";
    } catch (error) {
      const code = (error as { code?: string }).code ?? "";
      return code === "ENOSPC" || code === "EMFILE" || code === "ENFILE" ? "cap-reached" : "unsupported";
    }
  }

  private onDirectoryEvent(key: string): void {
    const entry = this.watchers.get(key);
    if (!entry || this.stopped) return;
    this.recordEvent(entry.home, entry.relative, false);
  }

  private dropWatcher(key: string): void {
    const entry = this.watchers.get(key);
    if (!entry) return;
    this.watchers.delete(key);
    safeClose(entry.watcher);
  }

  private removeRef(key: string, clientId: string): void {
    const entry = this.watchers.get(key);
    if (!entry) return;
    entry.refs.delete(clientId);
    if (entry.refs.size > 0) return;
    this.watchers.delete(key);
    safeClose(entry.watcher);
  }

  private refreshHomeWatchers(): void {
    if (this.stopped) return;
    const desired = new Set<string>();
    for (const client of this.clients.values()) {
      for (const entry of client.entries.values()) desired.add(entry.home);
    }
    for (const [home, map] of [...this.configWatchers]) {
      if (desired.has(home)) continue;
      for (const entry of map.values()) safeClose(entry.watcher);
      this.configWatchers.delete(home);
    }
    for (const home of desired) this.syncConfigWatchers(home);
  }

  private syncConfigWatchers(home: string): void {
    if (this.stopped) return;
    const desired = new Map<string, { dirReal: string; relative: string }>();
    const addTarget = (relative: string) => {
      try {
        const target = resolveFsWatchDirectory(home, relative);
        desired.set(target.dirReal, { dirReal: target.dirReal, relative: target.relative });
        return target;
      } catch {
        return null;
      }
    };
    for (const relative of FS_WATCH_CONFIG_DIRS) {
      const target = addTarget(relative);
      if (!target || !/\/(?:bots|bots\.local|teams|teams\.local)$/.test(relative)) continue;
      let entries;
      try {
        entries = readdirSync(target.dirReal, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const entry of entries) {
        if (entry.name.includes("\0")) continue;
        addTarget(`${relative}/${entry.name}`);
      }
    }
    if (desired.size === 0) {
      const map = this.configWatchers.get(home);
      if (map) {
        for (const entry of map.values()) safeClose(entry.watcher);
        this.configWatchers.delete(home);
      }
      return;
    }
    let current = this.configWatchers.get(home);
    if (!current) {
      current = new Map();
      this.configWatchers.set(home, current);
    }
    for (const [dirReal, entry] of [...current]) {
      if (desired.has(dirReal)) continue;
      safeClose(entry.watcher);
      current.delete(dirReal);
    }
    for (const [dirReal, wanted] of desired) {
      if (current.has(dirReal)) continue;
      try {
        const watcher = fsWatch(dirReal, { persistent: false, recursive: false }, () => {
          if (this.stopped) return;
          this.recordEvent(home, wanted.relative, true);
          this.syncConfigWatchers(home);
        });
        watcher.unref?.();
        watcher.on("error", () => {
          const map = this.configWatchers.get(home);
          const found = map?.get(dirReal);
          if (!found) return;
          safeClose(found.watcher);
          map!.delete(dirReal);
          if (map!.size === 0) this.configWatchers.delete(home);
        });
        current.set(dirReal, { watcher, relative: wanted.relative });
      } catch {
        // 平台不支持该目录时由清单手动刷新兜底。
      }
    }
  }

  private recordEvent(home: string, relative: string, catalogChanged: boolean): void {
    if (this.stopped) return;
    let batch = this.pending.get(home);
    if (!batch) {
      const timer = setTimeout(() => this.flush(home), FS_WATCH_DEBOUNCE_MS);
      timer.unref?.();
      batch = { dirs: new Set<string>(), catalogChanged: false, timer };
      this.pending.set(home, batch);
    }
    batch.dirs.add(relative);
    if (catalogChanged) batch.catalogChanged = true;
  }

  private flush(home: string): void {
    const batch = this.pending.get(home);
    if (!batch) return;
    this.pending.delete(home);
    if (this.stopped) return;
    const dirs = [...batch.dirs].sort();
    const seq = ++this.seqCounter;
    const base = {
      seq,
      home,
      catalogChanged: batch.catalogChanged,
      changedAt: new Date().toISOString(),
    };
    const event: BoardFsEvent = dirs.length > this.overflowThreshold
      ? { kind: "overflow", ...base }
      : { kind: "dirs", ...base, dirs };
    try {
      this.emit(event);
    } catch {
      // SSE 广播失败不影响 watcher 生命周期。
    }
  }
}
