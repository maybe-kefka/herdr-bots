import { chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fingerprint } from "../fingerprint.js";
import { boardPaths } from "../paths.js";
import { transaction } from "../sqlite/connection.js";
import { configureMigrationDb } from "./migrate.js";
import { archiveDirFor, removeArchiveMarker, updateFreezeLock, writeArchiveMarker, writePrivateJson } from "./import-multi-lock.js";
import type { SourceAnalysis } from "./import-multi-source.js";
import { ARCHIVE_FILE_NAMES, archiveReceiptSource, stableJson } from "./import-multi-util.js";

interface ArchiveResult {
  readonly archived: boolean;
  readonly backupDir: string;
  readonly resumed: boolean;
}

function ensureArchiveRoot(sourceHome: string): string {
  const root = join(boardPaths(sourceHome).dir, "import-archive");
  if (existsSync(root) && !lstatSync(root).isDirectory()) {
    throw new Error(`Archive root is not a directory: ${root}`);
  }
  mkdirSync(root, { recursive: true, mode: 0o700 });
  if (process.platform !== "win32") {
    try { chmodSync(root, 0o700); } catch { /* best effort */ }
  }
  return root;
}

function fileHash(path: string): string {
  return fingerprint(readFileSync(path));
}

function moveOrVerify(livePath: string, archivedPath: string): void {
  const live = existsSync(livePath);
  const archived = existsSync(archivedPath);
  if (live && archived) {
    if (!lstatSync(livePath).isFile() || !lstatSync(archivedPath).isFile()
      || fileHash(livePath) !== fileHash(archivedPath)) {
      throw new Error(`Archive destination already exists with different bytes: ${archivedPath}`);
    }
    rmSync(livePath, { force: true });
    return;
  }
  if (live) renameSync(livePath, archivedPath);
}

function importReceiptsSummary(targetHome: string, sourceId: string): { count: number; hash: string } {
  const { database } = boardPaths(targetHome);
  if (!existsSync(database)) return { count: 0, hash: fingerprint(stableJson([])) };
  const db = new DatabaseSync(database, { readOnly: true });
  try {
    const rows = db.prepare("SELECT table_name, id, hash FROM legacy_imports WHERE table_name LIKE ? ORDER BY table_name, id")
      .all(`import:${sourceId}:%`) as Array<{ table_name?: unknown; id?: unknown; hash?: unknown }>;
    const normalized = rows.map(row => [String(row.table_name), String(row.id), String(row.hash)]);
    return { count: normalized.length, hash: fingerprint(stableJson(normalized)) };
  } finally { db.close(); }
}

function archiveManifest(archiveDir: string, source: SourceAnalysis, targetHome: string): Record<string, unknown> {
  const files: Array<{ name: string; size: number; sha256: string }> = [];
  for (const name of ARCHIVE_FILE_NAMES) {
    const path = join(archiveDir, name);
    if (!existsSync(path)) continue;
    const stat = lstatSync(path);
    if (!stat.isFile()) throw new Error(`Archived path is not a regular file: ${path}`);
    files.push({ name, size: stat.size, sha256: fileHash(path) });
  }
  return {
    sourceId: source.report.sourceId, sourceHome: source.report.home, fingerprint: source.report.fingerprint,
    archivedAt: new Date().toISOString(), files,
    counts: source.report.counts, scopeCounts: source.report.scopeCounts, workspaces: source.report.workspaces,
    receipts: importReceiptsSummary(targetHome, source.report.sourceId),
  };
}

function writeArchiveReceipt(targetHome: string, sourceId: string, hash: string, backupDir: string): void {
  const { database } = boardPaths(targetHome);
  if (!existsSync(database)) throw new Error(`Target Board database is missing: ${database}`);
  const db = new DatabaseSync(database);
  try {
    configureMigrationDb(db);
    transaction(db, () => {
      const existing = db.prepare("SELECT hash,backup FROM legacy_archive WHERE source=?")
        .get(archiveReceiptSource(sourceId)) as { hash?: unknown; backup?: unknown } | undefined;
      if (existing && existing.hash === hash && existing.backup === backupDir) return;
      db.prepare(`INSERT INTO legacy_archive(source,hash,backup) VALUES (?,?,?)
        ON CONFLICT(source) DO UPDATE SET hash=excluded.hash, backup=excluded.backup`)
        .run(archiveReceiptSource(sourceId), hash, backupDir);
    });
  } finally { db.close(); }
}

export function archiveSourceDatabase(source: SourceAnalysis, targetHome: string, ownLockToken: string): ArchiveResult {
  const sourceHome = source.report.home;
  if (source.completed) {
    return { archived: false, backupDir: source.archiveReceipt?.backup ?? source.report.backupDir, resumed: false };
  }
  const { dir } = boardPaths(sourceHome);
  const markerPrior = source.marker !== null;
  const lockPrior = source.lockState.state !== "none" && source.lockState.lock?.archiveDir;
  const receiptPrior = source.archiveReceipt !== null;
  const archiveDir = source.marker?.archiveDir
    ?? (source.lockState.state !== "none" ? source.lockState.lock?.archiveDir : undefined)
    ?? source.archiveReceipt?.backup
    ?? archiveDirFor(sourceHome, source.report.sourceId, new Date().toISOString());
  const resumed = markerPrior || Boolean(lockPrior) || receiptPrior;
  if (ownLockToken) updateFreezeLock(sourceHome, ownLockToken, { archiveDir });
  writeArchiveMarker(sourceHome, {
    sourceId: source.report.sourceId, fingerprint: source.report.fingerprint, archiveDir,
  });
  ensureArchiveRoot(sourceHome);
  if (existsSync(archiveDir) && !lstatSync(archiveDir).isDirectory()) {
    throw new Error(`Archive directory target is not a directory: ${archiveDir}`);
  }
  mkdirSync(archiveDir, { recursive: true, mode: 0o700 });
  if (process.platform !== "win32") {
    try { chmodSync(archiveDir, 0o700); } catch { /* best effort */ }
  }
  for (const name of ARCHIVE_FILE_NAMES) moveOrVerify(join(dir, name), join(archiveDir, name));
  if (!existsSync(join(archiveDir, "board.db"))) throw new Error("Archive is missing board.db after move");
  const manifest = archiveManifest(archiveDir, source, targetHome);
  writePrivateJson(join(archiveDir, "manifest.json"), manifest);
  writeArchiveReceipt(targetHome, source.report.sourceId, source.report.fingerprint, archiveDir);
  removeArchiveMarker(sourceHome);
  return { archived: true, backupDir: archiveDir, resumed };
}
