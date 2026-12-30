import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, rmdirSync, statSync, writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { isRecordValue } from "./client-parse.js";
import { runTerminalSend, type TerminalOutcome, type TerminalPolicy } from "./terminal-send.js";

export {
  inspectTerminal, runTerminalSend, type SendOptions, type TerminalInspection, type TerminalOutcome, type TerminalPolicy,
} from "./terminal-send.js";

export type TerminalReceipt = TerminalOutcome & { id: string; confirmation?: unknown };
export type TerminalDelivery = TerminalReceipt | { id: string; status: "queued"; target: string };

interface DeliveryRequest {
  target: string;
  sender?: string;
  pinned?: boolean;
  message: string;
  context?: unknown;
}

interface Submission extends DeliveryRequest {
  home: string;
  entry: string;
  id?: string;
  waitMs?: number;
  timeoutMs?: number;
  env?: NodeJS.ProcessEnv;
}

interface Journal {
  target: string;
  sender?: string;
  deadline: number;
  pid?: number;
  sending: boolean;
  finished?: boolean;
}

const DEFAULT_TIMEOUT = 10 * 60_000;
const RETENTION = 24 * 60 * 60_000;
const RECEIPT_GRACE = 2000;
const FOREGROUND_WAIT_MS = 400;
const RECEIPT_POLL_MS = 10;
const ID = /^[a-zA-Z0-9_-]{1,100}$/;

function deliveryRoot(home: string): string {
  return resolve(home, ".herdr-bots", "runtime", "deliveries");
}

function directory(home: string, id: string): string {
  if (!ID.test(id)) throw new Error("Invalid terminal delivery id");
  return join(deliveryRoot(home), id);
}

function write(dir: string, file: string, data: unknown): void {
  const temp = join(dir, `${file}.${randomUUID()}.tmp`);
  try {
    writeFileSync(temp, JSON.stringify(data), { mode: 0o600, flag: "wx" });
    renameSync(temp, join(dir, file));
  } finally {
    rmSync(temp, { force: true });
  }
}

function read<T>(dir: string, file: string): T | null {
  try { return JSON.parse(readFileSync(join(dir, file), "utf8")); } catch { return null; }
}

function alive(pid: number) {
  try { process.kill(pid, 0); return true; }
  catch (error) { return !isRecordValue(error) || error.code !== "ESRCH"; }
}

// A separate journal survives a missing receipt. After the send boundary, silence is ambiguous.
export function readTerminalDelivery(home: string, id: string): TerminalDelivery {
  const dir = directory(home, id);
  const state = read<Journal>(dir, "state.json");
  const receipt = read<TerminalReceipt>(dir, "receipt.json");
  if (receipt?.id === id) return receipt;
  if (state && !state.finished && Date.now() < state.deadline + RECEIPT_GRACE && (!state.pid || alive(state.pid))) {
    return { id, status: "queued", target: state.target };
  }
  // The holder can exit between reading the journal and checking its pid.
  const last = read<Journal>(dir, "state.json");
  const final = read<TerminalReceipt>(dir, "receipt.json");
  if (final?.id === id) return final;
  const status = last?.sending === false ? "retryable" : "unknown";
  return { id, status, target: state?.target ?? "", error: `Delivery ${id} lost its receipt (${status})` };
}

export function waitForTerminalDelivery(home: string, id: string, waitMs = FOREGROUND_WAIT_MS): TerminalDelivery {
  const until = Date.now() + waitMs;
  const signal = new Int32Array(new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT));
  for (;;) {
    const result = readTerminalDelivery(home, id);
    const remaining = until - Date.now();
    if (result.status !== "queued" || remaining <= 0) return result;
    Atomics.wait(signal, 0, 0, Math.min(RECEIPT_POLL_MS, remaining));
  }
}

export async function waitForTerminalDeliveryAsync(
  home: string, id: string, waitMs = FOREGROUND_WAIT_MS,
): Promise<TerminalDelivery> {
  const until = Date.now() + waitMs;
  for (;;) {
    const result = readTerminalDelivery(home, id);
    const remaining = until - Date.now();
    if (result.status !== "queued" || remaining <= 0) return result;
    await delay(Math.min(RECEIPT_POLL_MS, remaining));
  }
}

// Only the journal is needed for liveness. Keep message bodies and caller context private.
export function pendingTerminalDeliveries(homes: readonly string[]) {
  const senders = new Set<string>();
  const targets = new Set<string>();
  for (const home of homes) {
    let entries;
    try { entries = readdirSync(deliveryRoot(home), { withFileTypes: true }); } catch { continue; }
    for (const entry of entries) {
      if (!entry.isDirectory() || !ID.test(entry.name)) continue;
      const dir = directory(home, entry.name);
      if (existsSync(join(dir, "receipt.json"))) continue;
      const delivery = readTerminalDelivery(home, entry.name);
      if (delivery.status !== "queued") continue;
      targets.add(delivery.target);
      const sender = read<Journal>(dir, "state.json")?.sender;
      if (sender) senders.add(sender);
    }
  }
  return { senders, targets };
}

export function cleanupTerminalDeliveries(home: string, now = Date.now()): void {
  const root = deliveryRoot(home);
  let entries;
  try { entries = readdirSync(root, { withFileTypes: true }); } catch { return; }
  for (const entry of entries) {
    if (!entry.isDirectory() || !ID.test(entry.name)) continue;
    const dir = join(root, entry.name);
    try {
      if (statSync(dir).mtimeMs > now - RETENTION) continue;
      const state = read<Journal>(dir, "state.json");
      if (state && !state.finished && (state.deadline > now || (state.pid && alive(state.pid)))) continue;
      for (const file of ["request.json", "claimed.json", "state.json", "receipt.json"]) {
        rmSync(join(dir, file), { force: true });
      }
      rmdirSync(dir);
    } catch { /* concurrent cleanup or an unrelated file */ }
  }
}

function publishRequest(dir: string, request: DeliveryRequest, deadline: number): boolean {
  // A competing publisher sees both the journal and the request, or neither.
  const temp = dir + "." + randomUUID();
  mkdirSync(temp, { recursive: true, mode: 0o700 });
  try {
    write(temp, "state.json", { target: request.target, sender: request.sender, deadline, sending: false });
    write(temp, "request.json", request);
    renameSync(temp, dir);
    return true;
  } catch (error) {
    rmSync(temp, { recursive: true, force: true });
    if (existsSync(dir)) return false;
    throw error;
  }
}

export function submitTerminalDelivery(options: Submission): TerminalDelivery {
  const { home, entry, id = randomUUID(), env, waitMs, target, message, context } = options;
  const dir = directory(home, id);
  const timeout = options.timeoutMs ?? DEFAULT_TIMEOUT;
  const deadline = Date.now() + (Number.isFinite(timeout) ? Math.max(0, timeout) : DEFAULT_TIMEOUT);
  const request = { target, sender: options.sender, pinned: options.pinned, message, context };
  const receipt = () => waitMs === 0 ? readTerminalDelivery(home, id) : waitForTerminalDelivery(home, id, waitMs);
  if (!publishRequest(dir, request, deadline)) return receipt();
  const child = spawn(process.execPath, [entry, "--internal-terminal-deliver", resolve(home), id], {
    detached: true, stdio: "ignore", env: env ?? process.env,
  });
  child.once("error", () => { /* spawn failure has no pid */ });
  child.unref();
  if (!child.pid) {
    write(dir, "state.json", { target, deadline, sending: false, finished: true });
    rmSync(join(dir, "request.json"), { force: true });
  }
  return receipt();
}

export interface HolderOptions {
  home: string;
  id: string;
  confirm?: (result: TerminalReceipt, context: unknown) => unknown;
  canSend?: (target: string, context: unknown) => boolean;
}

export async function runTerminalDeliveryHolder(options: HolderOptions & TerminalPolicy): Promise<void> {
  const { home, id, confirm, canSend, infrastructureKind } = options;
  const dir = directory(home, id);
  // Only the process that consumes the original request can ever enter hc send.
  try { renameSync(join(dir, "request.json"), join(dir, "claimed.json")); }
  catch (error) {
    if (isRecordValue(error) && error.code === "ENOENT") return;
    throw error;
  }
  const request = read<DeliveryRequest>(dir, "claimed.json");
  const state = read<Journal>(dir, "state.json");
  if (!request || !state) throw new Error("Incomplete terminal delivery");
  state.pid = process.pid;
  write(dir, "state.json", state);
  try {
    const outcome = await runTerminalSend({ ...request, deadline: state.deadline }, {
      infrastructureKind,
      canSend: target => canSend?.(target, request.context) ?? true,
      onSending(target, sending) {
        state.target = target;
        state.sending = sending;
        write(dir, "state.json", state);
      },
    });
    const result: TerminalReceipt = { id, ...outcome };
    try { result.confirmation = await confirm?.(result, request.context); }
    finally { write(dir, "receipt.json", result); }
  } finally {
    write(dir, "state.json", { ...state, finished: true });
    rmSync(join(dir, "claimed.json"), { force: true });
    cleanupTerminalDeliveries(home);
  }
}
