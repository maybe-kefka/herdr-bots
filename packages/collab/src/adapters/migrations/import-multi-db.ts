import { chmodSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { boardPaths } from "../paths.js";
import { enableWal, transaction } from "../sqlite/connection.js";
import { schema } from "../sqlite/schema.js";
import { ensureHostWorkspace } from "../sqlite/workspaces-store.js";
import { taskDataForStorage } from "../sqlite/task-rows.js";
import { workspaceIdFor } from "../workspace-identity.js";
import { configureMigrationDb, verifyCommittedDatabase } from "./migrate.js";
import type { PlanData, PlannedRecord } from "./import-multi-plan.js";
import type { TaskRowSource } from "./import-multi-types.js";
import { emptyPhysicalCounts, receiptTableName } from "./import-multi-util.js";

export interface DatabaseImportResult {
  readonly imported: number;
  readonly skipped: number;
  readonly importedByTable: Record<string, number>;
  readonly skippedByTable: Record<string, number>;
  readonly closureCounts: Record<string, number>;
  readonly receipts: number;
}

type AnyRecord = TaskRowSource | { readonly hash: string };

function countTable(db: DatabaseSync, table: string): number {
  const row = db.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n?: unknown } | undefined;
  return Number(row?.n ?? 0);
}

function snapshotCounts(db: DatabaseSync): Record<string, number> {
  const counts = emptyPhysicalCounts();
  for (const table of Object.keys(counts)) counts[table] = countTable(db, table);
  return counts;
}

function orderTasks(entries: readonly PlannedRecord<TaskRowSource>[]): PlannedRecord<TaskRowSource>[] {
  const byId = new Map<string, PlannedRecord<TaskRowSource>>();
  for (const entry of entries) if (entry.action === "insert") byId.set(entry.record.id, entry);
  const result: PlannedRecord<TaskRowSource>[] = [];
  const state = new Map<string, "visiting" | "done">();
  const visit = (entry: PlannedRecord<TaskRowSource>) => {
    const current = state.get(entry.record.id);
    if (current === "done") return;
    if (current === "visiting") throw new Error(`Task parent cycle detected at ${entry.record.id}`);
    state.set(entry.record.id, "visiting");
    const parentId = entry.record.task.parentTaskId;
    if (parentId) {
      const parent = byId.get(parentId);
      if (parent) visit(parent);
    }
    state.set(entry.record.id, "done");
    result.push(entry);
  };
  for (const entry of entries) if (entry.action === "insert") visit(entry);
  return result;
}

function insertWorkspaces(db: DatabaseSync, targetHome: string, plan: PlanData): void {
  ensureHostWorkspace(db, targetHome);
  const insert = db.prepare(`INSERT INTO workspaces(id,canonical_path,registered,created_at,updated_at)
    VALUES (?,?,?,?,?)`);
  const exists = db.prepare("SELECT 1 FROM workspaces WHERE canonical_path=?");
  for (const workspace of plan.workspaces) {
    if (exists.get(workspace.path)) continue;
    insert.run(workspace.id, workspace.path, workspace.registered ? 1 : 0, workspace.createdAt, workspace.updatedAt);
  }
}

function insertTasks(db: DatabaseSync, entries: readonly PlannedRecord<TaskRowSource>[]): void {
  const insertTask = db.prepare("INSERT INTO tasks(id,workspace_id,data,revision) VALUES (?,?,?,?)");
  for (const entry of orderTasks(entries)) {
    const { record } = entry;
    insertTask.run(record.id, workspaceIdFor(record.workspacePath), taskDataForStorage(record.task), record.revision);
  }
}

function insertTaskFiles(db: DatabaseSync, plan: PlanData): void {
  const insert = db.prepare(`INSERT INTO task_files(task_id,storage_name,kind,event_id,display_name,mime,position)
    VALUES (?,?,?,?,?,?,?)`);
  for (const entry of plan.taskFiles) {
    if (entry.action !== "insert") continue;
    const file = entry.record;
    insert.run(file.taskId, file.storageName, file.kind, file.eventId, file.displayName, file.mime, file.position);
  }
}

function insertArtifacts(db: DatabaseSync, plan: PlanData): void {
  const insert = db.prepare(`INSERT INTO artifacts(id,scope_kind,scope_id,name,title,scope,kind,source_type,
      source,entry,read_token,home,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  for (const entry of plan.artifacts) {
    if (entry.action !== "insert") continue;
    const record = entry.record;
    const artifact = record.artifact;
    const scopeId = record.scopeKind === "workspace" ? workspaceIdFor(record.home) : record.scopeId;
    insert.run(artifact.id, record.scopeKind, scopeId, artifact.name, artifact.title, artifact.scope, artifact.kind,
      artifact.sourceType, artifact.source, artifact.entry, artifact.readToken, record.home,
      artifact.createdAt, artifact.updatedAt);
  }
}

function insertTaskArtifacts(db: DatabaseSync, plan: PlanData): void {
  const insert = db.prepare("INSERT INTO task_artifacts(task_id,artifact_id) VALUES (?,?)");
  for (const entry of plan.taskArtifacts) {
    if (entry.action === "insert") insert.run(entry.record.taskId, entry.record.artifactId);
  }
}

function insertAsks(db: DatabaseSync, plan: PlanData): void {
  const insert = db.prepare(`INSERT INTO asks(id,scope_kind,scope_id,status,asker_role_id,asked_epoch,reply_to,
      created_at,answered_at,updated_at,fields,answers,delivery,data) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  for (const entry of plan.asks) {
    if (entry.action !== "insert") continue;
    const ask = entry.record;
    insert.run(ask.id, ask.scopeKind, ask.scopeId, ask.status, ask.askerRoleId, ask.askedEpoch, ask.replyTo,
      ask.createdAt, ask.answeredAt, ask.updatedAt, ask.fields, ask.answers, ask.delivery, ask.data);
  }
}

function insertAskArtifacts(db: DatabaseSync, plan: PlanData): void {
  const insert = db.prepare("INSERT INTO ask_artifacts(ask_id,artifact_id) VALUES (?,?)");
  for (const entry of plan.askArtifacts) {
    if (entry.action === "insert") insert.run(entry.record.askId, entry.record.artifactId);
  }
}

function insertContexts(db: DatabaseSync, plan: PlanData): void {
  const insert = db.prepare("INSERT INTO active_task_contexts(id,data) VALUES (?,?)");
  for (const entry of plan.activeContexts) {
    if (entry.action === "insert") insert.run(entry.record.id, entry.record.data);
  }
}

function insertQueue(db: DatabaseSync, plan: PlanData): void {
  const insert = db.prepare("INSERT INTO delivery_queue(id,data,status) VALUES (?,?,?)");
  for (const entry of plan.queue) {
    if (entry.action === "insert") insert.run(entry.record.id, entry.record.data, entry.record.status);
  }
  const insertBatch = db.prepare(`INSERT INTO delivery_batches(head_id,digest,task_id,owner_epoch,target,members)
    VALUES (?,?,?,?,?,?)`);
  for (const entry of plan.batches) {
    if (entry.action !== "insert") continue;
    const batch = entry.record;
    insertBatch.run(batch.headId, batch.digest, batch.taskId, batch.ownerEpoch, batch.target, batch.members);
  }
}

function writeReceipts(db: DatabaseSync, plan: PlanData): number {
  const lookup = db.prepare("SELECT hash FROM legacy_imports WHERE table_name=? AND id=?");
  const insert = db.prepare("INSERT INTO legacy_imports(table_name,id,hash) VALUES (?,?,?)");
  let count = 0;
  const entries: readonly PlannedRecord<AnyRecord>[] = [
    ...plan.tasks, ...plan.taskFiles, ...plan.taskArtifacts, ...plan.asks, ...plan.askArtifacts,
    ...plan.artifacts, ...plan.activeContexts, ...plan.queue, ...plan.batches,
  ];
  for (const entry of entries) {
    for (const contributor of entry.contributors) {
      const tableName = receiptTableName(contributor.sourceId, contributor.logical);
      const existing = lookup.get(tableName, contributor.id) as { hash?: unknown } | undefined;
      if (existing) {
        if (existing.hash !== contributor.hash) {
          throw new Error(`Receipt mismatch for ${tableName} ${contributor.id}`);
        }
        continue;
      }
      insert.run(tableName, contributor.id, contributor.hash);
      count += 1;
    }
  }
  return count;
}

function verifyImportCounts(db: DatabaseSync, before: Record<string, number>, plan: PlanData): void {
  const after = snapshotCounts(db);
  const expected: Record<string, number> = {
    workspaces: plan.workspaces.length, tasks: plan.physicalInserted.tasks,
    task_files: plan.physicalInserted.task_files, task_artifacts: plan.physicalInserted.task_artifacts,
    artifacts: plan.physicalInserted.artifacts, asks: plan.physicalInserted.asks,
    ask_artifacts: plan.physicalInserted.ask_artifacts, active_task_contexts: plan.physicalInserted.active_task_contexts,
    delivery_queue: plan.physicalInserted.delivery_queue, delivery_batches: plan.physicalInserted.delivery_batches,
  };
  for (const [table, delta] of Object.entries(expected)) {
    if (after[table] - before[table] !== delta) {
      throw new Error(`Import count check failed for ${table}: expected +${delta}, got +${after[table] - before[table]}`);
    }
  }
  if (db.prepare("PRAGMA foreign_key_check").all().length > 0) {
    throw new Error("Import verification failed: foreign_key_check");
  }
  const integrity = db.prepare("PRAGMA integrity_check").get() as { integrity_check?: string } | undefined;
  if (integrity?.integrity_check !== "ok") throw new Error("Import verification failed: integrity_check");
}

function countsByLogical(plan: PlanData, key: "insert" | "skipped"): Record<string, number> {
  const result: Record<string, number> = {};
  for (const [table, counts] of Object.entries(plan.byTable)) result[table] = counts[key];
  return result;
}

export function executeDatabaseImport(targetHome: string, plan: PlanData): DatabaseImportResult {
  const { dir, database } = boardPaths(targetHome);
  const dbExists = existsSync(database);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(database);
  let committed = false;
  try {
    if (!dbExists && process.platform !== "win32") chmodSync(database, 0o600);
    enableWal(db);
    configureMigrationDb(db);
    let receipts = 0;
    let closureCounts: Record<string, number> = emptyPhysicalCounts();
    transaction(db, () => {
      if (!dbExists) db.exec(schema);
      const before = snapshotCounts(db);
      insertWorkspaces(db, targetHome, plan);
      insertTasks(db, plan.tasks);
      insertArtifacts(db, plan);
      insertTaskFiles(db, plan);
      insertTaskArtifacts(db, plan);
      insertAsks(db, plan);
      insertAskArtifacts(db, plan);
      insertContexts(db, plan);
      insertQueue(db, plan);
      receipts = writeReceipts(db, plan);
      verifyImportCounts(db, before, plan);
      closureCounts = snapshotCounts(db);
    });
    committed = true;
    db.close();
    verifyCommittedDatabase(database);
    return {
      imported: plan.inserted, skipped: plan.skipped,
      importedByTable: countsByLogical(plan, "insert"),
      skippedByTable: countsByLogical(plan, "skipped"),
      closureCounts, receipts,
    };
  } catch (error) {
    try { db.close(); } catch { /* already closed */ }
    if (!committed && !dbExists) {
      rmSync(database, { force: true });
      rmSync(database + "-wal", { force: true });
      rmSync(database + "-shm", { force: true });
    }
    throw error;
  }
}
