import { existsSync } from "node:fs";
import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { withDatabase } from "./connection.js";
import type { Table } from "./schema.js";

export function parse(row: { data?: unknown }): unknown {
  if (typeof row.data !== "string") throw new Error("Invalid Board record");
  return JSON.parse(row.data);
}

export function selectRecord(db: DatabaseSync, table: Table, id: string): unknown {
  const row = db.prepare(`SELECT data FROM ${table} WHERE id=?`).get(id);
  return row ? parse(row) : null;
}

export function readRecord(home: string, table: Table, id: string): unknown {
  if (!existsSync(join(home, ".herdr-bots"))) return null;
  return withDatabase(home, db => selectRecord(db, table, id));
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
