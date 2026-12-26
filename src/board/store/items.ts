import { randomBytes } from "node:crypto";
import { readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { BOARD_PREVIEW_LIMIT, type BoardField, type BoardItem } from "./types.js";
import { atomicWriteJson, boardItemFile, boardPaths, isDirectory, readJsonFile } from "./paths.js";
import { canonicalizeFiles, validateAnswers, validateFields } from "./fields.js";
import { ARTIFACT_ID_PATTERN, readArtifactOrNull } from "./artifacts.js";

export function createBoardItem(options: {
  home: string;
  title: string;
  summary?: string;
  scope?: string | null;
  replyTo?: string | null;
  fields?: BoardField[];
  files?: string[];
  artifacts?: string[];
  cwd?: string;
  env?: NodeJS.ProcessEnv;
}): BoardItem {
  const home = resolve(options.home);
  const title = options.title?.trim();
  if (!title) throw new Error("Board item title is required");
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
  atomicWriteJson(boardItemFile(home, id), item, 0o600);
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
  const dir = boardPaths(home).itemsDir;
  if (!isDirectory(dir)) return [];
  const items: BoardItem[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".json")) continue;
    const parsed = readJsonFile<BoardItem>(join(dir, entry.name));
    if (!parsed || typeof parsed.id !== "string" || typeof parsed.title !== "string") continue;
    items.push(parsed);
  }
  return items.sort((a, b) => (b.createdAt.localeCompare(a.createdAt)) || a.id.localeCompare(b.id));
}

export function readBoardItem(home: string, id: string): BoardItem {
  const file = boardItemFile(home, id);
  const parsed = readJsonFile<BoardItem>(file);
  if (!parsed || typeof parsed.id !== "string") throw new Error(`Board item not found: ${id}`);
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

export interface BoardFilePreview {
  path: string;
  content: string;
  size: number;
}

export function readBoardFilePreview(home: string, id: string, path: string): BoardFilePreview {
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
  if (info.size > BOARD_PREVIEW_LIMIT) {
    throw new BoardFilePreviewError("file too large", 413, BOARD_PREVIEW_LIMIT);
  }
  return { path: canonical, content: readFileSync(canonical, "utf8"), size: info.size };
}

export function writeBoardItem(home: string, item: BoardItem): BoardItem {
  const next = { ...item, updatedAt: new Date().toISOString() };
  atomicWriteJson(boardItemFile(home, next.id), next, 0o600);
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

export function saveBoardAnswers(
  home: string,
  id: string,
  rawAnswers: unknown,
  options: { noSend?: boolean } = {},
): BoardItem {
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
  return writeBoardItem(home, next);
}
