import { isDeepStrictEqual } from "node:util";
import { observeTask, type TraceSnapshot } from "../store/task-trace.js";
import { withLaunchReceipt } from "@herdr-bots/collab/task-ack";
import { commitTask, withTaskLocks, listTasks } from "@herdr-bots/collab/storage";
import { hcRunAsync } from "@herdr-bots/hc/cli";
import type { BoardTerminalView } from "@herdr-bots/protocol/terminal-types";
import {
  activeTaskWorkers, currentTaskOwner, isTaskTerminalOutputVisible, type TaskRecord, type TaskWorkerRole,
} from "@herdr-bots/protocol/tasks";
import { appendOwnerLaunchFailure, archiveWorkers, canRecordOwnerFailure } from "@herdr-bots/collab/tasks";
import { isRecord } from "../store/index.js";

const WORKER_LAUNCH_GRACE_MS = 2000;

const ANSI_PATTERN = /\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07]*(?:\x07|\x1b\\)|[@-Z\\-_])/g;

async function readTerminalFailureExcerpt(terminalId: string, env: NodeJS.ProcessEnv, signal: AbortSignal): Promise<string> {
  const res = await hcRunAsync(["read", terminalId, "--lines", "12"], { env, timeout: 1200, signal });
  if (res.error || res.status !== 0) return "";
  let raw = res.stdout ?? "";
  try {
    const parsed: unknown = JSON.parse(raw);
    if (isRecord(parsed) && typeof parsed.text === "string") raw = parsed.text;
  } catch { /* plain text */ }
  const cleaned = raw
    .replace(ANSI_PATTERN, "")
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean)
    .slice(-4)
    .join(" | ");
  return cleaned.length > 360 ? `${cleaned.slice(0, 357)}...` : cleaned;
}

function formatTerminalFailureMessage(
  terminalId: string,
  view: BoardTerminalView,
  excerpt: string,
): string {
  const reasons: string[] = [];
  if (view.labels.delivery === "failed") reasons.push("投递失败 (delivery=failed)");
  if (view.exitCode !== null && view.exitCode !== 0) reasons.push(`退出码 ${view.exitCode}`);
  const summary = reasons.length > 0 ? reasons.join("，") : "终端异常退出";
  return excerpt
    ? `Owner 终端 ${terminalId} 启动失败（${summary}）：${excerpt}`
    : `Owner 终端 ${terminalId} 启动失败（${summary}）`;
}

export async function syncTaskOwnerDeliveries(options: {
  home: string;
  trace: TraceSnapshot;
  terminals: readonly BoardTerminalView[];
  env: NodeJS.ProcessEnv;
  hcEnabled: boolean;
  pending: Set<string>;
  signal: AbortSignal;
  isCurrent(): boolean;
  confirmWorkerExit(id: string): Promise<boolean>;
  retry(delay: number): void;
}): Promise<TaskRecord[]> {
  const byAddress = new Map<string, BoardTerminalView>();
  for (const view of options.terminals) {
    byAddress.set(view.address, view);
  }
  const cutoff = Date.now() - WORKER_LAUNCH_GRACE_MS;
  const updated: TaskRecord[] = [];
  for (const task of listTasks(options.home)) {
    if (options.signal.aborted || !options.isCurrent()) break;
    const ended = new Map<string, TaskWorkerRole>();
    for (const worker of task.status === "done" ? [] : activeTaskWorkers(task)) {
      const id = worker.terminalId;
      if (!id || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(id) || worker.endedAt) continue;
      const view = byAddress.get(id);
      if (view && view.state !== "finished") continue;
      const assigned = Date.parse(worker.assignedAt);
      if (!Number.isFinite(assigned)) continue;
      if (assigned > cutoff || (!view && !await options.confirmWorkerExit(id))) {
        // Unified subscriptions stop polling and may receive no further events.
        options.retry(WORKER_LAUNCH_GRACE_MS);
        continue;
      }
      ended.set(worker.id, worker);
    }
    if (options.signal.aborted || !options.isCurrent()) break;
    const observed = observeTask(task, options.trace);
    if (ended.size || observed !== task) {
      try {
        const next = await withTaskLocks(options.home, task.id, held => {
          if (!options.isCurrent()) return null;
          return commitTask(options.home, task, current => {
            const reconciled = current.status === "done" || !ended.size ? current :
              archiveWorkers(current, worker => isDeepStrictEqual(ended.get(worker.id), worker));
            // A binding created during the lookup was never part of this snapshot.
            return observed !== task && isDeepStrictEqual(current.roles, task.roles)
              ? observeTask(reconciled, options.trace) : reconciled;
          }, held);
        }, options.signal);
        if (next) updated.push(next);
      } catch { options.retry(WORKER_LAUNCH_GRACE_MS); }
    }
    if (task.status === "done") continue;
    let owner;
    try {
      owner = currentTaskOwner(task);
    } catch {
      continue;
    }
    if (!owner.terminalId) continue;
    const view = byAddress.get(owner.terminalId);
    if (!view) continue;
    if (withLaunchReceipt(task, view.address, view.labels) !== task) {
      try {
        const confirmed = await withTaskLocks(options.home, task.id, held => commitTask(options.home, task,
          current => withLaunchReceipt(current, view.address, view.labels), held), options.signal);
        updated.push(confirmed);
      } catch { /* A concurrent handoff invalidates the receipt. Retry lock contention on the next snapshot. */ }
    }
    const deliveryFailed = view.labels.delivery === "failed";
    const nonZeroExit = view.state === "finished" && view.exitCode !== null && view.exitCode !== 0;
    if (!deliveryFailed && !nonZeroExit) continue;
    if (!canRecordOwnerFailure(task, owner.terminalId)) continue;
    const terminalId = owner.terminalId;
    const key = JSON.stringify([task.id, owner.epoch, terminalId]);
    if (options.pending.has(key)) continue;
    options.pending.add(key);
    try {
      const excerpt = options.hcEnabled && isTaskTerminalOutputVisible(owner)
        ? await readTerminalFailureExcerpt(terminalId, options.env, options.signal)
        : "";
      const message = formatTerminalFailureMessage(terminalId, view, excerpt);
      const next = await withTaskLocks(options.home, task.id, held => {
        const details = { terminalId, exitCode: view.exitCode };
        return appendOwnerLaunchFailure(options.home, task, message, owner.name, details, held);
      }, options.signal);
      if (next) updated.push(next);
    } catch { /* retry transient failures on the next snapshot */ }
    finally { options.pending.delete(key); }
  }
  return updated;
}
