import {
  executeReply as reply, executeSend as send, type ReplyOptions, type ReplyReceipt, type SendOptions, type SendReceipt,
} from "@herdr-bots/bots/runner";
import { prepareWorkerReport, resolveWorkerReply, workerReplyTarget } from "@herdr-bots/collab/worker-reply";
import { submitCollabDelivery } from "./collab-delivery.js";
import { isInfrastructureTerminal } from "./collab-hc.js";

export type { ReplyOptions, ReplyReceipt, SendOptions, SendReceipt } from "@herdr-bots/bots/runner";

export function executeReply(options: ReplyOptions): ReplyReceipt {
  const workerReply = resolveWorkerReply(process.env.HC_TERMINAL_ID, process.env);
  // The original binding survives handoff and takes precedence over mutable routing labels.
  return reply({ ...options, to: workerReplyTarget(workerReply, options.to) }, {
    isProtected: isInfrastructureTerminal,
    prepareReply({ self, target, kind, body }) {
      const prepared = prepareWorkerReport(workerReply, {
        selfAddress: self.address, targetAddress: target.address, kind, body,
      });
      return {
        prefix: prepared.prefix,
        submit: submission => submitCollabDelivery(prepared.submit(submission)),
      };
    },
  });
}

export function executeSend(options: SendOptions): SendReceipt {
  return send(options, isInfrastructureTerminal);
}
