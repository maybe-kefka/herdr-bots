import {
  inferTaskAttachmentMime, validateTaskAttachmentMeta, validateTaskAttachmentSize,
  type TaskAttachmentMime,
} from "../../../board/shared/task-attachments.js";

export interface UploadFileLike {
  readonly name: string;
  readonly type: string;
  readonly size: number;
  arrayBuffer?: () => Promise<ArrayBuffer>;
}

export interface StagedAttachment {
  readonly id: string;
  readonly name: string;
  readonly mime: TaskAttachmentMime;
  readonly size: number;
  readonly data: string;
}

let stagedCounter = 0;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunk) {
    const slice = bytes.subarray(offset, Math.min(bytes.length, offset + chunk));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

async function readFileBytes(file: UploadFileLike): Promise<Uint8Array> {
  if (typeof file.arrayBuffer === "function") {
    return new Uint8Array(await file.arrayBuffer());
  }
  const reader = new FileReader();
  return await new Promise<Uint8Array>((resolvePromise, reject) => {
    reader.onload = () => resolvePromise(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(new Error("无法读取附件"));
    reader.readAsArrayBuffer(file as unknown as Blob);
  });
}

export function stagedTotalBytes(attachments: readonly StagedAttachment[]): number {
  return attachments.reduce((sum, attachment) => sum + attachment.size, 0);
}

export interface StageFilesResult {
  readonly added: StagedAttachment[];
  readonly error: string | null;
}

export async function stageAttachmentFiles(
  files: ArrayLike<UploadFileLike>,
  existing: readonly StagedAttachment[],
): Promise<StageFilesResult> {
  const added: StagedAttachment[] = [];
  let error: string | null = null;
  for (let index = 0; index < files.length; index += 1) {
    const file = files[index];
    if (!file) continue;
    const mimeGuess = file.type || inferTaskAttachmentMime(file.name) || "";
    const meta = validateTaskAttachmentMeta(file.name, mimeGuess);
    if (!meta.ok) {
      error = error ?? (meta.status === 415
        ? `不支持该附件类型：${file.name || "附件"}（允许图片、文本、Markdown、JSON、PDF）`
        : `附件名称不合法：${file.name || "附件"}`);
      continue;
    }
    const sizeCheck = validateTaskAttachmentSize(file.size, {
      count: existing.length + added.length,
      totalBytes: stagedTotalBytes(existing) + stagedTotalBytes(added),
    });
    if (!sizeCheck.ok) {
      error = error ?? `${meta.name}：${sizeCheck.error}`;
      continue;
    }
    try {
      const bytes = await readFileBytes(file);
      stagedCounter += 1;
      added.push({
        id: `staged-${stagedCounter}`,
        name: meta.name,
        mime: meta.mime,
        size: bytes.length,
        data: bytesToBase64(bytes),
      });
    } catch (readError) {
      error = error ?? (readError instanceof Error ? readError.message : String(readError));
    }
  }
  return { added, error };
}

export function clipboardFiles(clipboardData: DataTransfer | null | undefined): UploadFileLike[] {
  if (!clipboardData) return [];
  const files: UploadFileLike[] = [];
  if (clipboardData.files && clipboardData.files.length > 0) {
    for (let index = 0; index < clipboardData.files.length; index += 1) {
      const file = clipboardData.files[index];
      if (file) files.push(file as unknown as UploadFileLike);
    }
    return files;
  }
  if (clipboardData.items) {
    for (let index = 0; index < clipboardData.items.length; index += 1) {
      const item = clipboardData.items[index];
      if (item && item.kind === "file") {
        const file = item.getAsFile();
        if (file) files.push(file as unknown as UploadFileLike);
      }
    }
  }
  return files;
}
