import { isDeepStrictEqual } from "node:util";
import type { BoardTerminalView } from "@herdr-bots/protocol/terminal-types";
import {
  activeTaskWorkers, currentTaskOwner, type TaskOwnerRole, type TaskRecord, type TaskWorkerRole,
} from "@herdr-bots/protocol/tasks";
import { commitTask, listTasks, withTaskLocks } from "../adapters/storage.js";
import { observeTask, type TraceSnapshot } from "../execution/evidence.js";
import { withLaunchReceipt } from "../task/ack.js";
import { archiveWorkers, canRecordOwnerFailure } from "../task/records.js";
import { appendOwnerLaunchFailure } from "./records-impl.js";

const WORKER_LAUNCH_GRACE_MS = 2000;

interface OwnerFailureMessageRequest {
  readonly terminalId: string;
  readonly view: BoardTerminalView;
  readonly owner: TaskOwnerRole;
  readonly signal: AbortSignal;
}

interface TaskReconcileOptions {
  readonly home: string;
  readonly trace: TraceSnapshot;
  readonly terminals: readonly BoardTerminalView[];
  readonly signal: AbortSignal;
  isCurrent(): boolean;
  confirmWorkerExit(id: string): Promise<boolean>;
  retry(delay: number): void;
  readOwnerFailureMessage(request: OwnerFailureMessageRequest): Promise<string>;
}

interface TaskReconciler {
  sync(options: TaskReconcileOptions): Promise<TaskRecord[]>;
}

export function createTaskReconciler(): TaskReconciler {
  const pending = new Set<string>();
  return {
    async sync(options) {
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
        let owner: TaskOwnerRole;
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
        if (pending.has(key)) continue;
        pending.add(key);
        try {
          const message = await options.readOwnerFailureMessage({ terminalId, view, owner, signal: options.signal });
          const next = await withTaskLocks(options.home, task.id, held => {
            const details = { terminalId, exitCode: view.exitCode };
            return appendOwnerLaunchFailure(options.home, task, message, owner.name, details, held);
          }, options.signal);
          if (next) updated.push(next);
        } catch { /* retry transient failures on the next snapshot */ }
        finally { pending.delete(key); }
      }
      return updated;
    },
  };
}
