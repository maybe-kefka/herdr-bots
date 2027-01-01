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
export function withBoardDatabase(home: string, inspect: (db: DatabaseSync) => void): void {
  const { database } = boardPaths(home);
  if (!existsSync(database)) migrateBoard(home);
  const db = new DatabaseSync(database);
  try { inspect(db); }
  finally { db.close(); }
}
