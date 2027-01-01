import { randomInt } from "node:crypto";
import { join } from "node:path";
import { isRecord } from "@herdr-bots/protocol/types";
import {
  buildTaskAttachmentStorageName, MAX_TASK_ATTACHMENTS,
  MAX_TASK_ATTACHMENTS_TOTAL_BYTES, validateTaskAttachmentMeta,
  validateTaskAttachmentSize, type TaskAttachmentMime,
} from "@herdr-bots/protocol/task-attachments";
import type { TaskMessageAttachment } from "@herdr-bots/protocol/tasks";
import { boardTaskFilesDir } from "../../adapters/paths.js";
import { readTask, readTaskOrNull } from "../../adapters/storage.js";
import {
  readStoredTaskAttachment, removeTaskAttachmentFiles, taskFileUploadExists, writeTaskAttachmentFiles,
} from "../../adapters/task-files.js";
import { TaskStoreError } from "../../model/errors.js";

export { readStoredTaskAttachment, writeTaskAttachmentFiles } from "../../adapters/task-files.js";

export interface TaskAttachmentUpload {
  readonly name: string;
  readonly mime: string;
  readonly data: string;
}

export interface PreparedTaskAttachment {
  readonly name: string;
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
export function prepareTaskAttachments(raw: unknown, kind: "task" | "followup" = "task"): PreparedTaskAttachment[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) throw new TaskStoreError("attachments must be an array", 400);
  if (raw.length > MAX_TASK_ATTACHMENTS) {
    throw new TaskStoreError(`Too many attachments (max ${MAX_TASK_ATTACHMENTS})`, 400);
  }
  // Reserve att1..att6 for publication. Each follow-up starts a fresh range, with exclusive writes below.
  const startIndex = kind === "followup" && raw.length ? randomInt(MAX_TASK_ATTACHMENTS, 2 ** 47) : 0;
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
      name: meta.name,
      storageName: buildTaskAttachmentStorageName(startIndex + index, meta.name, meta.mime),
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

export function readTaskAttachment(
  home: string, taskId: string, storageName: string,
): { readonly data: Buffer; readonly mime: TaskAttachmentMime } {
  const task = readTask(home, taskId);
  const inTimeline = task.timeline.some(event => event.kind === "message"
    && event.attachments?.some(file => file.storageName === storageName));
  if ((!task.files.includes(storageName) && !inTimeline) || !taskFileUploadExists(home, taskId, storageName)) {
    throw new TaskStoreError("Attachment not found", 404);
  }
  return readStoredTaskAttachment(home, taskId, storageName);
}

export function removeUnreferencedTaskFiles(home: string, taskId: string, storageNames: readonly string[]): void {
  if (!storageNames.length) return;
  const current = readTaskOrNull(home, taskId);
  const referenced = new Set<string>();
  if (current) {
    for (const file of current.files) referenced.add(file);
    for (const event of current.timeline) {
      if (event.kind !== "message" || !event.attachments) continue;
      for (const attachment of event.attachments) referenced.add(attachment.storageName);
    }
  }
  const removable = storageNames.filter(name =>
    !referenced.has(name) && !taskFileUploadExists(home, taskId, name));
  if (removable.length) removeTaskAttachmentFiles(home, taskId, removable);
}

// An offline Owner needs the paths during launch, before the message can be committed.
export async function withFollowupAttachments<T>(
  home: string, taskId: string, message: string, uploads: readonly PreparedTaskAttachment[],
  submit: (attachments: TaskMessageAttachment[], prompt: string) => Promise<T>,
): Promise<T> {
  if (!uploads.length) return submit([], message);
  const attachments = uploads.map(({ name, storageName }) => ({ name, storageName }));
  const dir = boardTaskFilesDir(home, taskId);
  const prompt = [message, ...attachments.map(file => `${JSON.stringify(file.name)}: ${join(dir, file.storageName)}`)]
    .filter(Boolean).join("\n");
  writeTaskAttachmentFiles(home, taskId, uploads);
  try {
    return await submit(attachments, prompt);
  } catch (error) {
    // A terminal submission can fail after the message was already recorded.
    removeUnreferencedTaskFiles(home, taskId, attachments.map(file => file.storageName));
    throw error;
  }
}
