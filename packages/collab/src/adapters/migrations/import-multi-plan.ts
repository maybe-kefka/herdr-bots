import { existsSync, lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { boardTaskFilesDir } from "../paths.js";
import { canonicalWorkspacePath, workspaceIdFor } from "../workspace-identity.js";
import { fingerprint } from "../fingerprint.js";
import type {
  ActiveContextSource, ArtifactRowSource, AskArtifactSource, AskRowSource, BatchRowSource, BoardImportConflict,
  QueueRowSource, SourceDataset, TargetDataset, TaskArtifactSource, TaskFileSource, TaskRowSource,
} from "./import-multi-types.js";
import type { SourceAnalysis, SourceAttachment } from "./import-multi-source.js";
import {
  LOGICAL_TABLES, PHYSICAL_TABLE_BY_LOGICAL, artifactScopeKey, conflict, receiptTableName, safeStorageName,
  type LogicalTable,
} from "./import-multi-util.js";

interface Contributor {
  readonly sourceId: string;
  readonly logical: LogicalTable;
  readonly id: string;
  readonly hash: string;
}

export interface PlannedRecord<T> {
  readonly record: T;
  readonly action: "insert" | "skip";
  readonly contributors: readonly Contributor[];
}

interface PlannedAttachment extends SourceAttachment {
  readonly targetPath: string;
  readonly action: "prepare" | "reuse";
}

interface PlannedWorkspace {
  readonly id: string;
  readonly path: string;
  readonly registered: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface PlanData {
  readonly tasks: PlannedRecord<TaskRowSource>[];
  readonly taskFiles: PlannedRecord<TaskFileSource>[];
  readonly taskArtifacts: PlannedRecord<TaskArtifactSource>[];
  readonly asks: PlannedRecord<AskRowSource>[];
  readonly askArtifacts: PlannedRecord<AskArtifactSource>[];
  readonly artifacts: PlannedRecord<ArtifactRowSource>[];
  readonly activeContexts: PlannedRecord<ActiveContextSource>[];
  readonly queue: PlannedRecord<QueueRowSource>[];
  readonly batches: PlannedRecord<BatchRowSource>[];
  readonly workspaces: PlannedWorkspace[];
  readonly attachments: PlannedAttachment[];
  readonly physicalInserted: Record<string, number>;
  readonly physicalSkipped: Record<string, number>;
  readonly byTable: Record<string, { insert: number; skipped: number }>;
  readonly inserted: number;
  readonly skipped: number;
}

interface TablePlan<T> {
  readonly entries: PlannedRecord<T>[];
  readonly insert: number;
  readonly skipped: number;
}

interface LogicalRecordMap {
  task: TaskRowSource;
  task_file: TaskFileSource;
  task_artifact: TaskArtifactSource;
  artifact: ArtifactRowSource;
  ask: AskRowSource;
  ask_artifact: AskArtifactSource;
  active_context: ActiveContextSource;
  delivery_queue: QueueRowSource;
  delivery_batch: BatchRowSource;
}

type RecordFor<L extends LogicalTable> = LogicalRecordMap[L];

interface CollectionAccessor<L extends LogicalTable> {
  readonly source: (dataset: SourceDataset) => ReadonlyMap<string, RecordFor<L>>;
  readonly target: (target: TargetDataset) => ReadonlyMap<string, RecordFor<L>>;
}

const COLLECTIONS: { readonly [L in LogicalTable]: CollectionAccessor<L> } = {
  task: { source: dataset => dataset.tasks, target: target => target.tasks },
  task_file: { source: dataset => dataset.taskFiles, target: target => target.taskFiles },
  task_artifact: { source: dataset => dataset.taskArtifacts, target: target => target.taskArtifacts },
  artifact: { source: dataset => dataset.artifacts, target: target => target.artifacts },
  ask: { source: dataset => dataset.asks, target: target => target.asks },
  ask_artifact: { source: dataset => dataset.askArtifacts, target: target => target.askArtifacts },
  active_context: { source: dataset => dataset.activeContexts, target: target => target.activeContexts },
  delivery_queue: { source: dataset => dataset.queue, target: target => target.queue },
  delivery_batch: { source: dataset => dataset.batches, target: target => target.batches },
};

function planTable<L extends LogicalTable>(
  logical: L, target: TargetDataset, sources: readonly SourceAnalysis[],
  receiptId: (record: RecordFor<L>) => string, pushConflict: (value: BoardImportConflict) => void,
): TablePlan<RecordFor<L>> {
  type T = RecordFor<L>;
  const access = COLLECTIONS[logical];
  const conflictTable = PHYSICAL_TABLE_BY_LOGICAL[logical];
  const targetMap = access.target(target);
  const groups = new Map<string, { record: T; action: "insert" | "skip"; contributors: Contributor[]; conflicted: boolean }>();
  for (const source of sources) {
    const dataset = source.dataset;
    if (!dataset) continue;
    const tableName = receiptTableName(dataset.sourceId, logical);
    for (const [key, record] of access.source(dataset)) {
      const id = receiptId(record);
      const existingTarget = targetMap.get(key);
      const receipt = target.receipts.get(`${tableName}\u0000${id}`);
      let action: "insert" | "skip" = "insert";
      let conflicted = false;
      if (existingTarget) {
        if (existingTarget.hash === record.hash) action = "skip";
        else if (receipt !== undefined && receipt === record.hash) action = "skip";
        else if (receipt !== undefined) {
          pushConflict(conflict(dataset.sourceId, "receipt_mismatch",
            `Receipt hash for ${logical} ${id} differs from source content`, { id, table: conflictTable }));
          conflicted = true;
        } else {
          pushConflict(conflict(dataset.sourceId, "id_conflict",
            `${logical} ${id} already exists in target with different content`, { id, table: conflictTable }));
          conflicted = true;
        }
      } else if (receipt !== undefined) {
        if (receipt === record.hash) action = "skip";
        else {
          pushConflict(conflict(dataset.sourceId, "receipt_mismatch",
            `Receipt hash for ${logical} ${id} differs from source content`, { id, table: conflictTable }));
          conflicted = true;
        }
      }
      const contributor: Contributor = { sourceId: dataset.sourceId, logical, id, hash: record.hash };
      const existing = groups.get(key);
      if (!existing) {
        groups.set(key, { record, action: conflicted ? "skip" : action, contributors: [contributor], conflicted });
        continue;
      }
      if (existing.record.hash !== record.hash) {
        const other = existing.contributors[0]?.sourceId ?? "unknown";
        pushConflict(conflict(dataset.sourceId, "source_conflict",
          `${logical} ${id} differs between sources ${other} and ${dataset.sourceId}`, { id, table: conflictTable }));
        existing.conflicted = true;
        existing.action = "skip";
        continue;
      }
      existing.contributors.push(contributor);
    }
  }
  const entries: PlannedRecord<T>[] = [];
  let insert = 0;
  let skipped = 0;
  for (const group of groups.values()) {
    const action = group.conflicted ? "skip" : group.action;
    entries.push({ record: group.record, action, contributors: group.contributors });
    if (action === "insert") insert += 1; else skipped += 1;
  }
  return { entries, insert, skipped };
}

function checkSourceReferences(source: SourceAnalysis, pushConflict: (value: BoardImportConflict) => void): void {
  const dataset = source.dataset;
  if (!dataset) return;
  const sourceId = dataset.sourceId;
  for (const task of dataset.tasks.values()) {
    const parent = task.task.parentTaskId;
    if (parent && !dataset.tasks.has(parent)) {
      pushConflict(conflict(sourceId, "dangling_reference",
        `Task ${task.id} references missing parent task ${parent}`, { id: task.id, table: "tasks" }));
    }
  }
  for (const file of dataset.taskFiles.values()) {
    if (!dataset.tasks.has(file.taskId)) {
      pushConflict(conflict(sourceId, "dangling_reference",
        `task_files ${file.storageName} references missing task ${file.taskId}`, { id: file.taskId, table: "task_files" }));
    }
  }
  for (const ref of dataset.taskArtifacts.values()) {
    if (!dataset.tasks.has(ref.taskId) || !dataset.artifacts.has(ref.artifactId)) {
      pushConflict(conflict(sourceId, "dangling_reference",
        `task_artifacts ${ref.taskId}/${ref.artifactId} references a missing task or artifact`, { id: ref.taskId, table: "task_artifacts" }));
    }
  }
  for (const ref of dataset.askArtifacts.values()) {
    if (!dataset.asks.has(ref.askId) || !dataset.artifacts.has(ref.artifactId)) {
      pushConflict(conflict(sourceId, "dangling_reference",
        `ask_artifacts ${ref.askId}/${ref.artifactId} references a missing ask or artifact`, { id: ref.askId, table: "ask_artifacts" }));
    }
  }
}

function checkArtifactNames(
  target: TargetDataset, sources: readonly SourceAnalysis[], pushConflict: (value: BoardImportConflict) => void,
): void {
  interface Entry { source: string; id: string; hash: string }
  const groups = new Map<string, Entry[]>();
  const add = (entry: Entry, scopeKind: string, scopeId: string, name: string) => {
    const key = artifactScopeKey(scopeKind, scopeId, name);
    const list = groups.get(key) ?? [];
    for (const other of list) {
      if (other.id === entry.id) continue;
      pushConflict({
        kind: "artifact_name_conflict", source: entry.source, id: entry.id,
        detail: `Artifact name "${name}" in scope ${scopeKind}:${scopeId} conflicts with ${other.source} artifact ${other.id}`,
        table: "artifacts", scope: { kind: scopeKind, id: scopeId }, name,
        existing: { source: other.source, id: other.id },
        incoming: { source: entry.source, id: entry.id },
        suggestion: "Rename one artifact or keep the existing artifact in its original library; no automatic rename is applied",
      });
    }
    list.push(entry);
    groups.set(key, list);
  };
  for (const artifact of target.artifacts.values()) {
    if (artifact.artifact.name === null) continue;
    add({ source: "target", id: artifact.artifact.id, hash: artifact.hash },
      artifact.scopeKind, artifact.scopeId, artifact.artifact.name);
  }
  for (const source of sources) {
    if (!source.dataset) continue;
    for (const artifact of source.dataset.artifacts.values()) {
      if (artifact.artifact.name === null) continue;
      add({ source: source.dataset.sourceId, id: artifact.artifact.id, hash: artifact.hash },
        artifact.scopeKind, artifact.scopeId, artifact.artifact.name);
    }
  }
}

function planAttachments(
  targetHome: string, sources: readonly SourceAnalysis[], pushConflict: (value: BoardImportConflict) => void,
): PlannedAttachment[] {
  const planned: PlannedAttachment[] = [];
  for (const source of sources) {
    for (const attachment of source.attachments) {
      if (!safeStorageName(attachment.storageName)) continue;
      const targetPath = join(boardTaskFilesDir(targetHome, attachment.taskId), attachment.storageName);
      let action: "prepare" | "reuse" = "prepare";
      if (existsSync(targetPath)) {
        let stat;
        try { stat = lstatSync(targetPath); } catch { stat = null; }
        if (!stat || !stat.isFile()) {
          pushConflict(conflict(attachment.sourceId, "attachment_conflict",
            `Target attachment path exists but is not a regular file: ${targetPath}`,
            { id: attachment.taskId, table: "task_files" }));
        } else {
          const targetHash = fingerprint(readFileSync(targetPath));
          if (targetHash === attachment.hash) action = "reuse";
          else {
            pushConflict(conflict(attachment.sourceId, "attachment_conflict",
              `Target attachment ${attachment.taskId}/${attachment.storageName} has different content`,
              { id: attachment.taskId, table: "task_files" }));
          }
        }
      }
      planned.push({ ...attachment, targetPath, action });
    }
  }
  return planned;
}

function planWorkspaces(targetHome: string, target: TargetDataset, sources: readonly SourceAnalysis[]): PlannedWorkspace[] {
  const planned = new Map<string, PlannedWorkspace>();
  const hostPath = canonicalWorkspacePath(targetHome);
  const add = (row: PlannedWorkspace, forceRegistered = false) => {
    const existing = planned.get(row.path);
    if (existing) {
      if (forceRegistered && !existing.registered) planned.set(row.path, { ...existing, registered: true });
      return;
    }
    planned.set(row.path, forceRegistered ? { ...row, registered: true } : row);
  };
  if (!target.workspaces.has(hostPath)) {
    const now = new Date().toISOString();
    add({ id: workspaceIdFor(hostPath), path: hostPath, registered: true, createdAt: now, updatedAt: now }, true);
  }
  for (const source of sources) {
    if (!source.dataset) continue;
    for (const row of source.dataset.workspaces.values()) {
      if (target.workspaces.has(row.canonicalPath)) continue;
      add({
        id: row.id, path: row.canonicalPath, registered: row.canonicalPath === hostPath,
        createdAt: row.createdAt, updatedAt: row.updatedAt,
      }, row.canonicalPath === hostPath);
    }
  }
  return [...planned.values()];
}

export function buildPlanData(
  targetHome: string, target: TargetDataset, sources: readonly SourceAnalysis[],
  pushConflict: (value: BoardImportConflict) => void,
): PlanData {
  for (const source of sources) checkSourceReferences(source, pushConflict);
  const plans = {
    task: planTable("task", target, sources, record => record.id, pushConflict),
    task_file: planTable("task_file", target, sources, record => `${record.taskId}/${record.storageName}`, pushConflict),
    task_artifact: planTable("task_artifact", target, sources, record => `${record.taskId}/${record.artifactId}`, pushConflict),
    artifact: planTable("artifact", target, sources, record => record.artifact.id, pushConflict),
    ask: planTable("ask", target, sources, record => record.id, pushConflict),
    ask_artifact: planTable("ask_artifact", target, sources, record => `${record.askId}/${record.artifactId}`, pushConflict),
    active_context: planTable("active_context", target, sources, record => record.id, pushConflict),
    delivery_queue: planTable("delivery_queue", target, sources, record => record.id, pushConflict),
    delivery_batch: planTable("delivery_batch", target, sources, record => record.headId, pushConflict),
  };
  checkArtifactNames(target, sources, pushConflict);
  const attachments = planAttachments(targetHome, sources, pushConflict);
  const workspaces = planWorkspaces(targetHome, target, sources);
  const physicalInserted: Record<string, number> = {
    workspaces: workspaces.length, tasks: plans.task.insert, task_files: plans["task_file"].insert,
    task_artifacts: plans.task_artifact.insert, artifacts: plans.artifact.insert, asks: plans.ask.insert,
    ask_artifacts: plans.ask_artifact.insert, active_task_contexts: plans.active_context.insert,
    delivery_queue: plans.delivery_queue.insert, delivery_batches: plans.delivery_batch.insert,
  };
  const physicalSkipped: Record<string, number> = {
    workspaces: 0, tasks: plans.task.skipped, task_files: plans["task_file"].skipped,
    task_artifacts: plans.task_artifact.skipped, artifacts: plans.artifact.skipped, asks: plans.ask.skipped,
    ask_artifacts: plans.ask_artifact.skipped, active_task_contexts: plans.active_context.skipped,
    delivery_queue: plans.delivery_queue.skipped, delivery_batches: plans.delivery_batch.skipped,
  };
  const byTable: Record<string, { insert: number; skipped: number }> = {};
  let inserted = 0;
  let skipped = 0;
  for (const logical of LOGICAL_TABLES) {
    const plan = plans[logical];
    byTable[logical] = { insert: plan.insert, skipped: plan.skipped };
    inserted += plan.insert;
    skipped += plan.skipped;
  }
  return {
    tasks: plans.task.entries, taskFiles: plans["task_file"].entries, taskArtifacts: plans.task_artifact.entries,
    asks: plans.ask.entries, askArtifacts: plans.ask_artifact.entries, artifacts: plans.artifact.entries,
    activeContexts: plans.active_context.entries, queue: plans.delivery_queue.entries, batches: plans.delivery_batch.entries,
    workspaces, attachments, physicalInserted, physicalSkipped, byTable, inserted, skipped,
  };
}
