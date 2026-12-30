import type { TerminalReceipt } from "@herdr-bots/hc/delivery";
import {
  confirmTaskWorkerReply, digestDeliveryId, isRecord, recordTaskWorkerReply, type TaskWorkerEnvContext,
} from "../store/collab.js";
import {
  confirmCollabDelivery as confirm, submitCollabDelivery as submit, type CollabReceipt, type CollabSubmission,
  INBOX_SEQ, parseSeq, updateProgressState,
} from "@herdr-bots/bots/runner";
import { withRuntimeEntries } from "@herdr-bots/bots/config";
import { runtimeEntries } from "../config/runtime-entries.js";

interface WorkerReport {
  worker: TaskWorkerEnvContext;
  workerId: string;
  eventId?: string;
  ownerEpoch: number;
  outcome: "result" | "blocked";
  body: string;
}

type Submission = CollabSubmission & { report?: WorkerReport };

export function submitCollabDelivery(submission: Submission): CollabReceipt {
  const { report, self, target, state } = submission;
  if (report?.eventId && target.kind === "agent" && (state === "blocked" || state === "replied")) {
    const digestId = digestDeliveryId(report.eventId);
    const confirmation = {
      workerId: report.workerId, ownerEpoch: report.ownerEpoch, starter: target.address,
      eventId: report.eventId, digestId, superseded: false,
    };
    // The Task commit accepts the report before a digest reaches the starter's terminal.
    if (recordTaskWorkerReply({ ...report.worker, confirmation }, report.outcome, report.body)) {
      try {
        const sender = updateProgressState(self.address, state, parseSeq(self.labels[INBOX_SEQ]));
        if (sender.labelError) throw sender.labelError;
      } catch (error) { console.error(`Warning: report queued, but updating sender progress failed: ${error}`); }
      return { status: "queued", id: digestId, progressSeq: null, targetInboxSeq: null };
    }
  }
  const entries = runtimeEntries();
  return withRuntimeEntries({ ...entries, botsEntry: entries.boardEntry }, () => submit(submission, report));
}

function isWorkerReport(report: unknown, from: unknown): report is WorkerReport {
  return isRecord(report) && isRecord(report.worker) && report.worker.terminalId === from &&
    typeof report.worker.home === "string" && typeof report.worker.taskId === "string" &&
    (report.eventId === undefined || typeof report.eventId === "string") &&
    typeof report.workerId === "string" && typeof report.ownerEpoch === "number" && typeof report.body === "string" &&
    (report.outcome === "blocked" || report.outcome === "result");
}

export async function confirmCollabDelivery(result: TerminalReceipt, context: unknown): ReturnType<typeof confirm> {
  if (result.status !== "delivered" || !isRecord(context)) return;
  const { report } = context;
  if (report === undefined) return confirm(result, context);
  if (!isWorkerReport(report, context.from)) return;
  return confirm(result, context, {
    step: "updating Worker timeline",
    async run(superseded) {
      const confirmation = {
        workerId: report.workerId, ownerEpoch: report.ownerEpoch, starter: result.target, superseded,
        eventId: report.eventId, deliveredAt: result.deliveredAt, deliveredTurn: result.deliveredTurn,
      };
      await confirmTaskWorkerReply({ ...report.worker, confirmation }, report.outcome, report.body);
    },
  });
}
