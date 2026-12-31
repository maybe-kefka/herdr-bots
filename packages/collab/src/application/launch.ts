import { boardTaskDir } from "../adapters/paths.js";
import { ensureTaskDir } from "../adapters/storage.js";
import { TaskStoreError } from "../model/errors.js";
import type {
  TaskLaunchCommandResult, TaskLaunchExecutor, TaskPromptOptions, TaskServicePorts,
} from "../model/ports.js";
import { findResident, type ResidentHandler } from "../registry/residents.js";
import type { TaskRecord, TaskTraceNode } from "@herdr-bots/protocol/tasks";

export { resolveTaskHandler } from "../registry/handlers.js";
export type {
  TaskLaunchCommand, TaskLaunchCommandResult, TaskLaunchExecutor, TaskLaunchRequest,
} from "../model/ports.js";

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

export interface TaskLaunchResult {
  node?: TaskTraceNode | null;
  ok: boolean;
  terminalId: string | null;
  reused: boolean;
  managed?: boolean;
  watcher?: string | null;
  error?: string;
}

interface TaskLaunchOptions {
  home: string;
  task: TaskRecord;
  handler: ResidentHandler;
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

export function selectedResident(
  context: { home: string; env?: NodeJS.ProcessEnv; hcEnabled?: boolean },
  handler: ResidentHandler,
  selection: { cwd: string; targetTerminalId?: string },
  ports: TaskServicePorts,
): TaskLaunchResult | null {
  const { targetTerminalId, cwd } = selection;
  if (targetTerminalId === undefined) return null;
  const match = context.hcEnabled !== false && findResident({ ...context, targetTerminalId }, handler, cwd, ports);
  if (!match) throw new TaskStoreError("Selected terminal is unavailable or incompatible with the resident handler and cwd", 409);
  return match;
}

async function launchTaskOwnerBase(options: TaskLaunchOptions, ports: TaskServicePorts): Promise<TaskLaunchResult> {
  const env = options.env ?? process.env;
  ensureTaskDir(options.home, options.task.id);
  const taskDir = boardTaskDir(options.home, options.task.id);
  const effectiveCwd = options.cwd ?? options.task.cwd;
  if (options.handler.session === "resident" && options.hcEnabled !== false && !options.skipReuse) {
    const reusable = findResident(options, options.handler, effectiveCwd, ports);
    if (reusable) return reusable;
  }
  const command = ports.launch.buildCommand({
    handler: options.handler,
    task: options.task,
    cwd: effectiveCwd,
    taskDir,
    env,
    boardUrl: options.boardUrl,
    eventId: options.eventId,
    resumeEventId: options.resumeEventId,
    ...(options.epoch !== undefined ? { epoch: options.epoch } : {}),
    ...(options.kind ? { kind: options.kind } : {}),
    ...(options.message ? { message: options.message } : {}),
  });
  const executor = options.executor ?? ports.launch.execute;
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
  const receipt = ports.launch.parseReceipt(result.stdout);
  if (!receipt.terminalId) return { ok: false, terminalId: null, reused: false, error: "invalid task launch receipt" };
  return {
    ok: true, terminalId: receipt.terminalId, reused: false,
    ...(receipt.watcher ? { watcher: receipt.watcher } : {}),
  };
}

export async function launchTaskOwner(
  options: TaskLaunchOptions,
  ports: TaskServicePorts,
  selected?: TaskLaunchResult | null,
): Promise<TaskLaunchResult> {
  const result = selected ?? await launchTaskOwnerBase(options, ports);
  // A second lookup could return a different launch at the selected address.
  if (result.reused) return { ...result, node: result.node ?? null };
  const raw = result.ok && result.terminalId && options.hcEnabled !== false
    ? await ports.terminalProbe.getTerminal(result.terminalId, { env: options.env, timeout: 2000 }).catch(() => null)
    : null;
  return { ...result, node: raw ? ports.traceNode(raw) : null };
}
