import { hcGetTerminal, hcRun } from "../hc/cli.js";
import { isRecord } from "../store/index.js";
import { parseHcCliResult } from "../store/hc-cli-result.js";
import type { BoardItem } from "../store/types.js";
import { normalizedStatus } from "./terminal-view.js";

export const LIVENESS_INBOX_SEQ = "bots.inbox_seq";
export const LIVENESS_PROGRESS_SEQ = "bots.progress_seq";
export const LIVENESS_NUDGED_SEQ = "bots.nudged_seq";
export const LIVENESS_STALLED_SEQ = "bots.stalled_seq";
export const LIVENESS_STATE = "bots.state";
export const DEFAULT_LIVENESS_IDLE_DEBOUNCE_MS = 5000;
export const DEFAULT_LIVENESS_CHECK_INTERVAL_MS = 1000;

export type LivenessNoticeKind = "nudge" | "stalled" | "crashed";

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
  getTerminals: () => Record<string, unknown>[];
  getItems: () => BoardItem[];
  now?: () => number;
  logError?: (message: string) => void;
}

interface LivenessTerminal {
  raw: Record<string, unknown>;
  address: string;
  name: string | null;
  kind: string | null;
  state: string;
  status: string | null;
  labels: Record<string, string>;
}

interface LivenessCandidate {
  owner: string | null;
  replyTo: string | null;
  reportTarget: string | null;
  scope: string;
}

function parseSeq(value: string | undefined): number {
  if (!value) return 0;
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return 0;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : 0;
}

function normalizeLabels(raw: Record<string, unknown>): Record<string, string> {
  if (!isRecord(raw.labels)) return {};
  const labels: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw.labels)) {
    if (value !== null && value !== undefined) labels[key] = String(value);
  }
  return labels;
}

function toTerminal(raw: Record<string, unknown>): LivenessTerminal {
  const labels = normalizeLabels(raw);
  const status = normalizedStatus(raw, null);
  return {
    raw,
    address: typeof raw.address === "string" ? raw.address : "",
    name: typeof raw.name === "string" && raw.name ? raw.name : null,
    kind: labels.kind ?? null,
    state: typeof raw.state === "string" && raw.state ? raw.state : "unknown",
    status: status ? status.trim().toLowerCase() : null,
    labels,
  };
}

function referencesTerminal(token: string | undefined, terminal: { address: string; name: string | null }): boolean {
  if (!token) return false;
  return token === terminal.address || (terminal.name !== null && token === terminal.name);
}

function localTargetToken(token: string | undefined, self: { address: string; name: string | null }): string | null {
  const trimmed = typeof token === "string" ? token.trim() : "";
  if (!trimmed || trimmed.includes("/") || trimmed.includes("\0")) return null;
  if (trimmed === self.address || (self.name !== null && trimmed === self.name)) return null;
  return trimmed;
}

function candidateFor(node: LivenessTerminal): LivenessCandidate | null {
  if (node.kind !== "agent" || !node.address || node.address.includes("/")) return null;
  const owner = localTargetToken(node.labels.owner, node);
  const replyTo = localTargetToken(node.labels.reply_to, node);
  if (!owner && !replyTo) return null;
  const scope = node.labels.scope?.trim() || "-";
  return { owner, replyTo, reportTarget: owner ?? replyTo, scope };
}

function isIdleStatus(status: string | null): boolean {
  return status === "idle" || status === "done";
}

function isCrashState(node: LivenessTerminal): boolean {
  return node.state === "finished" || node.status === "error";
}

function exitDescription(node: LivenessTerminal): string {
  const raw = node.raw;
  const code = raw.exit_code ?? raw.exitCode;
  if (typeof code === "number" && Number.isFinite(code)) return String(code);
  if (typeof code === "string" && code.trim()) return code.trim();
  if (typeof raw.reason === "string" && raw.reason.trim()) return raw.reason.trim();
  if (typeof raw.signal === "string" && raw.signal.trim()) return raw.signal.trim();
  return node.status === "error" ? "error" : "unknown";
}

function childCompleted(child: LivenessTerminal): boolean {
  const state = child.labels[LIVENESS_STATE]?.trim();
  if (state !== "replied" && state !== "blocked") return false;
  return parseSeq(child.labels[LIVENESS_PROGRESS_SEQ]) >= parseSeq(child.labels[LIVENESS_INBOX_SEQ]);
}

function isWaiting(node: LivenessTerminal, terminals: LivenessTerminal[], items: BoardItem[]): boolean {
  for (const other of terminals) {
    if (other.address === node.address) continue;
    if (other.state !== "live") continue;
    if (other.kind === "job" && referencesTerminal(other.labels.owner, node)) return true;
    if (other.kind === "agent" && referencesTerminal(other.labels.owner, node) && !childCompleted(other)) return true;
  }
  for (const item of items) {
    if (item.status === "open" && referencesTerminal(item.replyTo ?? undefined, node)) return true;
  }
  return false;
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
  private readonly getTerminals: () => Record<string, unknown>[];
  private readonly getItems: () => BoardItem[];
  private readonly now: () => number;
  private readonly logError: (message: string) => void;
  private readonly idleSince = new Map<string, number>();
  private readonly observedSeq = new Map<string, string>();
  private readonly issued = new Set<string>();
  private readonly failed = new Set<string>();
  private readonly diagnostics = new Map<string, LivenessDiagnostic>();

  constructor(options: LivenessEngineOptions) {
    this.env = options.env;
    this.idleDebounceMs = options.idleDebounceMs;
    this.checkIntervalMs = options.checkIntervalMs;
    this.getTerminals = options.getTerminals;
    this.getItems = options.getItems;
    this.now = options.now ?? Date.now;
    this.logError = options.logError ?? ((message: string) => console.error(message));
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
    const terminals = rawTerminals.map(toTerminal).filter(terminal => terminal.address && !terminal.address.includes("/"));
    const known = new Set(terminals.map(terminal => terminal.address));
    for (const address of [...this.observedSeq.keys()]) {
      if (known.has(address)) continue;
      this.observedSeq.delete(address);
      this.idleSince.delete(address);
    }
    for (const key of [...this.issued]) {
      if (!known.has(key.split(":")[1] ?? "")) this.issued.delete(key);
    }
    for (const key of [...this.failed]) {
      if (!known.has(key.split(":")[1] ?? "")) this.failed.delete(key);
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
          this.issued.add(key);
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
          this.issued.add(nudgeKey);
          this.idleSince.set(node.address, now);
        }
      } else if (stalled < inbox && candidate.reportTarget) {
        const key = `stalled:${node.address}:${inbox}`;
        if (this.issued.has(key) || this.failed.has(key)) continue;
        const text = formatStalled(candidate.scope, node.address);
        if (this.deliver(key, "stalled", node.address, candidate.reportTarget, inbox, text)) {
          this.writeLabels(node, "stalled", inbox, { [LIVENESS_STALLED_SEQ]: String(inbox) });
          this.issued.add(key);
        }
      }
    }
    for (const address of [...this.idleSince.keys()]) {
      if (!activeIdle.has(address)) this.idleSince.delete(address);
    }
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
    this.failed.add(key);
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
