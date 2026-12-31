import { boardItemFile, canonicalizeFiles } from "@herdr-bots/collab/paths";
import type { TerminalReceipt } from "@herdr-bots/hc/delivery";
import { randomBytes } from "node:crypto";
import { readFileSync, realpathSync, statSync } from "node:fs";
import { extname, resolve } from "node:path";
import {
  BOARD_IMAGE_PREVIEW_LIMIT, BOARD_PREVIEW_LIMIT, type BoardField, type BoardItem,
} from "./types.js";
import { boardTransaction, enqueueDelivery, readRecord, records, writeRecord } from "./sqlite.js";
import { validItem } from "./command-response.js";
import { validateAnswers, validateFields } from "@herdr-bots/protocol/fields";
import { ARTIFACT_ID_PATTERN, readArtifactOrNull } from "./artifacts.js";
import { readTaskOrNull } from "./task-storage.js";
import { isTaskId } from "@herdr-bots/protocol/tasks";

export function createBoardItem(options: {
  home: string;
  title: string;
  summary?: string;
  scope?: string | null;
  replyTo?: string | null;
  taskId?: string | null;
  fields?: BoardField[];
  files?: string[];
  artifacts?: string[];
  cwd?: string;
  env?: NodeJS.ProcessEnv;
}): BoardItem {
  const home = resolve(options.home);
  const title = options.title?.trim();
  if (!title) throw new Error("Board item title is required");
  if (options.taskId !== undefined && options.taskId !== null && !isTaskId(options.taskId)) {
    throw new Error(`Invalid task id "${String(options.taskId)}"`);
  }
  const fields = validateFields(options.fields ?? []);
  const files = canonicalizeFiles(options.files ?? [], options.cwd ?? process.cwd());
  const artifacts = normalizeArtifactRefs(home, options.artifacts);
  const env = options.env ?? process.env;
  const now = new Date().toISOString();
  const id = `q-${Date.now().toString(36)}-${randomBytes(4).toString("hex")}`;
  const replyTo = options.replyTo?.trim() || null;
  const item: BoardItem = {
    id,
    home,
    title,
    summary: options.summary ?? "",
    scope: options.scope?.trim() || null,
    replyTo,
    ...(options.taskId ? { taskId: options.taskId } : {}),
    bot: env.BOTS_CURRENT_BOT ?? null,
    team: env.BOTS_CURRENT_TEAM ?? null,
    role: env.BOTS_CURRENT_ROLE ?? null,
    runId: env.BOTS_TEAM_RUN_ID ?? null,
    status: "open",
    fields,
    files,
    ...(artifacts?.length ? { artifacts } : {}),
    createdAt: now,
    delivery: {
      status: "pending",
      target: replyTo,
      attempts: 0,
    },
  };
  writeRecord(home, "items", id, item);
  return item;
}

function normalizeArtifactRefs(home: string, raw: unknown): string[] | undefined {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw)) throw new Error("artifacts must be a list of artifact ids");
  const ids: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string" || !ARTIFACT_ID_PATTERN.test(item)) {
      throw new Error(`Invalid artifact id "${String(item)}"`);
    }
    if (!readArtifactOrNull(home, item)) throw new Error(`Artifact not found in workspace: ${item}`);
    if (!ids.includes(item)) ids.push(item);
  }
  return ids;
}

export function listBoardItems(home: string): BoardItem[] {
  const items = records(home, "items").filter(validItem);
  return items.sort((a, b) => (b.createdAt.localeCompare(a.createdAt)) || a.id.localeCompare(b.id));
}

export function readBoardItem(home: string, id: string): BoardItem {
  boardItemFile(home, id);
  const parsed = readRecord(home, "items", id);
  if (!validItem(parsed) || parsed.id !== id) throw new Error(`Board item not found: ${id}`);
  return parsed;
}

export class BoardFilePreviewError extends Error {
  statusCode: number;
  limit?: number;
  constructor(message: string, statusCode: number, limit?: number) {
    super(message);
    this.name = "BoardFilePreviewError";
    this.statusCode = statusCode;
    if (limit !== undefined) this.limit = limit;
  }
}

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

function inspectBoardFile(home: string, id: string, path: string): {
  canonical: string;
  size: number;
  classification: PreviewFileClassification;
} {
  let item: BoardItem;
  try {
    item = readBoardItem(home, id);
  } catch {
    throw new BoardFilePreviewError("item not found", 404);
  }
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

export function readBoardFilePreview(home: string, id: string, path: string): BoardFilePreview {
  const { canonical, size, classification } = inspectBoardFile(home, id, path);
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

export function readBoardFileRaw(home: string, id: string, path: string): BoardFileRaw {
  const { canonical, size, classification } = inspectBoardFile(home, id, path);
  if (classification.kind !== "image") {
    throw new BoardFilePreviewError("Raw preview is only available for image files", 415);
  }
  assertPreviewFileLimit(size, classification);
  const data = readFileSync(canonical);
  assertPreviewFileLimit(data.length, classification);
  return { mime: classification.mime, data };
}

export function writeBoardItem(home: string, item: BoardItem): BoardItem {
  const next = { ...item, updatedAt: new Date().toISOString() };
  boardItemFile(home, next.id);
  writeRecord(home, "items", next.id, next);
  return next;
}

export function formatAnswerValue(value: unknown): string {
  if (Array.isArray(value)) return value.map(item => formatAnswerValue(item)).join(", ");
  if (typeof value === "boolean") return value ? "true" : "false";
  return String(value ?? "").replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/\|/g, "\\|");
}

export function formatBoardReply(item: BoardItem): string {
  const answers = item.answers ?? {};
  const rendered = item.fields
    .filter(field => Object.hasOwn(answers, field.name))
    .map(field => `${field.name}=${formatAnswerValue(answers[field.name])}`);
  const parts = [
    `[BOARD_REPLY] id=${item.id} scope=${item.scope ?? "-"}`,
    item.title,
    ...rendered,
  ];
  return parts.join(" | ");
}

export function finishAnswer(home: string, item: BoardItem, receipt: TerminalReceipt): BoardItem {
  const now = new Date().toISOString();
  const delivery = {
    id: receipt.id, target: receipt.target || item.delivery.target,
    attempts: item.delivery.attempts + 1, lastAttemptAt: now, outcome: receipt.status,
  };
  return writeBoardItem(home, {
    ...item,
    delivery: receipt.status === "delivered"
      ? { ...delivery, status: "delivered", deliveredAt: receipt.deliveredAt ?? now }
      : { ...delivery, status: "delivery_failed", error: receipt.error },
  });
}

export function queueAnswer(home: string, item: BoardItem, target: string, id = `ask-${item.id}-${item.delivery.attempts}`) {
  const task = item.taskId ? readTaskOrNull(home, item.taskId) : null;
  const event = task?.timeline.find(entry => entry.kind === "ask" && entry.itemId === item.id);
  enqueueDelivery(home, id, {
    kind: "ask", target, message: formatBoardReply(item), context: { askId: item.id },
    taskId: item.taskId, ownerEpoch: task?.ownerEpoch, eventId: event?.id,
  });
}

export function saveBoardAnswers(
  home: string,
  id: string,
  rawAnswers: unknown,
  options: { noSend?: boolean } = {},
): BoardItem {
  return boardTransaction(home, () => {
    const item = readBoardItem(home, id);
    if (item.status !== "open") {
      throw Object.assign(new Error(`Board item ${id} is already answered`), { statusCode: 409 });
    }
    const answers = validateAnswers(item.fields, rawAnswers);
    const now = new Date().toISOString();
    const next: BoardItem = {
      ...item,
      status: "answered",
      answers,
      answeredAt: now,
      delivery: {
        status: options.noSend ? "pending" : "delivering",
        target: item.delivery?.target ?? item.replyTo ?? null,
        attempts: item.delivery?.attempts ?? 0,
      },
    };
    if (!options.noSend && next.delivery.target) queueAnswer(home, next, next.delivery.target);
    return writeBoardItem(home, next);
  });
}
