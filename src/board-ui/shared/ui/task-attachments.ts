import {
  inferTaskAttachmentMime, MAX_TASK_ATTACHMENTS, validateTaskAttachmentMeta, validateTaskAttachmentSize,
  type TaskAttachmentMime,
} from "../../../board/shared/task-attachments.js";

const SIZE_ERRORS = {
  empty: "无法添加空文件",
  count: `最多添加 ${MAX_TASK_ATTACHMENTS} 个附件，请先移除一个`,
  single: "单个附件不能超过 5 MiB",
  total: "附件合计不能超过 8 MiB",
};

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

function stagedTotalBytes(attachments: readonly StagedAttachment[]): number {
  return attachments.reduce((sum, attachment) => sum + attachment.size, 0);
}

interface StageFilesResult {
  readonly added: StagedAttachment[];
  readonly error: string | null;
}

export async function stageAttachmentFiles(
  files: readonly File[],
  existing: readonly StagedAttachment[],
  imagesOnly = false,
): Promise<StageFilesResult> {
  const added: StagedAttachment[] = [];
  let error: string | null = null;
  for (const file of files) {
    const mimeGuess = file.type || inferTaskAttachmentMime(file.name) || "application/octet-stream";
    const meta = validateTaskAttachmentMeta(file.name, mimeGuess);
    if (!meta.ok) {
      error ??= (meta.status === 415
        ? `不支持该附件类型：${file.name || "附件"}（允许图片、文本、Markdown、JSON、PDF）`
        : `附件名称不合法：${file.name || "附件"}`);
      continue;
    }
    if (imagesOnly && !meta.mime.startsWith("image/")) {
      error ??= `${meta.name}：请选择 PNG、JPEG、WebP 或 GIF 图片`;
      continue;
    }
    const sizeCheck = validateTaskAttachmentSize(file.size, {
      count: existing.length + added.length,
      totalBytes: stagedTotalBytes(existing) + stagedTotalBytes(added),
    });
    if (!sizeCheck.ok) {
      error ??= `${meta.name}：${SIZE_ERRORS[sizeCheck.reason]}`;
      continue;
    }
    try {
      const data = bytesToBase64(new Uint8Array(await file.arrayBuffer()));
      if (meta.mime.startsWith("image/")) {
        const preview = new Image();
        preview.src = `data:${meta.mime};base64,${data}`;
        await preview.decode?.();
      }
      stagedCounter += 1;
      added.push({
        id: `staged-${stagedCounter}`,
        name: meta.name,
        mime: meta.mime,
        size: file.size,
        data,
      });
    } catch {
      error ??= `无法读取 ${meta.name}，请检查文件内容与格式`;
    }
  }
  return { added, error };
}

export function clipboardFiles(data: DataTransfer | null): File[] {
  if (data?.files?.length) return Array.from(data.files);
  const files: File[] = [];
  for (const item of Array.from(data?.items ?? [])) {
    const file = item.kind === "file" && item.getAsFile();
    if (file) files.push(file);
  }
  return files;
}
