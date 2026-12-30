import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { runtimeEntries } from "../config/runtime-entries.js";
import { parseHcJson } from "@herdr-bots/hc/cli";
import type { TaskHandlerCatalogInput, TaskHandlerEntry } from "@herdr-bots/protocol/task-handlers";
import { isRecord, sameBoardHome } from "./paths.js";
import { catalogCliEnv } from "./cli-env.js";
import { inspectOwnerTarget } from "./task-delivery.js";
import { scanTaskHandlers } from "./task-handlers.js";
import { TaskStoreError, ensureTaskDir, listTasks, taskDirFor } from "./tasks.js";
import type { TaskRecord } from "@herdr-bots/protocol/tasks";

export interface TaskLaunchCommand {
  readonly entry: string;
  readonly args: readonly string[];
  readonly home: string;
  readonly cwd: string;
  readonly env: NodeJS.ProcessEnv;
  readonly timeoutMs: number;
}

export interface TaskLaunchCommandResult {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
  readonly error?: string;
}

export type TaskLaunchExecutor = (
  command: TaskLaunchCommand,
) => TaskLaunchCommandResult | Promise<TaskLaunchCommandResult>;

const LAUNCH_TIMEOUT_MS = 40000;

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

export function resolveTaskHandler(
  catalog: TaskHandlerCatalogInput,
  name: string,
  workspace?: string | null,
): TaskHandlerEntry {
  const handlerName = name.trim();
  if (!handlerName) throw new TaskStoreError("Expected a task handler name", 400);
  const result = scanTaskHandlers(catalog);
  const matches = result.workspaces.flatMap(group => group.ownHandlers).filter(entry => entry.name === handlerName);
  if (workspace && workspace.trim()) {
    const target = matches.find(entry => sameBoardHome(entry.workspace, workspace.trim()));
    if (!target) throw new TaskStoreError(`Task handler "${handlerName}" not declared in workspace: ${workspace}`, 404);
    return target;
  }
  if (matches.length === 0) throw new TaskStoreError(`Task handler not found: ${handlerName}`, 404);
  if (matches.length > 1) {
    throw new TaskStoreError(
      `Handler "${handlerName}" exists in multiple workspaces (${matches.map(entry => entry.workspace).join(", ")}); pass --workspace`,
      400,
    );
  }
  return matches[0];
}

interface TaskPromptOptions {
  task: Pick<TaskRecord, "id" | "title" | "prompt" | "scope"> & { ownerEpoch?: number };
  taskDir: string;
  kind?: "task" | "followup";
  message?: string;
  eventId?: string;
  resumeEventId?: string;
}

export function taskPromptText(options: TaskPromptOptions): string {
  const { task, taskDir, kind = "task", message, eventId, resumeEventId } = options;
  const head = kind === "task" ? "[TASK]" : "[TASK_FOLLOWUP]";
  const parts = [
    head, `task=${task.id}`, `task_dir=${taskDir}`,
    ...(eventId ? [`event_id=${eventId}`] : []),
    ...(resumeEventId ? [`resume_event_id=${resumeEventId}`] : []),
    ...(task.scope ? [`scope=${task.scope}`] : []),
    ...(kind === "task" ? [task.title] : []),
  ];
  const body = kind === "followup" ? (message ?? "").trim() : [task.title, task.prompt].filter(Boolean).join("\n");
  return body ? `${parts.join(" | ")} | ${body}` : parts.join(" | ");
}

const TASK_LAUNCH_PASSTHROUGH_ENV = [
  "HC_SESSION",
  "BOTS_BOARD_HOST",
  "BOTS_BOARD_PORT",
  "BOTS_BOARD_PUBLIC_URL",
] as const;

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

export function buildTaskLaunchCommand(options: TaskPromptOptions & {
  handler: Pick<TaskHandlerEntry, "name" | "workspace"> & { session?: TaskHandlerEntry["session"] };
  cwd: string;
  env?: NodeJS.ProcessEnv;
  boardUrl?: string | null;
  epoch?: number;
}): TaskLaunchCommand {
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

export function parseTaskLaunchTarget(stdout: string): string | null {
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

function findReusableResidentTerminal(options: TaskLaunchOptions) {
  const { home, handler } = options;
  for (const task of listTasks(home)) {
    if (task.id === options.task.id || task.status === "done") continue;
    const owner = task.roles.find(role => role.role === "owner" && role.active);
    if (owner?.role !== "owner" || owner.session !== "resident" || owner.epoch !== task.ownerEpoch) continue;
    if (owner.name !== handler.name || !sameBoardHome(owner.workspace, handler.workspace)) continue;
    if (!owner.terminalId || !sameBoardHome(task.cwd, handler.workspace)) continue;
    const inspection = inspectOwnerTarget(owner.terminalId, options);
    if (inspection.status === "offline") continue;
    if (inspection.status === "failed") return { ok: false, terminalId: null, reused: false, error: inspection.error };
    return { ok: true, terminalId: owner.terminalId, reused: true, managed: inspection.managed };
  }
  return null;
}

interface TaskLaunchOptions {
  home: string;
  task: TaskRecord;
  handler: Pick<TaskHandlerEntry, "name" | "workspace" | "session">;
  cwd?: string;
  epoch?: number;
  env?: NodeJS.ProcessEnv;
  executor?: TaskLaunchExecutor;
  hcEnabled?: boolean;
  skipReuse?: boolean;
  boardUrl?: string | null;
  kind?: "task" | "followup";
  message?: string;
  eventId?: string;
  resumeEventId?: string;
}

export async function launchTaskOwner(options: TaskLaunchOptions): Promise<{
  ok: boolean; terminalId: string | null; reused: boolean; managed?: boolean; watcher?: string | null; error?: string;
}> {
  const env = options.env ?? process.env;
  ensureTaskDir(options.home, options.task.id);
  const taskDir = taskDirFor(options.home, options.task.id);
  const effectiveCwd = options.cwd ?? options.task.cwd;
  const borrowed = !sameBoardHome(effectiveCwd, options.handler.workspace);
  if (!borrowed && options.handler.session === "resident" && options.hcEnabled !== false && !options.skipReuse) {
    const reusable = findReusableResidentTerminal(options);
    if (reusable) return reusable;
  }
  const command = buildTaskLaunchCommand({
    handler: options.handler,
    task: options.task,
    cwd: effectiveCwd,
    taskDir,
    env,
    boardUrl: options.boardUrl,
    eventId: options.eventId, resumeEventId: options.resumeEventId,
    ...(options.epoch !== undefined ? { epoch: options.epoch } : {}),
    ...(options.kind ? { kind: options.kind } : {}),
    ...(options.message ? { message: options.message } : {}),
  });
  const executor = options.executor ?? defaultTaskLaunchExecutor;
  let result: TaskLaunchCommandResult;
  try {
    result = await executor(command);
  } catch (error) {
    return { ok: false, terminalId: null, reused: false, error: error instanceof Error ? error.message : String(error) };
  }
  if (result.status !== 0 || result.error) {
    const detail = `${result.stdout ?? ""}${result.stderr ?? ""}`.trim();
    return {
      ok: false, terminalId: null, reused: false,
      error: detail || result.error || `launch failed (${result.status === null ? "spawn error" : `exit ${result.status}`})`,
    };
  }
  const terminalId = parseTaskLaunchTarget(result.stdout);
  const parsed = parseHcJson<Record<string, unknown>>(result.stdout);
  const watcher = parsed && typeof parsed.watcher === "string" ? parsed.watcher : null;
  if (!terminalId) return { ok: false, terminalId: null, reused: false, error: "invalid task launch receipt" };
  return { ok: true, terminalId, reused: false, ...(watcher ? { watcher } : {}) };
}
