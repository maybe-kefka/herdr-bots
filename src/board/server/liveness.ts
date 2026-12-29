import { pendingTerminalSenders } from "../hc/terminal-delivery.js";
import { hcGetTerminal, hcRun } from "../hc/cli.js";
import { isRecord } from "../store/index.js";
import { parseHcCliResult } from "../store/hc-cli-result.js";
import type { BoardItem } from "../store/types.js";
import { RunStallTracker } from "./liveness-run.js";
import {
  candidateFor,
  exitDescription,
  isCrashState,
  isIdleStatus,
  isWaiting,
  LIVENESS_INBOX_SEQ,
  LIVENESS_NUDGED_SEQ,
  LIVENESS_PROGRESS_SEQ,
  LIVENESS_RUN_STALLED_SIG,
  LIVENESS_STALLED_SEQ,
  LIVENESS_STATE,
  parseSeq,
  toTerminal,
  type LivenessTerminal,
} from "./liveness-state.js";

export {
  LIVENESS_INBOX_SEQ,
  LIVENESS_NUDGED_SEQ,
  LIVENESS_PROGRESS_SEQ,
  LIVENESS_RUN_STALLED_SIG,
  LIVENESS_STALLED_SEQ,
  LIVENESS_STATE,
};
export const DEFAULT_LIVENESS_IDLE_DEBOUNCE_MS = 5000;
export const DEFAULT_LIVENESS_CHECK_INTERVAL_MS = 1000;

export type LivenessNoticeKind = "nudge" | "stalled" | "crashed" | "run_stalled";

export interface LivenessDiagnostic {
  kind: LivenessNoticeKind;
  address: string;
  target: string;
  inboxSeq: number;
  error: string;
  at: string;
}

export interface LivenessEngineOptions {
  env: NodeJS.ProcessEnv;
  idleDebounceMs: number;
  checkIntervalMs: number;
  getWorkspaces: () => string[];
  getTerminals: () => Record<string, unknown>[];
  getItems: () => BoardItem[];
  now?: () => number;
  logError?: (message: string) => void;
}

export function formatHarnessNudge(scope: string): string {
  return `[HARNESS_NUDGE] scope=${scope} | 你已结束当前轮次但尚未向 owner 回报或交棒，请调用 bots reply（或 bots send）回报结果或阻塞原因。`;
}

export function formatStalled(scope: string, address: string): string {
  return `[STALLED] scope=${scope} target=${address} | 子代理在提醒后仍未回报，当前处于 idle，请检查 hc read ${address} 或用 bots send 介入。`;
}

export function formatCrashed(scope: string, address: string, exit: string): string {
  return `[CRASHED] scope=${scope} target=${address} exit=${exit} | 子代理在回报前已退出/异常，请检查并处理。`;
}

function hcCommandError(res: ReturnType<typeof hcRun>, operation: string): string | null {
  if (res.error) return res.error.message;
  const stdout = res.stdout ?? "";
  const parsed = parseHcCliResult(stdout);
  if (parsed.error) return parsed.error;
  if (res.status !== 0) {
    const detail = `${stdout}${res.stderr ?? ""}`.trim();
    return detail || `${operation} exited with status ${res.status}`;
  }
  return null;
}

export function listLivenessTerminalsFromCli(env: NodeJS.ProcessEnv): Record<string, unknown>[] {
  const res = hcRun(["ls", "--all", "--json"], { env, timeout: 5000 });
  if (res.error || res.status !== 0) return [];
  let parsed: unknown;
  try { parsed = JSON.parse(res.stdout); } catch { return []; }
  if (!isRecord(parsed) || !Array.isArray(parsed.terminals)) return [];
  const result: Record<string, unknown>[] = [];
  for (const entry of parsed.terminals) {
    if (!isRecord(entry)) continue;
    const address = typeof entry.address === "string" ? entry.address : "";
    if (!address || address.includes("/")) continue;
    const detail = hcGetTerminal(address, { env, timeout: 2000 });
    result.push(detail ?? entry);
  }
  return result;
}

export class BoardLivenessEngine {
  readonly idleDebounceMs: number;
  readonly checkIntervalMs: number;
  private readonly env: NodeJS.ProcessEnv;
  private readonly getWorkspaces: () => string[];
  private readonly getTerminals: () => Record<string, unknown>[];
  private readonly getItems: () => BoardItem[];
  private readonly now: () => number;
  private readonly logError: (message: string) => void;
  private readonly idleSince = new Map<string, number>();
  private readonly observedSeq = new Map<string, string>();
  private readonly issued = new Map<string, string>();
  private readonly failed = new Map<string, string>();
  private readonly diagnostics = new Map<string, LivenessDiagnostic>();
  private readonly runStalls: RunStallTracker;

  constructor(options: LivenessEngineOptions) {
    this.env = options.env;
    this.idleDebounceMs = options.idleDebounceMs;
    this.checkIntervalMs = options.checkIntervalMs;
    this.getWorkspaces = options.getWorkspaces;
    this.getTerminals = options.getTerminals;
    this.getItems = options.getItems;
    this.now = options.now ?? Date.now;
    this.logError = options.logError ?? ((message: string) => console.error(message));
    this.runStalls = new RunStallTracker({
      idleDebounceMs: this.idleDebounceMs,
      now: () => this.now(),
      hooks: {
        deliver: (key, leader, target, text) =>
          this.deliver(key, "run_stalled", leader.address, target, 0, text),
        writeSignature: (leader, signature) => {
          this.writeLabels(leader, "run_stalled", 0, { [LIVENESS_RUN_STALLED_SIG]: signature });
        },
      },
    });
  }

  snapshot(): {
    idleDebounceMs: number;
    checkIntervalMs: number;
    tracking: Array<{ address: string; since: string }>;
    diagnostics: LivenessDiagnostic[];
  } {
    return {
      idleDebounceMs: this.idleDebounceMs,
      checkIntervalMs: this.checkIntervalMs,
      tracking: [...this.idleSince.entries()].map(([address, since]) => ({
        address,
        since: new Date(since).toISOString(),
      })),
      diagnostics: [...this.diagnostics.values()],
    };
  }

  tick(): void {
    const now = this.now();
    let rawTerminals: Record<string, unknown>[];
    let items: BoardItem[];
    try {
      rawTerminals = this.getTerminals();
      items = this.getItems();
    } catch (error) {
      this.logError(`[liveness] snapshot failed: ${error instanceof Error ? error.message : String(error)}`);
      return;
    }
    const pending = pendingTerminalSenders(this.getWorkspaces());
    const terminals = rawTerminals.map(raw => toTerminal(raw, pending))
      .filter(terminal => terminal.address && !terminal.address.includes("/"));
    const known = new Set(terminals.map(terminal => terminal.address));
    for (const address of [...this.observedSeq.keys()]) {
      if (known.has(address)) continue;
      this.observedSeq.delete(address);
      this.idleSince.delete(address);
    }
    for (const [key, address] of [...this.issued]) {
      if (!known.has(address)) this.issued.delete(key);
    }
    for (const [key, address] of [...this.failed]) {
      if (!known.has(address)) this.failed.delete(key);
    }

    const activeIdle = new Set<string>();
    for (const node of terminals) {
      const candidate = candidateFor(node);
      if (!candidate) {
        this.observedSeq.delete(node.address);
        this.idleSince.delete(node.address);
        continue;
      }
      const inbox = parseSeq(node.labels[LIVENESS_INBOX_SEQ]);
      const progress = parseSeq(node.labels[LIVENESS_PROGRESS_SEQ]);
      const nudged = parseSeq(node.labels[LIVENESS_NUDGED_SEQ]);
      const stalled = parseSeq(node.labels[LIVENESS_STALLED_SEQ]);
      const seqKey = `${inbox}:${progress}`;
      if (this.observedSeq.get(node.address) !== seqKey) {
        this.observedSeq.set(node.address, seqKey);
        this.idleSince.delete(node.address);
      }
      const unprocessed = inbox > progress;
      if (unprocessed && stalled < inbox && isCrashState(node)) {
        this.idleSince.delete(node.address);
        const key = `crashed:${node.address}:${inbox}`;
        const target = candidate.reportTarget;
        if (!target || this.issued.has(key) || this.failed.has(key)) continue;
        const text = formatCrashed(candidate.scope, node.address, exitDescription(node));
        if (this.deliver(key, "crashed", node.address, target, inbox, text)) {
          this.writeLabels(node, "crashed", inbox, { [LIVENESS_STALLED_SEQ]: String(inbox) });
          this.issued.set(key, node.address);
        }
        continue;
      }
      if (node.state !== "live" || node.status === "error") {
        this.idleSince.delete(node.address);
        continue;
      }
      if (!unprocessed || !isIdleStatus(node.status) || isWaiting(node, terminals, items)) {
        this.idleSince.delete(node.address);
        continue;
      }
      activeIdle.add(node.address);
      let since = this.idleSince.get(node.address);
      if (since === undefined) {
        since = now;
        this.idleSince.set(node.address, since);
      }
      if (now - since < this.idleDebounceMs) continue;
      const nudgeKey = `nudge:${node.address}:${inbox}`;
      const nudgeIssued = this.issued.has(nudgeKey);
      if (nudged < inbox && !nudgeIssued) {
        if (this.failed.has(nudgeKey)) continue;
        const text = formatHarnessNudge(candidate.scope);
        if (this.deliver(nudgeKey, "nudge", node.address, node.address, inbox, text)) {
          this.writeLabels(node, "nudge", inbox, { [LIVENESS_NUDGED_SEQ]: String(inbox) });
          this.issued.set(nudgeKey, node.address);
          this.idleSince.set(node.address, now);
        }
      } else if (stalled < inbox && candidate.reportTarget) {
        const key = `stalled:${node.address}:${inbox}`;
        if (this.issued.has(key) || this.failed.has(key)) continue;
        const text = formatStalled(candidate.scope, node.address);
        if (this.deliver(key, "stalled", node.address, candidate.reportTarget, inbox, text)) {
          this.writeLabels(node, "stalled", inbox, { [LIVENESS_STALLED_SEQ]: String(inbox) });
          this.issued.set(key, node.address);
        }
      }
    }
    for (const address of [...this.idleSince.keys()]) {
      if (!activeIdle.has(address)) this.idleSince.delete(address);
    }
    this.runStalls.tick(terminals, items, known);
  }

  private deliver(
    key: string,
    kind: LivenessNoticeKind,
    address: string,
    target: string,
    inboxSeq: number,
    text: string,
  ): boolean {
    if (this.failed.has(key)) return false;
    const res = hcRun(["send", "--json", target, "--", text], { env: this.env, timeout: 10000 });
    const error = hcCommandError(res, "hc send");
    if (!error) return true;
    this.failed.set(key, address);
    this.recordFailure(kind, address, target, inboxSeq, error);
    return false;
  }

  private writeLabels(
    node: LivenessTerminal,
    kind: LivenessNoticeKind,
    inboxSeq: number,
    patch: Record<string, string>,
  ): void {
    const pairs = Object.entries(patch).map(([key, value]) => `${key}=${value}`);
    const res = hcRun(["label", node.address, ...pairs], { env: this.env, timeout: 8000 });
    const error = hcCommandError(res, "hc label");
    if (error) {
      this.recordFailure(kind, node.address, node.address, inboxSeq, `label failed: ${error}`);
      return;
    }
    const existing = isRecord(node.raw.labels) ? node.raw.labels : {};
    node.raw.labels = { ...existing, ...patch };
    node.labels = { ...node.labels, ...patch };
  }

  private recordFailure(
    kind: LivenessNoticeKind,
    address: string,
    target: string,
    inboxSeq: number,
    error: string,
  ): void {
    const key = `${kind}:${address}:${inboxSeq}:${target}`;
    const existing = this.diagnostics.get(key);
    this.diagnostics.set(key, {
      kind, address, target, inboxSeq, error, at: new Date().toISOString(),
    });
    if (!existing || existing.error !== error) {
      this.logError(`[liveness] ${kind} delivery to ${target} for ${address} failed: ${error}`);
    }
  }
}
