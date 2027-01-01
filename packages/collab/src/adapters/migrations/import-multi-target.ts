import { existsSync, statSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { boardPaths } from "../paths.js";
import { readDatabaseVersion } from "../sqlite/connection.js";
import { withStableSnapshotFile } from "../sqlite/snapshot.js";
import type { BoardImportConflict, TargetDataset } from "./import-multi-types.js";
import { addConflict, conflict, emptyPhysicalCounts } from "./import-multi-util.js";
import { checkV3Shape, readDatasetFromDb } from "./import-multi-dataset.js";

function emptyTarget(exists: boolean): TargetDataset {
  return {
    exists, version: null,
    workspaces: new Map(), workspaceById: new Map(), tasks: new Map(), taskFiles: new Map(), taskArtifacts: new Map(),
    asks: new Map(), askArtifacts: new Map(), artifacts: new Map(), activeContexts: new Map(), queue: new Map(),
    batches: new Map(), receipts: new Map(), archiveReceipts: new Map(), counts: emptyPhysicalCounts(), conflicts: [],
  };
}

function readReceipts(db: DatabaseSync): Pick<TargetDataset, "receipts" | "archiveReceipts"> {
  const receipts = new Map<string, string>();
  const imported = db.prepare("SELECT table_name,id,hash FROM legacy_imports WHERE table_name LIKE 'import:%'").all();
  for (const row of imported) {
    if (typeof row.table_name !== "string" || typeof row.id !== "string" || typeof row.hash !== "string") continue;
    receipts.set(`${row.table_name}\u0000${row.id}`, row.hash);
  }
  const archiveReceipts = new Map<string, { hash: string; backup: string }>();
  const archived = db.prepare("SELECT source,hash,backup FROM legacy_archive WHERE source LIKE 'import:%'").all();
  for (const row of archived) {
    if (typeof row.source !== "string" || typeof row.hash !== "string" || typeof row.backup !== "string") continue;
    archiveReceipts.set(row.source, { hash: row.hash, backup: row.backup });
  }
  return { receipts, archiveReceipts };
}

function inspectTargetSnapshot(database: string, home: string): TargetDataset {
  try {
    return withStableSnapshotFile(database, false, source => {
      const db = new DatabaseSync(source, { readOnly: true });
      try {
        const shape = checkV3Shape(db);
        if (shape) {
          const conflicts: BoardImportConflict[] = [conflict("target", "unknown_schema", shape, { table: "target" })];
          return { ...emptyTarget(true), version: 3, conflicts };
        }
        const dataset = readDatasetFromDb(db, {
          sourceId: "target", home, database, fingerprint: "", version: 3,
        });
        const { receipts, archiveReceipts } = readReceipts(db);
        return {
          exists: true, version: 3,
          workspaces: dataset.workspaces, workspaceById: dataset.workspaceById,
          tasks: dataset.tasks, taskFiles: dataset.taskFiles, taskArtifacts: dataset.taskArtifacts,
          asks: dataset.asks, askArtifacts: dataset.askArtifacts, artifacts: dataset.artifacts,
          activeContexts: dataset.activeContexts, queue: dataset.queue, batches: dataset.batches,
          receipts, archiveReceipts, counts: dataset.counts, conflicts: dataset.conflicts,
        };
      } finally { db.close(); }
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    const conflicts: BoardImportConflict[] = [conflict("target", "corrupt_database", detail, { table: "target" })];
    return { ...emptyTarget(true), conflicts };
  }
}

export function readTargetDataset(home: string): TargetDataset {
  const { database } = boardPaths(home);
  if (!existsSync(database)) return emptyTarget(false);
  let version: number | null = null;
  try {
    if (statSync(database).size === 0) {
      const empty = emptyTarget(true);
      addConflict(empty.conflicts, conflict("target", "empty_database",
        `Target Board database is empty: ${database}`, { table: "target" }));
      return empty;
    }
    version = readDatabaseVersion(database);
  } catch (error) {
    const conflicts: BoardImportConflict[] = [conflict("target", "corrupt_database",
      error instanceof Error ? error.message : String(error), { table: "target" })];
    return { ...emptyTarget(true), conflicts };
  }
  if (version !== 3) {
    const conflicts: BoardImportConflict[] = [conflict("target", "unsupported_version",
      `Unsupported target Board database version ${String(version)}`, { table: "target" })];
    return { ...emptyTarget(true), version, conflicts };
  }
  return inspectTargetSnapshot(database, home);
}
