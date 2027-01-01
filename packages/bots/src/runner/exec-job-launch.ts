import { spawn, spawnSync } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { basename, resolve } from "node:path";
import { hcAvailable } from "@herdr-bots/hc/cli";
import type { BotsPaths } from "../types.js";
import { runtimeEntries } from "../config/runtime-entries.js";
import {
  DEFAULT_HINT_INTERVAL_SEC,
  createJobId,
  ensureJobsDir,
  initJobLogFile,
  jobLogPath,
  jobMetaPath,
  readJobRecord,
  updateJobRecord,
  writeJobRecord,
  type JobRecord,
} from "./exec-job-store.js";

export interface StartJobOptions {
  name?: string;
  cwd?: string;
  scope?: string;
  hintIntervalSec?: number;
  argv: string[];
  env?: NodeJS.ProcessEnv;
}

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

function cleanSingleLine(value: string, label: string): string {
  const trimmed = value.trim();
  if (CONTROL_CHARS.test(trimmed)) throw new Error(`${label} must be a single line without control characters.`);
  return trimmed;
}

function optionalLabel(value: string | undefined, label: string): string | null {
  if (typeof value !== "string") return null;
  const cleaned = cleanSingleLine(value, label);
  return cleaned || null;
}

function commandName(argv: string[]): string {
  const base = basename(argv[0] ?? "").trim();
  if (!base) return "job";
  return base.slice(0, 64);
}

function wrapperPath(): string {
  return resolve(runtimeEntries().assetsRoot, "exec-job.mjs");
}

function hcTerminalName(jobId: string): string {
  return `job-${jobId}`.slice(0, 32);
}

function failureText(result: ReturnType<typeof spawnSync>): string {
  const stdout = typeof result.stdout === "string" ? result.stdout.trim() : "";
  const stderr = typeof result.stderr === "string" ? result.stderr.trim() : "";
  const combined = [stderr, stdout].filter(Boolean).join("\n");
  if (combined) {
    try {
      const parsed = JSON.parse(stdout) as { error?: { message?: string } | string };
      if (parsed && parsed.error) {
        const message = typeof parsed.error === "string" ? parsed.error : parsed.error.message;
        if (message) return message;
      }
    } catch {
      // Plain-text failure.
    }
    return combined;
  }
  return result.error ? result.error.message : `hc exited with status ${result.status}`;
}

function markLaunchFailed(jobsDir: string, jobId: string, message: string): JobRecord | null {
  return updateJobRecord(jobsDir, jobId, current => ({
    ...current,
    status: "failed",
    exitCode: null,
    signal: null,
    finishedAt: new Date().toISOString(),
    error: message,
    notified: false,
    notifyError: null,
  }));
}

function fallbackEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const next: NodeJS.ProcessEnv = { ...env };
  delete next.HC_TERMINAL_ID;
  return next;
}

export function startJob(paths: BotsPaths, options: StartJobOptions): JobRecord {
  const env = options.env ?? process.env;
  if (!options.argv.length) throw new Error("Missing command after --.");
  const cwd = resolve(options.cwd ?? process.cwd());
  if (!existsSync(cwd) || !statSync(cwd).isDirectory()) {
    throw new Error(`Working directory not found: ${cwd}`);
  }
  const argv = options.argv.map(part => String(part));
  if (!argv[0]?.trim()) throw new Error("Command cannot be empty.");
  const name = options.name !== undefined ? cleanSingleLine(options.name, "Job name") : commandName(argv);
  if (!name) throw new Error("Job name cannot be empty.");
  const scope = optionalLabel(options.scope, "Scope");
  const hintIntervalSec = options.hintIntervalSec ?? DEFAULT_HINT_INTERVAL_SEC;
  if (!Number.isSafeInteger(hintIntervalSec) || hintIntervalSec < 0) {
    throw new Error(`Invalid hintIntervalSec "${String(hintIntervalSec)}": expected a non-negative integer number of seconds.`);
  }
  const owner = optionalLabel(env.HC_TERMINAL_ID, "Owner terminal");
  const runId = optionalLabel(env.BOTS_TEAM_RUN_ID, "Team run id");
  const jobsDir = paths.jobsDir;
  ensureJobsDir(jobsDir);

  let jobId = createJobId();
  while (existsSync(jobMetaPath(jobsDir, jobId))) jobId = createJobId();
  const logFile = jobLogPath(jobsDir, jobId);
  initJobLogFile(logFile);
  const record: JobRecord = {
    jobId,
    name,
    cwd,
    argv,
    owner,
    scope,
    runId,
    hcTerminal: null,
    pid: null,
    supervisorPid: null,
    status: "running",
    exitCode: null,
    signal: null,
    startedAt: new Date().toISOString(),
    finishedAt: null,
    logFile,
    hintIntervalSec,
    lastHintAt: null,
    hintCount: 0,
    hintUpdatedAt: null,
  };
  writeJobRecord(jobsDir, record);

  const wrapper = wrapperPath();
  if (!existsSync(wrapper)) {
    const message = `Exec wrapper asset not found: ${wrapper}`;
    markLaunchFailed(jobsDir, jobId, message);
    throw new Error(`Failed to start job ${jobId}: ${message}`);
  }

  if (hcAvailable({ env, timeout: 2000 })) {
    return launchWithHc(paths, record, wrapper, env);
  }
  return launchDirect(paths, record, wrapper, env);
}

function launchWithHc(paths: BotsPaths, record: JobRecord, wrapper: string, env: NodeJS.ProcessEnv): JobRecord {
  const args = [
    "run", "--bg", "--rm", "--json", "--no-notify",
    "--name", hcTerminalName(record.jobId),
    "--cwd", record.cwd,
    "--label", "kind=job",
    "--label", `job=${record.jobId}`,
  ];
  if (record.owner) args.push("--label", `owner=${record.owner}`);
  if (record.scope) args.push("--label", `scope=${record.scope}`);
  if (record.runId) args.push("--label", `run=${record.runId}`);
  args.push(
    "--",
    process.execPath,
    wrapper,
    "--job", record.jobId,
    "--home", paths.home,
    "--path", env.PATH ?? "",
    "--managed", "hc",
    "--",
    ...record.argv,
  );
  const result = spawnSync("hc", args, { encoding: "utf8", env, timeout: 20000 });
  let address: string | null = null;
  if (!result.error && result.status === 0) {
    try {
      const parsed = JSON.parse(result.stdout) as { address?: unknown };
      if (typeof parsed.address === "string" && parsed.address && !parsed.address.includes("/")) {
        address = parsed.address;
      }
    } catch {
      // Reported as a launch failure below.
    }
  }
  if (!address) {
    const message = failureText(result);
    markLaunchFailed(paths.jobsDir, record.jobId, message);
    throw new Error(`Failed to start job ${record.jobId}: ${message}`);
  }
  const updated = updateJobRecord(paths.jobsDir, record.jobId, current => ({
    ...current,
    hcTerminal: current.hcTerminal ?? address,
  }));
  return updated ?? readJobRecord(paths.jobsDir, record.jobId) ?? { ...record, hcTerminal: address };
}

function launchDirect(paths: BotsPaths, record: JobRecord, wrapper: string, env: NodeJS.ProcessEnv): JobRecord {
  try {
    const child = spawn(
      process.execPath,
      [
        wrapper,
        "--job", record.jobId,
        "--home", paths.home,
        "--path", env.PATH ?? "",
        "--managed", "direct",
        "--",
        ...record.argv,
      ],
      {
        cwd: record.cwd,
        env: fallbackEnv(env),
        detached: true,
        stdio: "ignore",
        windowsHide: true,
      },
    );
    child.on("error", error => {
      try {
        markLaunchFailed(paths.jobsDir, record.jobId, `spawn failed: ${error.message}`);
      } catch {
        // Best-effort diagnostic update.
      }
    });
    child.unref();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    markLaunchFailed(paths.jobsDir, record.jobId, message);
    throw new Error(`Failed to start job ${record.jobId}: ${message}`);
  }
  return readJobRecord(paths.jobsDir, record.jobId) ?? record;
}
