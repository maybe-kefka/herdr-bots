import type { DatabaseSync } from "node:sqlite";
import { isTaskId } from "@herdr-bots/protocol";
import { validateTaskRecord } from "@herdr-bots/protocol/task-validation";
import { isRecord } from "@herdr-bots/protocol/types";
import { fingerprint } from "../fingerprint.js";
import { ARTIFACT_NAME_PATTERN } from "../../model/artifacts.js";
import { parseArtifact, validState } from "../codecs.js";
import { artifactRowToArtifact, askRowToItem } from "../sqlite/asset-rows.js";
import { selectTaskRaw } from "../sqlite/task-rows.js";
import { canonicalWorkspacePath, workspaceIdFor } from "../workspace-identity.js";
import { canonicalTask } from "./v2-to-v3.js";
import type {
  ActiveContextSource, ArtifactRowSource, AskArtifactSource, AskRowSource, BatchRowSource, BoardImportConflict,
  BoardImportScopeCounts, QueueRowSource, SourceDataset, TaskArtifactSource, TaskFileSource, TaskRowSource,
} from "./import-multi-types.js";
import {
  PHYSICAL_TABLES, addConflict, conflict, emptyPhysicalCounts, jsonTextHash, stableJson,
} from "./import-multi-util.js";

const EXPECTED_COLUMNS: Record<string, readonly string[]> = {
  workspaces: ["id", "canonical_path", "registered", "created_at", "updated_at"],
  registry: ["host_id", "default_id", "configured_default", "default_missing_path", "updated_at"],
  tasks: ["id", "workspace_id", "data", "revision"],
  asks: ["id", "scope_kind", "scope_id", "status", "asker_role_id", "asked_epoch", "reply_to", "created_at",
    "answered_at", "updated_at", "fields", "answers", "delivery", "data"],
  artifacts: ["id", "scope_kind", "scope_id", "name", "title", "scope", "kind", "source_type", "source",
    "entry", "read_token", "home", "created_at", "updated_at"],
  task_artifacts: ["task_id", "artifact_id"],
  ask_artifacts: ["ask_id", "artifact_id"],
  task_files: ["task_id", "storage_name", "kind", "event_id", "display_name", "mime", "position"],
  active_task_contexts: ["id", "data"],
  delivery_queue: ["seq", "id", "data", "status"],
  delivery_batches: ["head_id", "digest", "task_id", "owner_epoch", "target", "members"],
  legacy_imports: ["table_name", "id", "hash"],
  legacy_archive: ["source", "hash", "backup"],
};

interface DatasetMeta {
  readonly sourceId: string;
  readonly home: string;
  readonly database: string;
  readonly fingerprint: string;
  readonly version: number;
}

function rawRows(db: DatabaseSync, table: string): Record<string, unknown>[] {
  return db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all() as Record<string, unknown>[];
}

export function checkV3Shape(db: DatabaseSync): string | null {
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all()
    .map(row => String((row as Record<string, unknown>).name));
  for (const table of tables) {
    if (!(PHYSICAL_TABLES as readonly string[]).includes(table)) return `Unrecognized table "${table}" in Board database`;
  }
  for (const table of PHYSICAL_TABLES) {
    if (!tables.includes(table)) return `Missing table "${table}" in Board database`;
    const columns = db.prepare(`PRAGMA table_info(${table})`).all().map(row => String((row as Record<string, unknown>).name));
    const expected = EXPECTED_COLUMNS[table];
    if (columns.length !== expected.length || expected.some(column => !columns.includes(column))) {
      return `Unrecognized shape for table "${table}" in Board database`;
    }
  }
  return null;
}

function stringValue(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function nullableString(value: unknown): string | null | undefined {
  if (value === null || value === undefined) return null;
  return typeof value === "string" ? value : undefined;
}

function tableCounts(db: DatabaseSync): Record<string, number> {
  const counts = emptyPhysicalCounts();
  for (const table of PHYSICAL_TABLES) {
    const row = db.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n?: unknown } | undefined;
    counts[table] = Number(row?.n ?? 0);
  }
  return counts;
}

function taskHash(task: ReturnType<typeof validateTaskRecord>, revision: number): string {
  return fingerprint(`${canonicalTask(task)}\nrevision:${revision}`);
}

function askHash(row: Record<string, unknown>): string {
  return fingerprint(stableJson({
    id: row.id, scope_kind: row.scope_kind, scope_id: row.scope_id, status: row.status,
    asker_role_id: row.asker_role_id ?? null, asked_epoch: row.asked_epoch ?? null, reply_to: row.reply_to ?? null,
    created_at: row.created_at, answered_at: row.answered_at ?? null, updated_at: row.updated_at ?? null,
    fields: jsonTextHash(String(row.fields)), answers: jsonTextHash(row.answers === null ? null : String(row.answers)),
    delivery: jsonTextHash(String(row.delivery)), data: jsonTextHash(String(row.data)),
  }));
}

function artifactHash(artifact: ArtifactRowSource["artifact"], scopeKind: string, scopeId: string, home: string): string {
  return fingerprint(stableJson({
    id: artifact.id, scope_kind: scopeKind, scope_id: scopeId, name: artifact.name, title: artifact.title,
    scope: artifact.scope, kind: artifact.kind, source_type: artifact.sourceType, source: artifact.source,
    entry: artifact.entry, read_token: artifact.readToken, home, created_at: artifact.createdAt,
    updated_at: artifact.updatedAt,
  }));
}

function fileHash(row: Record<string, unknown>): string {
  return fingerprint(stableJson({
    task_id: row.task_id, storage_name: row.storage_name, kind: row.kind, event_id: row.event_id ?? null,
    display_name: row.display_name ?? null, mime: row.mime ?? null, position: row.position,
  }));
}

function queueHash(row: Record<string, unknown>): string {
  return fingerprint(stableJson({
    id: row.id, target: row.target, status: row.status, data: jsonTextHash(String(row.data)),
  }));
}

function batchHash(row: Record<string, unknown>): string {
  return fingerprint(stableJson({
    head_id: row.head_id, digest: row.digest, task_id: row.task_id, owner_epoch: row.owner_epoch,
    target: row.target, members: jsonTextHash(String(row.members)),
  }));
}

function readWorkspaces(db: DatabaseSync, meta: DatasetMeta, conflicts: BoardImportConflict[]) {
  const workspaces = new Map<string, SourceDataset["workspaces"] extends Map<string, infer V> ? V : never>();
  const workspaceById = new Map<string, SourceDataset["workspaceById"] extends Map<string, infer V> ? V : never>();
  for (const row of rawRows(db, "workspaces")) {
    const storedId = stringValue(row.id);
    const rawPath = stringValue(row.canonical_path);
    const createdAt = stringValue(row.created_at);
    const updatedAt = stringValue(row.updated_at);
    if (!storedId || !rawPath || !createdAt || !updatedAt || (row.registered !== 0 && row.registered !== 1)) {
      addConflict(conflicts, conflict(meta.sourceId, "invalid_record", `Invalid workspace row ${String(row.id)}`, { table: "workspaces" }));
      continue;
    }
    const canonicalPath = canonicalWorkspacePath(rawPath);
    const expectedId = workspaceIdFor(canonicalPath);
    if (storedId !== expectedId) {
      addConflict(conflicts, conflict(meta.sourceId, "workspace_identity_conflict",
        `Workspace path ${canonicalPath} stores identity ${storedId}, expected ${expectedId}`, { id: storedId, table: "workspaces" }));
    }
    const entry = { id: expectedId, canonicalPath, storedId, registered: row.registered === 1, createdAt, updatedAt };
    workspaces.set(canonicalPath, entry);
    workspaceById.set(storedId, entry);
  }
  return { workspaces, workspaceById };
}

function readTaskFiles(db: DatabaseSync, meta: DatasetMeta, conflicts: BoardImportConflict[]) {
  const map = new Map<string, TaskFileSource>();
  for (const row of rawRows(db, "task_files")) {
    const taskId = stringValue(row.task_id);
    const storageName = stringValue(row.storage_name);
    const kind = row.kind === "upload" || row.kind === "reference" ? row.kind : null;
    const eventId = nullableString(row.event_id);
    const displayName = nullableString(row.display_name);
    const mime = nullableString(row.mime);
    if (!taskId || !storageName || !kind || eventId === undefined || displayName === undefined || mime === undefined
      || typeof row.position !== "number" || !Number.isInteger(row.position) || row.position < 0) {
      addConflict(conflicts, conflict(meta.sourceId, "invalid_record", `Invalid task_file row for ${String(row.task_id)}`, { table: "task_files" }));
      continue;
    }
    const key = `${taskId}\u0000${storageName}`;
    map.set(key, { taskId, storageName, kind, eventId, displayName, mime, position: row.position, hash: fileHash(row) });
  }
  return map;
}

function readTaskArtifacts(db: DatabaseSync, meta: DatasetMeta, conflicts: BoardImportConflict[]) {
  const map = new Map<string, TaskArtifactSource>();
  for (const row of rawRows(db, "task_artifacts")) {
    const taskId = stringValue(row.task_id);
    const artifactId = stringValue(row.artifact_id);
    if (!taskId || !artifactId) {
      addConflict(conflicts, conflict(meta.sourceId, "invalid_record", "Invalid task_artifacts row", { table: "task_artifacts" }));
      continue;
    }
    const key = `${taskId}\u0000${artifactId}`;
    map.set(key, { taskId, artifactId, hash: fingerprint(`${taskId}\u0000${artifactId}`) });
  }
  return map;
}

function timelineAttachmentKeys(task: SourceDataset["tasks"] extends Map<string, infer V> ? V : never): Set<string> {
  const keys = new Set<string>();
  for (const event of task.task.timeline) {
    if (event.kind !== "message" || !event.attachments) continue;
    for (const attachment of event.attachments) keys.add(`${event.id}\u0000${attachment.storageName}`);
  }
  return keys;
}

function checkTimelineAttachments(
  task: TaskRowSource, files: Map<string, TaskFileSource>, meta: DatasetMeta, conflicts: BoardImportConflict[],
): void {
  const expected = timelineAttachmentKeys(task);
  const actual = new Set<string>();
  for (const file of files.values()) {
    if (file.taskId === task.id && file.eventId !== null) actual.add(`${file.eventId}\u0000${file.storageName}`);
  }
  for (const key of expected) {
    if (!actual.has(key)) {
      const [eventId, storageName] = key.split("\u0000");
      addConflict(conflicts, conflict(meta.sourceId, "dangling_attachment",
        `Task ${task.id} timeline event ${eventId} attachment ${storageName} is missing from task_files`,
        { id: task.id, table: "task_files" }));
    }
  }
  for (const key of actual) {
    if (!expected.has(key)) {
      const [eventId, storageName] = key.split("\u0000");
      addConflict(conflicts, conflict(meta.sourceId, "dangling_attachment",
        `task_files attachment ${storageName} for event ${eventId} is missing from task ${task.id} timeline`,
        { id: task.id, table: "task_files" }));
    }
  }
}

function readTasks(
  db: DatabaseSync, meta: DatasetMeta, workspaces: ReturnType<typeof readWorkspaces>, files: Map<string, TaskFileSource>,
  conflicts: BoardImportConflict[],
) {
  const tasks = new Map<string, TaskRowSource>();
  for (const row of rawRows(db, "tasks")) {
    const id = stringValue(row.id);
    const workspaceId = stringValue(row.workspace_id);
    if (!id || !isTaskId(id)) {
      addConflict(conflicts, conflict(meta.sourceId, "invalid_record",
        `Invalid task row id ${String(row.id)}`, { ...(id ? { id } : {}), table: "tasks" }));
      continue;
    }
    if (!workspaceId || typeof row.revision !== "number" || !Number.isInteger(row.revision) || row.revision < 1) {
      addConflict(conflicts, conflict(meta.sourceId, "invalid_record", `Invalid task row ${id}`, { id, table: "tasks" }));
      continue;
    }
    const workspace = workspaces.workspaceById.get(workspaceId);
    if (!workspace) {
      addConflict(conflicts, conflict(meta.sourceId, "dangling_reference",
        `Task ${id} references missing workspace ${workspaceId}`, { id, table: "tasks" }));
      continue;
    }
    try {
      const raw = selectTaskRaw(db, id);
      if (!raw) throw new Error("Task row is not readable");
      const task = validateTaskRecord(raw);
      if (task.id !== id) {
        addConflict(conflicts, conflict(meta.sourceId, "task_id_mismatch",
          `Task row id ${id} does not match data.id ${task.id}`, { id, table: "tasks" }));
        continue;
      }
      if (canonicalWorkspacePath(task.workspace) !== workspace.canonicalPath) {
        addConflict(conflicts, conflict(meta.sourceId, "task_workspace_mismatch",
          `Task ${id} workspace ${task.workspace} does not match workspace row ${workspace.canonicalPath}`,
          { id, table: "tasks" }));
      }
      const entry: TaskRowSource = {
        id, workspaceId, workspacePath: workspace.canonicalPath, task, revision: row.revision, hash: taskHash(task, row.revision),
      };
      tasks.set(id, entry);
      checkTimelineAttachments(entry, files, meta, conflicts);
    } catch (error) {
      addConflict(conflicts, conflict(meta.sourceId, "invalid_record",
        `Invalid task ${id}: ${error instanceof Error ? error.message : String(error)}`, { id, table: "tasks" }));
    }
  }
  return tasks;
}

function askResolvedHome(
  row: Record<string, unknown>, tasks: Map<string, TaskRowSource>, workspaces: ReturnType<typeof readWorkspaces>,
  meta: DatasetMeta, conflicts: BoardImportConflict[],
): string | null {
  const scopeKind = row.scope_kind === "task" || row.scope_kind === "workspace" ? row.scope_kind : null;
  const scopeId = stringValue(row.scope_id);
  if (!scopeKind || !scopeId) return null;
  if (scopeKind === "task") {
    const task = tasks.get(scopeId);
    if (task) return task.workspacePath;
    addConflict(conflicts, conflict(meta.sourceId, "dangling_reference",
      `Ask ${String(row.id)} references missing task ${scopeId}`, { id: String(row.id), table: "asks" }));
    return null;
  }
  const workspace = workspaces.workspaceById.get(scopeId);
  if (workspace) return workspace.canonicalPath;
  addConflict(conflicts, conflict(meta.sourceId, "dangling_reference",
    `Ask ${String(row.id)} references missing workspace ${scopeId}`, { id: String(row.id), table: "asks" }));
  return null;
}

function readAsks(
  db: DatabaseSync, meta: DatasetMeta, tasks: Map<string, TaskRowSource>, workspaces: ReturnType<typeof readWorkspaces>,
  conflicts: BoardImportConflict[],
) {
  const asks = new Map<string, AskRowSource>();
  for (const row of rawRows(db, "asks")) {
    const id = stringValue(row.id);
    const scopeKind = row.scope_kind === "task" || row.scope_kind === "workspace" ? row.scope_kind : null;
    const scopeId = stringValue(row.scope_id);
    const status = row.status === "open" || row.status === "answered" ? row.status : null;
    const createdAt = stringValue(row.created_at);
    const fields = stringValue(row.fields);
    const delivery = stringValue(row.delivery);
    const data = stringValue(row.data);
    const askerRoleId = nullableString(row.asker_role_id);
    const askedEpoch = row.asked_epoch === null || row.asked_epoch === undefined ? null
      : typeof row.asked_epoch === "number" ? row.asked_epoch : undefined;
    if (!id || !scopeKind || !scopeId || !status || !createdAt || !fields || !delivery || !data
      || askerRoleId === undefined || askedEpoch === undefined || (row.answers !== null && row.answers !== undefined && typeof row.answers !== "string")) {
      addConflict(conflicts, conflict(meta.sourceId, "invalid_record", `Invalid ask row ${String(row.id)}`, { table: "asks" }));
      continue;
    }
    const home = askResolvedHome(row, tasks, workspaces, meta, conflicts);
    if (!home) continue;
    let itemValid = false;
    try {
      const item = askRowToItem(row, home);
      itemValid = item !== null && item.id === id;
    } catch { itemValid = false; }
    if (!itemValid) {
      addConflict(conflicts, conflict(meta.sourceId, "invalid_record", `Invalid ask content ${id}`, { id, table: "asks" }));
      continue;
    }
    asks.set(id, {
      id, scopeKind, scopeId, status, askerRoleId: askerRoleId ?? null, askedEpoch, replyTo: nullableString(row.reply_to) ?? null,
      createdAt, answeredAt: nullableString(row.answered_at) ?? null, updatedAt: nullableString(row.updated_at) ?? null,
      fields, answers: row.answers === null || row.answers === undefined ? null : String(row.answers), delivery, data, hash: askHash(row),
    });
  }
  return asks;
}

function readAskArtifacts(db: DatabaseSync, meta: DatasetMeta, conflicts: BoardImportConflict[]) {
  const map = new Map<string, AskArtifactSource>();
  for (const row of rawRows(db, "ask_artifacts")) {
    const askId = stringValue(row.ask_id);
    const artifactId = stringValue(row.artifact_id);
    if (!askId || !artifactId) {
      addConflict(conflicts, conflict(meta.sourceId, "invalid_record", "Invalid ask_artifacts row", { table: "ask_artifacts" }));
      continue;
    }
    const key = `${askId}\u0000${artifactId}`;
    map.set(key, { askId, artifactId, hash: fingerprint(`${askId}\u0000${artifactId}`) });
  }
  return map;
}

function artifactHome(
  row: Record<string, unknown>, tasks: Map<string, TaskRowSource>, workspaces: ReturnType<typeof readWorkspaces>,
  meta: DatasetMeta, conflicts: BoardImportConflict[],
): { scopeKind: "workspace" | "task"; scopeId: string; home: string } | null {
  const scopeKind = row.scope_kind === "task" || row.scope_kind === "workspace" ? row.scope_kind : null;
  const scopeId = stringValue(row.scope_id);
  if (!scopeKind || !scopeId) return null;
  if (scopeKind === "task") {
    const task = tasks.get(scopeId);
    if (task) return { scopeKind, scopeId, home: task.workspacePath };
    addConflict(conflicts, conflict(meta.sourceId, "dangling_reference",
      `Artifact ${String(row.id)} references missing task ${scopeId}`, { id: String(row.id), table: "artifacts" }));
    return null;
  }
  const workspace = workspaces.workspaceById.get(scopeId);
  if (workspace) return { scopeKind, scopeId, home: workspace.canonicalPath };
  addConflict(conflicts, conflict(meta.sourceId, "dangling_reference",
    `Artifact ${String(row.id)} references missing workspace ${scopeId}`, { id: String(row.id), table: "artifacts" }));
  return null;
}

function readArtifacts(
  db: DatabaseSync, meta: DatasetMeta, tasks: Map<string, TaskRowSource>, workspaces: ReturnType<typeof readWorkspaces>,
  conflicts: BoardImportConflict[],
) {
  const artifacts = new Map<string, ArtifactRowSource>();
  for (const row of rawRows(db, "artifacts")) {
    const id = stringValue(row.id);
    if (!id) {
      addConflict(conflicts, conflict(meta.sourceId, "invalid_record", "Invalid artifact row", { table: "artifacts" }));
      continue;
    }
    const resolved = artifactHome(row, tasks, workspaces, meta, conflicts);
    if (!resolved) continue;
    const artifact = artifactRowToArtifact(row, resolved.home);
    const parsed = artifact ? parseArtifact(resolved.home, artifact) : null;
    if (!artifact || !parsed || (artifact.name !== null && !ARTIFACT_NAME_PATTERN.test(artifact.name))) {
      addConflict(conflicts, conflict(meta.sourceId, "invalid_record", `Invalid artifact content ${id}`, { id, table: "artifacts" }));
      continue;
    }
    const normalized = { ...parsed, home: resolved.home };
    artifacts.set(id, {
      artifact: normalized, scopeKind: resolved.scopeKind, scopeId: resolved.scopeId, home: resolved.home,
      hash: artifactHash(normalized, resolved.scopeKind, resolved.scopeId, resolved.home),
    });
  }
  return artifacts;
}

function readActiveContexts(db: DatabaseSync, meta: DatasetMeta, conflicts: BoardImportConflict[]) {
  const contexts = new Map<string, ActiveContextSource>();
  for (const row of rawRows(db, "active_task_contexts")) {
    const id = stringValue(row.id);
    const data = stringValue(row.data);
    if (!id || !data) {
      addConflict(conflicts, conflict(meta.sourceId, "invalid_record", "Invalid active_task_contexts row", { table: "active_task_contexts" }));
      continue;
    }
    try {
      if (!validState(JSON.parse(data))) throw new Error("Invalid context state");
    } catch {
      addConflict(conflicts, conflict(meta.sourceId, "invalid_record", `Invalid active task context ${id}`, { id, table: "active_task_contexts" }));
      continue;
    }
    contexts.set(id, { id, data, hash: jsonTextHash(data) });
  }
  return contexts;
}

function readQueue(db: DatabaseSync, meta: DatasetMeta, conflicts: BoardImportConflict[]) {
  const queue = new Map<string, QueueRowSource>();
  for (const row of rawRows(db, "delivery_queue")) {
    const id = stringValue(row.id);
    const data = stringValue(row.data);
    const target = stringValue(row.target);
    const status = stringValue(row.status);
    if (!id || !data || !target || !status || typeof row.seq !== "number") {
      addConflict(conflicts, conflict(meta.sourceId, "invalid_record", `Invalid delivery_queue row ${String(row.id)}`, { table: "delivery_queue" }));
      continue;
    }
    try { if (!isRecord(JSON.parse(data))) throw new Error("Invalid queue data"); }
    catch {
      addConflict(conflicts, conflict(meta.sourceId, "invalid_record", `Invalid delivery_queue data ${id}`, { id, table: "delivery_queue" }));
      continue;
    }
    queue.set(id, { seq: row.seq, id, data, target, status, hash: queueHash(row) });
  }
  return queue;
}

function readBatches(db: DatabaseSync, meta: DatasetMeta, conflicts: BoardImportConflict[]) {
  const batches = new Map<string, BatchRowSource>();
  for (const row of rawRows(db, "delivery_batches")) {
    const headId = stringValue(row.head_id);
    const digest = stringValue(row.digest);
    const taskId = stringValue(row.task_id);
    const target = stringValue(row.target);
    const members = stringValue(row.members);
    if (!headId || !digest || !taskId || !target || !members || typeof row.owner_epoch !== "number") {
      addConflict(conflicts, conflict(meta.sourceId, "invalid_record", `Invalid delivery_batches row ${String(row.head_id)}`, { table: "delivery_batches" }));
      continue;
    }
    batches.set(headId, {
      headId, digest, taskId, ownerEpoch: row.owner_epoch, target, members, hash: batchHash(row),
    });
  }
  return batches;
}

function scopeCounts(asks: Map<string, AskRowSource>, artifacts: Map<string, ArtifactRowSource>, files: Map<string, TaskFileSource>): BoardImportScopeCounts {
  let workspaceAsks = 0, workspaceArtifacts = 0, taskAsks = 0, taskArtifacts = 0;
  for (const ask of asks.values()) {
    if (ask.scopeKind === "workspace") workspaceAsks += 1; else taskAsks += 1;
  }
  for (const artifact of artifacts.values()) {
    if (artifact.scopeKind === "workspace") workspaceArtifacts += 1; else taskArtifacts += 1;
  }
  return {
    workspace: { asks: workspaceAsks, artifacts: workspaceArtifacts },
    task: { asks: taskAsks, artifacts: taskArtifacts, files: files.size },
  };
}

export function readDatasetFromDb(db: DatabaseSync, meta: DatasetMeta): SourceDataset {
  const conflicts: BoardImportConflict[] = [];
  const counts = tableCounts(db);
  const workspaceRows = readWorkspaces(db, meta, conflicts);
  const taskFiles = readTaskFiles(db, meta, conflicts);
  const taskArtifacts = readTaskArtifacts(db, meta, conflicts);
  const tasks = readTasks(db, meta, workspaceRows, taskFiles, conflicts);
  const asks = readAsks(db, meta, tasks, workspaceRows, conflicts);
  const askArtifacts = readAskArtifacts(db, meta, conflicts);
  const artifacts = readArtifacts(db, meta, tasks, workspaceRows, conflicts);
  const activeContexts = readActiveContexts(db, meta, conflicts);
  const queue = readQueue(db, meta, conflicts);
  const batches = readBatches(db, meta, conflicts);
  return {
    sourceId: meta.sourceId, home: meta.home, database: meta.database, fingerprint: meta.fingerprint, version: meta.version,
    workspaces: workspaceRows.workspaces, workspaceById: workspaceRows.workspaceById,
    tasks, taskFiles, taskArtifacts, asks, askArtifacts, artifacts, activeContexts, queue, batches,
    counts, scopeCounts: scopeCounts(asks, artifacts, taskFiles), conflicts,
  };
}
