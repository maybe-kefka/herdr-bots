import { createHash, randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { expandTilde } from "@herdr-bots/bots/workspace";
import { fingerprint } from "../fingerprint.js";
import { boardPaths, canonicalPath } from "../paths.js";
import type { BoardImportConflict, BoardImportScopeCounts } from "./import-multi-types.js";

const ARCHIVE_RECEIPT_PREFIX = "import:";
export const FREEZE_LOCK_FILE = "import.lock";
export const ARCHIVE_FILE_NAMES = ["board.db", "board.db-wal", "board.db-shm", "board.db-journal"] as const;
const ARCHIVE_MARKER_FILE = "import.archive.json";
export const PHYSICAL_TABLES = [
  "workspaces", "registry", "tasks", "asks", "artifacts", "task_artifacts", "ask_artifacts", "task_files",
  "active_task_contexts", "delivery_queue", "delivery_batches", "legacy_imports", "legacy_archive",
] as const;
export const LOGICAL_TABLES = [
  "task", "task_file", "task_artifact", "artifact", "ask", "ask_artifact", "active_context",
  "delivery_queue", "delivery_batch",
] as const;
export type LogicalTable = (typeof LOGICAL_TABLES)[number];
export const PHYSICAL_TABLE_BY_LOGICAL: Record<LogicalTable, string> = {
  task: "tasks", task_file: "task_files", task_artifact: "task_artifacts", artifact: "artifacts",
  ask: "asks", ask_artifact: "ask_artifacts", active_context: "active_task_contexts",
  delivery_queue: "delivery_queue", delivery_batch: "delivery_batches",
};

export function emptyScopeCounts(): BoardImportScopeCounts {
  return { workspace: { asks: 0, artifacts: 0 }, task: { asks: 0, artifacts: 0, files: 0 } };
}

export function emptyPhysicalCounts(): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const table of PHYSICAL_TABLES) counts[table] = 0;
  return counts;
}

export function normalizeImportSourcePath(input: string, baseDir = process.cwd()): string {
  if (typeof input !== "string" || !input.trim() || input.includes("\0")) {
    throw new Error("Import source paths must be non-empty strings");
  }
  const absolute = resolve(baseDir, expandTilde(input));
  return basename(absolute) === ".herdr-bots" ? dirname(absolute) : absolute;
}

export function canonicalImportHome(input: string, baseDir = process.cwd()): string {
  return canonicalPath(normalizeImportSourcePath(input, baseDir));
}

export function sourceIdFor(home: string): string {
  return `src-${createHash("sha256").update(canonicalPath(home)).digest("hex").slice(0, 16)}`;
}

export function receiptTableName(sourceId: string, logical: LogicalTable): string {
  return `import:${sourceId}:${logical}`;
}

export function archiveReceiptSource(sourceId: string): string {
  return `${ARCHIVE_RECEIPT_PREFIX}${sourceId}`;
}

function stableValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const result: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) result[key] = stableValue(record[key]);
    return result;
  }
  return value;
}

export function stableJson(value: unknown): string {
  return JSON.stringify(stableValue(value));
}

export function jsonTextHash(raw: string | null): string {
  if (raw === null) return fingerprint("null");
  try { return fingerprint(stableJson(JSON.parse(raw))); }
  catch { return fingerprint(raw); }
}

export function sourceFingerprintFromFiles(sourceId: string, files: {
  readonly database: string | null;
  readonly wal: string | null;
}): string {
  const parts = [`source:${sourceId}`];
  parts.push(files.database && existsSync(files.database)
    ? `db:${fingerprint(readFileSync(files.database))}` : "db:missing");
  parts.push(files.wal && existsSync(files.wal)
    ? `wal:${fingerprint(readFileSync(files.wal))}` : "wal:absent");
  return fingerprint(parts.join("\n"));
}

export function combinedImportFingerprint(entries: readonly { sourceId: string; fingerprint: string }[]): string {
  const sorted = [...entries].sort((a, b) => a.sourceId.localeCompare(b.sourceId) || a.fingerprint.localeCompare(b.fingerprint));
  return fingerprint(sorted.map(entry => `${entry.sourceId}:${entry.fingerprint}`).join("\n"));
}

export function safeStorageName(name: string): boolean {
  return typeof name === "string" && name.length > 0 && name === basename(name) && name !== "." && name !== ".."
    && !name.includes("\0") && !name.includes("/") && !name.includes("\\");
}

export function sourceFreezeLockPath(sourceHome: string): string {
  return join(boardPaths(sourceHome).dir, FREEZE_LOCK_FILE);
}

export function sourceArchiveMarkerPath(sourceHome: string): string {
  return join(boardPaths(sourceHome).dir, ARCHIVE_MARKER_FILE);
}

export function conflict(source: string, kind: string, detail: string, extra: Partial<BoardImportConflict> = {}): BoardImportConflict {
  return { kind, source, detail, ...extra };
}

export function addConflict(list: BoardImportConflict[], value: BoardImportConflict): void {
  const duplicate = list.some(item => item.kind === value.kind && item.source === value.source
    && item.id === value.id && item.detail === value.detail);
  if (!duplicate) list.push(value);
}

export function artifactScopeKey(kind: string, id: string, name: string): string {
  return `${kind}\u0000${id}\u0000${name}`;
}

export function randomToken(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${randomBytes(4).toString("hex")}`;
}
