import type { BotsPaths } from "../types.js";
import { isValidJobId } from "./exec-job-store.js";

export interface StopJobResult {
  jobId: string;
  stopped: boolean;
  previousStatus: string;
  status: string;
  exitCode: number | null;
  signal: string | null;
}

/**
 * Stop hook reserved for ticket 04. Ownership checks (current HC_TERMINAL_ID must
 * match the recorded job owner, local only) and graceful termination belong to
 * that implementation; this ticket never reports a successful stop.
 */
export async function executeStopJob(_paths: BotsPaths, jobId: string): Promise<StopJobResult> {
  if (!isValidJobId(jobId)) throw new Error(`Invalid job id: ${jobId}`);
  throw new Error(`bots exec stop for job ${jobId} is not available in this build (reserved for the stop ticket).`);
}
