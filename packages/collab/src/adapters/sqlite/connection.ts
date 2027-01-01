import { chmodSync, closeSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, openSync, readSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { isRecord } from "@herdr-bots/protocol/types";
import { boardPaths, sameBoardHome } from "../paths.js";
import { isPidAlive, readJsonFile } from "../io.js";
import { scanLegacy } from "../migrations/import-json.js";
import { archiveLegacy } from "../migrations/verify.js";
import { schema, SCHEMA_VERSION } from "./schema.js";
import { TaskPreviewBusyError, withStableSnapshotFile } from "./snapshot.js";
import { ensureHostWorkspace } from "./workspaces-store.js";

// Only synchronous nested calls share a handle. Closing at the outer boundary also
// releases WAL resources when a registered workspace is removed or replaced.
const active = new Map<string, DatabaseSync>();
const BUSY_TIMEOUT_MS = 5000;
const WAL_RETRY_MS = 10;
const SQLITE_BUSY = 5;
const SQLITE_BUSY_RECOVERY = 261;
const MIGRATE_HINT = `Preview with "board migrate --dry-run --json", then run "board migrate --json".`;

function migrationError(detail: string): Error {
  return Object.assign(new Error(`${detail} ${MIGRATE_HINT}`), { code: "BOARD_MIGRATION_REQUIRED" });
}

// First openers can contend on the journal switch. Existing WAL databases can
// also report SQLITE_BUSY_RECOVERY while another connection rebuilds the WAL index.
// Retry only the journal switch, before any migration or caller transition runs.
export function enableWal(db: DatabaseSync) {
  const deadline = performance.now() + BUSY_TIMEOUT_MS;
  for (;;) {
    try { return db.exec("PRAGMA journal_mode=WAL"); }
    catch (error) {
      const remaining = deadline - performance.now();
      if (remaining <= 0 || !isRecord(error)
        || (error.errcode !== SQLITE_BUSY && error.errcode !== SQLITE_BUSY_RECOVERY)) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Math.min(remaining, WAL_RETRY_MS));
    }
  }
}

// Keep the host WAL open between polls. No read transaction is held, so writers can checkpoint.
export function keepBoardWalOpen(home: string): () => void {
  const db = new DatabaseSync(boardPaths(home).database);
  try {
    db.exec(`PRAGMA busy_timeout=${BUSY_TIMEOUT_MS}; PRAGMA user_version`);
    return () => db.close();
  } catch (error) {
    db.close();
    throw error;
  }
}

export function readDatabaseVersion(database: string): number | null {
  if (!existsSync(database)) return null;
  const header = Buffer.alloc(100);
  const fd = openSync(database, "r");
  let length = 0;
  try { length = readSync(fd, header, 0, 100, 0); }
  finally { closeSync(fd); }
  if (length === 0) return 0;
  if (length < 100 || header.subarray(0, 16).toString("latin1") !== "SQLite format 3\0") {
    throw migrationError(`Board database is not a readable SQLite v${SCHEMA_VERSION} store: ${database}.`);
  }
  const mainVersion = header.readUInt32BE(60);
  const wal = database + "-wal";
  if (mainVersion === SCHEMA_VERSION || !existsSync(wal) || statSync(wal).size === 0) return mainVersion;
  // A committed WAL frame can carry a newer user_version than the main header.
  const temp = mkdtempSync(join(tmpdir(), "board-version-"));
  try {
    const copy = join(temp, "board.db");
    copyFileSync(database, copy);
    copyFileSync(wal, copy + "-wal");
    const db = new DatabaseSync(copy);
    try { return Number(db.prepare("PRAGMA user_version").get()?.user_version ?? mainVersion); }
    finally { db.close(); }
  } finally { rmSync(temp, { recursive: true, force: true }); }
}

function hasLegacySource(home: string): boolean {
  const scan = scanLegacy(home, true);
  return scan.files.size > 0 || scan.rows.size > 0
    || scan.report.skipped.length > 0 || scan.report.warnings.length > 0;
}

export function requireLegacyBoardStopped(home: string, serverFile: string): void {
  const server = readJsonFile(serverFile);
  if (isRecord(server) && typeof server.home === "string" && sameBoardHome(server.home, home)
    && typeof server.pid === "number" && isPidAlive(server.pid)) {
    throw new Error(`Stop the running Board (PID ${server.pid}) before migrating this workspace to SQLite.`);
  }
}

function configure(db: DatabaseSync): void {
  db.exec(`PRAGMA busy_timeout=${BUSY_TIMEOUT_MS}; PRAGMA foreign_keys=ON; PRAGMA synchronous=NORMAL`);
}

function createDatabase(home: string, database: string, dir: string): DatabaseSync {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(database);
  try {
    if (process.platform !== "win32") chmodSync(database, 0o600);
    enableWal(db);
    configure(db);
    transaction(db, () => {
      db.exec(schema);
      ensureHostWorkspace(db, home);
    });
    return db;
  } catch (error) {
    db.close();
    rmSync(database, { force: true });
    rmSync(database + "-wal", { force: true });
    rmSync(database + "-shm", { force: true });
    throw error;
  }
}

function openExisting(database: string): DatabaseSync {
  const version = readDatabaseVersion(database);
  if (version !== SCHEMA_VERSION) {
    throw migrationError(`Unsupported Board database version ${String(version)}; this Board requires SQLite schema v${SCHEMA_VERSION}.`);
  }
  const db = new DatabaseSync(database);
  try {
    enableWal(db);
    configure(db);
    const actual = db.prepare("PRAGMA user_version").get()?.user_version;
    if (actual !== SCHEMA_VERSION) {
      throw migrationError(`Unsupported Board database version ${String(actual)}; this Board requires SQLite schema v${SCHEMA_VERSION}.`);
    }
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

export function withDatabase<T>(home: string, run: (db: DatabaseSync) => T): T {
  const { dir, database } = boardPaths(home);
  const current = active.get(database);
  if (current) return run(current);
  let db: DatabaseSync;
  if (!existsSync(database)) {
    if (hasLegacySource(home)) {
      throw migrationError("Legacy Board JSON files require an explicit migration before opening this workspace.");
    }
    db = createDatabase(home, database, dir);
  } else {
    db = openExisting(database);
  }
  try {
    if (db.prepare("SELECT 1 FROM legacy_archive LIMIT 1").get()) {
      transaction(db, () => archiveLegacy(db, home));
    }
    active.set(database, db);
    return run(db);
  } finally {
    active.delete(database);
    db.close();
  }
}

// Explicit read path: missing stores yield the caller's empty value without creating
// directories, database files or sidecars. Legacy or wrong-version stores still fail
// with the migration hint and never mutate the source bytes.
export function withReadableDatabase<T>(
  home: string, fallback: () => T, run: (db: DatabaseSync) => T,
): T {
  const { database } = boardPaths(home);
  const current = active.get(database);
  if (current) return run(current);
  const deadline = performance.now() + BUSY_TIMEOUT_MS;
  let wait = WAL_RETRY_MS;
  for (;;) {
    try {
      if (!existsSync(database)) {
        if (hasLegacySource(home)) {
          throw migrationError("Legacy Board JSON files require an explicit migration before opening this workspace.");
        }
        return fallback();
      }
      const version = readDatabaseVersion(database);
      if (version !== SCHEMA_VERSION) {
        throw migrationError(`Unsupported Board database version ${String(version)}; this Board requires SQLite schema v${SCHEMA_VERSION}.`);
      }
      return withStableSnapshotFile(database, false, source => {
        const db = new DatabaseSync(source, { readOnly: true });
        try {
          db.exec(`PRAGMA busy_timeout=${BUSY_TIMEOUT_MS}; PRAGMA foreign_keys=ON`);
          const actual = db.prepare("PRAGMA user_version").get()?.user_version;
          if (actual !== SCHEMA_VERSION) {
            throw migrationError(`Unsupported Board database version ${String(actual)}; this Board requires SQLite schema v${SCHEMA_VERSION}.`);
          }
          return run(db);
        } finally { db.close(); }
      });
    } catch (error) {
      const busy = error instanceof TaskPreviewBusyError
        || (isRecord(error) && (error.errcode === SQLITE_BUSY || error.errcode === SQLITE_BUSY_RECOVERY));
      if (!busy || performance.now() >= deadline) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Math.min(wait, 25));
      wait = Math.min(wait * 2, 25);
    }
  }
}

export function transaction<T>(db: DatabaseSync, write: () => T): T {
  const nested = db.isTransaction;
  db.exec(nested ? "SAVEPOINT nested" : "BEGIN IMMEDIATE");
  try {
    const value = write();
    if (value instanceof Promise) throw new Error("Board transactions must be synchronous");
    db.exec(nested ? "RELEASE nested" : "COMMIT");
    return value;
  } catch (error) {
    db.exec(nested ? "ROLLBACK TO nested; RELEASE nested" : "ROLLBACK");
    throw error;
  }
}

export function boardTransaction<T>(home: string, write: () => T): T {
  return withDatabase(home, db => transaction(db, write));
}

export function tryBoardTransaction<T>(home: string, write: () => T): { value: T } | null {
  let started = false;
  try {
    return withDatabase(home, db => {
      db.exec("PRAGMA busy_timeout=0");
      try {
        const value = transaction(db, () => {
          db.exec(`PRAGMA busy_timeout=${BUSY_TIMEOUT_MS}`);
          started = true;
          return write();
        });
        return { value };
      } finally { db.exec(`PRAGMA busy_timeout=${BUSY_TIMEOUT_MS}`); }
    });
  } catch (error) {
    if (!started && isRecord(error) && error.errcode === SQLITE_BUSY) return null;
    throw error;
  }
}
