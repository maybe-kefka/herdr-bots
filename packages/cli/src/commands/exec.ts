import type { Command } from "commander";
import { DEFAULT_HINT_INTERVAL_SEC, startJob, exitCodeFor, formatExitLabel, listJobs, readJobLog, waitForJob, executeStopJob, executeHintJob, readJobRecord, type JobRecord } from "@herdr-bots/bots/runner";
import type { BotsPaths } from "@herdr-bots/bots/types";
import { addWorkspaceOption, workspaceHomeOpts } from "../cli-helpers.js";
import { resolveBotsPaths } from "@herdr-bots/bots/workspace";

const DEFAULT_WAIT_TIMEOUT_SEC = 180;

function pathsFrom(opts: Record<string, unknown>): BotsPaths {
  return resolveBotsPaths(workspaceHomeOpts({
    home: typeof opts.home === "string" ? opts.home : undefined,
    global: Boolean(opts.global),
  }));
}

function parseTimeout(raw: unknown): number {
  if (raw === undefined) return DEFAULT_WAIT_TIMEOUT_SEC;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`Invalid --timeout "${String(raw)}": expected a non-negative number of seconds (0 waits indefinitely).`);
  }
  return value;
}

function parseHintIntervalValue(raw: unknown, flag: string): number {
  const text = String(raw).trim();
  if (!/^\d+$/.test(text)) {
    throw new Error(`Invalid ${flag} "${text}": expected a non-negative integer number of seconds (0 disables).`);
  }
  const value = Number(text);
  if (!Number.isSafeInteger(value)) throw new Error(`Invalid ${flag} "${text}": number is too large.`);
  return value;
}

function parseHintInterval(raw: unknown): number {
  if (raw === undefined) return DEFAULT_HINT_INTERVAL_SEC;
  return parseHintIntervalValue(raw, "--hint-interval");
}

function parseTail(raw: unknown): number | undefined {
  if (raw === undefined) return undefined;
  const text = String(raw).trim();
  if (!/^\d+$/.test(text)) {
    throw new Error(`Invalid --tail "${text}": expected a non-negative integer.`);
  }
  const value = Number(text);
  if (!Number.isSafeInteger(value)) throw new Error(`Invalid --tail "${text}": number is too large.`);
  return value;
}

function emitJobSummary(job: JobRecord, prefix: string): void {
  const error = job.error ? ` error=${job.error}` : "";
  const notify = job.notifyError ? ` notify_error=${job.notifyError}` : "";
  console.log(`${prefix} ${job.jobId} name=${job.name} status=${job.status} exit=${formatExitLabel(job)} log=${job.logFile}${error}${notify}`);
}

async function runStart(passthrough: string[], opts: Record<string, unknown>): Promise<void> {
  if (!passthrough.length) {
    throw new Error("Missing command: pass `bots exec [options] -- <cmd...>`.");
  }
  const paths = pathsFrom(opts);
  const timeoutSec = parseTimeout(opts.timeout);
  const hintIntervalSec = parseHintInterval(opts.hintInterval);
  const started = startJob(paths, {
    name: typeof opts.name === "string" ? opts.name : undefined,
    cwd: typeof opts.cwd === "string" ? opts.cwd : undefined,
    scope: typeof opts.scope === "string" ? opts.scope : undefined,
    hintIntervalSec,
    argv: passthrough,
  });
  if (opts.wait) {
    const result = await waitForJob(paths, started.jobId, timeoutSec);
    const payload = { ...result.record, timedOut: result.timedOut, logTail: result.logTail };
    if (opts.json) {
      console.log(JSON.stringify(payload));
    } else {
      emitJobSummary(result.record, result.timedOut ? "waiting-timeout" : "finished");
      if (result.timedOut) {
        console.error(`bots: timed out waiting for job ${result.record.jobId}; it is still running (log=${result.record.logFile}).`);
      }
      if (result.logTail) process.stdout.write(result.logTail.endsWith("\n") ? result.logTail : `${result.logTail}\n`);
    }
    process.exitCode = result.timedOut ? 124 : exitCodeFor(result.record);
    return;
  }
  const latest = readJobRecord(paths.jobsDir, started.jobId) ?? started;
  if (opts.json) {
    console.log(JSON.stringify(latest));
  } else {
    emitJobSummary(latest, "started");
  }
}

function reportLivenessAwareList(paths: BotsPaths, opts: Record<string, unknown>): void {
  const jobs = listJobs(paths, { all: Boolean(opts.all) });
  if (opts.json) {
    console.log(JSON.stringify(jobs));
    return;
  }
  if (!jobs.length) {
    console.log("No jobs.");
    return;
  }
  for (const job of jobs) emitJobSummary(job, job.startedAt);
}

function reportLog(paths: BotsPaths, jobId: string, opts: Record<string, unknown>): void {
  const tail = parseTail(opts.tail);
  const result = readJobLog(paths, jobId, tail);
  if (opts.json) {
    console.log(JSON.stringify({ jobId: result.jobId, logFile: result.logFile, tail: tail ?? null, content: result.content }));
    return;
  }
  process.stdout.write(result.content);
}

function reportCommandError(error: unknown, jobId: string, opts: Record<string, unknown>): void {
  const message = error instanceof Error ? error.message : String(error);
  if (opts.json) console.log(JSON.stringify({ ok: false, jobId, error: message }));
  else console.error(`bots: ${message}`);
  process.exitCode = 1;
}

async function reportStop(paths: BotsPaths, jobId: string, opts: Record<string, unknown>): Promise<void> {
  try {
    const result = await executeStopJob(paths, jobId);
    if (opts.json) console.log(JSON.stringify(result));
    else console.log(`stopped ${result.jobId} status=${result.status}`);
  } catch (error) {
    reportCommandError(error, jobId, opts);
  }
}

function reportHint(paths: BotsPaths, jobId: string, opts: Record<string, unknown>): void {
  try {
    if (opts.interval === undefined) {
      throw new Error("Missing --interval <sec>: pass a non-negative integer number of seconds (0 disables).");
    }
    const intervalSec = parseHintIntervalValue(opts.interval, "--interval");
    const record = executeHintJob(paths, jobId, intervalSec);
    if (opts.json) console.log(JSON.stringify(record));
    else console.log(`hint ${record.jobId} interval=${record.hintIntervalSec}s updatedAt=${record.hintUpdatedAt ?? "null"}`);
  } catch (error) {
    reportCommandError(error, jobId, opts);
  }
}

export function registerExecCommand(program: Command, passthrough: string[]): void {
  const exec = program.command("exec")
    .description("Run a managed background command with live logs, atomic metadata and automatic terminal cleanup")
    .option("--name <name>", "Human-readable job name used in ls and the [JOB] notification")
    .option("--cwd <dir>", "Working directory for the command (defaults to the current directory)")
    .option("--scope <scope>", "Scope label recorded on metadata and hc terminal labels")
    .option("--hint-interval <sec>", "Seconds between [JOB_HINT] reminders while running (default 300, 0 disables)")
    .option("--wait", "Wait for the job to finish, then relay its exit code and a log summary")
    .option("--timeout <sec>", "With --wait: seconds before returning 124 (default 180, 0 waits indefinitely)")
    .option("--json", "Print structured JSON receipts")
    .action(async (_opts: Record<string, unknown>, command: Command) => {
      await runStart(passthrough, command.optsWithGlobals());
    });
  addWorkspaceOption(exec, "Explicit workspace directory");

  const ls = exec.command("ls")
    .description("List running and recent jobs (use --all for every stored record)")
    .option("--all", "Include every stored record regardless of the recent window (24h)")
    .option("--json", "Print a JSON array of job records")
    .action((_opts: Record<string, unknown>, command: Command) => {
      const opts = command.optsWithGlobals();
      reportLivenessAwareList(pathsFrom(opts), opts);
    });
  addWorkspaceOption(ls, "Explicit workspace directory");

  const log = exec.command("log <job-id>")
    .description("Print the complete saved log for a job, or the last N lines with --tail")
    .option("--tail <n>", "Print only the last N lines")
    .option("--json", "Print a structured JSON result")
    .action((jobId: string, _opts: Record<string, unknown>, command: Command) => {
      const opts = command.optsWithGlobals();
      reportLog(pathsFrom(opts), jobId, opts);
    });
  addWorkspaceOption(log, "Explicit workspace directory");

  const stop = exec.command("stop <job-id>")
    .description("Stop a running job owned by the current local terminal (ownership checks and termination)")
    .option("--json", "Print a structured JSON result")
    .action(async (jobId: string, _opts: Record<string, unknown>, command: Command) => {
      const opts = command.optsWithGlobals();
      await reportStop(pathsFrom(opts), jobId, opts);
    });
  addWorkspaceOption(stop, "Explicit workspace directory");

  const hint = exec.command("hint <job-id>")
    .description("Adjust the [JOB_HINT] reminder interval for a running job owned by the current local terminal")
    .option("--interval <sec>", "Seconds between reminders (0 disables)")
    .option("--json", "Print the updated job record as JSON")
    .action((jobId: string, _opts: Record<string, unknown>, command: Command) => {
      const opts = command.optsWithGlobals();
      reportHint(pathsFrom(opts), jobId, opts);
    });
  addWorkspaceOption(hint, "Explicit workspace directory");
}
