import { createHash } from "node:crypto";
import { deliveryStatus, enqueueDelivery } from "@herdr-bots/collab/queue";
import { withTaskLocks } from "@herdr-bots/collab/storage";
import { LivenessDecider, type LivenessNotice } from "@herdr-bots/collab/liveness";
import { OwnerNudges, publishNudge } from "@herdr-bots/collab/liveness-owner";
import { toTerminal } from "@herdr-bots/collab/liveness-state";
import type { LivenessPorts } from "@herdr-bots/collab/liveness-ports";
import type { BoardItem } from "@herdr-bots/protocol/types";
import { boardLivenessPorts } from "./liveness-ports.js";

const MAX_CONCURRENT_NOTICES = 4;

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
  private readonly ports: LivenessPorts;
  private readonly decider: LivenessDecider;
  private readonly ownerNudges: OwnerNudges;

  constructor(options: LivenessEngineOptions) {
    this.env = options.env;
    this.idleDebounceMs = options.idleDebounceMs;
    this.checkIntervalMs = options.checkIntervalMs;
    this.getWorkspaces = options.getWorkspaces;
    this.getTerminals = options.getTerminals;
    this.getItems = options.getItems;
    this.now = options.now ?? Date.now;
    this.logError = options.logError ?? ((message: string) => console.error(message));
    this.ports = boardLivenessPorts(options.env);
    this.decider = new LivenessDecider(options.idleDebounceMs);
    this.ownerNudges = new OwnerNudges(options.ownerIdleDebounceMs ?? options.idleDebounceMs, this.getWorkspaces, this.ports);
  }

  snapshot(): ReturnType<OwnerNudges["snapshot"]> & {
    idleDebounceMs: number;
    checkIntervalMs: number;
    tracking: ReturnType<LivenessDecider["tracking"]>;
    diagnostics: ReturnType<LivenessDecider["diagnosticsSnapshot"]>;
  } {
    return {
      idleDebounceMs: this.idleDebounceMs,
      checkIntervalMs: this.checkIntervalMs,
      tracking: this.decider.tracking(),
      ...this.ownerNudges.snapshot(),
      diagnostics: this.decider.diagnosticsSnapshot(),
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
    const { senders, targets: pendingTargets } = this.ports.pendingDeliveries(homes);
    const targets = new Set(pendingTargets);
    const terminals = rawTerminals.map(raw => toTerminal(raw, senders))
      .filter(terminal => terminal.address && !terminal.address.includes("/"));
    const items = this.getItems();
    for (const notice of this.decider.decide(terminals, items, this.now())) {
      // Re-evaluate overflow on the next snapshot so stale notices never queue behind busy terminals.
      if (this.inFlight.size >= MAX_CONCURRENT_NOTICES) break;
      const address = notice.node.address;
      // Serialize the send and its label per terminal, even when the inbox advances mid-flight.
      if (this.inFlight.has(address) || this.decider.isDuplicate(notice.key)) continue;
      const operation = this.deliver(notice).catch(error => {
        this.reportFailure(notice, notice.target, String(error), { markFailed: true });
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

  private async send(notice: LivenessNotice, signal: AbortSignal) {
    const { target, text, node } = notice;
    const homes = this.getWorkspaces();
    const home = homes.find(path => path === node.labels.home) ?? homes[0];
    if (notice.kind !== "nudge" || !home) {
      return this.ports.sendDirect(this.env, target, text, signal);
    }
    const id = "agent-" + createHash("sha256").update(notice.key).digest("hex");
    const status = await withTaskLocks(home, [], () => {
      const previous = deliveryStatus(home, id);
      if (!previous) enqueueDelivery(home, id, { target, message: text, context: { kind: "agentNudge", inbox: notice.inboxSeq } });
      return previous;
    }, signal);
    if (status === "delivered" || signal.aborted) return null;
    const result = await publishNudge(home, this.env, target, id, signal, this.ports);
    return result.status === "delivered" || result.status === "queued" ? null : result.error;
  }

  private async deliver(notice: LivenessNotice): Promise<void> {
    const { node, target, label, value } = notice;
    const { signal } = this.controller;
    const error = await this.send(notice, signal);
    if (signal.aborted) return;
    if (error) {
      this.reportFailure(notice, target, error, { markFailed: true });
      return;
    }
    this.decider.recordIssued(notice, this.now());
    const failure = await this.ports.writeLabel(this.env, node.address, `${label}=${value}`, signal);
    if (signal.aborted) return;
    if (failure) this.reportFailure(notice, node.address, `label failed: ${failure}`, { markFailed: false });
  }

  private reportFailure(
    notice: LivenessNotice,
    target: string,
    error: string,
    options: { markFailed: boolean },
  ): void {
    const message = this.decider.recordFailure(notice, target, error, options);
    if (message) this.logError(message);
  }
}
