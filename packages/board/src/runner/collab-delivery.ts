import type { TerminalReceipt } from "@herdr-bots/hc/delivery";
import { isRecord } from "@herdr-bots/protocol/types";
import { confirmTaskWorkerReply, inspectTaskWorker, isWorkerReport, recordTaskWorkerReply, type WorkerReport } from "@herdr-bots/collab/task-workers";
import { digestDeliveryId } from "@herdr-bots/collab/task-context";
import {
  confirmCollabDelivery as confirm, submitCollabDelivery as submit, type CollabReceipt, type CollabSubmission,
  collabContext, collabReceipt, INBOX_SEQ, parseSeq, updateProgressState,
} from "@herdr-bots/bots/runner";
import { waitForTerminalDelivery } from "@herdr-bots/hc/delivery";
import { commitDelivery, enqueueDelivery } from "@herdr-bots/collab/queue";
import { publishDeliveries } from "@herdr-bots/collab/delivery";
import { runtimeEntries } from "../config/runtime-entries.js";

type Submission = CollabSubmission & { report?: WorkerReport };

export function submitCollabDelivery(submission: Submission): CollabReceipt {
  const { report, self, target, state } = submission;
  if (!report?.eventId) return submit(submission);
  const { home } = report.worker;
  const context = collabContext(submission, report);
  const original = { kind: "worker", target: target.address, message: submission.message, context, sender: self.address };
  const eventId = report.eventId;
  const id = commitDelivery(home, () => {
    const binding = inspectTaskWorker(report.worker);
    // After handoff an archived Worker retains only the ordinary starter route (ADR 0001).
    if (!binding || binding.worker.id !== report.workerId || binding.worker.reportToTerminalId !== target.address) {
      throw new Error("Worker binding changed before publication");
    }
    if (binding.task.ownerEpoch !== report.ownerEpoch) return null;
    if (binding.task.status === "done") throw new Error("Task is already done");
    const digestId = digestDeliveryId(eventId);
    const confirmation = {
      workerId: report.workerId, ownerEpoch: report.ownerEpoch, starter: target.address,
      eventId: report.eventId, digestId, superseded: false,
    };
    // The Task commit accepts the report before a digest reaches the starter's terminal.
    if (target.kind === "agent" && recordTaskWorkerReply({ ...report.worker, confirmation }, report.outcome, report.body)) {
      enqueueDelivery(home, digestId, original);
      return digestId;
    }
    enqueueDelivery(home, eventId, original);
    return eventId;
  });
  if (!id) return submit(submission);
  if (id !== eventId) {
    if (state) {
      try {
        const sender = updateProgressState(self.address, state, parseSeq(self.labels[INBOX_SEQ]));
        if (sender.labelError) throw sender.labelError;
      } catch (error) { console.error(`Warning: report queued, but updating sender progress failed: ${error}`); }
    }
    return { status: "queued", id, progressSeq: null, targetInboxSeq: null };
  }
  publishDeliveries(home, process.env, {
    target: target.address, until: id, entry: runtimeEntries().boardEntry,
  });
  return collabReceipt(waitForTerminalDelivery(home, id), context);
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
