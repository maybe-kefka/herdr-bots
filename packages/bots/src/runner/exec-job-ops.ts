import { existsSync, readFileSync } from "node:fs";
import type { BotsPaths } from "../types.js";
import { hcExec } from "./collab-terminal.js";
import {
  isRecentJob,
  isValidJobId,
  jobLogPath,
  listJobRecords,
  readJobRecord,
  tailLogText,
  updateJobRecord,
  type JobRecord,
} from "./exec-job-store.js";

const RECONCILE_GRACE_MS = 2000;
const RECONCILE_INTERVAL_MS = 200;
const WAIT_POLL_MS = 50;
const WAIT_LOG_LINES = 20;

export interface ListJobsOptions {
  all?: boolean;
  now?: number;
}

export interface WaitJobResult {
  record: JobRecord;
  timedOut: boolean;
  logTail: string;
}

export interface ReadLogResult {
  jobId: string;
  logFile: string;
  content: string;
}

function processAlive(pid: number | null | undefined): boolean {
  if (!Number.isInteger(pid) || (pid ?? 0) <= 0) return false;
  try {
    process.kill(pid as number, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

function parseStartedAt(value: string | null | undefined): number {
  if (!value) return 0;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function markStale(paths: BotsPaths, jobId: string, reason: string): JobRecord | null {
  return updateJobRecord(paths.jobsDir, jobId, current => {
    if (current.status !== "running") return current;
    return {
      ...current,
      status: "failed",
      finishedAt: new Date().toISOString(),
      error: `reconciled stale running job: ${reason}`,
      notified: current.notified ?? false,
      notifyError: current.notifyError ?? null,
    };
  });
}

function reconcileHcTerminal(paths: BotsPaths, record: JobRecord): JobRecord {
  const address = record.hcTerminal as string;
  if (!address || address.includes("/")) {
    return markStale(paths, record.jobId, `hc terminal ${address} is not local`) ?? record;
  }
  const result = hcExec(["get", address, "--json"], 5000);
  if (result.error) return record;
  if (result.status !== 0) {
    return markStale(paths, record.jobId, `hc terminal ${address} not found`) ?? record;
  }
  let parsed: Record<string, unknown>;
  try {
    const raw = JSON.parse(result.stdout) as unknown;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("invalid object");
    parsed = raw as Record<string, unknown>;
  } catch {
    return markStale(paths, record.jobId, `hc terminal ${address} returned invalid data`) ?? record;
  }
  const state = typeof parsed.state === "string" ? parsed.state : "unknown";
  if (state === "live") {
    const labels = parsed.labels && typeof parsed.labels === "object"
      ? (parsed.labels as Record<string, unknown>) : {};
    if (typeof labels.job === "string" && labels.job !== record.jobId) {
      return markStale(paths, record.jobId, `hc terminal ${address} belongs to job ${labels.job}`) ?? record;
    }
    return record;
  }
  return markStale(paths, record.jobId, `hc terminal ${address} is ${state}`) ?? record;
}

export function reconcileJob(paths: BotsPaths, record: JobRecord): JobRecord {
  if (record.status !== "running") return record;
  if (record.hcTerminal) return reconcileHcTerminal(paths, record);
  if (record.supervisorPid !== undefined && record.supervisorPid !== null) {
    if (processAlive(record.supervisorPid)) return record;
    return markStale(paths, record.jobId, `supervisor process ${record.supervisorPid} exited without completion`) ?? record;
  }
  if (record.pid !== null && record.pid !== undefined) {
    if (processAlive(record.pid)) return record;
    return markStale(paths, record.jobId, `process ${record.pid} exited without completion`) ?? record;
  }
  if (Date.now() - parseStartedAt(record.startedAt) < RECONCILE_GRACE_MS) return record;
  return markStale(paths, record.jobId, "no live process recorded") ?? record;
}

export function listJobs(paths: BotsPaths, options: ListJobsOptions = {}): JobRecord[] {
  const now = options.now ?? Date.now();
  const records = listJobRecords(paths.jobsDir)
    .map(record => (record.status === "running" ? reconcileJob(paths, record) : record))
    .filter(record => (options.all ? true : isRecentJob(record, now)));
  return records.sort((a, b) => {
    const diff = parseStartedAt(b.startedAt) - parseStartedAt(a.startedAt);
    return diff !== 0 ? diff : b.jobId.localeCompare(a.jobId);
  });
}

export function readJobLog(paths: BotsPaths, jobId: string, tail?: number): ReadLogResult {
  if (!isValidJobId(jobId)) throw new Error(`Invalid job id: ${jobId}`);
  const record = readJobRecord(paths.jobsDir, jobId);
  const logFile = jobLogPath(paths.jobsDir, jobId);
  if (!record && !existsSync(logFile)) throw new Error(`Job not found: ${jobId}`);
  if (!existsSync(logFile)) throw new Error(`Log file not found for job ${jobId}`);
  const raw = readFileSync(logFile, "utf8");
  const content = tail === undefined ? raw : tailLogText(raw, tail);
  return { jobId, logFile, content };
}

function readTailSafe(paths: BotsPaths, jobId: string, lines: number): string {
  const logFile = jobLogPath(paths.jobsDir, jobId);
  if (!existsSync(logFile)) return "";
  try {
    return tailLogText(readFileSync(logFile, "utf8"), lines);
  } catch {
    return "";
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolvePromise => setTimeout(resolvePromise, ms));
}

export async function waitForJob(paths: BotsPaths, jobId: string, timeoutSec: number): Promise<WaitJobResult> {
  if (!isValidJobId(jobId)) throw new Error(`Invalid job id: ${jobId}`);
  const initial = readJobRecord(paths.jobsDir, jobId);
  if (!initial) throw new Error(`Job not found: ${jobId}`);
  const start = Date.now();
  const timeoutMs = timeoutSec > 0 ? timeoutSec * 1000 : Number.POSITIVE_INFINITY;
  let lastReconcile = 0;
  while (true) {
    let record = readJobRecord(paths.jobsDir, jobId);
    if (!record) throw new Error(`Job not found: ${jobId}`);
    if (record.status === "running" && Date.now() - lastReconcile >= RECONCILE_INTERVAL_MS) {
      record = reconcileJob(paths, record);
      lastReconcile = Date.now();
    }
    if (record.status !== "running") {
      return { record, timedOut: false, logTail: readTailSafe(paths, jobId, WAIT_LOG_LINES) };
    }
    const elapsed = Date.now() - start;
    if (elapsed >= timeoutMs) {
      return { record, timedOut: true, logTail: readTailSafe(paths, jobId, WAIT_LOG_LINES) };
    }
    const remaining = timeoutMs === Number.POSITIVE_INFINITY ? WAIT_POLL_MS : Math.max(1, Math.min(WAIT_POLL_MS, timeoutMs - elapsed));
    await sleep(remaining);
  }
}

const SIGNAL_NUMBERS: Record<string, number> = {
  SIGHUP: 1, SIGINT: 2, SIGQUIT: 3, SIGILL: 4, SIGTRAP: 5, SIGABRT: 6, SIGBUS: 7,
  SIGFPE: 8, SIGKILL: 9, SIGUSR1: 10, SIGSEGV: 11, SIGUSR2: 12, SIGPIPE: 13,
  SIGALRM: 14, SIGTERM: 15,
};

export function formatExitLabel(record: JobRecord): string {
  if (record.exitCode !== null && record.exitCode !== undefined) return String(record.exitCode);
  if (record.signal) return record.signal;
  if (record.status === "running") return "-";
  return "failed";
}

export function exitCodeFor(record: JobRecord): number {
  if (record.exitCode !== null && record.exitCode !== undefined) return record.exitCode;
  if (record.signal) {
    const number = SIGNAL_NUMBERS[record.signal];
    return number ? 128 + number : 1;
  }
  return record.status === "exited" ? 0 : 1;
}
