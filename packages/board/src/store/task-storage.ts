import { chmodSync, mkdirSync, readdirSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { isDeepStrictEqual } from "node:util";
import { currentTaskOwner, isTaskId, TaskValidationError, type TaskRecord } from "@herdr-bots/protocol/tasks";
import { validateTaskRecord } from "@herdr-bots/protocol/task-validation";
import { acquireFileLock } from "./file-lock.js";
import {
  atomicWriteJson, boardPaths, boardTaskDir, boardTaskFile, boardTaskFilesDir, isDirectory, readJsonFile,
} from "./paths.js";
import { commitWithContextDetach } from "./task-context-storage.js";
import { TaskStoreError } from "./task-store-error.js";
export { TaskStoreError } from "./task-store-error.js";

export function ensureTaskDir(home: string, id: string): string {
  if (!isTaskId(id)) throw new TaskStoreError(`Invalid task id "${id}"`, 400);
  const dir = boardTaskDir(home, id);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  mkdirSync(boardTaskFilesDir(home, id), { recursive: true, mode: 0o700 });
  if (process.platform !== "win32") {
    try {
      chmodSync(dir, 0o700);
      chmodSync(boardTaskFilesDir(home, id), 0o700);
    } catch { /* permissions best-effort */ }
  }
  return dir;
}

export function taskDirFor(home: string, id: string): string {
  return boardTaskDir(home, id);
}

export function readTaskOrNull(home: string, id: string): TaskRecord | null {
  if (!isTaskId(id)) return null;
  const raw = readJsonFile<unknown>(boardTaskFile(home, id));
  if (raw === null) return null;
  return validateTaskRecord(raw);
}

export function readTask(home: string, id: string): TaskRecord {
  if (!isTaskId(id)) throw new TaskStoreError(`Task not found: ${id}`, 404);
  const raw = readJsonFile<unknown>(boardTaskFile(home, id));
  if (raw === null) throw new TaskStoreError(`Task not found: ${id}`, 404);
  try {
    return validateTaskRecord(raw);
  } catch (error) {
    if (error instanceof TaskValidationError) throw new TaskStoreError(error.message, 400);
    throw error;
  }
}

export function listTasks(home: string): TaskRecord[] {
  const dir = boardPaths(home).tasksDir;
  if (!isDirectory(dir)) return [];
  const tasks: TaskRecord[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory() || !isTaskId(entry.name)) continue;
    try {
      const task = readTaskOrNull(home, entry.name);
      if (task) tasks.push(task);
    } catch {
      // Corrupt records never invalidate the rest of the task store.
    }
  }
  return tasks.sort((a, b) => (b.createdAt.localeCompare(a.createdAt)) || a.id.localeCompare(b.id));
}

function validated(raw: unknown): TaskRecord {
  try {
    return validateTaskRecord(raw);
  } catch (error) {
    if (error instanceof TaskValidationError) throw new TaskStoreError(error.message, error.statusCode);
    throw error;
  }
}

interface TaskChange<T> { task: TaskRecord; value: T }

const COMMIT_TIMEOUT_MS = 5000;
const COMMIT_RETRY_MS = 2;
const MAX_COMMIT_RETRY_MS = 25;
const sleeper = new Int32Array(new SharedArrayBuffer(4));

function claimCommitLocks(home: string, ids: readonly string[]): (() => void) | null {
  const releases: (() => void)[] = [];
  const releaseAll = () => { for (const release of releases.reverse()) release(); };
  try {
    for (const id of ids) {
      if (!isTaskId(id)) throw new TaskStoreError(`Task not found: ${id}`, 404);
      const release = acquireFileLock(`${boardTaskFile(home, id)}.commit.lock`);
      if (!release) return null;
      releases.push(release);
    }
    return releaseAll;
  } finally {
    if (releases.length !== ids.length) releaseAll();
  }
}

const lockedPaths = Symbol("locked task paths");
export interface TaskLocks {
  readonly [lockedPaths]: ReadonlySet<string>;
}

// A contended parent/child pair releases both claims before yielding. Only acquisition is retried.
export async function withTaskLocks<T>(
  home: string, target: string | readonly string[], write: (locks: TaskLocks) => T, signal?: AbortSignal,
): Promise<T> {
  const ids = typeof target === "string" ? [target] : [...new Set(target)];
  let waitMs = COMMIT_RETRY_MS;
  const deadline = Date.now() + COMMIT_TIMEOUT_MS;
  for (;;) {
    signal?.throwIfAborted();
    const release = claimCommitLocks(home, ids);
    if (release) {
      const paths = new Set(ids.map(id => boardTaskFile(home, id)));
      try {
        return write({ [lockedPaths]: paths });
      } finally {
        paths.clear();
        release();
      }
    }
    if (Date.now() >= deadline) throw new TaskStoreError("Task commit in progress", 409);
    await delay(waitMs, undefined, { signal });
    waitMs = Math.min(MAX_COMMIT_RETRY_MS, 2 * waitMs);
  }
}

function lockForCommit(home: string, id: string, held?: TaskLocks): (() => void) | undefined {
  if (held) {
    if (!held[lockedPaths].has(boardTaskFile(home, id))) throw new TaskStoreError("Task lock mismatch", 409);
    return;
  }
  // The local synchronous API is used by CLI processes. Board writers already have the lock.
  const deadline = Date.now() + COMMIT_TIMEOUT_MS;
  for (;;) {
    const release = claimCommitLocks(home, [id]);
    if (release) return release;
    if (Date.now() >= deadline) throw new TaskStoreError("Task commit in progress", 409);
    Atomics.wait(sleeper, 0, 0, COMMIT_RETRY_MS);
  }
}

// Only synchronous, local record transitions run here. Owner launch has its own asynchronous lock.
function transact<T>(
  home: string, id: string, change: (current: TaskRecord | null) => TaskChange<T>, held?: TaskLocks,
): TaskChange<T> {
  if (!isTaskId(id)) throw new TaskStoreError(`Task not found: ${id}`, 404);
  const path = boardTaskFile(home, id);
  const release = lockForCommit(home, id, held);
  try {
    const current = readTaskOrNull(home, id);
    const next = change(current);
    if (next.task === current) return next;
    const task = validated(next.task);
    if (task.id !== id) throw new TaskStoreError("Task id changed during commit", 409);
    if (!current) ensureTaskDir(home, id);
    const persist = () => atomicWriteJson(path, task, 0o600);
    if (current && current.status !== "done" && (task.status === "done" || task.ownerEpoch !== current.ownerEpoch)) {
      commitWithContextDetach(home, current, persist);
    } else {
      persist();
    }
    return { task, value: next.value };
  } finally {
    release?.();
  }
}

export function commitTask(
  home: string, expected: string | TaskRecord, change: (current: TaskRecord) => TaskRecord, held?: TaskLocks,
): TaskRecord {
  return commitTaskWithResult(home, expected, current => ({ task: change(current), value: undefined }), held).task;
}

export function commitTaskWithResult<T>(
  home: string, expected: string | TaskRecord, change: (current: TaskRecord) => TaskChange<T>, held?: TaskLocks,
): TaskChange<T> {
  const id = typeof expected === "string" ? expected : expected.id;
  return transact(home, id, current => {
    if (!current) throw new TaskStoreError(`Task not found: ${id}`, 404);
    if (typeof expected !== "string" && (current.ownerEpoch !== expected.ownerEpoch
      || currentTaskOwner(current).terminalId !== currentTaskOwner(expected).terminalId)) {
      throw new TaskStoreError("Task owner changed", 409, "stale_owner");
    }
    return change(current);
  }, held);
}

export function commitTaskWithResultAsync<T>(
  home: string, expected: string | TaskRecord, change: (current: TaskRecord) => TaskChange<T>,
): Promise<TaskChange<T>> {
  const id = typeof expected === "string" ? expected : expected.id;
  return withTaskLocks(home, id, held => commitTaskWithResult(home, expected, change, held));
}

export function insertTask(home: string, task: TaskRecord, held?: TaskLocks): TaskRecord {
  return transact(home, task.id, current => {
    if (current) throw new TaskStoreError(`Task already exists: ${task.id}`, 409);
    return { task, value: undefined };
  }, held).task;
}

// Whole-record imports must preserve every event already committed, including in-place confirmations.
export function writeTask(home: string, raw: unknown): TaskRecord {
  const task = validated(raw);
  return transact(home, task.id, current => {
    if (current && (current.ownerEpoch > task.ownerEpoch
      || !isDeepStrictEqual(current.timeline, task.timeline.slice(0, current.timeline.length)))) {
      throw new TaskStoreError("Stale task snapshot", 409);
    }
    return { task, value: undefined };
  }).task;
}
