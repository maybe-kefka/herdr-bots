import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, rmdirSync, statSync, writeFileSync,
} from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { isRecordValue } from "./client-parse.js";
import { acquireFileLock, isPidAlive } from "./file-lock.js";
import { queueDeadline, runTerminalSend, type DeliveryWindow, type TerminalOutcome, type TerminalPolicy } from "./terminal-send.js";

export { acquireFileLock } from "./file-lock.js";
export {
  inspectTerminal, runTerminalSend, type SendOptions, type TerminalInspection, type TerminalOutcome, type TerminalPolicy,
} from "./terminal-send.js";

export type TerminalReceipt = TerminalOutcome & { id: string; confirmation?: unknown };
export type TerminalDelivery = TerminalReceipt | { id: string; status: "queued"; target: string };

interface DeliveryRequest {
  entry: string;
  target: string;
  sender?: string;
  pinned?: boolean;
  message: string;
  context?: unknown;
}

interface Submission extends DeliveryRequest {
  home: string;
  transportRoot?: string;
  id?: string;
  waitMs?: number;
  /** Apply timeoutMs per send instead of expiring the queue while waiting for readiness. */
  waitForReady?: boolean;
  /** Preserve an unsent position across holder death. The caller owns recovery. */
  durable?: boolean;
  /** Interrupt only this publisher's active, unbatched send. */
  signal?: AbortSignal;
  timeoutMs?: number;
  env?: NodeJS.ProcessEnv;
}

type Journal = DeliveryWindow & {
  target: string;
  sender?: string;
  pid?: number;
  sending: boolean;
  finished?: boolean;
  durable?: boolean;
};

const DEFAULT_TIMEOUT = 10 * 60_000;
// hc send waits internally for a draft to clear. Bound that one attempt independently of queue time.
const DRAFT_SEND_TIMEOUT_MS = 60 * 60_000;
const RETENTION = 24 * 60 * 60_000;
const RECEIPT_GRACE = 2000;
const FOREGROUND_WAIT_MS = 400;
const RECEIPT_POLL_MS = 10;
const QUEUE_LOCK_TIMEOUT_MS = 5000;
const QUEUE_POLL_MS = 50;
const REVALIDATE_MS = 1000;
const ID = /^[a-zA-Z0-9_-]{1,100}$/;

const TRANSPORT_ROOT_ENV = "BOTS_TRANSPORT_ROOT";

// Trusted roots come from the caller or launch environment, never from cwd guesses.
export function validateTransportRoot(value: string): string {
  if (typeof value !== "string" || !value || /[\u0000-\u001f]/.test(value) || !isAbsolute(value)) {
    throw new Error(`Invalid terminal delivery transport root: ${JSON.stringify(value)}`);
  }
  return resolve(value);
}

export function transportRootFromEnv(env: NodeJS.ProcessEnv = process.env): string | undefined {
  const value = env[TRANSPORT_ROOT_ENV];
  return value === undefined || value.trim() === "" ? undefined : validateTransportRoot(value.trim());
}

function deliveryBase(home: string, transportRoot?: string): string {
  return transportRoot === undefined ? resolve(home) : validateTransportRoot(transportRoot);
}

function deliveryRoot(base: string): string {
  return resolve(base, ".herdr-bots", "runtime", "deliveries");
}

function directory(base: string, id: string): string {
  if (!ID.test(id)) throw new Error("Invalid terminal delivery id");
  return join(deliveryRoot(base), id);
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

// Serialize publication and claims. Probes, sends and receipt confirmation run outside the lock.
function targetQueue(base: string, target: string) {
  const root = deliveryRoot(base);
  const name = `.queue-${createHash("sha256").update(target).digest("hex")}.json`;
  const path = join(root, name);
  function ids(): string[] {
    try { return JSON.parse(readFileSync(path, "utf8")); }
    catch (error) {
      if (isRecordValue(error) && error.code === "ENOENT") return [];
      throw error;
    }
  }
  function pending(id: string) {
    const state = read<Journal>(directory(base, id), "state.json");
    if (!state || state.finished) return false;
    if (state.durable && !state.sending) return true;
    return state.pid ? isPidAlive(state.pid) : "deadline" in state && Date.now() < state.deadline;
  }
  function locked<T>(run: () => T): T {
    const signal = new Int32Array(new SharedArrayBuffer(4));
    const until = Date.now() + QUEUE_LOCK_TIMEOUT_MS;
    for (;;) {
      const release = acquireFileLock(`${path}.lock`);
      if (release) {
        try { return run(); } finally { release(); }
      }
      if (Date.now() >= until) throw new Error("Timed out updating terminal delivery queue");
      Atomics.wait(signal, 0, 0, RECEIPT_POLL_MS);
    }
  }
  function update(append?: () => string | undefined) {
    locked(() => {
      const queue = ids().filter(pending);
      const id = append?.();
      if (id && !queue.includes(id)) queue.push(id);
      if (queue.length) write(root, name, queue);
      else rmSync(path, { force: true });
    });
  }
  async function claim(id: string, canSend: HolderOptions["canSend"]) {
    // The publisher records the child PID and its position before releasing the lock.
    let queue = locked(ids);
    const dir = directory(base, id);
    const state = read<Journal>(dir, "state.json");
    if (!state) return false;
    let nextCheck = 0;
    const deadline = queueDeadline(state);
    while (queue.includes(id)) {
      const head = queue.find(pending);
      if (!head) return false;
      let cancelled = false;
      if (head !== id && "sendTimeoutMs" in state && canSend && Date.now() >= nextCheck) {
        nextCheck = Date.now() + REVALIDATE_MS;
        const request = read<DeliveryRequest>(dir, "request.json");
        if (request) cancelled = !canSend(target, request.context);
      }
      if (head === id || cancelled || Date.now() >= deadline) {
        // Cancellation, expiry and batch preparation compete for the same exclusive claim.
        const claimed = locked(() => {
          if (!existsSync(join(dir, "request.json")) || read<Journal>(dir, "state.json")?.pid !== process.pid) return false;
          renameSync(join(dir, "request.json"), join(dir, "claimed.json"));
          return true;
        });
        if (claimed) return { cancelled };
        if (head === id) return false;
      }
      await delay(QUEUE_POLL_MS);
      queue = ids();
    }
    return false;
  }
  function prepare(head: Member, options: HolderOptions): ReturnType<typeof prepareBatch> {
    const batch = prepareBatch(head, ids(), options, base);
    if (!batch) return;
    const claimed = locked(() => {
      if (batch.followers.some(({ dir, state }) =>
        !existsSync(join(dir, "request.json")) || read<Journal>(dir, "state.json")?.pid !== state.pid)) return false;
      for (const { dir } of batch.followers) renameSync(join(dir, "request.json"), join(dir, "claimed.json"));
      return true;
    });
    if (claimed) return batch;
    batch.refused?.();
    return prepare(head, options);
  }
  return { update, claim, prepare };
}

// A separate journal survives a missing receipt. After the send boundary, silence is ambiguous.
export function readTerminalDelivery(home: string, id: string, transportRoot?: string): TerminalDelivery {
  const dir = directory(deliveryBase(home, transportRoot), id);
  const state = read<Journal>(dir, "state.json");
  const receipt = read<TerminalReceipt>(dir, "receipt.json");
  if (receipt?.id === id) return receipt;
  if (state && !state.finished && Date.now() < queueDeadline(state) + RECEIPT_GRACE && (!state.pid || isPidAlive(state.pid))) {
    return { id, status: "queued", target: state.target };
  }
  // The holder can exit between reading the journal and checking its pid.
  const last = read<Journal>(dir, "state.json");
  const final = read<TerminalReceipt>(dir, "receipt.json");
  if (final?.id === id) return final;
  const status = last?.sending === false ? "retryable" : "unknown";
  return { id, status, target: state?.target ?? "", error: `Delivery ${id} lost its receipt (${status})` };
}

export function waitForTerminalDelivery(
  home: string, id: string, waitMs = FOREGROUND_WAIT_MS, transportRoot?: string,
): TerminalDelivery {
  const until = Date.now() + waitMs;
  const signal = new Int32Array(new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT));
  for (;;) {
    const result = readTerminalDelivery(home, id, transportRoot);
    const remaining = until - Date.now();
    if (result.status !== "queued" || remaining <= 0) return result;
    Atomics.wait(signal, 0, 0, Math.min(RECEIPT_POLL_MS, remaining));
  }
}

export async function waitForTerminalDeliveryAsync(
  home: string, id: string, waitMs = FOREGROUND_WAIT_MS, transportRoot?: string,
): Promise<TerminalDelivery> {
  const until = Date.now() + waitMs;
  for (;;) {
    const result = readTerminalDelivery(home, id, transportRoot);
    const remaining = until - Date.now();
    if (result.status !== "queued" || remaining <= 0) return result;
    await delay(Math.min(RECEIPT_POLL_MS, remaining));
  }
}

// Only the journal is needed for liveness. Keep message bodies and caller context private.
export function pendingTerminalDeliveries(homes: readonly string[], transportRoot?: string) {
  const bases = new Set<string>(homes.map(home => resolve(home)));
  if (transportRoot !== undefined) bases.add(validateTransportRoot(transportRoot));
  const envRoot = transportRootFromEnv();
  if (envRoot) bases.add(envRoot);
  const senders = new Set<string>();
  const targets = new Set<string>();
  for (const base of bases) {
    let entries;
    try { entries = readdirSync(deliveryRoot(base), { withFileTypes: true }); } catch { continue; }
    for (const entry of entries) {
      if (!entry.isDirectory() || !ID.test(entry.name)) continue;
      const dir = directory(base, entry.name);
      if (existsSync(join(dir, "receipt.json"))) continue;
      const delivery = readTerminalDelivery(base, entry.name);
      if (delivery.status !== "queued") continue;
      targets.add(delivery.target);
      const sender = read<Journal>(dir, "state.json")?.sender;
      if (sender) senders.add(sender);
    }
  }
  return { senders, targets };
}

export function cleanupTerminalDeliveries(home: string, now = Date.now(), transportRoot?: string): void {
  const root = deliveryRoot(deliveryBase(home, transportRoot));
  let entries;
  try { entries = readdirSync(root, { withFileTypes: true }); } catch { return; }
  for (const entry of entries) {
    if (!entry.isDirectory() || !ID.test(entry.name)) continue;
    const dir = join(root, entry.name);
    try {
      if (statSync(dir).mtimeMs > now - RETENTION) continue;
      const state = read<Journal>(dir, "state.json");
      if (state?.durable && state.sending && !existsSync(join(dir, "receipt.json"))) continue;
      if (state && !state.finished) {
        if (state.durable || ("deadline" in state && state.deadline > now)) continue;
        if (state.pid && isPidAlive(state.pid)) continue;
      }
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
  const base = deliveryBase(home, options.transportRoot);
  const dir = directory(base, id);
  const fallback = options.waitForReady ? DRAFT_SEND_TIMEOUT_MS : DEFAULT_TIMEOUT;
  const timeout = options.timeoutMs ?? fallback;
  const budget = Number.isFinite(timeout) ? Math.max(0, timeout) : fallback;
  const deadline = Date.now() + budget;
  const request = { entry, target, sender: options.sender, pinned: options.pinned, message, context };
  const receipt = () => waitMs === 0 ? readTerminalDelivery(base, id) : waitForTerminalDelivery(base, id, waitMs);
  targetQueue(base, target).update(() => {
    if (!publishRequest(dir, request, options.durable ? 0 : deadline)) {
      const previous = read<Journal>(dir, "state.json");
      if (!options.durable || previous?.target !== target || previous.sending !== false
        || (previous.pid && isPidAlive(previous.pid)) || existsSync(join(dir, "receipt.json"))) return;
      // A dead holder may already have claimed the request. Only a negative send journal permits recovery.
      write(dir, "request.json", request);
      rmSync(join(dir, "claimed.json"), { force: true });
    }
    const childEnv = { ...(env ?? process.env), [TRANSPORT_ROOT_ENV]: base };
    const child = spawn(process.execPath, [entry, "--internal-terminal-deliver", base, id], {
      detached: true, stdio: options.signal ? ["ignore", "ignore", "ignore", "ipc"] : "ignore", env: childEnv,
    });
    child.once("error", () => { /* spawn failure has no pid */ });
    child.unref();
    const { signal } = options;
    if (signal && child.channel) {
      // Only the publisher that spawned this holder has its channel. Never signal a journal PID.
      child.channel.unref();
      const interrupt = () => {
        if (child.connected) child.send(id, () => { /* the holder may already have exited */ });
      };
      signal.addEventListener("abort", interrupt, { once: true });
      child.once("disconnect", () => signal.removeEventListener("abort", interrupt));
    }
    write(dir, "state.json", {
      target, sender: options.sender, ...(options.waitForReady ? { sendTimeoutMs: budget } : { deadline }),
      pid: child.pid, sending: false, finished: !child.pid, durable: options.durable,
    });
    if (child.pid) return id;
    rmSync(join(dir, "request.json"), { force: true });
  });
  return receipt();
}

export interface QueuedDelivery {
  readonly id: string;
  readonly target: string;
  readonly context?: unknown;
  readonly message: string;
}

interface DeliveryBatch {
  count: number;
  message: string;
  confirm: (result: TerminalReceipt) => Promise<void | unknown[]>;
  refused?: () => void;
  current?: () => boolean;
}

interface Member {
  id: string;
  dir: string;
  state: Journal;
  request: DeliveryRequest;
}

function compatibleWindow(head: DeliveryWindow, follower: DeliveryWindow): boolean {
  if ("sendTimeoutMs" in head) return "sendTimeoutMs" in follower && follower.sendTimeoutMs === head.sendTimeoutMs;
  return "deadline" in follower && follower.deadline >= head.deadline && follower.deadline > Date.now();
}

// The head owns the lane until every member has a receipt. A refused send releases
// its suffix so the next ready probe can select a fresh prefix.
function prepareBatch(head: Member, ids: string[], options: HolderOptions, base: string) {
  const offset = ids.indexOf(head.id);
  if (!options.prepareBatch || offset < 0) return;
  const members = [head];
  for (const id of ids.slice(offset + 1)) {
    const dir = directory(base, id);
    const state = read<Journal>(dir, "state.json");
    const request = read<DeliveryRequest>(dir, "request.json");
    if (!state || state.finished || state.sending || !state.pid || !isPidAlive(state.pid)
      || !compatibleWindow(head.state, state)
      || !request || (request.entry !== head.request.entry && !(state.durable && head.state.durable))
      || request.target !== head.request.target
      || request.pinned !== head.request.pinned) break;
    members.push({ id, dir, state, request });
  }
  if (members.length < 2 && !head.state.durable) return;
  const batch = options.prepareBatch(members.map(({ id, request: { target, context, message } }) => ({
    id, target, context, message,
  })));
  if (!batch) return;
  if (!Number.isInteger(batch.count) || batch.count < (head.state.durable ? 1 : 2) || batch.count > members.length) {
    throw new Error("Invalid terminal delivery batch size");
  }
  return { ...batch, followers: members.slice(1, batch.count) };
}

export interface HolderOptions {
  home: string;
  transportRoot?: string;
  id: string;
  /** At a ready probe, validate and combine a consecutive prefix, including the guarded head. */
  prepareBatch?: (requests: readonly QueuedDelivery[]) => DeliveryBatch | undefined;
  confirm?: (result: TerminalReceipt, context: unknown) => unknown;
  canSend?: (target: string, context: unknown, terminal?: Record<string, unknown>) => boolean;
}

export async function runTerminalDeliveryHolder(options: HolderOptions & TerminalPolicy): Promise<void> {
  const { home, id, confirm, canSend, infrastructureKind } = options;
  const base = deliveryBase(home, options.transportRoot);
  const dir = directory(base, id);
  const initial = read<Journal>(dir, "state.json");
  if (!initial) return;
  const queue = targetQueue(base, initial.target);
  const claim = await queue.claim(id, canSend);
  if (!claim) return;
  const request = read<DeliveryRequest>(dir, "claimed.json");
  const state = read<Journal>(dir, "state.json");
  if (!request || !state) throw new Error("Incomplete terminal delivery");
  state.pid = process.pid;
  write(dir, "state.json", state);
  const head = { id, dir, state, request };
  let batch: ReturnType<typeof prepareBatch>;
  const controller = process.connected ? new AbortController() : undefined;
  if (controller) {
    process.once("message", message => {
      if (message === id && state.sending && !batch?.followers.length) controller.abort();
    });
    process.channel?.unref();
  }
  try {
    const outcome: TerminalOutcome = claim.cancelled ? {
      status: "fatal", target: state.target, reason: "invalid_target", error: "Delivery target is no longer current",
    } : await runTerminalSend({ ...request, ...state }, {
      infrastructureKind, signal: controller?.signal,
      canSend: (target, terminal) => batch?.current?.() ?? canSend?.(target, request.context, terminal) ?? true,
      // An aggregate carries its own per-message origins. Do not attribute it to its head.
      sendEnv: () => batch && batch.message !== request.message ? { ...process.env, HC_TERMINAL_ID: undefined } : undefined,
      prepareMessage(target) {
        if (options.prepareBatch && (state.durable || target === request.target)) batch = queue.prepare(head, options);
        if (state.durable && !batch) return null;
        return batch?.message ?? request.message;
      },
      onSending(target, sending) {
        for (const member of batch?.followers ?? []) {
          write(member.dir, "state.json", sending ? { ...member.state, pid: process.pid, sending } : member.state);
          if (!sending) renameSync(join(member.dir, "claimed.json"), join(member.dir, "request.json"));
        }
        if (!sending) {
          batch?.refused?.();
          batch = undefined;
        }
        state.target = target;
        state.sending = sending;
        write(dir, "state.json", state);
      },
    });
    const result: TerminalReceipt = { id, ...outcome };
    let confirmations: void | unknown[];
    try {
      if (batch) {
        confirmations = await batch.confirm(result);
        result.confirmation = confirmations?.[0];
      }
      else result.confirmation = await confirm?.(result, request.context);
    } finally {
      batch?.followers.forEach((member, index) => {
        write(member.dir, "receipt.json", { ...result, id: member.id, confirmation: confirmations?.[index + 1] });
      });
      write(dir, "receipt.json", result);
    }
  } finally {
    for (const member of [...(batch?.followers ?? []), head]) {
      write(member.dir, "state.json", { ...member.state, sending: state.sending, finished: true });
      rmSync(join(member.dir, "claimed.json"), { force: true });
    }
    queue.update();
    cleanupTerminalDeliveries(base);
  }
}
