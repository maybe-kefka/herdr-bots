import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { runtimeEntries } from "../config/runtime-entries.js";
import { catalogCliEnv } from "./cli-env.js";
import { isRecord } from "./types.js";
import { parseHcJson } from "@herdr-bots/hc/cli";
import { taskPromptText } from "@herdr-bots/collab/task-launch";
import type {
  TaskLaunchCommand, TaskLaunchCommandResult, TaskLaunchRequest,
} from "@herdr-bots/collab/task-launch";

export type {
  TaskLaunchCommand, TaskLaunchCommandResult, TaskLaunchRequest,
} from "@herdr-bots/collab/task-launch";

const LAUNCH_TIMEOUT_MS = 40000;

const TASK_LAUNCH_PASSTHROUGH_ENV = [
  "HC_SESSION",
  "BOTS_BOARD_HOST",
  "BOTS_BOARD_PORT",
  "BOTS_BOARD_PUBLIC_URL",
] as const;

export function defaultTaskLaunchExecutor(command: TaskLaunchCommand): Promise<TaskLaunchCommandResult> {
  return new Promise(resolvePromise => {
    execFile(process.execPath, [command.entry, ...command.args], {
      cwd: command.cwd,
      env: command.env,
      timeout: command.timeoutMs,
      encoding: "utf8",
      maxBuffer: 4 * 1024 * 1024,
      shell: false,
      windowsHide: true,
    }, (error, stdout, stderr) => {
      const numericCode = error && typeof error.code === "number" ? error.code : null;
      resolvePromise({
        status: error ? numericCode : 0,
        stdout: typeof stdout === "string" ? stdout : "",
        stderr: typeof stderr === "string" ? stderr : "",
        ...(error && numericCode === null ? { error: error.message } : {}),
      });
    });
  });
}

function taskLaunchBaseEnv(source: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const base = catalogCliEnv(source);
  for (const key of TASK_LAUNCH_PASSTHROUGH_ENV) {
    const value = source[key];
    if (typeof value === "string" && value.length > 0) base[key] = value;
  }
  return base;
}

function launchTerminalName(taskId: string, epoch: number): string {
  const stem = taskId.replace(/^task-/i, "").replace(/[^a-z0-9]+/gi, "").toLowerCase().slice(0, 14) || "run";
  const nonce = randomBytes(2).toString("hex");
  return `task-${stem}-e${Math.max(1, Math.trunc(epoch))}-${nonce}`.slice(0, 32);
}

export function buildTaskLaunchCommand(options: TaskLaunchRequest): TaskLaunchCommand {
  const baseEnv = taskLaunchBaseEnv(options.env ?? process.env);
  const env: NodeJS.ProcessEnv = {
    ...baseEnv,
    BOTS_TASK_ID: options.task.id,
    BOTS_TASK_DIR: options.taskDir,
    BOTS_TASK_LAUNCH_ROLE: "owner",
    ...(options.boardUrl ? { BOTS_BOARD_URL: options.boardUrl } : {}),
  };
  const prompt = taskPromptText(options);
  const epoch = options.epoch ?? options.task.ownerEpoch ?? 1;
  const args = [
    "task", "run", options.handler.name,
    "--home", options.handler.workspace,
    "--cwd", options.cwd,
    "--bg", "--async", "--task", prompt,
    "--task-id", options.task.id,
    "--name", launchTerminalName(options.task.id, epoch),
  ];
  if (options.task.scope) args.push("--scope", options.task.scope);
  args.push("--json");
  return {
    entry: runtimeEntries().boardEntry,
    args,
    home: options.handler.workspace,
    cwd: options.cwd,
    env,
    timeoutMs: LAUNCH_TIMEOUT_MS,
  };
}

function parseTaskLaunchTarget(stdout: string): string | null {
  const trimmed = stdout.trim();
  if (!trimmed) return null;
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (!isRecord(parsed)) return null;
    for (const key of ["target", "terminal", "address"]) {
      const value = parsed[key];
      if (typeof value === "string" && value.trim()) return value.trim();
    }
    return null;
  } catch {
    return null;
  }
}

export function parseTaskLaunchReceipt(stdout: string): { terminalId: string | null; watcher: string | null } {
  const terminalId = parseTaskLaunchTarget(stdout);
  const parsed = parseHcJson<Record<string, unknown>>(stdout);
  const watcher = parsed && typeof parsed.watcher === "string" ? parsed.watcher : null;
  return { terminalId, watcher };
}
