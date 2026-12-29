import { execFile } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { hcProbeTerminal, type HcProbeOptions } from "./cli.js";
import { parseHcCliResult, type HcOutput } from "./hc-cli-result.js";

type FailureReason = "invalid_target" | "missing" | "exited" | "infrastructure" | "blocked" | "probe_failed" | "send_failed";
type Fatal = { status: "fatal"; target: string; reason: FailureReason; error: string };
export type TerminalInspection = Fatal | {
  status: "ready" | "working";
  target: string;
  terminal: Record<string, unknown>;
};

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function local(target: unknown): target is string {
  return typeof target === "string" && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(target);
}

function rejected(target: string, reason: FailureReason, error: string): Fatal {
  return { status: "fatal", target, reason, error };
}

function offlineReason(kind: string | null) {
  if (kind === "not_found") return "missing";
  if (kind === "not_live" || kind === "finished" || kind === "exited") return "exited";
  return null;
}

export function inspectTerminal(
  target: string, options: HcProbeOptions = {},
): TerminalInspection {
  if (!local(target)) return rejected(target, "invalid_target", `Expected a local terminal: ${target}`);
  const { result, error, errorKind } = hcProbeTerminal(target, options);
  if (error !== null) return rejected(target, offlineReason(errorKind) ?? "probe_failed", error);
  if (!record(result) || !result.address || !result.state) {
    return rejected(target, "probe_failed", `Invalid hc get response for ${target}`);
  }
  const address = result.address;
  if (!local(address)) return rejected(target, "invalid_target", `Expected a local terminal: ${address}`);
  const kind = [result.kind, record(result.labels) && result.labels.kind].find(k => k === "board" || k === "board-link");
  if (kind) {
    return rejected(address, "infrastructure", `Cannot deliver to ${kind} terminal ${address}`);
  }
  if (result.state !== "live") {
    const exited = result.state === "finished" || result.state === "exited";
    return rejected(address, exited ? "exited" : "probe_failed", `Terminal "${address}" is not live (${result.state})`);
  }
  const status = record(result.status) ? result.status.state : result.status;
  if (status === "error" || status === "blocked") return rejected(address, "blocked", `Terminal "${address}" is ${status}`);
  return { status: status === "working" ? "working" : "ready", target: address, terminal: result };
}

export type TerminalOutcome = Fatal | { status: "delivered"; target: string }
  | { status: "retryable" | "unknown"; target: string; error: string };

interface SendOptions {
  execute?: (args: string[]) => HcOutput;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  canSend?: (target: string) => boolean;
  onSending?: (target: string, sending: boolean) => void;
}

function sendOnce(args: string[], timeout: number): Promise<HcOutput> {
  return new Promise(resolve => {
    execFile("hc", args, { timeout, killSignal: "SIGKILL" }, (error, stdout, stderr) => {
      const status = !error ? 0 : typeof error.code === "number" ? error.code : null;
      resolve({ status, stdout, stderr, ...(error && status === null ? { error } : {}) });
    });
  });
}

function sendOutcome(target: string, output: HcOutput): TerminalOutcome | null {
  const { error, errorKind, result } = parseHcCliResult(output);
  if (error === null) return record(result) ? { status: "delivered", target }
    : { status: "unknown", target, error: "Missing hc send confirmation" };
  if (output.error) {
    const code = (output.error as NodeJS.ErrnoException).code;
    if (code !== "ENOENT" && code !== "EACCES" && code !== "E2BIG") return { status: "unknown", target, error };
  }
  if (errorKind === "status_mismatch") return null;
  if (errorKind === null) return { status: "unknown", target, error };
  return rejected(target, offlineReason(errorKind) ?? "send_failed", error);
}

// Only a working probe or an explicit refusal proves that another attempt is safe.
export async function runTerminalSend(
  request: { target: string; message: string; deadline: number; pinned?: boolean }, options: SendOptions = {},
): Promise<TerminalOutcome> {
  const now = options.now ?? Date.now;
  let target = request.target;
  const started = now();
  let delay = 50;
  let pinned = request.pinned ?? false;
  const remaining = () => request.deadline - now();
  while (remaining() > 0) {
    const inspection = inspectTerminal(target, { execute: options.execute, timeout: Math.max(1, Math.min(5000, remaining())) });
    if (remaining() <= 0) break;
    if (inspection.status === "fatal") return inspection;
    if (pinned && target !== inspection.target) return rejected(target, "invalid_target", "Terminal address changed");
    if (options.canSend && !options.canSend(inspection.target)) {
      return rejected(target, "invalid_target", "Delivery target is no longer current");
    }
    target = inspection.target;
    pinned = true;
    if (inspection.status === "ready") {
      const args = ["send", "--json", target, "--", request.message];
      options.onSending?.(target, true);
      const timeout = remaining();
      if (timeout <= 0) {
        options.onSending?.(target, false);
        break;
      }
      const outcome = sendOutcome(target, options.execute ? options.execute(args) : await sendOnce(args, timeout));
      if (outcome) return outcome;
      options.onSending?.(target, false);
    }
    await (options.sleep ?? sleep)(Math.max(0, Math.min(delay, remaining())));
    delay = Math.min(now() - started < 1500 ? 200 : 1000, delay * 2);
  }
  return { status: "retryable", target, error: "Terminal delivery deadline elapsed before sending" };
}
