import { existsSync } from "node:fs";
import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { withDatabase } from "./connection.js";

// `active_task_contexts` is the only remaining id/data table read through these helpers.
type SimpleTable = "active_task_contexts";

export function parse(row: { data?: unknown }): unknown {
  if (typeof row.data !== "string") throw new Error("Invalid Board record");
  return JSON.parse(row.data);
}

export function selectRecord(db: DatabaseSync, table: SimpleTable, id: string): unknown {
  const row = db.prepare(`SELECT data FROM ${table} WHERE id=?`).get(id);
  return row ? parse(row) : null;
}

export function readRecord(home: string, table: SimpleTable, id: string): unknown {
  if (!existsSync(join(home, ".herdr-bots"))) return null;
  return withDatabase(home, db => selectRecord(db, table, id));
}

export function writeRecord(home: string, table: SimpleTable, id: string, data: object): void {
  withDatabase(home, db => db.prepare(`INSERT INTO ${table}(id,data) VALUES (?,?)
    ON CONFLICT(id) DO UPDATE SET data=excluded.data`).run(id, JSON.stringify(data)));
}
