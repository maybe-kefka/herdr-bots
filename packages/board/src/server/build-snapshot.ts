import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { boardAssetsDir } from "../store/index.js";

export type BoardAssetName = "index.html" | "app.js" | "styles.css";

export const BOARD_ASSET_NAMES: readonly BoardAssetName[] = ["index.html", "app.js", "styles.css"];

export interface BoardBuildSnapshotOptions {
  assetsDir?: string | null;
  watchFiles?: string[];
  checkTtlMs?: number;
}

interface MonitoredFile {
  path: string;
  digest: string | null;
}

interface AssetSnapshot {
  content: string | null;
  digest: string | null;
}

const DEFAULT_WATCH_FILE = fileURLToPath(import.meta.url);

function sha256Bytes(content: Buffer): string {
  return createHash("sha256").update(content).digest("hex");
}

function readAsset(assetsDir: string, name: BoardAssetName): AssetSnapshot {
  try {
    const content = readFileSync(join(assetsDir, name));
    return { content: content.toString("utf8"), digest: sha256Bytes(content) };
  } catch {
    return { content: null, digest: null };
  }
}

function digestFile(path: string): string | null {
  try {
    return sha256Bytes(readFileSync(path));
  } catch {
    return null;
  }
}

// 实例级启动快照：固定前端资产字节，并按短 TTL 检查受监控文件是否相对启动时发生变化。
export class BoardBuildSnapshot {
  private readonly assets: Map<BoardAssetName, string | null>;
  private readonly monitored: MonitoredFile[];
  private readonly checkTtlMs: number;
  private checkedAt = 0;
  private stale = false;

  constructor(options: BoardBuildSnapshotOptions = {}) {
    const assets = new Map<BoardAssetName, string | null>();
    const monitored: MonitoredFile[] = [];
    if (options.assetsDir !== null) {
      const assetsDir = resolve(options.assetsDir ?? boardAssetsDir());
      for (const name of BOARD_ASSET_NAMES) {
        const snapshot = readAsset(assetsDir, name);
        assets.set(name, snapshot.content);
        monitored.push({ path: join(assetsDir, name), digest: snapshot.digest });
      }
    }
    const seen = new Set(monitored.map(entry => entry.path));
    const watchFiles = options.watchFiles ?? [DEFAULT_WATCH_FILE];
    for (const file of watchFiles) {
      const path = resolve(file);
      if (seen.has(path)) continue;
      seen.add(path);
      monitored.push({ path, digest: digestFile(path) });
    }
    this.assets = assets;
    this.monitored = monitored;
    this.checkTtlMs = Math.max(0, Math.floor(options.checkTtlMs ?? 1000));
  }

  asset(name: BoardAssetName): string | null {
    return this.assets.get(name) ?? null;
  }

  isStale(now: number = Date.now()): boolean {
    if (this.stale) return true;
    if (now - this.checkedAt < this.checkTtlMs) return false;
    this.checkedAt = now;
    for (const entry of this.monitored) {
      if (digestFile(entry.path) !== entry.digest) {
        this.stale = true;
        return true;
      }
    }
    return false;
  }

  monitoredPaths(): readonly string[] {
    return this.monitored.map(entry => entry.path);
  }
}
