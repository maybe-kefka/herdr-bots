import { inspectTaskWorker, newEventId, taskWorkerContextFromEnv } from "../board/store/collab.js";
import {
  executeReply as reply, executeSend as send, type ReplyOptions, type ReplyReceipt, type SendOptions, type SendReceipt,
} from "./collab-core.js";
import { submitCollabDelivery } from "./collab-delivery.js";
import { isInfrastructureTerminal } from "./collab-hc.js";

export type { ReplyOptions, ReplyReceipt, SendOptions, SendReceipt } from "./collab-core.js";

export function executeReply(options: ReplyOptions): ReplyReceipt {
  return reply(options, {
    isProtected: isInfrastructureTerminal,
    prepareReply({ self, target, kind, body }) {
      const worker = taskWorkerContextFromEnv(self.address);
      if (!worker) return;
      const binding = inspectTaskWorker(worker);
      if (!binding) return;
      const starter = binding.worker.reportToTerminalId?.trim();
      if (!starter) throw new Error("Worker binding has no starter report target; refusing to report.");
      if (starter !== target.address) {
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
