#!/usr/bin/env node
// Managed job wrapper: runs one command without a shell, streams stdout/stderr to
// the job log, atomically maintains job metadata, and sends one line to a live local owner.
import {
  chmodSync, closeSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, writeSync,
} from "node:fs";
import { randomBytes } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { join } from "node:path";

const JOB_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const LOCK_STALE_MS = 10000;
const LOCK_TIMEOUT_MS = 6000;

function parseArgs(raw) {
  const opts = { path: "", managed: "direct" };
  let index = 0;
  for (; index < raw.length; index++) {
    const arg = raw[index];
    if (arg === "--") { index++; break; }
    if (arg === "--job") opts.job = raw[++index];
    else if (arg === "--home") opts.home = raw[++index];
    else if (arg === "--path") opts.path = raw[++index] ?? "";
    else if (arg === "--managed") opts.managed = raw[++index] ?? "direct";
  }
  opts.argv = raw.slice(index);
  return opts;
}

const opts = parseArgs(process.argv.slice(2));
if (!opts.job || !JOB_ID_PATTERN.test(opts.job) || opts.job.includes("..")) {
  process.stderr.write("exec-job: invalid or missing --job\n");
  process.exit(2);
}
if (!opts.home) {
  process.stderr.write("exec-job: missing --home\n");
  process.exit(2);
}
if (!opts.argv.length) {
  process.stderr.write("exec-job: missing command after --\n");
  process.exit(2);
}

const jobsDir = join(opts.home, ".herdr-bots", "runtime", "jobs");
const metaFile = join(jobsDir, `${opts.job}.json`);
const logFile = join(jobsDir, `${opts.job}.log`);
const lockDir = join(jobsDir, `.${opts.job}.lock`);

function safeChmod(target, mode) {
  try { chmodSync(target, mode); } catch {}
}

function ensureJobsDir() {
  mkdirSync(jobsDir, { recursive: true, mode: 0o700 });
  safeChmod(jobsDir, 0o700);
}

function sleepShort() {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
}

function lockOwnerToken() {
  try {
    return readFileSync(join(lockDir, "owner"), "utf8");
  } catch {
    return null;
  }
}

function lockIsStale() {
  try {
    return Date.now() - statSync(lockDir).mtimeMs > LOCK_STALE_MS;
  } catch {
    return false;
  }
}

function reclaimStaleLock() {
  const reclaimDir = `${lockDir}.reclaim`;
  try {
    mkdirSync(reclaimDir, { mode: 0o700 });
  } catch (error) {
    if (!error || error.code !== "EEXIST") throw error;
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
    if (lockIsStale()) rmSync(lockDir, { recursive: true, force: true });
  } finally {
    try { rmSync(reclaimDir, { recursive: true, force: true }); } catch {}
  }
}

function withLock(fn) {
  ensureJobsDir();
  const token = `${process.pid}:${randomBytes(8).toString("hex")}`;
  const deadline = Date.now() + LOCK_TIMEOUT_MS;
  while (true) {
    try {
      mkdirSync(lockDir, { mode: 0o700 });
      try {
        writeSyncFile(join(lockDir, "owner"), token);
      } catch {
        // Ownership token is best-effort; the lock directory itself still serializes writers.
      }
      break;
    } catch (error) {
      if (!error || error.code !== "EEXIST") throw error;
      if (lockIsStale()) reclaimStaleLock();
      if (Date.now() > deadline) throw new Error(`timed out waiting for job lock (${opts.job})`);
      sleepShort();
    }
  }
  try {
    return fn();
  } finally {
    try {
      if (lockOwnerToken() === token) rmSync(lockDir, { recursive: true, force: true });
    } catch {
      // Best-effort release; never remove a lock another writer now owns.
    }
  }
}

function readMeta() {
  try {
    return JSON.parse(readFileSync(metaFile, "utf8"));
  } catch {
    return null;
  }
}

function writeMeta(record) {
  ensureJobsDir();
  const temp = `${metaFile}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
  writeSyncFile(temp, `${JSON.stringify(record, null, 2)}\n`);
  renameSync(temp, metaFile);
}

function writeSyncFile(file, text) {
  let fd = null;
  try {
    fd = openSync(file, "w", 0o600);
    safeChmod(file, 0o600);
    const data = Buffer.from(text, "utf8");
    let offset = 0;
    while (offset < data.length) offset += writeSync(fd, data, offset, data.length - offset);
  } finally {
    if (fd !== null) closeSync(fd);
  }
}

function updateMeta(mutator) {
  return withLock(() => {
    const current = readMeta();
    if (!current) return null;
    const next = mutator(current);
    writeMeta(next);
    return next;
  });
}

function diagnose(message) {
  try { process.stderr.write(`exec-job: ${message}\n`); } catch {}
}

function noteLogError(error) {
  const message = error instanceof Error ? error.message : String(error);
  if (logError) return;
  logError = message;
  diagnose(`log write failed for ${opts.job}: ${message}`);
  try {
    updateMeta(current => ({ ...current, logError: message }));
  } catch (metaError) {
    diagnose(`failed to record log error for ${opts.job}: ${errorText(metaError)}`);
  }
}

function writeLogAll(fd, chunk) {
  const data = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
  let offset = 0;
  while (offset < data.length) {
    try {
      offset += writeSync(fd, data, offset, data.length - offset);
    } catch (error) {
      noteLogError(error);
      return;
    }
  }
}

ensureJobsDir();
let initial = readMeta();
if (!initial) {
  process.stderr.write(`exec-job: metadata not found for ${opts.job}\n`);
  process.exit(2);
}
let logFd = null;
try {
  logFd = openSync(logFile, "a", 0o600);
  safeChmod(logFile, 0o600);
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  try {
    updateMeta(current => ({
      ...current,
      status: "failed",
      exitCode: null,
      signal: null,
      finishedAt: new Date().toISOString(),
      error: `cannot open log file: ${message}`,
      notified: false,
      notifyError: null,
    }));
  } catch (metaError) {
    diagnose(`failed to record log open error for ${opts.job}: ${errorText(metaError)}`);
  }
  process.exit(1);
}

const baseEnv = { ...process.env, PATH: opts.path || process.env.PATH || "" };
if (opts.managed === "hc" && process.env.HC_TERMINAL_ID && !process.env.HC_TERMINAL_ID.includes("/")) {
  initial = updateMeta(current => current.hcTerminal ? current : { ...current, hcTerminal: process.env.HC_TERMINAL_ID }) ?? initial;
}
if (opts.managed !== "hc") delete baseEnv.HC_TERMINAL_ID;

let child = null;
let finalized = false;
let terminationSignal = null;
let killTimer = null;
let logError = null;
const DEFAULT_HINT_INTERVAL_SEC = 300;
const DEFAULT_HINT_POLL_MS = 1000;
const HINT_SEND_TIMEOUT_MS = 10000;
let hintTimer = null;
let hintChild = null;
let hintInFlight = false;
let lastHintAttemptMs = 0;
function formatDuration(ms) {
  const total = Number.isFinite(ms) && ms > 0 ? Math.floor(ms / 1000) : 0;
  const hours = Math.floor(total / 3600), minutes = Math.floor(total / 60) % 60, seconds = total % 60;
  if (hours > 0) return `${hours}h${minutes > 0 ? `${minutes}m` : ""}`;
  return minutes > 0 ? `${minutes}m${seconds > 0 ? `${seconds}s` : ""}` : `${seconds}s`;
}
function hintTimeMs(value) {
  const parsed = typeof value === "string" && value ? Date.parse(value) : NaN;
  return Number.isFinite(parsed) ? parsed : 0;
}
function hintIntervalOf(record) {
  const value = record.hintIntervalSec;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return DEFAULT_HINT_INTERVAL_SEC;
  return Math.floor(value);
}
function hintPollMs() {
  const raw = Number(process.env.BOTS_EXEC_HINT_POLL_MS);
  return Number.isInteger(raw) && raw >= 10 ? raw : DEFAULT_HINT_POLL_MS;
}
function hintLineFor(record, intervalSec, nowMs) {
  const startedAtMs = hintTimeMs(record.startedAt);
  let quietSinceMs = startedAtMs;
  try {
    const stat = statSync(logFile);
    if (Number.isFinite(stat.mtimeMs)) quietSinceMs = Math.max(startedAtMs, stat.mtimeMs);
  } catch {
    // Fall back to startedAt when the log file cannot be stat'ed.
  }
  const logPath = typeof record.logFile === "string" && record.logFile ? record.logFile : logFile;
  const elapsed = formatDuration(nowMs - startedAtMs), silent = formatDuration(nowMs - quietSinceMs);
  return `[JOB_HINT] id=${record.jobId} name=${record.name} elapsed=${elapsed} silent=${silent} interval=${intervalSec}s log=${logPath} | adjust: bots exec hint ${record.jobId} --interval <sec|0> | log: bots exec log ${record.jobId} --tail 30 | stop: bots exec stop ${record.jobId}`;
}
function persistHintSent() {
  const stamp = new Date().toISOString();
  try {
    updateMeta(current => {
      if (!current || current.status !== "running") return current;
      return { ...current, lastHintAt: stamp, hintCount: (Number.isInteger(current.hintCount) && current.hintCount >= 0 ? current.hintCount : 0) + 1 };
    });
  } catch (error) {
    diagnose(`failed to persist hint state for ${opts.job}: ${errorText(error)}`);
  }
}
function sendHint(record, intervalSec, nowMs) {
  const owner = typeof record.owner === "string" ? record.owner.trim() : "";
  if (!owner) return;
  lastHintAttemptMs = nowMs;
  if (owner.includes("/")) return diagnose(`skipping hint for ${opts.job}: owner ${owner} is not local`);
  hintInFlight = true;
  const line = hintLineFor(record, intervalSec, nowMs);
  const sender = spawn("hc", ["send", "--json", "--if", "idle", owner, "--", line], {
    env: baseEnv, stdio: "ignore", detached: true, windowsHide: true,
  });
  hintChild = sender;
  let settled = false, guard = null;
  const settle = (ok, reason) => {
    if (settled) return;
    settled = true;
    if (guard) clearTimeout(guard);
    if (hintChild === sender) hintChild = null;
    hintInFlight = false;
    if (finalized) return;
    if (ok) persistHintSent();
    else diagnose(`hint delivery failed for ${opts.job} owner ${owner}: ${reason}`);
  };
  guard = setTimeout(() => {
    try { sender.kill("SIGKILL"); } catch {}
    settle(false, "timed out");
  }, HINT_SEND_TIMEOUT_MS);
  guard.unref?.();
  sender.on("error", error => settle(false, error instanceof Error ? error.message : String(error)));
  sender.on("exit", (code, signal) => settle(code === 0, signal ? `signal ${signal}` : `exit status ${code}`));
  sender.unref();
}
function pollHint() {
  if (finalized || hintInFlight || !child || child.exitCode !== null || child.signalCode !== null) return;
  const record = readMeta();
  if (!record || typeof record !== "object" || record.status !== "running") return;
  const intervalSec = hintIntervalOf(record);
  if (intervalSec <= 0) return;
  const nowMs = Date.now();
  const anchorMs = Math.max(hintTimeMs(record.startedAt), hintTimeMs(record.lastHintAt), hintTimeMs(record.hintUpdatedAt), lastHintAttemptMs);
  if (nowMs - anchorMs < intervalSec * 1000) return;
  sendHint(record, intervalSec, nowMs);
}
function startHintTimer() { if (hintTimer || finalized) return; hintTimer = setInterval(pollHint, hintPollMs()); hintTimer.unref?.(); }
startHintTimer();

function exitLabelFor(record) {
  if (record.exitCode !== null && record.exitCode !== undefined) return String(record.exitCode);
  if (record.signal) return record.signal;
  return "failed";
}

function errorText(error, result) {
  if (error) return error instanceof Error ? error.message : String(error);
  if (result) {
    const output = `${result.stdout ?? ""}${result.stderr ?? ""}`.trim();
    if (output) return output;
    return `exit status ${result.status}`;
  }
  return "unknown error";
}

function deliverNotification(record) {
  const owner = typeof record.owner === "string" ? record.owner.trim() : "";
  if (!owner) return { notified: false, notifyError: null };
  if (owner.includes("/")) return { notified: false, notifyError: `owner ${owner} is not local` };
  const check = spawnSync("hc", ["get", owner, "--json"], { encoding: "utf8", env: baseEnv, timeout: 8000 });
  if (check.error || check.status !== 0) {
    return { notified: false, notifyError: `owner ${owner} is not reachable: ${errorText(check.error, check)}` };
  }
  let detail = null;
  try { detail = JSON.parse(check.stdout); } catch {}
  const state = detail && typeof detail.state === "string" ? detail.state : "unknown";
  if (state !== "live") return { notified: false, notifyError: `owner ${owner} is not live (state=${state})` };
  const line = `[JOB] id=${record.jobId} name=${record.name} exit=${exitLabelFor(record)} log=${record.logFile}`;
  const sent = spawnSync("hc", ["send", "--json", owner, "--", line], { encoding: "utf8", env: baseEnv, timeout: 15000 });
  if (sent.error || sent.status !== 0) {
    return { notified: false, notifyError: `hc send failed for owner ${owner}: ${errorText(sent.error, sent)}` };
  }
  return { notified: true, notifyError: null };
}

function finalize(outcome) {
  if (finalized) return;
  finalized = true;
  if (killTimer) clearTimeout(killTimer);
  if (hintTimer) {
    clearInterval(hintTimer);
    hintTimer = null;
  }
  if (hintChild) {
    try { hintChild.kill("SIGTERM"); } catch {}
    hintChild = null;
  }
  hintInFlight = false;
  if (logFd !== null) {
    try { closeSync(logFd); } catch {}
    logFd = null;
  }
  const finishedAt = new Date().toISOString();
  const current = readMeta() ?? initial;
  const activeLogError = logError ?? (typeof current.logError === "string" ? current.logError : null);
  const pending = {
    ...current,
    status: outcome.status,
    exitCode: outcome.exitCode ?? null,
    signal: outcome.signal ?? null,
    finishedAt,
    ...(outcome.error ? { error: outcome.error } : {}),
    ...(activeLogError ? { logError: activeLogError } : {}),
    notified: false,
    notifyError: null,
  };
  if (!outcome.error && pending.error) delete pending.error;
  // 先原子持久化终态，再同步通知，避免 --wait/ls 卡在 running 或进程被杀时丢终态。
  const persistTerminal = latest => ({
    ...latest,
    status: pending.status,
    exitCode: pending.exitCode,
    signal: pending.signal,
    finishedAt: pending.finishedAt,
    ...(pending.error ? { error: pending.error } : { error: undefined }),
    ...(activeLogError ? { logError: activeLogError } : {}),
    notified: false,
    notifyError: null,
  });
  try {
    updateMeta(persistTerminal);
  } catch (error) {
    diagnose(`failed to persist terminal metadata for ${opts.job}: ${errorText(error)}`);
  }
  const notification = deliverNotification(pending);
  try {
    updateMeta(latest => ({
      ...persistTerminal(latest),
      notified: notification.notified,
      notifyError: notification.notifyError,
    }));
  } catch (error) {
    diagnose(`failed to persist notification state for ${opts.job}: ${errorText(error)}`);
  }
  if (outcome.status === "exited" && typeof outcome.exitCode === "number") process.exitCode = outcome.exitCode;
  else process.exitCode = 1;
}

function forwardSignal(signal) {
  if (finalized) return;
  terminationSignal = terminationSignal || signal;
  if (!child) return;
  try { child.kill("SIGTERM"); } catch {}
  if (!killTimer) {
    killTimer = setTimeout(() => {
      try { child?.kill("SIGKILL"); } catch {}
    }, 5000);
    killTimer.unref?.();
  }
}

process.on("SIGTERM", () => forwardSignal("SIGTERM"));
process.on("SIGINT", () => forwardSignal("SIGINT"));
process.on("SIGHUP", () => forwardSignal("SIGHUP"));

try {
  child = spawn(opts.argv[0], opts.argv.slice(1), {
    cwd: typeof initial.cwd === "string" && initial.cwd ? initial.cwd : process.cwd(),
    env: baseEnv,
    stdio: ["ignore", "pipe", "pipe"],
    shell: false,
    windowsHide: true,
  });
} catch (error) {
  finalize({ status: "failed", exitCode: null, signal: null, error: error instanceof Error ? error.message : String(error) });
  process.exitCode = 1;
}

if (!finalized && child) {
  child.on("error", error => {
    finalize({
      status: "failed",
      exitCode: null,
      signal: null,
      error: `spawn failed: ${error instanceof Error ? error.message : String(error)}`,
    });
  });
  if (child.stdout) child.stdout.on("data", chunk => { if (logFd !== null) writeLogAll(logFd, chunk); });
  if (child.stderr) child.stderr.on("data", chunk => { if (logFd !== null) writeLogAll(logFd, chunk); });
  child.on("close", (code, signal) => {
    if (terminationSignal) {
      finalize({ status: "stopped", exitCode: typeof code === "number" ? code : null, signal: signal || terminationSignal });
    } else if (typeof code === "number") {
      finalize({ status: "exited", exitCode: code, signal: null });
    } else {
      finalize({ status: "failed", exitCode: null, signal: signal || null });
    }
  });
  try {
    updateMeta(latest => ({
      ...latest,
      status: "running",
      pid: typeof child.pid === "number" ? child.pid : null,
      supervisorPid: process.pid,
    }));
  } catch (error) {
    diagnose(`failed to persist running metadata for ${opts.job}: ${errorText(error)}`);
  }
}
