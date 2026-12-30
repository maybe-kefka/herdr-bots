import { setTimeout as sleep } from "node:timers/promises";
import { isRecordValue } from "./client-parse.js";
import { hcProbeTerminal, hcRunAsync, type HcProbeOptions } from "./cli.js";
import { parseHcCliResult, type HcOutput } from "./hc-cli-result.js";

const INITIAL_BACKOFF_MS = 50;
const FAST_BACKOFF_WINDOW_MS = 1500;
const FAST_BACKOFF_CAP_MS = 200;
const MAX_BACKOFF_MS = 1000;
const BACKOFF_MULTIPLIER = 2;
const PROBE_TIMEOUT_CAP_MS = 5000;
const DRAFT_CHECK_MS = 1000;

type FailureReason = "invalid_target" | "missing" | "exited" | "infrastructure" | "blocked" | "probe_failed" | "send_failed";
type Fatal = { status: "fatal"; target: string; reason: FailureReason; error: string };
export type TerminalInspection = Fatal | {
  status: "ready" | "working";
  target: string;
  terminal: Record<string, unknown>;
};

function local(target: unknown): target is string {
  return typeof target === "string" && /^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(target);
}

function rejected(target: string, reason: FailureReason, error: string): Fatal {
  return { status: "fatal", target, reason, error };
}

function offlineReason(kind: string | null) {
  if (kind === "not_found") return "missing";
  if (kind === "not_live" || kind === "finished" || kind === "exited") return "exited";
  return null;
}

export interface TerminalPolicy {
  infrastructureKind?: (terminal: Record<string, unknown>) => string | undefined;
}

export function inspectTerminal(
  target: string, options: HcProbeOptions & TerminalPolicy = {},
): TerminalInspection {
  if (!local(target)) return rejected(target, "invalid_target", `Expected a local terminal: ${target}`);
  const { result, error, errorKind } = hcProbeTerminal(target, options);
  if (error !== null) return rejected(target, offlineReason(errorKind) ?? "probe_failed", error);
  if (!isRecordValue(result) || !result.address || !result.state) {
    return rejected(target, "probe_failed", `Invalid hc get response for ${target}`);
  }
  const address = result.address;
  if (!local(address)) return rejected(target, "invalid_target", `Expected a local terminal: ${address}`);
  const kind = options.infrastructureKind?.(result);
  if (kind) {
    return rejected(address, "infrastructure", `Cannot deliver to ${kind} terminal ${address}`);
  }
  if (result.state !== "live") {
    const exited = result.state === "finished" || result.state === "exited";
    return rejected(address, exited ? "exited" : "probe_failed", `Terminal "${address}" is not live (${result.state})`);
  }
  const status = isRecordValue(result.status) ? result.status.state : result.status;
  if (status === "error" || status === "blocked") return rejected(address, "blocked", `Terminal "${address}" is ${status}`);
  return { status: status === "working" ? "working" : "ready", target: address, terminal: result };
}

export type TerminalOutcome = Fatal | { status: "delivered"; target: string; deliveredAt?: string; deliveredTurn?: number }
  | { status: "retryable" | "unknown"; target: string; error: string };

export interface SendOptions {
  execute?: (args: string[]) => HcOutput;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  canSend?: (target: string, terminal?: Record<string, unknown>) => boolean;
  signal?: AbortSignal;
  sendEnv?: () => NodeJS.ProcessEnv | undefined;
  prepareMessage?: (target: string) => string | null;
  onSending?: (target: string, sending: boolean) => void;
}

function sendOutcome(target: string, output: HcOutput): TerminalOutcome | null {
  const { error, errorKind, result } = parseHcCliResult(output);
  if (error === null) {
    if (!isRecordValue(result)) return { status: "unknown", target, error: "Missing hc send confirmation" };
    const { turn } = result;
    return {
      status: "delivered", target, deliveredAt: new Date().toISOString(),
      ...(typeof turn === "number" && Number.isSafeInteger(turn) && turn >= 0 ? { deliveredTurn: turn } : {}),
    };
  }
  if (output.error) {
    const code = "code" in output.error ? output.error.code : undefined;
    if (code !== "ENOENT" && code !== "EACCES" && code !== "E2BIG") return { status: "unknown", target, error };
  }
  if (errorKind === "status_mismatch") return null;
  if (errorKind === null) return { status: "unknown", target, error };
  return rejected(target, offlineReason(errorKind) ?? "send_failed", error);
}

// hc may still be waiting for a draft after the target has gone away. Cancelling the
// client releases the queue, but only its receipt can prove whether a write occurred.
async function executeSend(args: string[], timeout: number, options: SendOptions, current?: () => boolean): Promise<HcOutput> {
  const env = options.sendEnv?.();
  if (!current) return hcRunAsync(args, { timeout, env, signal: options.signal });
  const controller = new AbortController();
  const timer = setInterval(() => {
    try {
      if (!current()) controller.abort();
    } catch { controller.abort(); }
  }, DRAFT_CHECK_MS).unref();
  const signal = options.signal ? AbortSignal.any([controller.signal, options.signal]) : controller.signal;
  try { return await hcRunAsync(args, { timeout, env, signal }); }
  finally { clearInterval(timer); }
}

export type DeliveryWindow = { deadline: number } | { sendTimeoutMs: number };

export function queueDeadline(window: DeliveryWindow): number {
  return "sendTimeoutMs" in window ? Infinity : window.deadline;
}

// Only a working probe or an explicit refusal proves that another attempt is safe.
export async function runTerminalSend(
  request: { target: string; message: string; pinned?: boolean } & DeliveryWindow,
  options: SendOptions & TerminalPolicy = {},
): Promise<TerminalOutcome> {
  const now = options.now ?? Date.now;
  let target = request.target;
  const started = now();
  let delay = INITIAL_BACKOFF_MS;
  let pinned = request.pinned ?? false;
  const deadline = queueDeadline(request);
  const remaining = () => deadline - now();
  function stillCurrent() {
    if (options.canSend && !options.canSend(target)) return false;
    const probe = inspectTerminal(target, { timeout: PROBE_TIMEOUT_CAP_MS, infrastructureKind: options.infrastructureKind });
    return probe.target === target && (probe.status !== "fatal" || probe.reason === "probe_failed");
  }
  while (remaining() > 0) {
    const probeTimeout = Math.max(1, Math.min(PROBE_TIMEOUT_CAP_MS, remaining()));
    const inspection = inspectTerminal(target, {
      execute: options.execute, timeout: probeTimeout, infrastructureKind: options.infrastructureKind,
    });
    if (remaining() <= 0) break;
    if (inspection.status === "fatal") return inspection;
    if (pinned && target !== inspection.target) return rejected(target, "invalid_target", "Terminal address changed");
    if (options.canSend && !options.canSend(inspection.target, inspection.terminal)) {
      return rejected(target, "invalid_target", "Delivery target is no longer current");
    }
    target = inspection.target;
    pinned = true;
    if (inspection.status === "ready") {
      const message = options.prepareMessage ? options.prepareMessage(target) : request.message;
      if (message === null) return rejected(target, "invalid_target", "Delivery is no longer current");
      const { status } = inspection.terminal;
      const idle = (isRecordValue(status) ? status.state : status) === "idle";
      const guardArgs = idle && "sendTimeoutMs" in request ? ["--if", "idle"] : [];
      const args = ["send", "--json", ...guardArgs, target, "--", message];
      options.onSending?.(target, true);
      const timeout = "sendTimeoutMs" in request ? request.sendTimeoutMs : remaining();
      if (!Number.isFinite(timeout) || timeout <= 0) {
        options.onSending?.(target, false);
        break;
      }
      const guard = "sendTimeoutMs" in request ? stillCurrent : undefined;
      const output = options.execute ? options.execute(args) : await executeSend(args, timeout, options, guard);
      const outcome = sendOutcome(target, output);
      if (outcome) return outcome;
      options.onSending?.(target, false);
    }
    await (options.sleep ?? sleep)(Math.max(0, Math.min(delay, remaining())));
    const cap = now() - started < FAST_BACKOFF_WINDOW_MS ? FAST_BACKOFF_CAP_MS : MAX_BACKOFF_MS;
    delay = Math.min(cap, delay * BACKOFF_MULTIPLIER);
  }
  return { status: "retryable", target, error: "Terminal delivery deadline elapsed before sending" };
}
