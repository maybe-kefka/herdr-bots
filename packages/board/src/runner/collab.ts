import { newEventId } from "@herdr-bots/collab/tasks";
import { inspectTaskWorker, taskWorkerContextFromEnv } from "@herdr-bots/collab/task-workers";
import {
  executeReply as reply, executeSend as send, type ReplyOptions, type ReplyReceipt, type SendOptions, type SendReceipt,
} from "@herdr-bots/bots/runner";
import { submitCollabDelivery } from "./collab-delivery.js";
import { isInfrastructureTerminal } from "./collab-hc.js";

export type { ReplyOptions, ReplyReceipt, SendOptions, SendReceipt } from "@herdr-bots/bots/runner";

export function executeReply(options: ReplyOptions): ReplyReceipt {
  const worker = taskWorkerContextFromEnv(process.env.HC_TERMINAL_ID);
  const binding = inspectTaskWorker(worker);
  if (!worker || !binding) throw new Error("board reply requires a bound Worker. Use bots reply for ordinary delegation.");
  const starter = binding.worker.reportToTerminalId?.trim();
  if (!starter) throw new Error("Worker binding has no starter report target; refusing to report.");
  // The original binding survives handoff and takes precedence over mutable routing labels.
  return reply({ ...options, to: options.to?.trim() || starter }, {
    isProtected: isInfrastructureTerminal,
    prepareReply({ self, target, kind, body }) {
      if (self.address !== worker.terminalId || starter !== target.address) {
        throw new Error(`Worker may only report [RESULT]/[BLOCKED] to its starter (${starter}).`);
      }
      const eventId = newEventId();
      const report = {
        worker, workerId: binding.worker.id, ownerEpoch: binding.worker.ownerEpoch, outcome: kind, body, eventId,
      };
      return {
        prefix: `task_id=${binding.task.id} | event_id=${eventId} | `,
        submit: submission => submitCollabDelivery({ ...submission, report }),
      };
    },
  });
}

export function executeSend(options: SendOptions): SendReceipt {
  return send(options, isInfrastructureTerminal);
}
