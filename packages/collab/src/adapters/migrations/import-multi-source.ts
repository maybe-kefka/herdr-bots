import { existsSync, lstatSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { currentTaskOwner } from "@herdr-bots/protocol/tasks";
import { isRecord } from "@herdr-bots/protocol/types";
import { boardPaths, boardTaskFilesDir, isInsideDir } from "../paths.js";
import { fingerprint } from "../fingerprint.js";
import { readDatabaseVersion } from "../sqlite/connection.js";
import { withSnapshotFiles } from "../sqlite/snapshot.js";
import { resolveMergedSourceFiles, type SourceFilePaths } from "./import-multi-merge.js";
import type {
  BoardImportActiveTask, BoardImportConflict, BoardImportMissingFile, BoardImportQueueIssue, BoardImportScopeCounts,
  BoardImportSourceReport, BoardImportSourceWorkspace, SourceDataset, TargetDataset,
} from "./import-multi-types.js";
import {
  ARCHIVE_FILE_NAMES, addConflict, archiveReceiptSource, conflict, emptyPhysicalCounts, emptyScopeCounts,
  normalizeImportSourcePath, safeStorageName, sourceFingerprintFromFiles, sourceIdFor,
} from "./import-multi-util.js";
import { checkV3Shape, readDatasetFromDb } from "./import-multi-dataset.js";
import {
  readArchiveMarker, readFreezeLock, scanActiveLocks, scanBoardAndDeliveryHolders,
  type ArchiveMarkerInfo, type FreezeLockState,
} from "./import-multi-lock.js";

export interface SourceAnalysis {
  readonly report: BoardImportSourceReport;
  readonly dataset: SourceDataset | null;
  readonly attachments: readonly SourceAttachment[];
  readonly missingAttachments: readonly BoardImportMissingFile[];
  readonly lockState: FreezeLockState;
  readonly marker: ArchiveMarkerInfo | null;
  readonly archiveReceipt: { hash: string; backup: string } | null;
  readonly completed: boolean;
  readonly pendingArchive: boolean;
  readonly files: SourceFilePaths;
}



export interface SourceAttachment {
  readonly sourceId: string;
  readonly sourceHome: string;
  readonly taskId: string;
  readonly storageName: string;
  readonly sourcePath: string;
  readonly hash: string;
}

interface ArchivedManifest {
  readonly fingerprint?: unknown;
  readonly counts?: unknown;
  readonly scopeCounts?: unknown;
  readonly workspaces?: unknown;
}

function readArchivedManifest(archiveDir: string): ArchivedManifest | null {
  const file = join(archiveDir, "manifest.json");
  if (!existsSync(file)) return null;
  try {
    const value: unknown = JSON.parse(readFileSync(file, "utf8"));
    return isRecord(value) ? value : null;
  } catch { return null; }
}

function manifestCounts(manifest: ArchivedManifest | null): Record<string, number> {
  const counts = emptyPhysicalCounts();
  if (manifest && isRecord(manifest.counts)) {
    for (const key of Object.keys(counts)) {
      const value = manifest.counts[key];
      if (typeof value === "number" && Number.isFinite(value)) counts[key] = value;
    }
  }
  return counts;
}

function manifestScopeCounts(manifest: ArchivedManifest | null): BoardImportScopeCounts {
  const empty = emptyScopeCounts();
  if (!manifest || !isRecord(manifest.scopeCounts)) return empty;
  const workspace = isRecord(manifest.scopeCounts.workspace) ? manifest.scopeCounts.workspace : {};
  const task = isRecord(manifest.scopeCounts.task) ? manifest.scopeCounts.task : {};
  const num = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? value : 0;
  return {
    workspace: { asks: num(workspace.asks), artifacts: num(workspace.artifacts) },
    task: { asks: num(task.asks), artifacts: num(task.artifacts), files: num(task.files) },
  };
}

function manifestWorkspaces(manifest: ArchivedManifest | null): BoardImportSourceWorkspace[] {
  if (!manifest || !Array.isArray(manifest.workspaces)) return [];
  const result: BoardImportSourceWorkspace[] = [];
  for (const item of manifest.workspaces) {
    if (!isRecord(item) || typeof item.path !== "string" || typeof item.workspaceId !== "string") continue;
    result.push({
      path: item.path, workspaceId: item.workspaceId,
      storedId: typeof item.storedId === "string" ? item.storedId : item.workspaceId,
      registered: item.registered === true,
    });
  }
  return result;
}

function completedArchiveReport(home: string, input: string, sourceId: string, receipt: { hash: string; backup: string }): SourceAnalysis {
  const manifest = readArchivedManifest(receipt.backup);
  const counts = manifestCounts(manifest);
  const scopeCounts = manifestScopeCounts(manifest);
  const report: BoardImportSourceReport = {
    input, home, sourceId, database: join(receipt.backup, "board.db"), fingerprint: receipt.hash, version: 3,
    status: "archived", counts, scopeCounts, workspaces: manifestWorkspaces(manifest),
    activeTerminals: [], activeTaskContexts: [], inflightQueue: [], unknownDeliveries: [],
    taskFiles: { total: scopeCounts.task.files, upload: 0, missing: [] }, deliveryBatches: counts.delivery_batches ?? 0,
    conflicts: [], blockedReasons: [], archived: true, backupDir: receipt.backup, completed: true, pendingArchive: false, staleLock: false,
  };
  return {
    report, dataset: null, attachments: [], missingAttachments: [], lockState: { state: "none" }, marker: null,
    archiveReceipt: receipt, completed: true, pendingArchive: false, files: { database: null, wal: null },
  };
}

function deliverableActivity(dataset: SourceDataset, conflicts: BoardImportConflict[]): {
  activeTaskContexts: Record<string, unknown>[];
  inflightQueue: BoardImportQueueIssue[];
  unknownDeliveries: BoardImportQueueIssue[];
  taskBlockers: string[];
} {
  const activeTaskContexts: Record<string, unknown>[] = [];
  const inflightQueue: BoardImportQueueIssue[] = [];
  const unknownDeliveries: BoardImportQueueIssue[] = [];
  const taskBlockers: string[] = [];
  for (const context of dataset.activeContexts.values()) {
    try {
      const parsed: unknown = JSON.parse(context.data);
      activeTaskContexts.push(isRecord(parsed) ? { id: context.id, ...parsed } : { id: context.id });
    } catch { activeTaskContexts.push({ id: context.id }); }
  }
  for (const row of dataset.queue.values()) {
    if (row.status === "queued" || row.status === "delivering" || row.status === "pending" || row.status === "sending") {
      inflightQueue.push({ kind: "delivery_queue", id: row.id, status: row.status, detail: `Delivery queue row is ${row.status}` });
    }
    if (row.status === "unknown") {
      unknownDeliveries.push({ kind: "delivery_queue", id: row.id, status: row.status, detail: "Delivery status is unknown" });
    }
  }
  for (const ask of dataset.asks.values()) {
    try {
      const delivery: unknown = JSON.parse(ask.delivery);
      if (!isRecord(delivery)) continue;
      const status = typeof delivery.status === "string" ? delivery.status : "unknown";
      const outcome = typeof delivery.outcome === "string" ? delivery.outcome : "";
      if (status === "delivering" || status === "queued") {
        inflightQueue.push({ kind: "ask", id: ask.id, status, detail: `Ask delivery is ${status}` });
      }
      if (status === "pending" && typeof delivery.id === "string" && delivery.id) {
        inflightQueue.push({ kind: "ask", id: ask.id, status, detail: "Ask delivery is pending in queue" });
      }
      if (status === "unknown" || outcome === "unknown") {
        unknownDeliveries.push({ kind: "ask", id: ask.id, status: status === "unknown" ? status : outcome, detail: "Ask delivery is unknown" });
      }
    } catch { /* invalid delivery JSON already reported by dataset reader */ }
  }
  for (const task of dataset.tasks.values()) {
    for (const event of task.task.timeline) {
      if (!("delivery" in event) || typeof event.delivery !== "string") continue;
      if (event.delivery === "queued") {
        inflightQueue.push({ kind: "task", id: `${task.id}:${event.id}`, status: event.delivery, detail: "Task delivery is queued" });
      }
      if (event.delivery === "unknown") {
        unknownDeliveries.push({ kind: "task", id: `${task.id}:${event.id}`, status: "unknown", detail: "Task delivery is unknown" });
      }
    }
    if (task.task.status === "done") continue;
    for (const role of task.task.roles) {
      if (role.role !== "worker" || role.status !== "running" || !role.terminalId) continue;
      if (role.ownerEpoch !== task.task.ownerEpoch) continue;
      const detail = `Task ${task.id} has running worker ${role.name} (${role.id}) on terminal ${role.terminalId}`;
      taskBlockers.push(detail);
      addConflict(conflicts, conflict(dataset.sourceId, "active_worker", detail, { id: task.id, table: "tasks" }));
    }
  }
  for (const batch of dataset.batches.values()) {
    if (!dataset.queue.has(batch.headId)) {
      addConflict(conflicts, conflict(dataset.sourceId, "dangling_reference",
        `Delivery batch ${batch.headId} references missing delivery_queue row`, { id: batch.headId, table: "delivery_batches" }));
    }
  }
  return { activeTaskContexts, inflightQueue, unknownDeliveries, taskBlockers };
}

function taskTerminalEntries(dataset: SourceDataset): BoardImportActiveTask[] {
  const result: BoardImportActiveTask[] = [];
  for (const taskSource of dataset.tasks.values()) {
    if (taskSource.task.status === "done") continue;
    result.push({
      kind: "task", taskId: taskSource.id, status: taskSource.task.status,
      ownerTerminalId: currentTaskOwner(taskSource.task).terminalId ?? null,
      roles: taskSource.task.roles.map(role => ({
        role: role.role, id: role.id, name: role.name, terminalId: role.terminalId ?? null,
        ...(role.role === "worker" ? { status: role.status } : {}),
      })),
    });
  }
  return result;
}

function checkSourceAttachments(dataset: SourceDataset, home: string, conflicts: BoardImportConflict[]): {
  attachments: SourceAttachment[];
  missing: BoardImportMissingFile[];
  uploadCount: number;
} {
  const attachments: SourceAttachment[] = [];
  const missing: BoardImportMissingFile[] = [];
  let uploadCount = 0;
  const tasksDir = boardPaths(home).tasksDir;
  for (const file of dataset.taskFiles.values()) {
    if (file.kind !== "upload") continue;
    uploadCount += 1;
    if (!safeStorageName(file.storageName)) {
      const detail = `Attachment ${file.storageName} for task ${file.taskId} has an unsafe storage name`;
      addConflict(conflicts, conflict(dataset.sourceId, "invalid_attachment", detail, { id: file.taskId, table: "task_files" }));
      missing.push({ taskId: file.taskId, storageName: file.storageName, path: "", detail });
      continue;
    }
    let path: string;
    try { path = join(boardTaskFilesDir(home, file.taskId), file.storageName); }
    catch (error) {
      const detail = `Invalid attachment path for task ${file.taskId}: ${error instanceof Error ? error.message : String(error)}`;
      addConflict(conflicts, conflict(dataset.sourceId, "invalid_attachment", detail, { id: file.taskId, table: "task_files" }));
      missing.push({ taskId: file.taskId, storageName: file.storageName, path: "", detail });
      continue;
    }
    if (!isInsideDir(path, tasksDir)) {
      const detail = `Attachment path escapes the task directory: ${path}`;
      addConflict(conflicts, conflict(dataset.sourceId, "invalid_attachment", detail, { id: file.taskId, table: "task_files" }));
      missing.push({ taskId: file.taskId, storageName: file.storageName, path, detail });
      continue;
    }
    let stat;
    try { stat = lstatSync(path); } catch { stat = null; }
    if (!stat || !stat.isFile()) {
      const detail = `Missing attachment file tasks/${file.taskId}/files/${file.storageName}`;
      addConflict(conflicts, conflict(dataset.sourceId, "missing_attachment", detail, { id: file.taskId, table: "task_files" }));
      missing.push({ taskId: file.taskId, storageName: file.storageName, path, detail });
      continue;
    }
    try {
      attachments.push({
        sourceId: dataset.sourceId, sourceHome: home, taskId: file.taskId, storageName: file.storageName,
        sourcePath: path, hash: sourceAttachmentHash(path),
      });
    } catch (error) {
      const detail = `Unreadable attachment ${path}: ${error instanceof Error ? error.message : String(error)}`;
      addConflict(conflicts, conflict(dataset.sourceId, "missing_attachment", detail, { id: file.taskId, table: "task_files" }));
      missing.push({ taskId: file.taskId, storageName: file.storageName, path, detail });
    }
  }
  return { attachments, missing, uploadCount };
}

function sourceAttachmentHash(path: string): string {
  return fingerprint(readFileSync(path));
}

function readDatasetSnapshot(files: { readonly database: string; readonly wal: string | null }, meta: {
  sourceId: string; home: string; database: string; fingerprint: string;
}): { dataset: SourceDataset | null; version: number | null; conflicts: BoardImportConflict[] } {
  const conflicts: BoardImportConflict[] = [];
  let version: number | null = null;
  const dbPath = files.database;
  try {
    if (statSync(dbPath).size === 0) {
      addConflict(conflicts, conflict(meta.sourceId, "empty_database", `Source Board database is empty: ${dbPath}`));
      return { dataset: null, version: 0, conflicts };
    }
    version = readDatabaseVersion(dbPath);
  } catch (error) {
    addConflict(conflicts, conflict(meta.sourceId, "corrupt_database",
      error instanceof Error ? error.message : String(error)));
    return { dataset: null, version: null, conflicts };
  }
  if (version === 0) {
    addConflict(conflicts, conflict(meta.sourceId, "empty_database", `Source Board database has no schema: ${dbPath}`));
    return { dataset: null, version, conflicts };
  }
  if (version !== 3) {
    addConflict(conflicts, conflict(meta.sourceId, "unsupported_version",
      `Unsupported Board database version ${String(version)}; expected v3`));
    return { dataset: null, version, conflicts };
  }
  try {
    return withSnapshotFiles({ database: files.database, wal: files.wal }, false, source => {
      const db = new DatabaseSync(source, { readOnly: true });
      try {
        const shape = checkV3Shape(db);
        if (shape) {
          addConflict(conflicts, conflict(meta.sourceId, "unknown_schema", shape));
          return { dataset: null, version, conflicts };
        }
        const dataset = readDatasetFromDb(db, {
          sourceId: meta.sourceId, home: meta.home, database: meta.database, fingerprint: meta.fingerprint,
          version: 3,
        });
        return { dataset, version, conflicts: [...conflicts, ...dataset.conflicts] };
      } finally { db.close(); }
    });
  } catch (error) {
    addConflict(conflicts, conflict(meta.sourceId, "corrupt_database",
      error instanceof Error ? error.message : String(error)));
    return { dataset: null, version, conflicts };
  }
}

function lockArchiveDir(lockState: FreezeLockState): string | undefined {
  return lockState.state !== "none" ? lockState.lock?.archiveDir ?? undefined : undefined;
}



function evaluateSourceLocks(
  sourceId: string, fingerprint: string, lockState: FreezeLockState, marker: ArchiveMarkerInfo | null,
  archiveReceipt: { hash: string; backup: string } | null, ownLockToken: string | undefined,
): { blockedReasons: string[]; staleLock: boolean; pendingArchive: boolean } {
  const blockedReasons: string[] = [];
  let staleLock = false;
  const ownLock = ownLockToken !== undefined && lockState.state !== "none" && lockState.lock?.token === ownLockToken;
  if (!ownLock) {
    if (lockState.state === "active") {
      blockedReasons.push(`active_freeze_lock:${sourceId}:pid=${lockState.lock?.pid ?? "unknown"}`);
    } else if (lockState.state === "invalid") {
      blockedReasons.push(`invalid_freeze_lock:${sourceId}`);
    } else if (lockState.state === "stale") {
      if (lockState.lock && (lockState.lock.sourceId !== sourceId || lockState.lock.fingerprint !== fingerprint)) {
        blockedReasons.push(`source_changed_since_lock:${sourceId}`);
      } else staleLock = true;
    }
  }
  if (marker && (marker.sourceId !== sourceId || marker.fingerprint !== fingerprint)) {
    blockedReasons.push(`source_changed_since_archive:${sourceId}`);
  }
  if (archiveReceipt && archiveReceipt.hash !== fingerprint) {
    blockedReasons.push(`archive_receipt_conflict:${sourceId}`);
  }
  const pendingArchive = marker !== null || (archiveReceipt !== null && archiveReceipt.hash === fingerprint);
  return { blockedReasons, staleLock, pendingArchive };
}

interface CollectedActivity {
  readonly attachments: SourceAttachment[];
  readonly missingAttachments: BoardImportMissingFile[];
  readonly uploadCount: number;
  readonly activeTerminals: BoardImportActiveTask[];
  readonly activeTaskContexts: Record<string, unknown>[];
  readonly inflightQueue: BoardImportQueueIssue[];
  readonly unknownDeliveries: BoardImportQueueIssue[];
  readonly dataset: SourceDataset | null;
}

function collectSourceActivity(
  home: string, sourceId: string, dataset: SourceDataset | null, conflicts: BoardImportConflict[],
  blockedReasons: string[],
): CollectedActivity {
  const activeTerminals: BoardImportActiveTask[] = [];
  let activeTaskContexts: Record<string, unknown>[] = [];
  let inflightQueue: BoardImportQueueIssue[] = [];
  let unknownDeliveries: BoardImportQueueIssue[] = [];
  let attachments: SourceAttachment[] = [];
  let missingAttachments: BoardImportMissingFile[] = [];
  let uploadCount = 0;
  let nextDataset = dataset;
  if (nextDataset) {
    const checked = checkSourceAttachments(nextDataset, home, conflicts);
    attachments = checked.attachments;
    missingAttachments = checked.missing;
    uploadCount = checked.uploadCount;
    const activity = deliverableActivity(nextDataset, conflicts);
    activeTaskContexts = activity.activeTaskContexts;
    inflightQueue = activity.inflightQueue;
    unknownDeliveries = activity.unknownDeliveries;
    for (const blocker of activity.taskBlockers) blockedReasons.push(`active_worker:${sourceId}:${blocker}`);
    if (inflightQueue.length) blockedReasons.push(`inflight_queue:${sourceId}:${inflightQueue.length}`);
    if (unknownDeliveries.length) blockedReasons.push(`unknown_delivery:${sourceId}:${unknownDeliveries.length}`);
    activeTerminals.push(...taskTerminalEntries(nextDataset));
    nextDataset = { ...nextDataset, conflicts };
  }
  for (const holder of scanBoardAndDeliveryHolders(home)) {
    activeTerminals.push(holder);
    if (holder.kind === "board") blockedReasons.push(`active_board:${sourceId}:pid=${holder.pid ?? 0}`);
    else if (holder.kind === "delivery_holder") blockedReasons.push(`active_delivery_holder:${sourceId}:pid=${holder.pid ?? 0}`);
  }
  for (const lock of scanActiveLocks(home)) {
    activeTerminals.push(lock);
    blockedReasons.push(`active_lock:${sourceId}:${lock.path ?? "unknown"}`);
  }
  return { attachments, missingAttachments, uploadCount, activeTerminals, activeTaskContexts, inflightQueue, unknownDeliveries, dataset: nextDataset };
}

function missingSourceAnalysis(
  input: string, home: string, sourceId: string, database: string, fingerprint: string,
  lockState: FreezeLockState, marker: ArchiveMarkerInfo | null,
  archiveReceipt: { hash: string; backup: string } | null, conflicts: BoardImportConflict[],
  files: SourceFilePaths,
): SourceAnalysis {
  const report: BoardImportSourceReport = {
    input, home, sourceId, database, fingerprint, version: null, status: "missing", counts: emptyPhysicalCounts(),
    scopeCounts: emptyScopeCounts(), workspaces: [], activeTerminals: [], activeTaskContexts: [], inflightQueue: [],
    unknownDeliveries: [], taskFiles: { total: 0, upload: 0, missing: [] }, deliveryBatches: 0, conflicts,
    blockedReasons: [], archived: false, backupDir: "", completed: false, pendingArchive: false, staleLock: false,
  };
  return {
    report, dataset: null, attachments: [], missingAttachments: [], lockState, marker, archiveReceipt,
    completed: false, pendingArchive: false, files,
  };
}

export function analyzeSource(rawInput: string, target: TargetDataset, ownLockToken?: string): SourceAnalysis {
  const home = normalizeImportSourcePath(rawInput);
  const sourceId = sourceIdFor(home);
  const { database, dir } = boardPaths(home);
  const lockState = readFreezeLock(home);
  const marker = readArchiveMarker(home);
  const archiveReceipt = target.archiveReceipts.get(archiveReceiptSource(sourceId)) ?? null;
  const liveLeftover = ARCHIVE_FILE_NAMES.some(name => existsSync(join(dir, name)));
  if (!existsSync(database) && !liveLeftover && archiveReceipt && !marker && lockState.state === "none") {
    return completedArchiveReport(home, rawInput, sourceId, archiveReceipt);
  }
  const archiveDir = marker?.archiveDir ?? lockArchiveDir(lockState) ?? archiveReceipt?.backup ?? null;
  const merged = resolveMergedSourceFiles(sourceId, home, archiveDir);
  if (!merged.files.database) {
    if (archiveReceipt && !marker && lockState.state === "none") {
      return completedArchiveReport(home, rawInput, sourceId, archiveReceipt);
    }
    const fingerprint = sourceFingerprintFromFiles(sourceId, merged.files);
    const conflicts: BoardImportConflict[] = [
      conflict(sourceId, "missing_database", `Source Board database not found: ${database}`),
      ...merged.conflicts,
    ];
    return missingSourceAnalysis(rawInput, home, sourceId, database, fingerprint, lockState, marker,
      archiveReceipt, conflicts, merged.files);
  }
  const fingerprint = sourceFingerprintFromFiles(sourceId, merged.files);
  const lockCheck = evaluateSourceLocks(sourceId, fingerprint, lockState, marker, archiveReceipt, ownLockToken);
  const blockedReasons = lockCheck.blockedReasons;
  const pendingArchive = merged.usedArchive || marker !== null || lockCheck.pendingArchive;
  const read = readDatasetSnapshot({ database: merged.files.database, wal: merged.files.wal },
    { sourceId, home, database, fingerprint });
  const conflicts = [...merged.conflicts];
  for (const item of read.conflicts) addConflict(conflicts, item);
  const collected = collectSourceActivity(home, sourceId, read.dataset, conflicts, blockedReasons);
  const dataset = collected.dataset;
  const blocked = conflicts.length > 0 || blockedReasons.length > 0;
  const status: BoardImportSourceReport["status"] = pendingArchive ? "pending_archive" : blocked ? "blocked" : "ready";
  const report: BoardImportSourceReport = {
    input: rawInput, home, sourceId, database, fingerprint, version: read.version,
    status, counts: dataset?.counts ?? emptyPhysicalCounts(), scopeCounts: dataset?.scopeCounts ?? emptyScopeCounts(),
    workspaces: dataset ? [...dataset.workspaces.values()].map(row => ({
      path: row.canonicalPath, workspaceId: row.id, storedId: row.storedId, registered: row.registered,
    })) : [],
    activeTerminals: collected.activeTerminals, activeTaskContexts: collected.activeTaskContexts,
    inflightQueue: collected.inflightQueue, unknownDeliveries: collected.unknownDeliveries,
    taskFiles: { total: dataset?.taskFiles.size ?? 0, upload: collected.uploadCount, missing: collected.missingAttachments },
    deliveryBatches: dataset?.counts.delivery_batches ?? 0, conflicts, blockedReasons,
    archived: false, backupDir: archiveReceipt?.backup ?? marker?.archiveDir ?? lockArchiveDir(lockState) ?? "",
    completed: false, pendingArchive, staleLock: lockCheck.staleLock,
  };
  return {
    report, dataset, attachments: collected.attachments, missingAttachments: collected.missingAttachments,
    lockState, marker, archiveReceipt, completed: false, pendingArchive, files: merged.files,
  };
}
