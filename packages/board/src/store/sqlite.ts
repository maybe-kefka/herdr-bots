import {
  chmodSync, closeSync, constants, copyFileSync, existsSync, mkdirSync, mkdtempSync, openSync, readSync, rmSync, statSync,
} from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { boardServicePaths } from "../client/paths.js";
import { boardPaths, sameBoardHome } from "@herdr-bots/collab/paths";
import { isPidAlive, readJsonFile } from "./io.js";
import { isRecord } from "./types.js";
import { fingerprint, scanLegacy } from "./legacy.js";
import type { Table } from "./records.js";
import { archiveLegacy, importLegacy, type Migration } from "./sqlite-migration.js";

const schema = [
  `CREATE TABLE tasks (
    id TEXT PRIMARY KEY, data TEXT NOT NULL CHECK(json_valid(data)),
    status TEXT AS (data ->> '$.status') STORED NOT NULL,
    owner_epoch INTEGER AS (data ->> '$.ownerEpoch') STORED NOT NULL,
    updated_at TEXT AS (data ->> '$.updatedAt') STORED NOT NULL
  ) STRICT;`,
  "CREATE INDEX tasks_status ON tasks(status);",
  "CREATE INDEX tasks_epoch ON tasks(owner_epoch);",
  "CREATE INDEX tasks_updated ON tasks(updated_at);",

  ...["items", "artifacts", "active_task_contexts", "workspaces"].map(name =>
    `CREATE TABLE ${name} (id TEXT PRIMARY KEY, data TEXT NOT NULL CHECK(json_valid(data))) STRICT;`),

  `CREATE TABLE delivery_queue (
    seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE,
    data TEXT NOT NULL CHECK(json_valid(data)), target TEXT AS (data ->> '$.target') STORED NOT NULL,
    status TEXT NOT NULL DEFAULT 'queued'
  ) STRICT;`,
  "CREATE INDEX delivery_pending ON delivery_queue(status,target,seq);",

  "CREATE TABLE legacy_imports (table_name TEXT, id TEXT, hash TEXT NOT NULL, PRIMARY KEY(table_name,id)) STRICT;",
  "CREATE TABLE legacy_archive (source TEXT PRIMARY KEY, hash TEXT NOT NULL, backup TEXT NOT NULL) STRICT;",
  "PRAGMA user_version = 1;",
].join("\n");

const batchSchema = `
  CREATE TABLE delivery_batches (
    head_id TEXT PRIMARY KEY REFERENCES delivery_queue(id), digest TEXT NOT NULL,
    task_id TEXT NOT NULL, owner_epoch INTEGER NOT NULL, target TEXT NOT NULL,
    members TEXT NOT NULL CHECK(json_type(members) = 'array')
  ) STRICT;
  CREATE INDEX delivery_batch_digest ON delivery_batches(digest);
  PRAGMA user_version = 2;`;

// Only synchronous nested calls share a handle. Closing at the outer boundary also
// releases WAL resources when a registered workspace is removed or replaced.
const active = new Map<string, DatabaseSync>();

// Keep the host WAL open between polls. No read transaction is held, so writers can checkpoint.
export function keepBoardWalOpen(home: string): () => void {
  const db = new DatabaseSync(boardPaths(home).database);
  try {
    db.exec("PRAGMA busy_timeout=5000; PRAGMA user_version");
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

function withDatabase<T>(home: string, run: (db: DatabaseSync, migration?: Migration) => T, manual = false): T {
  const { dir, database } = boardPaths(home);
  const { serverFile } = boardServicePaths(home);
  const current = active.get(database);
  if (current) return run(current);
  if (!existsSync(database)) requireLegacyBoardStopped(home, serverFile);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(database);
  try {
    if (process.platform !== "win32") chmodSync(database, 0o600);
    db.exec("PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL");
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

function transaction<T>(db: DatabaseSync, write: (db: DatabaseSync) => T): T {
  const nested = db.isTransaction;
  db.exec(nested ? "SAVEPOINT nested" : "BEGIN IMMEDIATE");
  try {
    const value = write(db);
    if (value instanceof Promise) throw new Error("Board transactions must be synchronous");
    db.exec(nested ? "RELEASE nested" : "COMMIT");
    return value;
  } catch (error) {
    db.exec(nested ? "ROLLBACK TO nested; RELEASE nested" : "ROLLBACK");
    throw error;
  }
}

export function boardTransaction<T>(home: string, write: (db: DatabaseSync) => T): T {
  return withDatabase(home, db => transaction(db, write));
}

export function tryBoardTransaction<T>(home: string, write: () => T): { value: T } | null {
  let started = false;
  try {
    return withDatabase(home, db => {
      db.exec("PRAGMA busy_timeout=0");
      try {
        const value = transaction(db, () => {
          db.exec("PRAGMA busy_timeout=5000");
          started = true;
          return write();
        });
        return { value };
      } finally { db.exec("PRAGMA busy_timeout=5000"); }
    });
  } catch (error) {
    if (!started && isRecord(error) && error.errcode === 5) return null;
    throw error;
  }
}

export function enqueueDelivery<T extends { target: string }>(home: string, id: string, original: T): void {
  withDatabase(home, db => db.prepare("INSERT INTO delivery_queue(id,data) VALUES (?,?)")
    .run(id, JSON.stringify(original)));
}

export function deliveryStatus(home: string, id: string) {
  return withDatabase(home, db => db.prepare("SELECT status FROM delivery_queue WHERE id=?").get(id)?.status);
}

export function settleDelivery(home: string, id: string, status: string) {
  return withDatabase(home, db => db.prepare("UPDATE delivery_queue SET status=? WHERE id=? AND status='queued'")
    .run(status, id).changes === 1);
}

export function recordDeliveryBatch(db: DatabaseSync, batch: {
  message: string; taskId: string; ownerEpoch: number; target: string; ids: string[];
}) {
  const { message, taskId, ownerEpoch, target, ids } = batch;
  db.prepare(`INSERT INTO delivery_batches(head_id,digest,task_id,owner_epoch,target,members)
    VALUES (?,?,?,?,?,?)`).run(ids[0], fingerprint(message), taskId, ownerEpoch, target, JSON.stringify(ids));
}

export function readDeliveryBatch(home: string, message: string) {
  return withDatabase(home, db => {
    const [batch, duplicate] = db.prepare("SELECT * FROM delivery_batches WHERE digest=? LIMIT 2").all(fingerprint(message));
    if (!batch || duplicate || typeof batch.members !== "string" || typeof batch.target !== "string") return;
    const ids: unknown = JSON.parse(batch.members);
    if (!Array.isArray(ids) || ids.length < 2 || ids[0] !== batch.head_id || new Set(ids).size !== ids.length) return;
    const original = db.prepare("SELECT data FROM delivery_queue WHERE id=? AND target=? AND status='delivered'");
    const members = [];
    for (const id of ids) {
      if (typeof id !== "string") return;
      const row = original.get(id, batch.target);
      if (!row) return;
      members.push({ id, data: parse(row) });
    }
    return { taskId: batch.task_id, ownerEpoch: batch.owner_epoch, target: batch.target, members };
  });
}

export function listDeliveries(home: string, status?: string) {
  return withDatabase(home, db => {
    const query = "SELECT seq,id,target,status,data FROM delivery_queue";
    const rows = status === undefined ? db.prepare(query + " ORDER BY seq").all()
      : db.prepare(query + " WHERE status=? ORDER BY seq").all(status);
    return rows.map(row => {
      const { seq, id, target, status } = row;
      if (typeof seq !== "number" || typeof id !== "string" || typeof target !== "string" || typeof status !== "string") {
        throw new Error("Invalid Board queue record");
      }
      return { seq, id, target, status, data: parse(row) };
    });
  });
}

function parse(row: { data?: unknown }): unknown {
  if (typeof row.data !== "string") throw new Error("Invalid Board record");
  return JSON.parse(row.data);
}

function selectRecord(db: DatabaseSync, table: Table, id: string): unknown {
  const row = db.prepare(`SELECT data FROM ${table} WHERE id=?`).get(id);
  return row ? parse(row) : null;
}

export function readRecord(home: string, table: Table, id: string): unknown {
  if (!existsSync(join(home, ".herdr-bots"))) return null;
  return withDatabase(home, db => selectRecord(db, table, id));
}

export type PreviewReader = (table: "tasks" | "active_task_contexts", id: string, legacyFile: string) => unknown;

export class TaskPreviewBusyError extends Error {}

function previewVersion(database: string) {
  function stamp(file: string) {
    const stat = statSync(file, { bigint: true, throwIfNoEntry: false });
    return stat && { ino: stat.ino, size: stat.size, mtime: stat.mtimeNs };
  }
  const main = stamp(database);
  const wal = stamp(database + "-wal");
  if (!wal?.size) return { main, wal };
  // RESTART can reuse the same file and length. The 32-byte WAL header includes both reset salts.
  const header = Buffer.alloc(32);
  const fd = openSync(database + "-wal", "r");
  try { readSync(fd, header); }
  finally { closeSync(fd); }
  return { main, wal, header };
}

export function withTaskPreview<T>(home: string, inspect: (read: PreviewReader) => T): T {
  const { database } = boardPaths(home);
  if (!existsSync(database)) return inspect((_, __, file) => readJsonFile(file));
  for (let attempt = 0; attempt < 3; attempt++) {
    let before: ReturnType<typeof previewVersion> | undefined;
    try {
      before = previewVersion(database);
      const value = inspectSnapshot(database, Boolean(before.wal?.size), inspect);
      if (isDeepStrictEqual(before, previewVersion(database))) return value;
    } catch (error) {
      // A last connection can remove the WAL, or a reset can leave a torn private copy.
      if (isRecord(error) && error.code === "ENOENT") continue;
      if (!before || isDeepStrictEqual(before, previewVersion(database))) throw error;
    }
  }
  throw new TaskPreviewBusyError("Board storage changed during launch preview. Retry the launch.");
}

function inspectSnapshot<T>(database: string, hasWal: boolean, inspect: (read: PreviewReader) => T): T {
  // immutable avoids creating sidecars but ignores outstanding WAL frames. Even
  // readOnly readers update shared read marks, so recover a live WAL in private.
  const wal = database + "-wal";
  const temp = hasWal ? mkdtempSync(join(tmpdir(), "board-preview-")) : null;
  try {
    const source = temp ? join(temp, "board.db") : pathToFileURL(database).href + "?immutable=1";
    if (temp) {
      copyFileSync(database, source, constants.COPYFILE_FICLONE);
      copyFileSync(wal, source + "-wal", constants.COPYFILE_FICLONE);
    }
    const db = new DatabaseSync(source, { readOnly: true });
    try {
      return inspect((table, id) => selectRecord(db, table, id));
    } finally { db.close(); }
  } finally {
    if (temp) rmSync(temp, { recursive: true, force: true });
  }
}

export function records(home: string, table: Table): unknown[] {
  // Catalog reads must not initialize a registered directory that only borrows handlers.
  if (!existsSync(join(home, ".herdr-bots"))) return [];
  return withDatabase(home, db => db.prepare(`SELECT data FROM ${table}`).all().map(parse));
}

export function writeRecord(home: string, table: Exclude<Table, "delivery_queue">, id: string, data: object): void {
  withDatabase(home, db => db.prepare(`INSERT INTO ${table}(id,data) VALUES (?,?)
    ON CONFLICT(id) DO UPDATE SET data=excluded.data`).run(id, JSON.stringify(data)));
}
