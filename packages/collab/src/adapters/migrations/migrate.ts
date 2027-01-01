import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { isRecord } from "@herdr-bots/protocol/types";
import { validateTaskRecord } from "@herdr-bots/protocol/task-validation";
import { boardPaths, isDirectory } from "../paths.js";
import { enableWal, readDatabaseVersion, requireLegacyBoardStopped, transaction } from "../sqlite/connection.js";
import { SCHEMA_VERSION } from "../sqlite/schema.js";
import { scanLegacy } from "./import-json.js";
import { archiveLegacy, type ArchiveReporter } from "./verify.js";
import { runChain, type ChainResult } from "./migrate-steps.js";
import { sourceFingerprint, legacyFingerprint } from "./fingerprint-source.js";
import { MigrationShapeError, type MigrationConflict } from "./errors.js";
import { withStableSnapshotFile, TaskPreviewBusyError } from "../sqlite/preview.js";

export interface MigrationOrphan {
  kind: string;
  source: string;
  id?: string;
  detail: string;
}

export interface MigrationReport {
  database: string;
  dryRun: boolean;
  from: number;
  to: number;
  sourceFingerprint: string;
  counts: Record<string, number>;
  scopeCounts: ChainResult["scopeCounts"];
  conflicts: MigrationConflict[];
  orphans: MigrationOrphan[];
  skipped: string[];
  warnings: string[];
  estimatedChanges: Record<string, number>;
  imported: number;
  archived: number;
  backupDir: string;
}

const EMPTY_SCOPE_COUNTS = { workspace: { asks: 0, artifacts: 0 }, task: { asks: 0, artifacts: 0, files: 0 } };
const ZERO_COUNTS = { tasks: 0, items: 0, artifacts: 0, workspaces: 0, active_task_contexts: 0, delivery_queue: 0 };
const KNOWN_BOARD_FILES = new Set(["board.db", "board.db-wal", "board.db-shm", "board.db-journal", "server.json", "workspaces.json", "artifacts.json"]);

interface Analysis { report: MigrationReport; fatal?: Error }

function emptyReport(home: string, dryRun: boolean, from: number, fp: string): MigrationReport {
  const { database } = boardPaths(home);
  return {
    database, dryRun, from, to: SCHEMA_VERSION, sourceFingerprint: fp,
    counts: { ...ZERO_COUNTS }, scopeCounts: EMPTY_SCOPE_COUNTS,
    conflicts: [], orphans: [], skipped: [], warnings: [], estimatedChanges: {},
    imported: 0, archived: 0, backupDir: "",
  };
}

function collectTaskRefs(task: { id: string; files: readonly string[]; timeline: readonly unknown[] }, referenced: Set<string>): void {
  for (const entry of task.files) referenced.add(`${task.id}/${entry}`);
  for (const event of task.timeline) {
    if (!isRecord(event) || event.kind !== "message" || !Array.isArray(event.attachments)) continue;
    for (const attachment of event.attachments) {
      if (isRecord(attachment) && typeof attachment.storageName === "string") {
        referenced.add(`${task.id}/${attachment.storageName}`);
      }
    }
  }
}

function collectScanOrphans(scan: ReturnType<typeof scanLegacy>, taskIds: Set<string>, referenced: Set<string>): void {
  for (const row of scan.rows.values()) {
    if (row.table !== "tasks") continue;
    taskIds.add(row.id);
    try { collectTaskRefs(validateTaskRecord(row.data), referenced); }
    catch { /* invalid tasks are reported through skipped/warnings */ }
  }
}

function collectDbOrphans(database: string, version: number, taskIds: Set<string>, referenced: Set<string>): void {
  if (!existsSync(database)) return;
  const db = new DatabaseSync(database, { readOnly: true });
  try {
    const hasTasks = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='tasks'").get();
    if (!hasTasks) return;
    for (const row of db.prepare("SELECT id, data FROM tasks").all() as Array<{ id?: unknown; data?: unknown }>) {
      if (typeof row.id !== "string") continue;
      taskIds.add(row.id);
      if (version === 1 || version === 2) {
        try { collectTaskRefs(validateTaskRecord(JSON.parse(String(row.data))), referenced); }
        catch { /* reported elsewhere */ }
      }
    }
    if (version !== 3) return;
    for (const row of db.prepare("SELECT task_id, storage_name FROM task_files").all() as Array<{ task_id?: unknown; storage_name?: unknown }>) {
      if (typeof row.task_id === "string" && typeof row.storage_name === "string") {
        referenced.add(`${row.task_id}/${row.storage_name}`);
      }
    }
  } finally { db.close(); }
}

function collectAttachmentOrphans(tasksDir: string, taskIds: Set<string>, referenced: Set<string>): MigrationOrphan[] {
  const orphans: MigrationOrphan[] = [];
  if (!existsSync(tasksDir)) return orphans;
  for (const entry of readdirSync(tasksDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const filesDir = join(tasksDir, entry.name, "files");
    if (!existsSync(filesDir) || !isDirectory(filesDir)) continue;
    for (const file of readdirSync(filesDir, { withFileTypes: true })) {
      if (!file.isFile()) continue;
      const source = `tasks/${entry.name}/files/${file.name}`;
      if (!taskIds.has(entry.name)) {
        orphans.push({ kind: "orphan_attachment", source, id: entry.name, detail: "Attachment file has no matching task" });
      } else if (!referenced.has(`${entry.name}/${file.name}`)) {
        orphans.push({ kind: "orphan_attachment", source, id: entry.name, detail: "Attachment file is not referenced by any task record" });
      }
    }
  }
  return orphans;
}

function collectOrphans(home: string, database: string | null, version: number, scan?: ReturnType<typeof scanLegacy>): MigrationOrphan[] {
  const { dir, tasksDir } = boardPaths(home);
  const taskIds = new Set<string>();
  const referenced = new Set<string>();
  if (scan) collectScanOrphans(scan, taskIds, referenced);
  if (database) collectDbOrphans(database, version, taskIds, referenced);
  const orphans = collectAttachmentOrphans(tasksDir, taskIds, referenced);
  if (!existsSync(dir)) return orphans;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    if (KNOWN_BOARD_FILES.has(entry.name) || entry.name.endsWith(".lock")) continue;
    orphans.push({ kind: "unknown_legacy_file", source: entry.name, detail: "Unrecognized file in Board directory" });
  }
  return orphans;
}

export function configureMigrationDb(db: DatabaseSync): void {
  db.exec("PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON; PRAGMA synchronous=NORMAL");
}

function analyzeMigration(home: string): Analysis {
  const { database } = boardPaths(home);
  if (!existsSync(database) || statSync(database).size === 0) {
    const scan = scanLegacy(home, true);
    const orphans = collectOrphans(home, null, 0, scan);
    const temp = mkdtempSync(join(tmpdir(), "board-migrate-"));
    try {
      const tempDb = join(temp, "board.db");
      const db = new DatabaseSync(tempDb);
      try {
        configureMigrationDb(db);
        const chain = transaction(db, () => runChain(db, home, true));
        return { report: buildReport(home, true, sourceFingerprint(home), chain, orphans, 0, 0, "") };
      } finally { db.close(); }
    } catch (error) {
      if (error instanceof MigrationShapeError) return shapeFailure(home, true, 0, sourceFingerprint(home), error, orphans);
      throw error;
    } finally { rmSync(temp, { recursive: true, force: true }); }
  }
  try { readDatabaseVersion(database); }
  catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    const report = emptyReport(home, true, 0, sourceFingerprint(home));
    report.conflicts = [{ kind: "corrupt_database", source: "board.db", detail }];
    report.orphans = collectOrphans(home, null, 0);
    return { report, fatal: error instanceof Error ? error : new Error(detail) };
  }
  try {
    return withStableSnapshotFile(database, true, source => {
      const liveFp = sourceFingerprint(home);
      const probe = new DatabaseSync(source, { readOnly: true });
      let actual: number;
      try { actual = Number((probe.prepare("PRAGMA user_version").get() as { user_version?: unknown } | undefined)?.user_version ?? 0); }
      finally { probe.close(); }
      if (actual !== 1 && actual !== 2 && actual !== 3) {
        const report = emptyReport(home, true, actual, liveFp);
        report.conflicts = [{ kind: "unsupported_version", source: "board.db", detail: `Unsupported Board database version ${actual}` }];
        return { report, fatal: new Error(`Unsupported Board database version ${actual}; this Board requires SQLite schema v${SCHEMA_VERSION}.`) };
      }
      const scan = scanLegacy(home, true);
      const orphans = collectOrphans(home, source, actual, scan);
      const db = new DatabaseSync(source);
      try {
        configureMigrationDb(db);
        const chain = transaction(db, () => runChain(db, home, true));
        return { report: buildReport(home, true, liveFp, chain, orphans, 0, 0, "") };
      } finally { db.close(); }
    });
  } catch (error) {
    if (error instanceof MigrationShapeError) return shapeFailure(home, true, 0, sourceFingerprint(home), error, []);
    throw error;
  }
}

function shapeFailure(
  home: string, dryRun: boolean, from: number, fp: string, error: MigrationShapeError, orphans: MigrationOrphan[],
): Analysis {
  const report = emptyReport(home, dryRun, from, fp);
  report.conflicts = [{ kind: "unknown_schema", source: "board.db", detail: error.message }];
  report.orphans = orphans;
  return { report, fatal: error };
}

function buildReport(
  home: string, dryRun: boolean, fp: string, chain: ChainResult, orphans: MigrationOrphan[],
  imported: number, archived: number, backupDir: string,
): MigrationReport {
  return {
    database: boardPaths(home).database, dryRun, from: chain.from, to: SCHEMA_VERSION, sourceFingerprint: fp,
    counts: chain.counts, scopeCounts: chain.scopeCounts, conflicts: chain.conflicts, orphans,
    skipped: chain.skipped, warnings: chain.warnings, estimatedChanges: chain.estimatedChanges,
    imported: dryRun ? 0 : imported, archived: dryRun ? 0 : archived, backupDir: dryRun ? "" : backupDir,
  };
}

interface FileSnapshot { path: string; existed: boolean; data?: Buffer }

function snapshotFiles(paths: string[]): FileSnapshot[] {
  return paths.map(path => ({ path, existed: existsSync(path), ...(existsSync(path) ? { data: readFileSync(path) } : {}) }));
}

function restoreFiles(snapshots: FileSnapshot[]): void {
  for (const snapshot of snapshots) {
    if (snapshot.existed && snapshot.data) writeFileSync(snapshot.path, snapshot.data);
    else rmSync(snapshot.path, { force: true });
  }
}

export function verifyCommittedDatabase(database: string): void {
  const db = new DatabaseSync(database, { readOnly: true });
  try {
    const row = db.prepare("PRAGMA user_version").get() as { user_version?: unknown } | undefined;
    if (Number(row?.user_version) !== SCHEMA_VERSION) throw new Error("Failed migration verification: reopened database version");
    const integrity = db.prepare("PRAGMA integrity_check").get() as { integrity_check?: string } | undefined;
    if (integrity?.integrity_check !== "ok") throw new Error("Failed migration verification: reopened integrity_check");
    if (db.prepare("PRAGMA foreign_key_check").all().length > 0) throw new Error("Failed migration verification: reopened foreign_key_check");
  } finally { db.close(); }
}

function conflictError(conflicts: MigrationConflict[]): Error {
  const detail = conflicts.map(conflict =>
    `${conflict.kind}${conflict.id ? ` (${conflict.id})` : ""} at ${conflict.source}: ${conflict.detail}`).join("; ");
  return Object.assign(new Error(`Board migration blocked by ${conflicts.length} conflict(s): ${detail}`), { conflicts });
}

function sourceChangedError(): Error {
  return Object.assign(new Error("Board migration source changed during analysis"), { code: "BOARD_MIGRATION_SOURCE_CHANGED" });
}

function executeOnce(home: string, options: { fingerprint?: string }): MigrationReport {
  const { dir, database } = boardPaths(home);
  const dbExists = existsSync(database);
  let version: number | null = null;
  try { version = dbExists ? readDatabaseVersion(database) : null; } catch { version = null; }
  if (version !== SCHEMA_VERSION) requireLegacyBoardStopped(home, join(dir, "server.json"));
  const fp = sourceFingerprint(home);
  if (options.fingerprint !== undefined && options.fingerprint !== fp) {
    throw new Error(`Source fingerprint mismatch: expected ${options.fingerprint}, current source is ${fp}`);
  }
  const analysis = analyzeMigration(home);
  if (analysis.fatal) throw analysis.fatal;
  if (analysis.report.conflicts.length > 0) throw conflictError(analysis.report.conflicts);
  if (sourceFingerprint(home) !== fp) throw sourceChangedError();
  const snapshots = snapshotFiles([database, database + "-wal", database + "-shm", database + "-journal"]);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(database);
  let chain: ChainResult;
  try {
    if (!dbExists && process.platform !== "win32") chmodSync(database, 0o600);
    enableWal(db);
    configureMigrationDb(db);
    const legacyBefore = legacyFingerprint(home);
    chain = transaction(db, () => {
      const result = runChain(db, home, false);
      if (result.conflicts.length > 0) throw conflictError(result.conflicts);
      if (legacyFingerprint(home) !== legacyBefore) throw sourceChangedError();
      return result;
    });
  } catch (error) {
    try { db.close(); } catch { /* already closed */ }
    const concurrent = error instanceof TaskPreviewBusyError
      || (error instanceof Error && (error as { code?: unknown }).code === "BOARD_MIGRATION_SOURCE_CHANGED");
    // SQLite already rolled back our transaction; restoring stale bytes would erase another process's commit.
    if (!concurrent) restoreFiles(snapshots);
    throw error;
  }
  db.close();
  verifyCommittedDatabase(database);
  let archived = 0;
  let backupDir = "";
  const archiveSkipped: string[] = [];
  const archiveWarnings: string[] = [];
  const adapter: ArchiveReporter = {
    report: { archived, backupDir },
    reportIssue: (source, error) => {
      if (!archiveSkipped.includes(source)) archiveSkipped.push(source);
      archiveWarnings.push(`${source}: ${error instanceof Error ? error.message : String(error)}`);
    },
  };
  const archiveDb = new DatabaseSync(database);
  try {
    configureMigrationDb(archiveDb);
    transaction(archiveDb, () => archiveLegacy(archiveDb, home, adapter));
    archived = adapter.report.archived;
    backupDir = adapter.report.backupDir;
  } finally { archiveDb.close(); }
  const report = buildReport(home, false, fp, chain, analysis.report.orphans, chain.imported, archived, backupDir);
  for (const source of archiveSkipped) if (!report.skipped.includes(source)) report.skipped.push(source);
  for (const warning of archiveWarnings) if (!report.warnings.includes(warning)) report.warnings.push(warning);
  return report;
}

export function migrateBoard(home: string, dryRun = false, options: { fingerprint?: string } = {}): MigrationReport {
  if (dryRun) return analyzeMigration(home).report;
  const explicit = options.fingerprint !== undefined;
  let lastError: unknown;
  for (let attempt = 0; attempt < 30; attempt++) {
    try { return executeOnce(home, options); }
    catch (error) {
      lastError = error;
      const retryable = !explicit && (error instanceof TaskPreviewBusyError
        || (error instanceof Error && (error as { code?: unknown }).code === "BOARD_MIGRATION_SOURCE_CHANGED"));
      if (!retryable) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5);
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Board migration did not stabilize");
}
