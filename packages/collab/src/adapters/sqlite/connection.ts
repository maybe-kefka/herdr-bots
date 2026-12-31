import { chmodSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { isRecord } from "@herdr-bots/protocol/types";
import { boardPaths, sameBoardHome } from "../paths.js";
import { isPidAlive, readJsonFile } from "../io.js";
import { scanLegacy } from "../migrations/import-json.js";
import { archiveLegacy, importLegacy, type Migration } from "../migrations/verify.js";
import { batchSchema, schema } from "./schema.js";

// Only synchronous nested calls share a handle. Closing at the outer boundary also
// releases WAL resources when a registered workspace is removed or replaced.
const active = new Map<string, DatabaseSync>();
const BUSY_TIMEOUT_MS = 5000;
const WAL_RETRY_MS = 10;
const SQLITE_BUSY = 5;
const SQLITE_BUSY_RECOVERY = 261;

// First openers can contend on the journal switch. Existing WAL databases can
// also report SQLITE_BUSY_RECOVERY while another connection rebuilds the WAL index.
// Retry only the journal switch, before any migration or caller transition runs.
function enableWal(db: DatabaseSync) {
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

export function migrateBoard(home: string, dryRun = false) {
  if (dryRun) return scanLegacy(home, true).report;
  return withDatabase(home, (_db, migration) => {
    if (!migration) throw new Error("Cannot migrate inside a Board transaction");
    return migration.report;
  }, true);
}

function requireLegacyBoardStopped(home: string, serverFile: string): void {
  const server = readJsonFile(serverFile);
  if (isRecord(server) && typeof server.home === "string" && sameBoardHome(server.home, home)
    && typeof server.pid === "number" && isPidAlive(server.pid)) {
    throw new Error(`Stop the running Board (PID ${server.pid}) before migrating this workspace to SQLite.`);
  }
}

export function withDatabase<T>(home: string, run: (db: DatabaseSync, migration?: Migration) => T, manual = false): T {
  const { dir, database } = boardPaths(home);
  const serverFile = join(dir, "server.json");
  const current = active.get(database);
  if (current) return run(current);
  if (!existsSync(database)) requireLegacyBoardStopped(home, serverFile);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(database);
  try {
    if (process.platform !== "win32") chmodSync(database, 0o600);
    enableWal(db);
    db.exec(`PRAGMA busy_timeout=${BUSY_TIMEOUT_MS}; PRAGMA foreign_keys=ON; PRAGMA synchronous=NORMAL`);
    const version = () => db.prepare("PRAGMA user_version").get()?.user_version;
    let migration: Migration | undefined;
    function checkVersion() {
      if (version() !== 2) throw new Error(`Unsupported Board database version ${version()}`);
    }
    if (version() !== 2 || manual) {
      transaction(db, () => {
        const first = version() === 0;
        if (first) {
          // An interrupted first open can leave a database file without a schema.
          requireLegacyBoardStopped(home, serverFile);
          db.exec(schema);
        }
        if (version() === 1) db.exec(batchSchema);
        checkVersion();
        if (first || manual) {
          migration = scanLegacy(home, false);
          importLegacy(db, migration);
        }
      });
    } else checkVersion();
    // Serialize scans and archivers across processes, but never rename a source
    // until the entire import and its archive manifest have committed.
    if (db.prepare("SELECT 1 FROM legacy_archive LIMIT 1").get()) {
      transaction(db, () => archiveLegacy(db, home, migration));
    }
    if (!manual && migration) {
      for (const warning of migration.report.warnings) console.warn(`Board migration: ${warning}`);
    }
    active.set(database, db);
    return run(db, migration);
  } finally {
    active.delete(database);
    db.close();
  }
}

function transaction<T>(db: DatabaseSync, write: () => T): T {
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
