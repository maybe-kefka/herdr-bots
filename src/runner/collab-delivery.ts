import { lstatSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { submitTerminalDelivery, type TerminalReceipt } from "../board/hc/terminal-delivery.js";
import {
  confirmTaskWorkerReply, digestDeliveryId, isRecord, recordTaskWorkerReply, type TaskWorkerEnvContext,
} from "../board/store/collab.js";
import { runtimeEntries } from "../config/runtime-entries.js";
import { findHomeDir } from "../workspace/paths.js";
import {
  incrementInboxSeq, INBOX_SEQ, parseSeq, PROGRESS_SEQ, updateProgressState, type HcTerminalDetail,
} from "./collab-hc.js";

interface CollabContext {
  kind: "collab";
  from: string;
  inbox: number;
  progress: number;
  targetInbox: number;
  state: "replied" | "blocked" | "sent" | null;
  report?: {
    worker: TaskWorkerEnvContext;
    workerId: string;
    eventId?: string;
    ownerEpoch: number;
    outcome: "result" | "blocked";
    body: string;
  };
}

interface Confirmation {
  progressSeq: number | null;
  targetInboxSeq: number;
  warnings: string[];
}

export type CollabReceipt =
  | { status: "queued"; id: string; progressSeq: null; targetInboxSeq: null }
  | { status?: never; progressSeq: number | null; targetInboxSeq: number };

// Standalone hc sessions can collaborate without initializing a workspace in their cwd.
function temporaryHome(): string {
  const uid = process.getuid?.();
  const dir = join(tmpdir(), `herdr-bots-deliveries-${uid ?? "user"}`);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const stat = lstatSync(dir);
  if (!stat.isDirectory() || (uid !== undefined && (stat.uid !== uid || (stat.mode & 0o077)))) {
    throw new Error("Unsafe temporary delivery directory");
  }
  return dir;
}

interface CollabSubmission {
  self: HcTerminalDetail;
  target: HcTerminalDetail;
  message: string;
  state: CollabContext["state"];
  report?: CollabContext["report"];
}

export function submitCollabDelivery({ self, target, message, state, report }: CollabSubmission): CollabReceipt {
  const context: CollabContext = {
    kind: "collab", from: self.address, state, report,
    inbox: parseSeq(self.labels[INBOX_SEQ]), progress: parseSeq(self.labels[PROGRESS_SEQ]),
    targetInbox: parseSeq(target.labels[INBOX_SEQ]),
  };
  if (report?.eventId && target.kind === "agent" && (state === "blocked" || state === "replied")) {
    const id = digestDeliveryId(report.eventId);
    const confirmation = {
      workerId: report.workerId, ownerEpoch: report.ownerEpoch, starter: target.address,
      eventId: report.eventId, digestId: id, superseded: false,
    };
    // The Task commit accepts the report. There is no terminal holder or target inbox receipt yet.
    if (recordTaskWorkerReply({ ...report.worker, confirmation }, report.outcome, report.body)) {
      try {
        const sender = updateProgressState(self.address, state, context.inbox);
        if (sender.labelError) throw sender.labelError;
      } catch (error) { console.error(`Warning: report queued, but updating sender progress failed: ${error}`); }
      return { status: "queued", id, progressSeq: null, targetInboxSeq: null };
    }
  }
  const result = submitTerminalDelivery({
    home: findHomeDir()?.home ?? temporaryHome(), entry: runtimeEntries().botsEntry, sender: self.address,
    target: target.address, pinned: true, message, context,
  });
  if (result.status === "queued") {
    return { status: result.status, id: result.id, progressSeq: null, targetInboxSeq: null };
  }
  if (result.status !== "delivered") {
    throw new Error(`Delivery ${result.id} (${result.status}): ${result.error}`);
  }
  const confirmation = result.confirmation;
  if (!isRecord(confirmation) || typeof confirmation.targetInboxSeq !== "number" ||
    !(confirmation.progressSeq === null || typeof confirmation.progressSeq === "number") ||
    !Array.isArray(confirmation.warnings)) {
    console.error(`Warning: message delivered, but label details unavailable for ${result.id}`);
    return { progressSeq: state ? Math.max(context.inbox, context.progress, 1) : null, targetInboxSeq: context.targetInbox + 1 };
  }
  const progressSeq = confirmation.progressSeq;
  const targetInboxSeq = confirmation.targetInboxSeq;
  const warnings = confirmation.warnings;
  for (const warning of warnings) console.error(warning);
  return { progressSeq, targetInboxSeq };
}

function isCollabContext(value: unknown): value is CollabContext {
  if (!isRecord(value) || value.kind !== "collab" || typeof value.from !== "string" ||
    typeof value.inbox !== "number" || typeof value.progress !== "number" || typeof value.targetInbox !== "number" ||
    !(value.state === "replied" || value.state === "blocked" || value.state === "sent" || value.state === null)) return false;
  const report = value.report;
  if (report === undefined) return true;
  return isRecord(report) && isRecord(report.worker) && report.worker.terminalId === value.from &&
    typeof report.worker.home === "string" && typeof report.worker.taskId === "string" &&
    (report.eventId === undefined || typeof report.eventId === "string") &&
    typeof report.workerId === "string" && typeof report.ownerEpoch === "number" && typeof report.body === "string" &&
    (report.outcome === "blocked" || report.outcome === "result");
}

// Only the holder mutates labels and the timeline. A failed bookkeeping step cannot undo hc send.
export async function confirmCollabDelivery(result: TerminalReceipt, context: unknown): Promise<Confirmation | undefined> {
  if (result.status !== "delivered" || !isCollabContext(context)) return;
  const { from, inbox, progress, targetInbox, state, report } = context;
  const warnings: string[] = [];
  function warn(step: string, error: unknown) {
    warnings.push(`Warning: message delivered, but ${step} failed: ${error instanceof Error ? error.message : error}`);
  }
  function bestEffort<T>(step: string, fn: () => T, fallback: T): T {
    try { return fn(); } catch (error) {
      warn(step, error);
      return fallback;
    }
  }
  const sender = state ? bestEffort("updating sender progress labels",
    () => updateProgressState(from, state, inbox), { progressSeq: Math.max(inbox, progress, 1), superseded: true }) : null;
  if (sender?.labelError) warn("updating sender progress labels", sender.labelError);
  const targetInboxSeq = bestEffort("updating target inbox sequence",
    () => incrementInboxSeq(result.target), targetInbox + 1);
  if (report) {
    const confirmation = {
      workerId: report.workerId, ownerEpoch: report.ownerEpoch, starter: result.target,
      superseded: sender?.superseded ?? false,
      eventId: report.eventId, deliveredAt: result.deliveredAt, deliveredTurn: result.deliveredTurn,
    };
    try {
      await confirmTaskWorkerReply({ ...report.worker, confirmation }, report.outcome, report.body);
    } catch (error) { warn("updating Worker timeline", error); }
  }
  return { progressSeq: sender?.progressSeq ?? null, targetInboxSeq, warnings };
}
