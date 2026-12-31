import { readFileSync, realpathSync, statSync } from "node:fs";
import { extname } from "node:path";
import {
  BOARD_IMAGE_PREVIEW_LIMIT, BOARD_PREVIEW_LIMIT, type BoardItem,
} from "@herdr-bots/protocol/types";
import { BoardFilePreviewError } from "../model/errors.js";

export { BoardFilePreviewError } from "../model/errors.js";

export type BoardFilePreviewKind = "text" | "image";

const IMAGE_MIME_BY_EXTENSION: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".bmp": "image/bmp",
  ".ico": "image/x-icon",
  ".avif": "image/avif",
};

export interface PreviewFileClassification {
  kind: BoardFilePreviewKind;
  mime: string;
  limit: number;
}

// Shared by board item file previews and the workspace fs preview route.
export function classifyPreviewFile(path: string): PreviewFileClassification {
  const mime = IMAGE_MIME_BY_EXTENSION[extname(path).toLowerCase()];
  if (mime) return { kind: "image", mime, limit: BOARD_IMAGE_PREVIEW_LIMIT };
  return { kind: "text", mime: "text/plain; charset=utf-8", limit: BOARD_PREVIEW_LIMIT };
}

function boardFileLimitMessage(classification: PreviewFileClassification): string {
  const limitMb = classification.limit / (1024 * 1024);
  return classification.kind === "image"
    ? `Image preview limit exceeded: images are limited to ${limitMb} MiB (${limitMb} MB).`
    : `Text preview limit exceeded: text and code files are limited to ${limitMb} MiB (${limitMb} MB).`;
}

export function assertPreviewFileLimit(size: number, classification: PreviewFileClassification): void {
  if (size > classification.limit) {
    throw new BoardFilePreviewError(boardFileLimitMessage(classification), 413, classification.limit);
  }
}

export interface BoardFilePreview {
  path: string;
  kind: BoardFilePreviewKind;
  mime: string;
  size: number;
  content?: string;
}

export interface BoardFileRaw {
  mime: string;
  data: Buffer;
}

function inspectWhitelistedFile(item: BoardItem, path: string): {
  canonical: string;
  size: number;
  classification: PreviewFileClassification;
} {
  if (!item.files.includes(path)) {
    throw new BoardFilePreviewError("file is not in the item whitelist", 403);
  }
  let canonical: string;
  try {
    canonical = realpathSync(path);
  } catch {
    throw new BoardFilePreviewError("file not found", 404);
  }
  if (canonical !== path || !item.files.includes(canonical)) {
    throw new BoardFilePreviewError("file path is no longer permitted", 403);
  }
  let info;
  try {
    info = statSync(canonical);
  } catch {
    throw new BoardFilePreviewError("file not found", 404);
  }
  if (!info.isFile()) throw new BoardFilePreviewError("not a regular file", 403);
  return { canonical, size: info.size, classification: classifyPreviewFile(canonical) };
}

export function readWhitelistedPreview(item: BoardItem, path: string): BoardFilePreview {
  const { canonical, size, classification } = inspectWhitelistedFile(item, path);
  if (classification.kind === "image") {
    assertPreviewFileLimit(size, classification);
    return { path: canonical, kind: "image", mime: classification.mime, size };
  }
  assertPreviewFileLimit(size, classification);
  const buffer = readFileSync(canonical);
  assertPreviewFileLimit(buffer.length, classification);
  return {
    path: canonical,
    kind: "text",
    mime: classification.mime,
    size: buffer.length,
    content: buffer.toString("utf8"),
  };
}

export function readWhitelistedRaw(item: BoardItem, path: string): BoardFileRaw {
  const { canonical, size, classification } = inspectWhitelistedFile(item, path);
  if (classification.kind !== "image") {
    throw new BoardFilePreviewError("Raw preview is only available for image files", 415);
  }
  assertPreviewFileLimit(size, classification);
  const data = readFileSync(canonical);
  assertPreviewFileLimit(data.length, classification);
  return { mime: classification.mime, data };
}
