import { existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { migrateBoard } from "@herdr-bots/collab/maintenance";
import { boardPaths } from "@herdr-bots/collab/paths";

// Open a separate test connection for v2 fixtures, fault injection and schema assertions.
export function withBoardDatabase(home: string, inspect: (db: DatabaseSync) => void): void {
  const { database } = boardPaths(home);
  if (!existsSync(database)) migrateBoard(home);
  const db = new DatabaseSync(database);
  try { inspect(db); }
  finally { db.close(); }
}
