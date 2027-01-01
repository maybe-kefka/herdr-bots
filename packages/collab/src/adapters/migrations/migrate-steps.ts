import type { DatabaseSync } from "node:sqlite";
import { v3Tables } from "../sqlite/schema.js";
import { scanLegacy } from "./import-json.js";
import { importLegacy } from "./verify.js";
import { inspectV2Shape, readV2Source, transformV2ToV3 } from "./v2-to-v3.js";
import { importLegacyV3 } from "./v3-legacy-import.js";
import { v1Schema, v2Step } from "./legacy-schema.js";
import { MigrationShapeError, type MigrationConflict } from "./errors.js";

interface ScopeCounts {
  workspace: { asks: number; artifacts: number };
  task: { asks: number; artifacts: number; files: number };
}

export interface ChainResult {
  from: number;
  counts: Record<string, number>;
  scopeCounts: ScopeCounts;
  conflicts: MigrationConflict[];
  skipped: string[];
  warnings: string[];
  estimatedChanges: Record<string, number>;
  imported: number;
}

type Scan = ReturnType<typeof scanLegacy>;

function setVersion(db: DatabaseSync, version: number): void {
  db.exec(`PRAGMA user_version = ${version}`);
}

function countOf(db: DatabaseSync, table: string): number {
  try {
    const row = db.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n?: unknown } | undefined;
    return Number(row?.n ?? 0);
  } catch {
    return 0;
  }
}

function v3Counts(db: DatabaseSync): Record<string, number> {
  const result: Record<string, number> = {};
  for (const table of v3Tables) result[table] = countOf(db, table);
  return result;
}

function inspectV3Shape(db: DatabaseSync): void {
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all()
    .map(row => String((row as Record<string, unknown>).name));
  for (const table of tables) {
    if (!(v3Tables as readonly string[]).includes(table)) {
      throw new MigrationShapeError(`Unrecognized table "${table}" in Board database`);
    }
  }
  for (const table of v3Tables) {
    if (!tables.includes(table)) throw new MigrationShapeError(`Missing table "${table}" in Board database`);
  }
  const columns = db.prepare("PRAGMA table_xinfo(tasks)").all().map(row => String((row as Record<string, unknown>).name));
  if (!columns.includes("revision") || !columns.includes("workspace_id")) {
    throw new MigrationShapeError('Unrecognized shape for table "tasks" in Board database');
  }
}

function sourceCounts(db: DatabaseSync, version: number, scan: Scan | undefined): Record<string, number> {
  if (version === 0 && scan) return { ...scan.report.counts };
  if (version === 3) {
    return {
      tasks: countOf(db, "tasks"), items: countOf(db, "asks"), artifacts: countOf(db, "artifacts"),
      workspaces: countOf(db, "workspaces"), active_task_contexts: countOf(db, "active_task_contexts"),
      delivery_queue: countOf(db, "delivery_queue"),
    };
  }
  return {
    tasks: countOf(db, "tasks"), items: countOf(db, "items"), artifacts: countOf(db, "artifacts"),
    workspaces: countOf(db, "workspaces"), active_task_contexts: countOf(db, "active_task_contexts"),
    delivery_queue: countOf(db, "delivery_queue"),
  };
}

function scopeCounts(db: DatabaseSync): ScopeCounts {
  const asks = (kind: string) => Number((db.prepare("SELECT count(*) AS n FROM asks WHERE scope_kind=?").get(kind) as { n?: unknown })?.n ?? 0);
  const artifacts = (kind: string) => Number((db.prepare("SELECT count(*) AS n FROM artifacts WHERE scope_kind=?").get(kind) as { n?: unknown })?.n ?? 0);
  return {
    workspace: { asks: asks("workspace"), artifacts: artifacts("workspace") },
    task: { asks: asks("task"), artifacts: artifacts("task"), files: countOf(db, "task_files") },
  };
}

export function runChain(db: DatabaseSync, home: string, dryRun: boolean): ChainResult {
  const original = Number((db.prepare("PRAGMA user_version").get() as { user_version?: unknown } | undefined)?.user_version ?? 0);
  const conflicts: MigrationConflict[] = [];
  let imported = 0;
  let scan: Scan | undefined;
  if (original === 0) {
    const existing = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' LIMIT 1").get();
    if (existing) throw new MigrationShapeError("Unrecognized tables in v0 Board database");
    scan = scanLegacy(home, dryRun);
    conflicts.push(...scan.conflicts);
  } else if (original === 1 || original === 2) {
    inspectV2Shape(db, original);
  } else if (original === 3) {
    inspectV3Shape(db);
  } else {
    throw new MigrationShapeError(`Unsupported Board database version ${original}`);
  }

  const sourceV3: Record<string, number> = {};
  const retained = new Set(["active_task_contexts", "delivery_queue", "delivery_batches", "legacy_imports", "legacy_archive"]);
  for (const table of v3Tables) {
    sourceV3[table] = original === 3 || retained.has(table) ? countOf(db, table) : 0;
  }
  const counts = sourceCounts(db, original, scan);
  let version = original;

  if (version === 0) {
    db.exec(v1Schema);
    setVersion(db, 1);
    version = 1;
    importLegacy(db, scan!);
    imported += scan!.report.imported;
  }
  if (version === 1) {
    db.exec(v2Step);
    setVersion(db, 2);
    version = 2;
  }
  if (version === 2) {
    const source = readV2Source(db, home);
    const transformed = transformV2ToV3(db, home, source);
    conflicts.push(...transformed.conflicts);
    setVersion(db, 3);
    version = 3;
    if (original !== 0) {
      scan = scanLegacy(home, dryRun);
      conflicts.push(...scan.conflicts);
      const legacy = importLegacyV3(db, home, scan);
      conflicts.push(...legacy.conflicts);
      imported += legacy.imported;
    }
  } else if (version === 3 && original === 3) {
    scan = scanLegacy(home, dryRun);
    conflicts.push(...scan.conflicts);
    const legacy = importLegacyV3(db, home, scan);
    conflicts.push(...legacy.conflicts);
    imported += legacy.imported;
  }

  if (db.prepare("PRAGMA foreign_key_check").all().length > 0) {
    throw new Error("Failed migration verification: foreign_key_check");
  }
  const integrity = db.prepare("PRAGMA integrity_check").get() as { integrity_check?: string } | undefined;
  if (integrity?.integrity_check !== "ok") throw new Error("Failed migration verification: integrity_check");
  const targetV3 = v3Counts(db);
  const estimatedChanges: Record<string, number> = {};
  for (const table of v3Tables) {
    estimatedChanges[table] = Math.max(0, (targetV3[table] ?? 0) - (sourceV3[table] ?? 0));
  }
  return {
    from: original,
    counts,
    scopeCounts: scopeCounts(db),
    conflicts,
    skipped: [...(scan?.report.skipped ?? [])],
    warnings: [...(scan?.report.warnings ?? [])],
    estimatedChanges,
    imported,
  };
}
