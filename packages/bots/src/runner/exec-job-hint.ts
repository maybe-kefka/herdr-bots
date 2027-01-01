import type { BotsPaths } from "../types.js";
import { cleanTerminalId, validateOwnership } from "./exec-job-owner.js";
import {
  isValidJobId,
  readJobRecord,
  withJobLock,
  writeJobRecord,
  type JobRecord,
} from "./exec-job-store.js";

function validateInterval(intervalSec: number): void {
  if (!Number.isSafeInteger(intervalSec) || intervalSec < 0) {
    throw new Error(`Invalid hint interval "${String(intervalSec)}": expected a non-negative integer number of seconds (0 disables).`);
  }
}

function requireHintable(record: JobRecord, caller: string | null): void {
  validateOwnership(record, caller, "adjust hints for");
  if (record.status !== "running") {
    throw new Error(`Job ${record.jobId} is already ${record.status}; cannot adjust hint interval.`);
  }
}

export function executeHintJob(
  paths: BotsPaths,
  jobId: string,
  intervalSec: number,
  options: { env?: NodeJS.ProcessEnv; now?: () => Date } = {},
): JobRecord {
  const env = options.env ?? process.env;
  const now = options.now ?? (() => new Date());
  if (!isValidJobId(jobId)) throw new Error(`Invalid job id: ${jobId}`);
  validateInterval(intervalSec);
  const caller = cleanTerminalId(env.HC_TERMINAL_ID);
  const initial = readJobRecord(paths.jobsDir, jobId);
  if (!initial) throw new Error(`Job not found: ${jobId}`);
  requireHintable(initial, caller);
  return withJobLock(paths.jobsDir, jobId, () => {
    const current = readJobRecord(paths.jobsDir, jobId);
    if (!current) throw new Error(`Job not found: ${jobId}`);
    requireHintable(current, caller);
    const updated: JobRecord = {
      ...current,
      hintIntervalSec: intervalSec,
      hintUpdatedAt: now().toISOString(),
    };
    writeJobRecord(paths.jobsDir, updated);
    return updated;
  });
}
