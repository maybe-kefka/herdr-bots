import type { CollabSubmission } from "@herdr-bots/bots/runner";
import { newEventId } from "../task/records.js";
import { inspectTaskWorker } from "../task/reports.js";
import {
  taskWorkerContextFromEnv, type TaskWorkerBinding, type TaskWorkerEnvContext, type WorkerReport,
} from "../task/workers.js";

interface WorkerReplyContext {
  readonly worker: TaskWorkerEnvContext;
  readonly binding: TaskWorkerBinding;
  readonly starter: string;
}

interface WorkerReportInput {
  readonly selfAddress: string;
  readonly targetAddress: string;
  readonly kind: "result" | "blocked";
  readonly body: string;
}

interface WorkerSubmission extends CollabSubmission {
  readonly report: WorkerReport & { readonly eventId: string };
}

interface WorkerReportPreparation {
  readonly prefix: string;
  readonly report: WorkerReport & { readonly eventId: string };
  submit(submission: CollabSubmission): WorkerSubmission;
}

export function resolveWorkerReply(
  terminalId: string | null | undefined,
  env: NodeJS.ProcessEnv = process.env,
): WorkerReplyContext {
  const worker = taskWorkerContextFromEnv(terminalId, env);
  const binding = inspectTaskWorker(worker);
  if (!worker || !binding) throw new Error("board reply requires a bound Worker. Use bots reply for ordinary delegation.");
  const starter = binding.worker.reportToTerminalId?.trim();
  if (!starter) throw new Error("Worker binding has no starter report target; refusing to report.");
  return { worker, binding, starter };
}

export function workerReplyTarget(context: WorkerReplyContext, to: string | undefined): string {
  return to?.trim() || context.starter;
}

export function prepareWorkerReport(context: WorkerReplyContext, input: WorkerReportInput): WorkerReportPreparation {
  // The original binding survives handoff and takes precedence over mutable routing labels.
  if (input.selfAddress !== context.worker.terminalId || context.starter !== input.targetAddress) {
    throw new Error(`Worker may only report [RESULT]/[BLOCKED] to its starter (${context.starter}).`);
  }
  const eventId = newEventId();
  const report = {
    worker: context.worker,
    workerId: context.binding.worker.id,
    ownerEpoch: context.binding.worker.ownerEpoch,
    outcome: input.kind,
    body: input.body,
    eventId,
  };
  return {
    prefix: `task_id=${context.binding.task.id} | event_id=${eventId} | `,
    report,
    submit: submission => ({ ...submission, report }),
  };
}
