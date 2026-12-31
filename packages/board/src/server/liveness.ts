import { createHash } from "node:crypto";
import { deliveryStatus, enqueueDelivery } from "@herdr-bots/collab/queue";
import { withTaskLocks } from "@herdr-bots/collab/storage";
import { pendingTerminalDeliveries } from "@herdr-bots/hc/delivery";
import { hcRunAsync, parseHcCliResult } from "@herdr-bots/hc/cli";
import type { BoardItem } from "../store/types.js";
import { OwnerNudges, publishNudge } from "./liveness-owner.js";
import { formatRunStalled, RunStallTracker } from "./liveness-run.js";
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
const MAX_CONCURRENT_NOTICES = 4;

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
  ownerIdleDebounceMs?: number;
  checkIntervalMs: number;
  getWorkspaces: () => string[];
  getTerminals: () => Record<string, unknown>[] | Promise<Record<string, unknown>[]>;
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

interface Notice {
  key: string;
  node: LivenessTerminal;
  kind: LivenessNoticeKind;
  target: string;
  inboxSeq: number;
  text: string;
  label: string;
  value: string;
}

export class BoardLivenessEngine {
  readonly idleDebounceMs: number;
  readonly checkIntervalMs: number;
  private readonly env: NodeJS.ProcessEnv;
  private readonly getWorkspaces: () => string[];
  private readonly getTerminals: LivenessEngineOptions["getTerminals"];
  private readonly controller = new AbortController();
  private readonly inFlight = new Map<string, { operation: Promise<void>; target?: string }>();
  private checking: Promise<void> | null = null;
  private readonly getItems: () => BoardItem[];
  private readonly now: () => number;
  private readonly logError: (message: string) => void;
  private readonly idleSince = new Map<string, number>();
  private readonly observedSeq = new Map<string, string>();
  private readonly issued = new Map<string, string>();
  private readonly failed = new Map<string, string>();
  private readonly diagnostics = new Map<string, LivenessDiagnostic>();
  private readonly ownerNudges: OwnerNudges;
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
    this.ownerNudges = new OwnerNudges(options.ownerIdleDebounceMs ?? options.idleDebounceMs, this.getWorkspaces);
    this.runStalls = new RunStallTracker(this.idleDebounceMs);
  }

  snapshot(): ReturnType<OwnerNudges["snapshot"]> & {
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
      ...this.ownerNudges.snapshot(),
      diagnostics: [...this.diagnostics.values()],
    };
  }

  async stop(): Promise<void> {
    this.controller.abort();
    const operations = Array.from(this.inFlight.values(), entry => entry.operation);
    await Promise.all([this.checking, ...operations]);
  }

  tick(): void {
    if (this.checking || this.controller.signal.aborted) return;
    this.checking = this.check().catch(error => {
      this.logError(`[liveness] check failed: ${error instanceof Error ? error.message : String(error)}`);
    }).finally(() => { this.checking = null; });
  }

  private async check(): Promise<void> {
    const rawTerminals = await this.getTerminals();
    if (this.controller.signal.aborted) return;
    const homes = this.getWorkspaces();
    const { senders, targets } = pendingTerminalDeliveries(homes);
    const terminals = rawTerminals.map(raw => toTerminal(raw, senders))
      .filter(terminal => terminal.address && !terminal.address.includes("/"));
    const items = this.getItems();
    for (const notice of this.decide(terminals, items)) {
      // Re-evaluate overflow on the next snapshot so stale notices never queue behind busy terminals.
      if (this.inFlight.size >= MAX_CONCURRENT_NOTICES) break;
      const address = notice.node.address;
      // Serialize the send and its label per terminal, even when the inbox advances mid-flight.
      if (this.inFlight.has(address) || this.issued.has(notice.key) || this.failed.has(notice.key)) continue;
      const operation = this.deliver(notice).catch(error => {
        this.failed.set(notice.key, address);
        this.recordFailure(notice, notice.target, String(error));
      }).finally(() => { this.inFlight.delete(address); });
      this.inFlight.set(address, { operation, target: notice.target });
    }
    for (const { target } of this.inFlight.values()) {
      if (target) targets.add(target);
    }
    for (const notice of this.ownerNudges.tick(homes, { terminals, items, targets }, this.now())) {
      if (this.inFlight.size >= MAX_CONCURRENT_NOTICES) break;
      if (this.inFlight.has(notice.target)) continue;
      const operation = this.ownerNudges.deliver(notice, this.env, this.controller.signal)
        .finally(() => { this.inFlight.delete(notice.target); });
      // A task notice includes the final probe. Counting it as incoming would cancel its own idle window.
      this.inFlight.set(notice.target, { operation });
    }
  }

  private decide(terminals: LivenessTerminal[], items: BoardItem[]): Notice[] {
    const now = this.now();
    const notices: Notice[] = [];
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
        if (target) notices.push({
          key, node, kind: "crashed", target, inboxSeq: inbox,
          text: formatCrashed(candidate.scope, node.address, exitDescription(node)),
          label: LIVENESS_STALLED_SEQ, value: String(inbox),
        });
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
        notices.push({
          key: nudgeKey, node, kind: "nudge", target: node.address, inboxSeq: inbox,
          text: formatHarnessNudge(candidate.scope), label: LIVENESS_NUDGED_SEQ, value: String(inbox),
        });
      } else if (stalled < inbox && candidate.reportTarget) {
        notices.push({
          key: `stalled:${node.address}:${inbox}`, node, kind: "stalled", target: candidate.reportTarget, inboxSeq: inbox,
          text: formatStalled(candidate.scope, node.address), label: LIVENESS_STALLED_SEQ, value: String(inbox),
        });
      }
    }
    for (const address of [...this.idleSince.keys()]) {
      if (!activeIdle.has(address)) this.idleSince.delete(address);
    }
    for (const { leader, target, runId, signature } of this.runStalls.tick(terminals, items, now)) {
      notices.push({
        key: `run_stalled:${leader.address}:${runId}:${signature}`, node: leader, kind: "run_stalled",
        target, inboxSeq: 0, text: formatRunStalled(runId), label: LIVENESS_RUN_STALLED_SIG, value: signature,
      });
    }
    return notices;
  }

  private async send(notice: Notice, signal: AbortSignal) {
    const { target, text, node } = notice;
    const homes = this.getWorkspaces();
    const home = homes.find(path => path === node.labels.home) ?? homes[0];
    if (notice.kind !== "nudge" || !home) {
      const sent = await hcRunAsync(["send", "--json", target, "--", text], { env: this.env, signal });
      return parseHcCliResult(sent).error;
    }
    const id = "agent-" + createHash("sha256").update(notice.key).digest("hex");
    const status = await withTaskLocks(home, [], () => {
      const previous = deliveryStatus(home, id);
      if (!previous) enqueueDelivery(home, id, { target, message: text, context: { kind: "agentNudge", inbox: notice.inboxSeq } });
      return previous;
    }, signal);
    if (status === "delivered" || signal.aborted) return null;
    const result = await publishNudge(home, this.env, target, id, signal);
    return result.status === "delivered" || result.status === "queued" ? null : result.error;
  }

  private async deliver(notice: Notice): Promise<void> {
    const { node, target, key, label, value } = notice;
    const { signal } = this.controller;
    const error = await this.send(notice, signal);
    if (signal.aborted) return;
    if (error) {
      this.failed.set(key, node.address);
      this.recordFailure(notice, target, error);
      return;
    }
    this.issued.set(key, node.address);
    const seq = `${notice.inboxSeq}:${parseSeq(node.labels[LIVENESS_PROGRESS_SEQ])}`;
    if (notice.kind === "nudge" && this.observedSeq.get(node.address) === seq && this.idleSince.has(node.address)) {
      this.idleSince.set(node.address, this.now());
    }
    const written = await hcRunAsync(["label", node.address, `${label}=${value}`], {
      env: this.env, timeout: 8000, signal,
    });
    if (signal.aborted) return;
    const failure = parseHcCliResult(written).error;
    if (failure) this.recordFailure(notice, node.address, `label failed: ${failure}`);
  }

  private recordFailure(notice: Notice, target: string, error: string): void {
    const { kind, node: { address }, inboxSeq } = notice;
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
