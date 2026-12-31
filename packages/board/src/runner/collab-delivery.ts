import type { CollabReceipt, CollabSubmission } from "@herdr-bots/bots/runner";
import type { WorkerReport } from "@herdr-bots/collab/task-workers";
import { submitWorkerDelivery } from "@herdr-bots/collab/worker-delivery";
import { runtimeEntries } from "../config/runtime-entries.js";

export function submitCollabDelivery(submission: CollabSubmission & { report?: WorkerReport }): CollabReceipt {
  return submitWorkerDelivery(submission, { entry: runtimeEntries().boardEntry });
}
