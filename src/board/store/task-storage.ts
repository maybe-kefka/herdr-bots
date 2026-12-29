import { chmodSync, mkdirSync, readdirSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { currentTaskOwner, isTaskId, TaskValidationError, type TaskRecord } from "../shared/tasks.js";
import { validateTaskRecord } from "../shared/task-validation.js";
import { acquireFileLock } from "./file-lock.js";
import {
  atomicWriteJson, boardPaths, boardTaskDir, boardTaskFile, boardTaskFilesDir, isDirectory, readJsonFile,
} from "./paths.js";

export class TaskStoreError extends Error {
  readonly statusCode: number;
  readonly code: string | undefined;
  readonly details: Record<string, unknown> | undefined;
  constructor(message: string, statusCode = 400, code?: string, details?: Record<string, unknown>) {
    super(message);
    this.name = "TaskStoreError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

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
const sleeper = new Int32Array(new SharedArrayBuffer(4));

function lockForCommit(path: string): () => void {
  const deadline = Date.now() + COMMIT_TIMEOUT_MS;
  for (;;) {
    const release = acquireFileLock(`${path}.commit.lock`);
    if (release) return release;
    if (Date.now() >= deadline) throw new TaskStoreError("Task commit in progress", 409);
    Atomics.wait(sleeper, 0, 0, COMMIT_RETRY_MS);
  }
}

// Only synchronous, local record transitions run here. Owner launch has its own asynchronous lock.
function transact<T>(
  home: string, id: string, change: (current: TaskRecord | null) => TaskChange<T>,
): TaskChange<T> {
  if (!isTaskId(id)) throw new TaskStoreError(`Task not found: ${id}`, 404);
  const path = boardTaskFile(home, id);
  const release = lockForCommit(path);
  try {
    const current = readTaskOrNull(home, id);
    const next = change(current);
    if (next.task === current) return next;
    const task = validated(next.task);
    if (task.id !== id) throw new TaskStoreError("Task id changed during commit", 409);
    if (!current) ensureTaskDir(home, id);
    atomicWriteJson(path, task, 0o600);
    return { task, value: next.value };
  } finally {
    release();
  }
}

export function commitTask(
  home: string, expected: string | TaskRecord, change: (current: TaskRecord) => TaskRecord,
): TaskRecord {
  return commitTaskWithResult(home, expected, current => ({ task: change(current), value: undefined })).task;
}

export function commitTaskWithResult<T>(
  home: string, expected: string | TaskRecord, change: (current: TaskRecord) => TaskChange<T>,
): TaskChange<T> {
  const id = typeof expected === "string" ? expected : expected.id;
  return transact(home, id, current => {
    if (!current) throw new TaskStoreError(`Task not found: ${id}`, 404);
    if (typeof expected !== "string" && (current.ownerEpoch !== expected.ownerEpoch
      || currentTaskOwner(current).terminalId !== currentTaskOwner(expected).terminalId)) {
      throw new TaskStoreError("Task owner changed", 409, "stale_owner");
    }
    return change(current);
  });
}

export function insertTask(home: string, task: TaskRecord): TaskRecord {
  return transact(home, task.id, current => {
    if (current) throw new TaskStoreError(`Task already exists: ${task.id}`, 409);
    return { task, value: undefined };
  }).task;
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
