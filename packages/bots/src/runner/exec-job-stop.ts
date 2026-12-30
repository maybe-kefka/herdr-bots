import { existsSync, readFileSync } from "node:fs";
import type { BotsPaths } from "../types.js";
import { hcExec, hcGetDetail } from "./collab-terminal.js";
import { reconcileJob } from "./exec-job-ops.js";
import {
  isValidJobId,
  readJobRecord,
  updateJobRecord,
  withJobLock,
  type JobRecord,
} from "./exec-job-store.js";

export interface StopJobResult {
  jobId: string;
  stopped: boolean;
  previousStatus: string;
  status: string;
  exitCode: number | null;
  signal: string | null;
}

const STOP_WAIT_MS = 9000;
const STOP_POLL_MS = 50;
const HC_TERMINAL_REMOVE_WAIT_MS = 3000;

type DirectProbe =
  | { kind: "direct"; record: JobRecord; targetPid: number }
  | { kind: "stale"; record: JobRecord; reason: string }
  | { kind: "mismatch"; record: JobRecord; pid: number }
  | { kind: "not-ready"; record: JobRecord };

type StopProbe =
  | { kind: "hc"; record: JobRecord; address: string }
  | { kind: "missing-terminal"; record: JobRecord; address: string }
  | { kind: "terminal-not-live"; record: JobRecord; address: string; state: string }
  | DirectProbe;

function sleep(ms: number): Promise<void> {
  return new Promise(resolvePromise => setTimeout(resolvePromise, ms));
}

function cleanTerminalId(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed || null;
}

function isRemote(value: string): boolean {
  return value.includes("/");
}

function positivePid(value: number | null | undefined): number | null {
  return Number.isInteger(value) && (value as number) > 0 ? (value as number) : null;
}

function processAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

function procCmdline(pid: number): string[] | null {
  if (!existsSync("/proc")) return null;
  try {
    const raw = readFileSync(`/proc/${pid}/cmdline`, "utf8");
    if (!raw) return null;
    return raw.split("\0").filter(Boolean);
  } catch {
    return null;
  }
}

function wrapperIdentity(pid: number, jobId: string): boolean | null {
  if (!processAlive(pid)) return false;
  if (!existsSync("/proc")) return null;
  const args = procCmdline(pid);
  if (!args) return false;
  const hasWrapper = args.some(arg => /(^|[\\/])exec-job\.mjs$/.test(arg));
  return hasWrapper && args.includes(jobId);
}

function childIdentity(pid: number, record: JobRecord): boolean | null {
  if (!processAlive(pid)) return false;
  if (!existsSync("/proc")) return null;
  const args = procCmdline(pid);
  if (!args) return false;
  if (!Array.isArray(record.argv) || record.argv.length !== args.length) return false;
  return record.argv.every((part, index) => part === args[index]);
}

function validateOwnership(record: JobRecord, caller: string | null): string {
  if (!caller) {
    throw new Error(`HC_TERMINAL_ID is required to stop job ${record.jobId}; only the owning terminal may stop a job.`);
  }
  if (isRemote(caller)) {
    throw new Error(`Refusing to stop job ${record.jobId}: caller terminal ${caller} is remote.`);
  }
  const owner = cleanTerminalId(record.owner);
  if (!owner) {
    throw new Error(`Refusing to stop job ${record.jobId}: no recorded owner.`);
  }
  if (isRemote(owner)) {
    throw new Error(`Refusing to stop job ${record.jobId}: owner ${owner} is remote.`);
  }
  if (owner !== caller) {
    throw new Error(`Refusing to stop job ${record.jobId}: job belongs to ${owner}, not ${caller}.`);
  }
  return owner;
}

function probeDirect(record: JobRecord): DirectProbe {
  const supervisor = positivePid(record.supervisorPid);
  if (supervisor !== null) {
    if (!processAlive(supervisor)) {
      return { kind: "stale", record, reason: `supervisor process ${supervisor} exited` };
    }
    if (wrapperIdentity(supervisor, record.jobId) === false) {
      return { kind: "mismatch", record, pid: supervisor };
    }
    return { kind: "direct", record, targetPid: supervisor };
  }
  const child = positivePid(record.pid);
  if (child !== null) {
    if (!processAlive(child)) {
      return { kind: "stale", record, reason: `process ${child} exited` };
    }
    if (childIdentity(child, record) === false) {
      return { kind: "mismatch", record, pid: child };
    }
    return { kind: "direct", record, targetPid: child };
  }
  return { kind: "not-ready", record };
}

function probeHc(record: JobRecord, address: string, jobId: string, owner: string): StopProbe {
  if (isRemote(address)) {
    throw new Error(`Refusing to stop job ${jobId}: hc terminal ${address} is remote.`);
  }
  const detail = hcGetDetail(address, 6000);
  if (!detail) return { kind: "missing-terminal", record, address };
  if (detail.state !== "live") return { kind: "terminal-not-live", record, address, state: detail.state };
  if (detail.labels.kind !== "job" || detail.labels.job !== jobId) {
    throw new Error(
      `Refusing to stop terminal ${address}: identity does not match job ${jobId} `
      + `(kind=${detail.labels.kind ?? "none"}, job=${detail.labels.job ?? "none"}).`,
    );
  }
  if (detail.labels.owner && detail.labels.owner !== owner) {
    throw new Error(`Refusing to stop terminal ${address}: label owner=${detail.labels.owner} does not match job owner ${owner}.`);
  }
  return { kind: "hc", record, address };
}

function markStale(paths: BotsPaths, jobId: string, reason: string): JobRecord | null {
  return updateJobRecord(paths.jobsDir, jobId, current => {
    if (current.status !== "running") return current;
    return {
      ...current,
      status: "failed",
      finishedAt: new Date().toISOString(),
      error: `reconciled stale running job: ${reason}`,
    };
  });
}

function signalPid(pid: number, signal: NodeJS.Signals): boolean {
  try {
    process.kill(pid, signal);
    return true;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ESRCH") return false;
    if (code === "EPERM") throw new Error(`Cannot signal process ${pid}: permission denied.`);
    throw error;
  }
}

async function waitTerminalGone(address: string): Promise<void> {
  const deadline = Date.now() + HC_TERMINAL_REMOVE_WAIT_MS;
  while (Date.now() < deadline) {
    const res = hcExec(["get", address, "--json"], 2000);
    if (res.error || res.status !== 0) return;
    await sleep(STOP_POLL_MS);
  }
}

function escalationVerifiers(probe: StopProbe): Map<number, () => boolean | null> {
  const verifiers = new Map<number, () => boolean | null>();
  const supervisor = positivePid(probe.record.supervisorPid);
  if (supervisor !== null) {
    verifiers.set(supervisor, () => wrapperIdentity(supervisor, probe.record.jobId));
  }
  const child = positivePid(probe.record.pid);
  if (child !== null && child !== supervisor) {
    verifiers.set(child, () => childIdentity(child, probe.record));
  }
  if (probe.kind === "direct" && !verifiers.has(probe.targetPid)) {
    const target = probe.targetPid;
    verifiers.set(target, () => {
      const wrapper = wrapperIdentity(target, probe.record.jobId);
      return wrapper === true ? true : childIdentity(target, probe.record);
    });
  }
  return verifiers;
}

function escalate(paths: BotsPaths, jobId: string, probe: StopProbe): JobRecord | null {
  // 升级前重新核对身份，避免 PID 复用误杀无关进程；无法核对时仅依赖 hc kill。
  for (const [pid, verify] of escalationVerifiers(probe)) {
    if (!processAlive(pid)) continue;
    let identity: boolean | null;
    try {
      identity = verify();
    } catch {
      identity = false;
    }
    if (identity === false) continue;
    if (identity === null && probe.kind === "hc") continue;
    try {
      signalPid(pid, "SIGKILL");
    } catch {
      // Best-effort escalation; the atomic state update below still records the stop.
    }
  }
  if (probe.kind === "hc") hcExec(["kill", probe.address], 8000);
  return updateJobRecord(paths.jobsDir, jobId, existing => {
    if (existing.status !== "running") return existing;
    return {
      ...existing,
      status: "stopped",
      exitCode: null,
      signal: "SIGKILL",
      finishedAt: new Date().toISOString(),
      error: "stop escalated to SIGKILL",
    };
  });
}

export async function executeStopJob(
  paths: BotsPaths,
  jobId: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<StopJobResult> {
  if (!isValidJobId(jobId)) throw new Error(`Invalid job id: ${jobId}`);
  const caller = cleanTerminalId(env.HC_TERMINAL_ID);
  const initial = readJobRecord(paths.jobsDir, jobId);
  if (!initial) throw new Error(`Job not found: ${jobId}`);
  validateOwnership(initial, caller);
  if (initial.status !== "running") {
    throw new Error(`Job ${jobId} is already ${initial.status}; nothing to stop.`);
  }
  const owner = initial.owner as string;

  const snapshot = (): JobRecord => withJobLock(paths.jobsDir, jobId, () => {
    const current = readJobRecord(paths.jobsDir, jobId);
    if (!current) throw new Error(`Job not found: ${jobId}`);
    validateOwnership(current, caller);
    if (current.status !== "running") {
      throw new Error(`Job ${jobId} is already ${current.status}; nothing to stop.`);
    }
    return current;
  });
  const probeKey = (record: JobRecord): string =>
    [record.hcTerminal ?? "", record.pid ?? "", record.supervisorPid ?? ""].join("|");
  let probe: StopProbe | null = null;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    // 不在持锁期间运行 hc 子进程；先读取快照，解锁后探测，再短暂加锁确认目标未变化。
    const current = snapshot();
    const address = cleanTerminalId(current.hcTerminal);
    const nextProbe = address ? probeHc(current, address, jobId, owner) : probeDirect(current);
    const confirmed = snapshot();
    if (probeKey(confirmed) === probeKey(current)) {
      probe = nextProbe;
      break;
    }
  }
  if (!probe) {
    throw new Error(`Job ${jobId} metadata changed while stopping; try again.`);
  }

  if (probe.kind === "missing-terminal" || probe.kind === "terminal-not-live") {
    const reconciled = reconcileJob(paths, probe.record);
    const detail = probe.kind === "missing-terminal"
      ? `terminal ${probe.address} not found`
      : `terminal ${probe.address} is ${probe.state}`;
    throw new Error(`Job ${jobId} is no longer running (${detail}; status=${reconciled?.status ?? "unknown"}).`);
  }
  if (probe.kind === "stale") {
    const updated = markStale(paths, jobId, probe.reason);
    throw new Error(`Job ${jobId} is no longer running (${probe.reason}; status=${updated?.status ?? "unknown"}).`);
  }
  if (probe.kind === "mismatch") {
    throw new Error(`Refusing to stop job ${jobId}: process ${probe.pid} does not belong to this job.`);
  }
  if (probe.kind === "not-ready") {
    const reconciled = reconcileJob(paths, probe.record);
    if (reconciled.status !== "running") {
      throw new Error(`Job ${jobId} is no longer running (status=${reconciled.status}).`);
    }
    throw new Error(`Job ${jobId} has no live process recorded yet; try again.`);
  }

  if (probe.kind === "hc") {
    const supervisor = positivePid(probe.record.supervisorPid);
    if (supervisor !== null && wrapperIdentity(supervisor, jobId) !== false) {
      signalPid(supervisor, "SIGTERM");
    } else {
      hcExec(["kill", probe.address], 8000);
    }
  } else {
    signalPid(probe.targetPid, "SIGTERM");
  }

  const deadline = Date.now() + STOP_WAIT_MS;
  let current = readJobRecord(paths.jobsDir, jobId) ?? probe.record;
  while (current.status === "running" && Date.now() < deadline) {
    await sleep(STOP_POLL_MS);
    const latest = readJobRecord(paths.jobsDir, jobId);
    if (!latest) throw new Error(`Job metadata disappeared while stopping ${jobId}.`);
    current = latest;
  }
  if (current.status === "running") {
    const escalated = escalate(paths, jobId, probe);
    current = escalated ?? current;
    if (current.status === "running") {
      throw new Error(`Failed to stop job ${jobId}: still running after SIGKILL.`);
    }
  }
  if (current.status !== "stopped") {
    throw new Error(`Job ${jobId} finished before stop completed (status=${current.status}).`);
  }
  if (probe.kind === "hc") await waitTerminalGone(probe.address);
  return {
    jobId,
    stopped: true,
    previousStatus: "running",
    status: current.status,
    exitCode: current.exitCode,
    signal: current.signal,
  };
}
