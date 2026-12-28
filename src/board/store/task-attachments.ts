import { chmodSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  buildTaskAttachmentStorageName, inferTaskAttachmentMime, MAX_TASK_ATTACHMENTS,
  MAX_TASK_ATTACHMENTS_TOTAL_BYTES, MAX_TASK_ATTACHMENT_BYTES, validateTaskAttachmentMeta,
  validateTaskAttachmentSize, type TaskAttachmentMime,
} from "../shared/task-attachments.js";
import { isTaskId } from "../shared/tasks.js";
import { TaskStoreError } from "./tasks.js";
import { boardTaskFilesDir, isInsideDir, isRecord } from "./paths.js";

export interface TaskAttachmentUpload {
  readonly name: string;
  readonly mime: string;
  readonly data: string;
}

export interface PreparedTaskAttachment {
  readonly storageName: string;
  readonly mime: TaskAttachmentMime;
  readonly bytes: Buffer;
}

function decodeBase64Strict(raw: string): Buffer {
  const value = raw.trim();
  if (!value || value.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(value)) {
    throw new TaskStoreError("Attachment data must be valid base64", 400);
  }
  return Buffer.from(value, "base64");
}

function startsWithBytes(bytes: Buffer, prefix: readonly number[]): boolean {
  if (bytes.length < prefix.length) return false;
  return prefix.every((byte, index) => bytes[index] === byte);
}

function matchesMagic(mime: TaskAttachmentMime, bytes: Buffer): boolean {
  switch (mime) {
    case "image/png":
      return startsWithBytes(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case "image/jpeg":
      return startsWithBytes(bytes, [0xff, 0xd8, 0xff]);
    case "image/gif":
      return bytes.length >= 6 && ["GIF87a", "GIF89a"].includes(bytes.subarray(0, 6).toString("ascii"));
    case "image/webp":
      return bytes.length >= 12
        && bytes.subarray(0, 4).toString("ascii") === "RIFF"
        && bytes.subarray(8, 12).toString("ascii") === "WEBP";
    case "application/pdf":
      return startsWithBytes(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d]);
    case "text/plain":
    case "text/markdown":
    case "application/json": {
      if (bytes.includes(0)) return false;
      try {
        new TextDecoder("utf-8", { fatal: true }).decode(bytes);
        return true;
      } catch {
        return false;
      }
    }
  }
}

// 先完整校验并解码，再落盘，避免坏附件留下半成品任务。
export function prepareTaskAttachments(raw: unknown): PreparedTaskAttachment[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) throw new TaskStoreError("attachments must be an array", 400);
  if (raw.length > MAX_TASK_ATTACHMENTS) {
    throw new TaskStoreError(`Too many attachments (max ${MAX_TASK_ATTACHMENTS})`, 400);
  }
  const prepared: PreparedTaskAttachment[] = [];
  let totalBytes = 0;
  for (const [index, item] of raw.entries()) {
    if (!isRecord(item) || typeof item.name !== "string" || typeof item.mime !== "string" || typeof item.data !== "string") {
      throw new TaskStoreError("Each attachment requires name, mime and base64 data", 400);
    }
    const meta = validateTaskAttachmentMeta(item.name, item.mime);
    if (!meta.ok) throw new TaskStoreError(meta.error, meta.status);
    const bytes = decodeBase64Strict(item.data);
    const sizeCheck = validateTaskAttachmentSize(bytes.length, { count: prepared.length, totalBytes });
    if (!sizeCheck.ok) throw new TaskStoreError(sizeCheck.error, sizeCheck.status);
    if (!matchesMagic(meta.mime, bytes)) {
      throw new TaskStoreError(`Attachment content does not match declared type ${meta.mime}`, 415);
    }
    prepared.push({
      storageName: buildTaskAttachmentStorageName(index, meta.name, meta.mime),
      mime: meta.mime,
      bytes,
    });
    totalBytes += bytes.length;
  }
  if (totalBytes > MAX_TASK_ATTACHMENTS_TOTAL_BYTES) {
    throw new TaskStoreError("Attachments exceed the 8 MiB total size limit", 413);
  }
  return prepared;
}

export function writeTaskAttachmentFiles(
  home: string, taskId: string, attachments: readonly PreparedTaskAttachment[],
): void {
  if (attachments.length === 0) return;
  if (!isTaskId(taskId)) throw new TaskStoreError(`Invalid task id "${taskId}"`, 400);
  const dir = boardTaskFilesDir(home, taskId);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (process.platform !== "win32") {
    try { chmodSync(dir, 0o700); } catch { /* permissions best-effort */ }
  }
  for (const attachment of attachments) {
    if (!isInsideDir(join(dir, attachment.storageName), dir)) {
      throw new TaskStoreError("Attachment path escapes the task directory", 400);
    }
    const target = join(dir, attachment.storageName);
    if (existsSync(target)) {
      throw new TaskStoreError(`Attachment already exists: ${attachment.storageName}`, 409);
    }
    writeFileSync(target, attachment.bytes, { encoding: "utf8", flag: "wx", mode: 0o600 });
    if (process.platform !== "win32") {
      try { chmodSync(target, 0o600); } catch { /* permissions best-effort */ }
    }
  }
}

export function readStoredTaskAttachment(
  home: string, taskId: string, name: string,
): { readonly data: Buffer; readonly mime: TaskAttachmentMime } {
  if (!isTaskId(taskId)) throw new TaskStoreError("Invalid task id", 400);
  const dir = boardTaskFilesDir(home, taskId);
  const target = join(dir, name);
  if (!isInsideDir(target, dir)) throw new TaskStoreError("Invalid attachment path", 400);
  let size = 0;
  try {
    const stat = statSync(target);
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
