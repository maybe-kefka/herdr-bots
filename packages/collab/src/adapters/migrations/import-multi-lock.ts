import { closeSync, existsSync, lstatSync, openSync, readFileSync, readdirSync, renameSync, rmSync, writeSync } from "node:fs";
import { join, relative } from "node:path";
import { isRecord } from "@herdr-bots/protocol/types";
import { boardPaths, sameBoardHome } from "../paths.js";
import { isPidAlive } from "../io.js";
import type { BoardImportActiveTask } from "./import-multi-types.js";
import { FREEZE_LOCK_FILE, sourceArchiveMarkerPath, sourceFreezeLockPath } from "./import-multi-util.js";

interface FreezeLockInfo {
  pid: number;
  token: string;
  sourceId: string;
  fingerprint: string;
  startedAt: string;
  version: 1;
  archiveDir?: string;
}

export type FreezeLockState =
  | { state: "none" }
  | { state: "active" | "stale" | "invalid"; path: string; lock?: FreezeLockInfo; raw?: string };

export interface ArchiveMarkerInfo {
  sourceId: string;
  fingerprint: string;
  archiveDir: string;
}

function parseLock(raw: string): FreezeLockInfo | null {
  let value: unknown;
  try { value = JSON.parse(raw); } catch { return null; }
  if (!isRecord(value) || typeof value.pid !== "number" || !Number.isInteger(value.pid)
    || typeof value.token !== "string" || !value.token || typeof value.sourceId !== "string" || !value.sourceId
    || typeof value.fingerprint !== "string" || !value.fingerprint || typeof value.startedAt !== "string"
    || value.version !== 1 || (value.archiveDir !== undefined && typeof value.archiveDir !== "string")) return null;
  return {
    pid: value.pid, token: value.token, sourceId: value.sourceId, fingerprint: value.fingerprint,
    startedAt: value.startedAt, version: 1, ...(typeof value.archiveDir === "string" ? { archiveDir: value.archiveDir } : {}),
  };
}

export function writePrivateJson(path: string, value: unknown): void {
  const temp = `${path}.${process.pid}.${Math.random().toString(36).slice(2, 8)}.tmp`;
  const fd = openSync(temp, "wx", 0o600);
  try {
    writeSync(fd, `${JSON.stringify(value)}\n`);
  } finally { closeSync(fd); }
  try { renameSync(temp, path); }
  catch (error) { rmSync(temp, { force: true }); throw error; }
}

export function readFreezeLock(sourceHome: string): FreezeLockState {
  const path = sourceFreezeLockPath(sourceHome);
  if (!existsSync(path)) return { state: "none" };
  let raw: string;
  try {
    if (!lstatSync(path).isFile()) return { state: "invalid", path, raw: "" };
    raw = readFileSync(path, "utf8");
  } catch { return { state: "invalid", path, raw: "" }; }
  if (!raw.trim()) return { state: "stale", path, raw };
  const lock = parseLock(raw);
  if (!lock) return { state: "invalid", path, raw };
  return { state: isPidAlive(lock.pid) ? "active" : "stale", path, lock };
}

interface AcquireResult {
  readonly ok: boolean;
  readonly reason?: string;
  readonly tookOverStale: boolean;
  readonly lock?: FreezeLockInfo;
}

export function acquireFreezeLock(
  sourceHome: string, expected: { sourceId: string; fingerprint: string }, token: string, archiveDir?: string,
): AcquireResult {
  const path = sourceFreezeLockPath(sourceHome);
  const { dir } = boardPaths(sourceHome);
  if (!existsSync(dir)) return { ok: false, reason: `Source Board directory does not exist: ${dir}`, tookOverStale: false };
  let tookOverStale = false;
  let carriedArchiveDir = archiveDir;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const fd = openSync(path, "wx", 0o600);
      const lock: FreezeLockInfo = {
        pid: process.pid, token, sourceId: expected.sourceId, fingerprint: expected.fingerprint,
        startedAt: new Date().toISOString(), version: 1, ...(carriedArchiveDir ? { archiveDir: carriedArchiveDir } : {}),
      };
      try { writeSync(fd, `${JSON.stringify(lock)}\n`); }
      finally { closeSync(fd); }
      return { ok: true, tookOverStale, lock };
    } catch (error) {
      if (!(error instanceof Error) || (error as { code?: unknown }).code !== "EEXIST") throw error;
      const state = readFreezeLock(sourceHome);
      if (state.state === "active") {
        return { ok: false, reason: `Source is already frozen by active import PID ${state.lock?.pid ?? "unknown"} (${state.lock?.token ?? "unknown"})`, tookOverStale };
      }
      if (state.state === "invalid") {
        return { ok: false, reason: "Source has an invalid import.lock file", tookOverStale };
      }
      if (state.state === "stale") {
        if (state.lock) {
          if (state.lock.sourceId !== expected.sourceId || state.lock.fingerprint !== expected.fingerprint) {
            return { ok: false, reason: "Source changed since the previous import lock was created", tookOverStale };
          }
          if (!carriedArchiveDir && state.lock.archiveDir) carriedArchiveDir = state.lock.archiveDir;
        }
        rmSync(path, { force: true });
        tookOverStale = true;
        continue;
      }
    }
  }
  return { ok: false, reason: "Could not acquire source freeze lock", tookOverStale };
}

export function updateFreezeLock(sourceHome: string, token: string, patch: Partial<Pick<FreezeLockInfo, "archiveDir">>): void {
  const path = sourceFreezeLockPath(sourceHome);
  const state = readFreezeLock(sourceHome);
  if (state.state !== "active" && state.state !== "stale") return;
  if (!state.lock || state.lock.token !== token) return;
  writePrivateJson(path, { ...state.lock, ...patch });
}

export function releaseFreezeLock(sourceHome: string, token: string): void {
  const path = sourceFreezeLockPath(sourceHome);
  const state = readFreezeLock(sourceHome);
  if ((state.state === "active" || state.state === "stale") && state.lock?.token === token) {
    rmSync(path, { force: true });
  }
}

export function readArchiveMarker(sourceHome: string): ArchiveMarkerInfo | null {
  const path = sourceArchiveMarkerPath(sourceHome);
  if (!existsSync(path)) return null;
  try {
    const value: unknown = JSON.parse(readFileSync(path, "utf8"));
    if (!isRecord(value) || typeof value.sourceId !== "string" || typeof value.fingerprint !== "string"
      || typeof value.archiveDir !== "string") return null;
    return { sourceId: value.sourceId, fingerprint: value.fingerprint, archiveDir: value.archiveDir };
  } catch { return null; }
}

export function writeArchiveMarker(sourceHome: string, marker: ArchiveMarkerInfo): void {
  const { dir } = boardPaths(sourceHome);
  if (!existsSync(dir)) return;
  writePrivateJson(sourceArchiveMarkerPath(sourceHome), marker);
}

export function removeArchiveMarker(sourceHome: string): void {
  rmSync(sourceArchiveMarkerPath(sourceHome), { force: true });
}

function activeLockFile(path: string, base: string): BoardImportActiveTask | null {
  let stat;
  try { stat = lstatSync(path); } catch { return null; }
  if (!stat.isFile() || stat.size === 0) return null;
  const relativePath = relative(base, path);
  let value: unknown;
  try { value = JSON.parse(readFileSync(path, "utf8")); } catch { value = null; }
  if (isRecord(value) && typeof value.pid === "number") {
    return isPidAlive(value.pid)
      ? { kind: "lock", pid: value.pid, path: relativePath, detail: "Active lock file" } : null;
  }
  return { kind: "lock", path: relativePath, detail: "Non-empty lock file is not empty" };
}

export function scanActiveLocks(sourceHome: string): BoardImportActiveTask[] {
  const { dir, tasksDir } = boardPaths(sourceHome);
  const result: BoardImportActiveTask[] = [];
  const scanDir = (current: string) => {
    if (!existsSync(current)) return;
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith(".lock")) continue;
      if (current === dir && entry.name === FREEZE_LOCK_FILE) continue;
      const found = activeLockFile(join(current, entry.name), dir);
      if (found) result.push(found);
    }
  };
  scanDir(dir);
  if (existsSync(tasksDir)) {
    for (const entry of readdirSync(tasksDir, { withFileTypes: true })) {
      if (entry.isDirectory()) scanDir(join(tasksDir, entry.name));
    }
  }
  const deliveries = join(dir, "..", "deliveries");
  if (existsSync(deliveries)) {
    const visit = (current: string, depth: number) => {
      if (depth > 3) return;
      for (const entry of readdirSync(current, { withFileTypes: true })) {
        const full = join(current, entry.name);
        if (entry.isDirectory()) visit(full, depth + 1);
        else if (entry.isFile() && entry.name.endsWith(".lock")) {
          const found = activeLockFile(full, dir);
          if (found) result.push({ ...found, detail: "Active delivery lock file" });
        }
      }
    };
    visit(deliveries, 0);
  }
  return result;
}

export function scanBoardAndDeliveryHolders(sourceHome: string): BoardImportActiveTask[] {
  const { dir } = boardPaths(sourceHome);
  const result: BoardImportActiveTask[] = [];
  const serverFile = join(dir, "server.json");
  if (existsSync(serverFile)) {
    try {
      const server: unknown = JSON.parse(readFileSync(serverFile, "utf8"));
      const belongs = isRecord(server) && typeof server.home === "string" ? sameBoardHome(server.home, sourceHome) : true;
      if (isRecord(server) && belongs && typeof server.pid === "number" && isPidAlive(server.pid)) {
        result.push({ kind: "board", pid: server.pid, path: "server.json", detail: "Source Board server is running" });
      }
    } catch { /* malformed server.json is not an active server */ }
  }
  const deliveries = join(dir, "..", "deliveries");
  if (existsSync(deliveries)) {
    const visit = (current: string, depth: number) => {
      if (depth > 3) return;
      for (const entry of readdirSync(current, { withFileTypes: true })) {
        const full = join(current, entry.name);
        if (!entry.isDirectory()) continue;
        const stateFile = join(full, "state.json");
        if (existsSync(stateFile)) {
          try {
            const state: unknown = JSON.parse(readFileSync(stateFile, "utf8"));
            if (isRecord(state) && typeof state.pid === "number" && isPidAlive(state.pid)) {
              result.push({ kind: "delivery_holder", pid: state.pid, path: relative(dir, stateFile),
                detail: "Source delivery holder is running" });
            }
          } catch { /* ignore malformed state */ }
        }
        visit(full, depth + 1);
      }
    };
    visit(deliveries, 0);
  }
  return result;
}

export function archiveDirFor(sourceHome: string, sourceId: string, timestamp: string): string {
  return join(boardPaths(sourceHome).dir, "import-archive", `${timestamp.replace(/[-:.]/g, "")}-${sourceId}`);
}
