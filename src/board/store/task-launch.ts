import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { hcGetTerminal, hcRun, parseHcJson } from "../hc/cli.js";
import type { TaskHandlerCatalogInput, TaskHandlerEntry } from "../shared/task-handlers.js";
import { isRecord, sameBoardHome } from "./paths.js";
import { catalogCliEnv, cliEntryPath } from "./catalog.js";
import { scanTaskHandlers } from "./task-handlers.js";
import { TaskStoreError, ensureTaskDir, listTasks, taskDirFor } from "./tasks.js";
import type { TaskRecord } from "../shared/tasks.js";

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
  const matches = result.handlers.filter(entry => entry.name === handlerName);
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

export function resolveDefaultRouter(catalog: TaskHandlerCatalogInput): TaskHandlerEntry {
  const result = scanTaskHandlers(catalog);
  const inDefault = result.handlers.filter(entry => sameBoardHome(entry.workspace, catalog.defaultWorkspace));
  const router = inDefault.find(entry => entry.name === "router")
    ?? inDefault.find(entry => entry.capabilities.includes("routing"));
  if (!router) {
    throw new TaskStoreError(
      `No router handler declared in default workspace: ${catalog.defaultWorkspace}`,
      400,
    );
  }
  return router;
}

export function taskPromptText(
  task: Pick<TaskRecord, "id" | "title" | "prompt" | "scope">,
  taskDir: string,
  kind: "task" | "followup" = "task",
  message?: string,
): string {
  const head = kind === "task" ? "[TASK]" : "[TASK_FOLLOWUP]";
  const parts = [
    head, `task=${task.id}`, `task_dir=${taskDir}`,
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

export function buildTaskLaunchCommand(options: {
  handler: Pick<TaskHandlerEntry, "name" | "workspace"> & { session?: TaskHandlerEntry["session"] };
  task: Pick<TaskRecord, "id" | "title" | "prompt" | "scope"> & { ownerEpoch?: number };
  cwd: string;
  taskDir: string;
  env?: NodeJS.ProcessEnv;
  boardUrl?: string | null;
  kind?: "task" | "followup";
  message?: string;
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
  const prompt = taskPromptText(options.task, options.taskDir, options.kind ?? "task", options.message);
  const epoch = options.epoch ?? options.task.ownerEpoch ?? 1;
  const args = [
    "run", options.handler.name,
    "--home", options.handler.workspace,
    "--cwd", options.cwd,
    "--bg", "--async", "--task", prompt,
    "--task-id", options.task.id,
    "--name", launchTerminalName(options.task.id, epoch),
  ];
  if (options.task.scope) args.push("--scope", options.task.scope);
  args.push("--json");
  return {
    entry: cliEntryPath(),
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

export function taskTerminalLive(terminalId: string | null | undefined, env: NodeJS.ProcessEnv): boolean {
  if (!terminalId) return false;
  const detail = hcGetTerminal(terminalId, { env, timeout: 2500 });
  return Boolean(detail && detail.state === "live");
}

export function sendTaskTerminalMessage(
  terminalId: string,
  text: string,
  env: NodeJS.ProcessEnv,
): { ok: boolean; error?: string } {
  const sent = hcRun(["send", "--json", terminalId, text], { env, timeout: 15000 });
  if (sent.error || sent.status !== 0) {
    const raw = `${sent.stdout ?? ""}${sent.stderr ?? ""}`.trim();
    const parsed = parseHcJson<Record<string, unknown>>(sent.stdout ?? "");
    const message = parsed && isRecord(parsed.error) && typeof parsed.error.message === "string"
      ? parsed.error.message
      : raw || (sent.error ? sent.error.message : `hc send exited with code ${sent.status}`);
    return { ok: false, error: message };
  }
  const parsed = parseHcJson<Record<string, unknown>>(sent.stdout ?? "");
  if (parsed && isRecord(parsed.error)) {
    const message = typeof parsed.error.message === "string" ? parsed.error.message : "hc send failed";
    return { ok: false, error: message };
  }
  return { ok: true };
}

export function findReusableResidentTerminal(
  home: string,
  handler: Pick<TaskHandlerEntry, "name" | "workspace" | "session">,
  excludeTaskId: string,
  env: NodeJS.ProcessEnv,
): string | null {
  if (handler.session !== "resident") return null;
  for (const task of listTasks(home)) {
    if (task.id === excludeTaskId || task.status === "done") continue;
    const owner = task.roles.find(role => role.role === "owner" && role.active);
    if (!owner || owner.role !== "owner") continue;
    if (owner.name !== handler.name || !sameBoardHome(owner.workspace, handler.workspace)) continue;
    if (!owner.terminalId) continue;
    if (taskTerminalLive(owner.terminalId, env)) return owner.terminalId;
  }
  return null;
}

export async function launchTaskOwner(options: {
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
}): Promise<{ ok: boolean; terminalId: string | null; reused: boolean; watcher?: string | null; error?: string }> {
  const env = options.env ?? process.env;
  ensureTaskDir(options.home, options.task.id);
  const taskDir = taskDirFor(options.home, options.task.id);
  const prompt = taskPromptText(options.task, taskDir, options.kind ?? "task", options.message);
  if (options.handler.session === "resident" && options.hcEnabled !== false && !options.skipReuse) {
    const reusable = findReusableResidentTerminal(options.home, options.handler, options.task.id, env);
    if (reusable) {
      const sent = sendTaskTerminalMessage(reusable, prompt, env);
      if (sent.ok) return { ok: true, terminalId: reusable, reused: true };
    }
  }
  const command = buildTaskLaunchCommand({
    handler: options.handler,
    task: options.task,
    cwd: options.cwd ?? options.task.cwd,
    taskDir,
    env,
    boardUrl: options.boardUrl,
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
