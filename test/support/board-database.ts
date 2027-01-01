import { existsSync, mkdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { migrateBoard, v1Schema, v2Step } from "@herdr-bots/collab/maintenance";
import { boardPaths } from "@herdr-bots/collab/paths";

// Build a real v1 or v2 database for explicit migration tests and fault injection.
export function createLegacyDatabase(
  home: string, version: 1 | 2, seed: (db: DatabaseSync) => void, options: { wal?: boolean } = {},
): void {
  const { dir, database } = boardPaths(home);
  mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(database);
  try {
    if (options.wal !== false) db.exec("PRAGMA journal_mode=WAL");
    db.exec(v1Schema);
    if (version === 2) db.exec(v2Step);
    db.exec(`PRAGMA user_version=${version}`);
    seed(db);
  } finally { db.close(); }
}

// Open a separate test connection for v3 fixtures, fault injection and schema assertions.
// migrate defaults to true; import fixtures pass migrate:false to keep corrupt or legacy
// source databases intact for their blocking assertions.
export function withBoardDatabase<T>(
  home: string, inspect: (db: DatabaseSync) => T, options: { foreignKeys?: boolean; migrate?: boolean } = {},
): T {
  const { database } = boardPaths(home);
  if (options.migrate !== false && !existsSync(database)) migrateBoard(home);
  const db = new DatabaseSync(database);
  try {
    if (options.foreignKeys === false) db.exec("PRAGMA foreign_keys=OFF");
    return inspect(db);
  } finally { db.close(); }
}
