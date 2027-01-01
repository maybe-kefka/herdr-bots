import { randomUUID } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync } from "node:fs";
import { dirname, join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { boardPaths, isInsideDir } from "../paths.js";
import { isRecord } from "@herdr-bots/protocol/types";
import { fingerprint } from "../fingerprint.js";
import type { scanLegacy } from "./import-json.js";
import type { LegacyTable } from "../sqlite/schema.js";

type Migration = ReturnType<typeof scanLegacy>;

export interface ArchiveReporter {
  report: { archived: number; backupDir: string };
  reportIssue(source: string, error: unknown): void;
}

// A receipt survives archival and subsequent edits/deletions in SQLite. A partially
// damaged collection can therefore be repaired without resurrecting old rows.
export function importLegacy(db: DatabaseSync, migration: Migration): void {
  const { rows, files, report, reportIssue: skip } = migration;
  const counts = new Map<LegacyTable, number>();
  const count = (table: LegacyTable) => Number(db.prepare(`SELECT count(*) AS n FROM ${table}`).get()?.n);
  const receipt = db.prepare("SELECT hash FROM legacy_imports WHERE table_name=? AND id=?");
  const certify = db.prepare("INSERT INTO legacy_imports VALUES (?,?,?)");
  for (const { table, id, data, sources } of rows.values()) {
    const encoded = JSON.stringify(data);
    const hash = fingerprint(encoded);
    const previous = receipt.get(table, id);
    if (previous) {
      if (previous.hash !== hash) {
        for (const source of sources) skip(source, `Changed legacy ${table} id ${id}`);
      }
      continue;
    }
    const lookup = db.prepare(`SELECT data FROM ${table} WHERE id=?`);
    const existing = lookup.get(id);
    if (existing && existing.data !== encoded) {
      for (const source of sources) skip(source, `Conflicting ${table} id ${id}`);
      continue;
    }
    if (!existing) {
      counts.set(table, (counts.get(table) ?? count(table)) + 1);
      db.prepare(`INSERT INTO ${table}(id,data) VALUES (?,?)`).run(id, encoded);
      if (table === "delivery_queue" && isRecord(data) && typeof data.status === "string") {
        db.prepare("UPDATE delivery_queue SET status=? WHERE id=?").run(data.status, id);
      }
      report.imported++;
    }
    if (lookup.get(id)?.data !== encoded) throw new Error(`Failed migration verification for ${table} id ${id}`);
    certify.run(table, id, hash);
  }
  for (const [table, expected] of counts) {
    if (count(table) !== expected) throw new Error(`Failed migration count check for ${table}`);
  }
  const backup = `legacy-json-backup-${Date.now()}-${randomUUID()}`;
  const save = db.prepare("INSERT OR IGNORE INTO legacy_archive VALUES (?,?,?)");
  for (const [source, hash] of files) save.run(source, hash, backup);
}

// Only committed receipts reach this step. A crash on either side of rename
// leaves a recoverable claim. Never overwrite another backup or move changed bytes.
export function archiveLegacy(db: DatabaseSync, home: string, migration?: ArchiveReporter): void {
  const pending = db.prepare("SELECT * FROM legacy_archive WHERE source NOT LIKE 'import:%'").all();
  if (!pending.length) return;
  const { dir } = boardPaths(home);
  const complete = db.prepare("DELETE FROM legacy_archive WHERE source=? AND hash=?");
  for (const { source, hash, backup } of pending) {
    if (typeof source !== "string" || typeof backup !== "string" || typeof hash !== "string") continue;
    const path = join(dir, source);
    const root = join(dir, backup);
    const target = join(root, source);
    try {
      if (!isInsideDir(path, dir) || !isInsideDir(root, dir) || !isInsideDir(target, root)) throw new Error("Unsafe backup path");
      if (existsSync(path)) {
        if (existsSync(target) || !lstatSync(path).isFile() || fingerprint(readFileSync(path)) !== hash) {
          throw new Error("Legacy file changed or backup already exists");
        }
        mkdirSync(dirname(target), { recursive: true, mode: 0o700 });
        renameSync(path, target);
        if (migration) {
          migration.report.archived++;
          migration.report.backupDir = root;
        }
      }
      if (fingerprint(readFileSync(target)) !== hash) throw new Error("Missing or changed backup");
      complete.run(source, hash);
    } catch (error) {
      if (migration) migration.reportIssue(source, error);
      else console.warn(`Board migration: ${source}: ${String(error)}`);
    }
  }
}
