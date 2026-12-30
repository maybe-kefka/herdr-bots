// 任务附件协议常量与纯校验（前后端共用，无 Node IO）。

export const MAX_TASK_ATTACHMENT_BYTES = 5 * 1024 * 1024;
export const MAX_TASK_ATTACHMENTS = 6;
export const MAX_TASK_ATTACHMENTS_TOTAL_BYTES = 8 * 1024 * 1024;
export const TASK_CREATE_BODY_LIMIT = 12 * 1024 * 1024;

export const TASK_ATTACHMENT_MIMES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "text/plain",
  "text/markdown",
  "application/json",
  "application/pdf",
] as const;

export type TaskAttachmentMime = (typeof TASK_ATTACHMENT_MIMES)[number];

const MIME_EXTENSIONS: Record<TaskAttachmentMime, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "text/plain": "txt",
  "text/markdown": "md",
  "application/json": "json",
  "application/pdf": "pdf",
};

const EXTENSION_MIMES: Record<string, TaskAttachmentMime> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  txt: "text/plain",
  md: "text/markdown",
  markdown: "text/markdown",
  json: "application/json",
  pdf: "application/pdf",
};

const STORED_NAME_RE = /^att\d+-[A-Za-z0-9][A-Za-z0-9._-]{0,60}$/;

export function isAllowedTaskAttachmentMime(mime: string): mime is TaskAttachmentMime {
  return (TASK_ATTACHMENT_MIMES as readonly string[]).includes(mime);
}

export function inferTaskAttachmentMime(name: string): TaskAttachmentMime | null {
  const clean = name.split(/[?#]/)[0] ?? name;
  const slash = Math.max(clean.lastIndexOf("/"), clean.lastIndexOf("\\"));
  const dot = clean.lastIndexOf(".");
  if (dot <= slash || dot === clean.length - 1) return null;
  return EXTENSION_MIMES[clean.slice(dot + 1).toLowerCase()] ?? null;
}

export function attachmentExtensionForMime(mime: string): string {
  return isAllowedTaskAttachmentMime(mime) ? MIME_EXTENSIONS[mime] : "bin";
}

export function isStoredTaskAttachmentName(value: string): boolean {
  return STORED_NAME_RE.test(value) && !value.includes("..");
}

export function taskAttachmentRefs(files: readonly string[]): string[] {
  return files.filter(entry => isStoredTaskAttachmentName(entry));
}

export type TaskAttachmentMetaResult =
  | { readonly ok: true; readonly name: string; readonly mime: TaskAttachmentMime }
  | { readonly ok: false; readonly status: number; readonly error: string };

export function validateTaskAttachmentMeta(rawName: unknown, rawMime: unknown): TaskAttachmentMetaResult {
  if (typeof rawName !== "string") {
    return { ok: false, status: 400, error: "Attachment name must be a string" };
  }
  const name = rawName.trim();
  if (
    !name || name.length > 120 || name.startsWith(".") || name.includes("..") ||
    /[\\/\0]/.test(name) || /[\u0000-\u001f\u007f]/.test(name)
  ) {
    return { ok: false, status: 400, error: "Invalid attachment name" };
  }
  if (typeof rawMime !== "string" || !rawMime.trim()) {
    return { ok: false, status: 400, error: "Attachment mime is required" };
  }
  const mime = rawMime.trim().toLowerCase();
  if (!isAllowedTaskAttachmentMime(mime)) {
    return { ok: false, status: 415, error: `Unsupported attachment type: ${mime}` };
  }
  return { ok: true, name, mime };
}

export function validateTaskAttachmentSize(
  size: number,
  context: { readonly count: number; readonly totalBytes: number },
): { readonly ok: true } | {
  readonly ok: false;
  readonly reason: "empty" | "count" | "single" | "total";
  readonly status: number;
  readonly error: string;
} {
  if (!Number.isFinite(size) || size <= 0) {
    return { ok: false, reason: "empty", status: 400, error: "Attachment is empty" };
  }
  if (context.count >= MAX_TASK_ATTACHMENTS) {
    return { ok: false, reason: "count", status: 400, error: `Too many attachments (max ${MAX_TASK_ATTACHMENTS})` };
  }
  if (size > MAX_TASK_ATTACHMENT_BYTES) {
    return { ok: false, reason: "single", status: 413, error: "Attachment exceeds the 5 MiB size limit" };
  }
  if (context.totalBytes + size > MAX_TASK_ATTACHMENTS_TOTAL_BYTES) {
    return { ok: false, reason: "total", status: 413, error: "Attachments exceed the 8 MiB total size limit" };
  }
  return { ok: true };
}

function slugifyAttachmentName(rawName: string): string {
  const dot = rawName.lastIndexOf(".");
  const base = dot > 0 && dot < rawName.length - 1 ? rawName.slice(0, dot) : rawName;
  const slug = base
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^[-._]+/, "")
    .slice(0, 40)
    .replace(/[-.]+$/, "");
  return slug || "file";
}

export function buildTaskAttachmentStorageName(index: number, rawName: string, mime: string): string {
  const safeIndex = Number.isInteger(index) && index >= 0 ? index : 0;
  const extension = attachmentExtensionForMime(mime);
  return `att${safeIndex + 1}-${slugifyAttachmentName(rawName)}.${extension}`;
}
