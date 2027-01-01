import {
  chmodSync, closeSync, existsSync, lstatSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { inferTaskAttachmentMime, MAX_TASK_ATTACHMENT_BYTES, type TaskAttachmentMime } from "@herdr-bots/protocol/task-attachments";
import { isTaskId } from "@herdr-bots/protocol/tasks";
import { TaskStoreError } from "../model/errors.js";
import { boardTaskDir, boardTaskFilesDir, isInsideDir } from "./paths.js";
import { withDatabase } from "./sqlite/connection.js";

function checkedFilesDir(home: string, taskId: string): string {
  if (!isTaskId(taskId)) throw new TaskStoreError("Invalid task id", 400);
  const dir = boardTaskFilesDir(home, taskId);
  if (lstatSync(boardTaskDir(home, taskId), { throwIfNoEntry: false })?.isSymbolicLink()
    || lstatSync(dir, { throwIfNoEntry: false })?.isSymbolicLink()) {
    throw new TaskStoreError("Invalid attachment directory", 400);
  }
  return dir;
}

export function writeTaskAttachmentFiles(
  home: string, taskId: string,
  attachments: readonly { readonly storageName: string; readonly bytes: Buffer }[],
): void {
  if (attachments.length === 0) return;
  const dir = checkedFilesDir(home, taskId);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (process.platform !== "win32") {
    try { chmodSync(dir, 0o700); } catch { /* permissions best-effort */ }
  }
  const written: string[] = [];
  try {
    for (const attachment of attachments) {
      const target = join(dir, attachment.storageName);
      if (!isInsideDir(target, dir)) throw new TaskStoreError("Attachment path escapes the task directory", 400);
      if (existsSync(target)) throw new TaskStoreError(`Attachment already exists: ${attachment.storageName}`, 409);
      const fd = openSync(target, "wx", 0o600);
      written.push(target);
      try { writeFileSync(fd, attachment.bytes); }
      finally { closeSync(fd); }
    }
  } catch (error) {
    for (const target of written) rmSync(target, { force: true });
    throw error;
  }
}

export function removeTaskAttachmentFiles(home: string, taskId: string, storageNames: readonly string[]): void {
  const dir = checkedFilesDir(home, taskId);
  for (const name of storageNames) rmSync(join(dir, name), { force: true });
}

export function readStoredTaskAttachment(
  home: string, taskId: string, name: string,
): { readonly data: Buffer; readonly mime: TaskAttachmentMime } {
  const dir = checkedFilesDir(home, taskId);
  const target = join(dir, name);
  if (!isInsideDir(target, dir)) throw new TaskStoreError("Invalid attachment path", 400);
  let size = 0;
  try {
    const stat = lstatSync(target);
    if (!stat.isFile()) throw new TaskStoreError("Attachment not found", 404);
    size = stat.size;
  } catch (error) {
    if (error instanceof TaskStoreError) throw error;
    throw new TaskStoreError("Attachment not found", 404);
  }
  if (size > MAX_TASK_ATTACHMENT_BYTES) throw new TaskStoreError("Attachment exceeds size limit", 413);
  const mime = inferTaskAttachmentMime(name);
  if (!mime) throw new TaskStoreError("Unsupported attachment type", 415);
  return { data: readFileSync(target), mime };
}

export function taskFileUploadExists(home: string, taskId: string, storageName: string): boolean {
  if (!existsSync(join(home, ".herdr-bots"))) return false;
  return Boolean(withDatabase(home, db =>
    db.prepare("SELECT 1 FROM task_files WHERE task_id=? AND storage_name=? AND kind='upload'")
      .get(taskId, storageName)));
}
