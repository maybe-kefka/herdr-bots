import type { JobRecord } from "./exec-job-store.js";

export function cleanTerminalId(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed || null;
}

export function isRemote(value: string): boolean {
  return value.includes("/");
}

export function positivePid(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : null;
}

export function validateOwnership(record: JobRecord, caller: string | null, action = "stop"): string {
  if (!caller) {
    throw new Error(`HC_TERMINAL_ID is required to ${action} job ${record.jobId}; only the owning terminal may ${action} a job.`);
  }
  if (isRemote(caller)) {
    throw new Error(`Refusing to ${action} job ${record.jobId}: caller terminal ${caller} is remote.`);
  }
  const owner = cleanTerminalId(record.owner);
  if (!owner) {
    throw new Error(`Refusing to ${action} job ${record.jobId}: no recorded owner.`);
  }
  if (isRemote(owner)) {
    throw new Error(`Refusing to ${action} job ${record.jobId}: owner ${owner} is remote.`);
  }
  if (owner !== caller) {
    throw new Error(`Refusing to ${action} job ${record.jobId}: job belongs to ${owner}, not ${caller}.`);
  }
  return owner;
}
