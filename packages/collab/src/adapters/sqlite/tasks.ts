import { chmodSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { isDeepStrictEqual } from "node:util";
import type { DatabaseSync } from "node:sqlite";
import { boardTaskDir, boardTaskFile, boardTaskFilesDir } from "../paths.js";
import { currentTaskOwner, isTaskId, TaskValidationError, type TaskRecord } from "@herdr-bots/protocol/tasks";
import { validateTaskRecord } from "@herdr-bots/protocol/task-validation";
import { boardTransaction, tryBoardTransaction, withDatabase } from "./connection.js";
import { withTaskPreview, TaskPreviewBusyError, type PreviewReader } from "./preview.js";
import { commitWithContextDetach } from "./context.js";
import { TaskStoreError } from "../../model/errors.js";
import { ensureWorkspaceRow } from "./workspaces-store.js";
import { listTaskRaw, selectTaskRaw, taskArtifactsFor, taskDataForStorage, taskFilesFor } from "./task-rows.js";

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

function initialized(home: string): boolean {
  return existsSync(join(home, ".herdr-bots"));
}

export function readTaskOrNull(home: string, id: string, preview?: PreviewReader): TaskRecord | null {
  if (!isTaskId(id)) return null;
  const raw = preview ? preview.task(id) : (initialized(home) ? withDatabase(home, db => selectTaskRaw(db, id)) : null);
  const task = raw === null || raw === undefined ? null : validateTaskRecord(raw);
  return preview && task?.id !== id ? null : task;
}

export function previewTask(home: string, id: string): TaskRecord | null {
  if (!isTaskId(id)) return null;
  try {
    return withTaskPreview(home, read => readTaskOrNull(home, id, read));
  } catch (error) {
    if (error instanceof TaskPreviewBusyError) throw error;
    // An unreadable candidate cannot establish ownership. Dispatch rechecks the selected store.
    return null;
  }
}

export function readTask(home: string, id: string): TaskRecord {
  try {
    const task = readTaskOrNull(home, id);
    if (!task) throw new TaskStoreError(`Task not found: ${id}`, 404);
    return task;
  } catch (error) {
    if (error instanceof TaskValidationError) throw new TaskStoreError(error.message, 400);
    throw error;
  }
}

export function listTasks(home: string): TaskRecord[] {
  if (!initialized(home)) return [];
  const tasks: TaskRecord[] = [];
  for (const raw of withDatabase(home, db => listTaskRaw(db))) {
    try { tasks.push(validateTaskRecord(raw)); }
    catch (error) {
      if (!(error instanceof TaskValidationError)) throw error;
    }
  }
  return tasks.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
}

function validated(raw: unknown): TaskRecord {
  try {
    return validateTaskRecord(raw);
  } catch (error) {
    if (error instanceof TaskValidationError) throw new TaskStoreError(error.message, error.statusCode);
    throw error;
  }
}

function persistTaskRow(db: DatabaseSync, task: TaskRecord): void {
  const workspace = ensureWorkspaceRow(db, task.workspace, false);
  db.prepare(`INSERT INTO tasks(id,workspace_id,data,revision) VALUES (?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET workspace_id=excluded.workspace_id, data=excluded.data, revision=excluded.revision`)
    .run(task.id, workspace.id, taskDataForStorage(task), task.revision);
  db.prepare("DELETE FROM task_files WHERE task_id=?").run(task.id);
  const insertFile = db.prepare(`INSERT INTO task_files(task_id,storage_name,kind,event_id,display_name,mime,position)
    VALUES (?,?,?,?,?,?,?)`);
  for (const file of taskFilesFor(task)) {
    insertFile.run(task.id, file.storageName, file.kind, file.eventId, file.displayName, file.mime, file.position);
  }
  db.prepare("DELETE FROM task_artifacts WHERE task_id=?").run(task.id);
  const insertArtifact = db.prepare("INSERT INTO task_artifacts(task_id,artifact_id) VALUES (?,?)");
  for (const artifactId of taskArtifactsFor(task)) insertArtifact.run(task.id, artifactId);
}

interface TaskChange<T> { task: TaskRecord; value: T }

const COMMIT_TIMEOUT_MS = 5000;
const COMMIT_RETRY_MS = 2;
const MAX_COMMIT_RETRY_MS = 25;
const lockedPaths = Symbol("locked task paths");
export interface TaskLocks {
  readonly [lockedPaths]: ReadonlySet<string>;
}

// Yield only while acquiring the write transaction. Never repeat a caller's transition.
export async function withTaskLocks<T>(
  home: string, target: string | readonly string[], write: (locks: TaskLocks) => T, signal?: AbortSignal,
): Promise<T> {
  const ids = typeof target === "string" ? [target] : target;
  const paths = new Set(ids.map(id => {
    if (!isTaskId(id)) throw new TaskStoreError(`Task not found: ${id}`, 404);
    return boardTaskFile(home, id);
  }));
  let waitMs = COMMIT_RETRY_MS;
  const deadline = Date.now() + COMMIT_TIMEOUT_MS;
  for (;;) {
    signal?.throwIfAborted();
    const result = tryBoardTransaction(home, () => {
      try { return write({ [lockedPaths]: paths }); }
      finally { paths.clear(); }
    });
    if (result) return result.value;
    if (Date.now() >= deadline) throw new TaskStoreError("Task commit in progress", 409);
    await delay(waitMs, undefined, { signal });
    waitMs = Math.min(MAX_COMMIT_RETRY_MS, 2 * waitMs);
  }
}

// Only synchronous, local record transitions run here. Owner launch has its own asynchronous lock.
function transact<T>(
  home: string, id: string, change: (current: TaskRecord | null) => TaskChange<T>, held?: TaskLocks,
): TaskChange<T> {
  if (!isTaskId(id)) throw new TaskStoreError(`Task not found: ${id}`, 404);
  if (held && !held[lockedPaths].has(boardTaskFile(home, id))) throw new TaskStoreError("Task lock mismatch", 409);
  return boardTransaction(home, () => {
    const current = readTaskOrNull(home, id);
    const next = change(current);
    if (next.task === current) return next;
    const revision = current ? current.revision + 1 : next.task.revision;
    const task = validated({ ...next.task, revision });
    if (task.id !== id) throw new TaskStoreError("Task id changed during commit", 409);
    if (!current) ensureTaskDir(home, id);
    const persist = () => withDatabase(home, db => persistTaskRow(db, task));
    if (current && current.status !== "done" && (task.status === "done" || task.ownerEpoch !== current.ownerEpoch)) {
      commitWithContextDetach(home, current, persist);
    } else {
      persist();
    }
    return { task, value: next.value };
  });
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
