import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import { validateFields } from "@herdr-bots/protocol/fields";
import { isTaskId } from "@herdr-bots/protocol/tasks";
import type { BoardField, BoardItem } from "@herdr-bots/protocol/types";
import { boardItemFile, canonicalizeFiles } from "../../adapters/paths.js";
import { listStoredItems, readStoredItem, storeItem } from "../../adapters/sqlite/assets.js";
import { ARTIFACT_ID_PATTERN, readArtifactOrNull } from "../artifacts/artifacts.js";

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
  storeItem(home, item);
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
  const items = listStoredItems(home);
  return items.sort((a, b) => (b.createdAt.localeCompare(a.createdAt)) || a.id.localeCompare(b.id));
}

export function readBoardItem(home: string, id: string): BoardItem {
  boardItemFile(home, id);
  const parsed = readStoredItem(home, id);
  if (!parsed) throw new Error(`Board item not found: ${id}`);
  return parsed;
}

export function writeBoardItem(home: string, item: BoardItem): BoardItem {
  const next = { ...item, updatedAt: new Date().toISOString() };
  storeItem(home, next);
  return next;
}
