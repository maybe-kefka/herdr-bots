import type { BoardItem } from "@herdr-bots/protocol/types";
import { formatRunStalled, RunStallTracker } from "../execution/liveness-run.js";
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
  parseSeq,
  type LivenessTerminal,
} from "../execution/liveness-state.js";

export const DEFAULT_LIVENESS_IDLE_DEBOUNCE_MS = 5000;
export const DEFAULT_LIVENESS_CHECK_INTERVAL_MS = 1000;

type LivenessNoticeKind = "nudge" | "stalled" | "crashed" | "run_stalled";

interface LivenessDiagnostic {
  kind: LivenessNoticeKind;
  address: string;
  target: string;
  inboxSeq: number;
  error: string;
  at: string;
}

export interface LivenessNotice {
  key: string;
  node: LivenessTerminal;
  kind: LivenessNoticeKind;
  target: string;
  inboxSeq: number;
  text: string;
  label: string;
  value: string;
}

function formatHarnessNudge(scope: string): string {
  return `[HARNESS_NUDGE] scope=${scope} | 你已结束当前轮次但尚未向 owner 回报或交棒，请调用 bots reply（或 bots send）回报结果或阻塞原因。`;
}

function formatStalled(scope: string, address: string): string {
  return `[STALLED] scope=${scope} target=${address} | 子代理在提醒后仍未回报，当前处于 idle，请检查 hc read ${address} 或用 bots send 介入。`;
}

function formatCrashed(scope: string, address: string, exit: string): string {
  return `[CRASHED] scope=${scope} target=${address} exit=${exit} | 子代理在回报前已退出/异常，请检查并处理。`;
}

export class LivenessDecider {
  private readonly idleSince = new Map<string, number>();
  private readonly observedSeq = new Map<string, string>();
  private readonly issued = new Map<string, string>();
  private readonly failed = new Map<string, string>();
  private readonly diagnostics = new Map<string, LivenessDiagnostic>();
  private readonly runStalls: RunStallTracker;

  constructor(private readonly idleDebounceMs: number) {
    this.runStalls = new RunStallTracker(idleDebounceMs);
  }

  tracking(): Array<{ address: string; since: string }> {
    return [...this.idleSince.entries()].map(([address, since]) => ({
      address,
      since: new Date(since).toISOString(),
    }));
  }

  diagnosticsSnapshot(): LivenessDiagnostic[] {
    return [...this.diagnostics.values()];
  }

  isDuplicate(key: string): boolean {
    return this.issued.has(key) || this.failed.has(key);
  }

  recordIssued(notice: LivenessNotice, now: number): void {
    const address = notice.node.address;
    this.issued.set(notice.key, address);
    const seq = `${notice.inboxSeq}:${parseSeq(notice.node.labels[LIVENESS_PROGRESS_SEQ])}`;
    if (notice.kind === "nudge" && this.observedSeq.get(address) === seq && this.idleSince.has(address)) {
      this.idleSince.set(address, now);
    }
  }

  recordFailure(
    notice: LivenessNotice,
    target: string,
    error: string,
    options: { markFailed: boolean },
  ): string | null {
    const { kind, node: { address }, inboxSeq } = notice;
    if (options.markFailed) this.failed.set(notice.key, address);
    const key = `${kind}:${address}:${inboxSeq}:${target}`;
    const existing = this.diagnostics.get(key);
    this.diagnostics.set(key, {
      kind, address, target, inboxSeq, error, at: new Date().toISOString(),
    });
    if (!existing || existing.error !== error) {
      return `[liveness] ${kind} delivery to ${target} for ${address} failed: ${error}`;
    }
    return null;
  }

  decide(terminals: LivenessTerminal[], items: BoardItem[], now: number): LivenessNotice[] {
    const notices: LivenessNotice[] = [];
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
}
