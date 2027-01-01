import { chmodSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { join } from "node:path";
import type { BotsPaths } from "../types.js";

export type JobStatus = "running" | "exited" | "stopped" | "failed";

export interface JobRecord {
  jobId: string;
  name: string;
  cwd: string;
  argv: string[];
  owner: string | null;
  scope: string | null;
  runId: string | null;
  hcTerminal: string | null;
  pid: number | null;
  supervisorPid?: number | null;
  status: JobStatus;
  exitCode: number | null;
  signal: string | null;
  startedAt: string;
  finishedAt: string | null;
  logFile: string;
  error?: string;
  notified?: boolean;
  notifyError?: string | null;
  logError?: string | null;
  hintIntervalSec: number;
  lastHintAt: string | null;
  hintCount: number;
  hintUpdatedAt: string | null;
}

export const JOBS_RECENT_WINDOW_MS = 24 * 60 * 60 * 1000;
export const DEFAULT_HINT_INTERVAL_SEC = 300;
export const JOB_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

const LOCK_STALE_MS = 10000;
const LOCK_TIMEOUT_MS = 6000;
const LOCK_OWNER_FILE = "owner";

export function jobsDirOf(paths: BotsPaths): string {
  return paths.jobsDir;
}

export function isValidJobId(jobId: string): boolean {
  return JOB_ID_PATTERN.test(jobId) && !jobId.includes("..");
}

export function createJobId(now = Date.now()): string {
  return `j${now.toString(36)}${randomBytes(4).toString("hex")}`;
}

export function ensureJobsDir(jobsDir: string): void {
  mkdirSync(jobsDir, { recursive: true, mode: 0o700 });
  try {
    chmodSync(jobsDir, 0o700);
  } catch {
    // Platform without POSIX modes; directory creation still succeeded.
  }
}

export function jobMetaPath(jobsDir: string, jobId: string): string {
  if (!isValidJobId(jobId)) throw new Error(`Invalid job id: ${jobId}`);
  return join(jobsDir, `${jobId}.json`);
}

export function jobLogPath(jobsDir: string, jobId: string): string {
  if (!isValidJobId(jobId)) throw new Error(`Invalid job id: ${jobId}`);
  return join(jobsDir, `${jobId}.log`);
}

export function initJobLogFile(logFile: string): void {
  const fd = openSync(logFile, "a", 0o600);
  closeSync(fd);
  try {
    chmodSync(logFile, 0o600);
  } catch {
    // Platform without POSIX modes.
  }
}

export function atomicWriteJson(file: string, value: unknown): void {
  const temp = `${file}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
  writeFileSync(temp, `${JSON.stringify(value, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
  try {
    chmodSync(temp, 0o600);
  } catch {
    // Platform without POSIX modes.
  }
  renameSync(temp, file);
}

function sleepShort(): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
}

function lockOwnerToken(lockDir: string): string | null {
  try {
    return readFileSync(join(lockDir, LOCK_OWNER_FILE), "utf8");
  } catch {
    return null;
  }
}

function lockIsStale(lockDir: string, now = Date.now()): boolean {
  try {
    return now - statSync(lockDir).mtimeMs > LOCK_STALE_MS;
  } catch {
    return false;
  }
}

/** 在独占 reclaim 锁内复核后再删除陈旧锁，避免两个等待者互相删除刚建好的锁。 */
function reclaimStaleLock(lockDir: string): void {
  const reclaimDir = `${lockDir}.reclaim`;
  try {
    mkdirSync(reclaimDir, { mode: 0o700 });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    try {
      if (Date.now() - statSync(reclaimDir).mtimeMs > LOCK_STALE_MS) {
        rmSync(reclaimDir, { recursive: true, force: true });
      }
    } catch {
      // Another waiter is reclaiming; leave it alone.
    }
    return;
  }
  try {
    if (lockIsStale(lockDir)) rmSync(lockDir, { recursive: true, force: true });
  } finally {
    try {
      rmSync(reclaimDir, { recursive: true, force: true });
    } catch {
      // Best-effort reclaim lock cleanup.
    }
  }
}

export function withJobLock<T>(jobsDir: string, jobId: string, fn: () => T): T {
  ensureJobsDir(jobsDir);
  const lockDir = join(jobsDir, `.${jobId}.lock`);
  const token = `${process.pid}:${randomBytes(8).toString("hex")}`;
  const deadline = Date.now() + LOCK_TIMEOUT_MS;
  while (true) {
    try {
      mkdirSync(lockDir, { mode: 0o700 });
      try {
        writeFileSync(join(lockDir, LOCK_OWNER_FILE), token, { encoding: "utf8", mode: 0o600 });
      } catch {
        // Ownership token is best-effort; the lock directory itself still serializes writers.
      }
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      if (lockIsStale(lockDir)) reclaimStaleLock(lockDir);
      if (Date.now() > deadline) throw new Error(`Timed out waiting for job lock (${jobId})`);
      sleepShort();
    }
  }
  try {
    return fn();
  } finally {
    try {
      if (lockOwnerToken(lockDir) === token) rmSync(lockDir, { recursive: true, force: true });
    } catch {
      // Best-effort release; never remove a lock another writer now owns.
    }
  }
}

const JOB_STATUSES = new Set(["running", "exited", "stopped", "failed"]);

type JobHintFields = "hintIntervalSec" | "lastHintAt" | "hintCount" | "hintUpdatedAt";
type StoredJobRecord = Omit<JobRecord, JobHintFields> & Partial<Pick<JobRecord, JobHintFields>>;

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function normalizeJobRecord(record: StoredJobRecord): JobRecord {
  return {
    ...record,
    hintIntervalSec: record.hintIntervalSec ?? DEFAULT_HINT_INTERVAL_SEC,
    lastHintAt: record.lastHintAt ?? null,
    hintCount: record.hintCount ?? 0,
    hintUpdatedAt: record.hintUpdatedAt ?? null,
  };
}

function isJobRecord(value: unknown): value is StoredJobRecord {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return typeof record.jobId === "string" && isValidJobId(record.jobId)
    && typeof record.status === "string" && JOB_STATUSES.has(record.status)
    && Array.isArray(record.argv) && record.argv.every(arg => typeof arg === "string")
    && [record.name, record.cwd, record.startedAt, record.logFile].every(field => typeof field === "string")
    && [record.owner, record.scope, record.runId, record.hcTerminal, record.signal, record.finishedAt]
      .every(field => field === null || typeof field === "string")
    && [record.pid, record.exitCode, record.supervisorPid ?? null].every(field => field === null || Number.isInteger(field))
    && [record.notifyError, record.logError].every(field => field === undefined || field === null || typeof field === "string")
    && (record.error === undefined || typeof record.error === "string")
    && (record.notified === undefined || typeof record.notified === "boolean")
    && (record.hintIntervalSec === undefined || isNonNegativeInteger(record.hintIntervalSec))
    && (record.lastHintAt === undefined || isNullableString(record.lastHintAt))
    && (record.hintCount === undefined || isNonNegativeInteger(record.hintCount))
    && (record.hintUpdatedAt === undefined || isNullableString(record.hintUpdatedAt));
}

export function readJobRecord(jobsDir: string, jobId: string): JobRecord | null {
  if (!isValidJobId(jobId)) return null;
  const file = jobMetaPath(jobsDir, jobId);
  if (!existsSync(file)) return null;
  try {
    const record: unknown = JSON.parse(readFileSync(file, "utf8"));
    return isJobRecord(record) ? normalizeJobRecord(record) : null;
  } catch {
    return null;
  }
}

export function writeJobRecord(jobsDir: string, record: JobRecord): void {
  ensureJobsDir(jobsDir);
  atomicWriteJson(jobMetaPath(jobsDir, record.jobId), record);
}

export function updateJobRecord(
  jobsDir: string,
  jobId: string,
  updater: (current: JobRecord) => JobRecord,
): JobRecord | null {
  return withJobLock(jobsDir, jobId, () => {
    const current = readJobRecord(jobsDir, jobId);
    if (!current) return null;
    const next = updater(current);
    writeJobRecord(jobsDir, next);
    return next;
  });
}

export function listJobRecords(jobsDir: string): JobRecord[] {
  if (!existsSync(jobsDir)) return [];
  const records: JobRecord[] = [];
  for (const entry of readdirSync(jobsDir)) {
    if (!entry.endsWith(".json")) continue;
    const jobId = entry.slice(0, -".json".length);
    if (!isValidJobId(jobId)) continue;
    const record = readJobRecord(jobsDir, jobId);
    if (record && record.jobId === jobId) records.push(record);
  }
  return records;
}

export function isRecentJob(record: JobRecord, now = Date.now()): boolean {
  if (record.status === "running" || !record.finishedAt) return true;
  const finished = Date.parse(record.finishedAt);
  if (!Number.isFinite(finished)) return true;
  return now - finished <= JOBS_RECENT_WINDOW_MS;
}

export function tailLogText(text: string, lines: number): string {
  if (lines <= 0 || !text) return "";
  const parts = text.split("\n");
  const hadTrailingNewline = parts.length > 1 && parts[parts.length - 1] === "";
  if (hadTrailingNewline) parts.pop();
  const selected = parts.slice(-lines);
  if (!selected.length) return "";
  return selected.join("\n") + (hadTrailingNewline ? "\n" : "");
}
