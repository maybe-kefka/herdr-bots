import type { DatabaseSync } from "node:sqlite";
import { validateTaskRecord } from "@herdr-bots/protocol/task-validation";
import type { TaskRecord } from "@herdr-bots/protocol/tasks";
import type { BoardItem } from "@herdr-bots/protocol/types";
import { isRecord } from "@herdr-bots/protocol/types";
import { isDirectory } from "../paths.js";
import { canonicalWorkspacePath, workspaceIdFor } from "../workspace-identity.js";
import { normalizeBoardItem, parseArtifact } from "../codecs.js";
import type { BoardArtifact } from "../../model/records.js";
import { ARTIFACT_NAME_PATTERN } from "../../model/artifacts.js";
import { askRowToItem, artifactRowToArtifact, itemToAskRow, type AskMeta } from "../sqlite/asset-rows.js";
import { selectTaskRaw, taskArtifactsFor, taskDataForStorage, taskFilesFor } from "../sqlite/task-rows.js";
import { V3_CORE_SCHEMA } from "../sqlite/schema.js";
import { MigrationShapeError, type MigrationConflict } from "./errors.js";

interface WorkspacePlan {
  id: string;
  path: string;
  registered: boolean;
  createdAt: string;
  updatedAt: string;
}

interface V2Source {
  tasks: TaskRecord[];
  items: BoardItem[];
  artifacts: BoardArtifact[];
  registry: { workspaces: string[]; defaultWorkspace: string | null; configDefaultWorkspace: string | null } | null;
  queue: string;
  contexts: string;
  batches: string;
}

function parseJson(value: unknown, label: string): unknown {
  if (typeof value !== "string") throw new MigrationShapeError(`Invalid ${label} row in Board database`);
  try { return JSON.parse(value); }
  catch { throw new MigrationShapeError(`Invalid JSON in ${label} row of Board database`); }
}

export function inspectV2Shape(db: DatabaseSync, version: 1 | 2): void {
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all()
    .map(row => String((row as Record<string, unknown>).name));
  const expected = ["tasks", "items", "artifacts", "active_task_contexts", "workspaces", "delivery_queue",
    "legacy_imports", "legacy_archive", ...(version === 2 ? ["delivery_batches"] : [])];
  for (const table of tables) {
    if (!expected.includes(table)) throw new MigrationShapeError(`Unrecognized table "${table}" in v${version} Board database`);
  }
  for (const table of expected) {
    if (!tables.includes(table)) throw new MigrationShapeError(`Missing table "${table}" in v${version} Board database`);
  }
  const columns = new Map<string, string[]>([
    ["tasks", ["id", "data", "status", "owner_epoch", "updated_at"]],
    ["items", ["id", "data"]], ["artifacts", ["id", "data"]], ["active_task_contexts", ["id", "data"]],
    ["workspaces", ["id", "data"]], ["delivery_queue", ["seq", "id", "data", "target", "status"]],
    ["legacy_imports", ["table_name", "id", "hash"]], ["legacy_archive", ["source", "hash", "backup"]],
  ]);
  if (version === 2) columns.set("delivery_batches", ["head_id", "digest", "task_id", "owner_epoch", "target", "members"]);
  for (const [table, expectedColumns] of columns) {
    const actual = db.prepare(`PRAGMA table_xinfo(${table})`).all().map(row => String((row as Record<string, unknown>).name));
    if (actual.length !== expectedColumns.length || expectedColumns.some(column => !actual.includes(column))) {
      throw new MigrationShapeError(`Unrecognized shape for table "${table}" in v${version} Board database`);
    }
  }
}

function readTableRows(db: DatabaseSync, table: string): Record<string, unknown>[] {
  return db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all() as Record<string, unknown>[];
}

export function readV2Source(db: DatabaseSync, home: string): V2Source {
  const tasks = readTableRows(db, "tasks").map(row => {
    try { return validateTaskRecord(parseJson(row.data, "tasks")); }
    catch (error) {
      if (error instanceof MigrationShapeError) throw error;
      throw new MigrationShapeError(`Invalid task ${String(row.id)}: ${error instanceof Error ? error.message : String(error)}`);
    }
  });
  const items: BoardItem[] = [];
  for (const row of readTableRows(db, "items")) {
    const item = normalizeBoardItem(parseJson(row.data, "items"));
    if (!item || item.id !== String(row.id)) throw new MigrationShapeError(`Invalid ask record ${String(row.id)}`);
    items.push(item);
  }
  const artifacts: BoardArtifact[] = [];
  for (const row of readTableRows(db, "artifacts")) {
    const artifact = parseArtifact(home, parseJson(row.data, "artifacts"));
    if (!artifact || artifact.id !== String(row.id)) throw new MigrationShapeError(`Invalid artifact record ${String(row.id)}`);
    artifacts.push(artifact);
  }
  let registry: V2Source["registry"] = null;
  const registryRow = db.prepare("SELECT data FROM workspaces WHERE id='registry'").get() as { data?: unknown } | undefined;
  if (registryRow) {
    const parsed = parseJson(registryRow.data, "workspaces");
    if (!isRecord(parsed)) throw new MigrationShapeError("Invalid workspaces registry record");
    const list = Array.isArray(parsed.workspaces) ? parsed.workspaces.filter((p): p is string => typeof p === "string") : [];
    registry = {
      workspaces: [...new Set(list.map(path => canonicalWorkspacePath(path)))],
      defaultWorkspace: typeof parsed.defaultWorkspace === "string" ? canonicalWorkspacePath(parsed.defaultWorkspace) : null,
      configDefaultWorkspace: typeof parsed.configDefaultWorkspace === "string" ? parsed.configDefaultWorkspace : null,
    };
  }
  return {
    tasks, items, artifacts, registry,
    queue: JSON.stringify(db.prepare("SELECT seq,id,status,data FROM delivery_queue ORDER BY seq").all()),
    contexts: JSON.stringify(db.prepare("SELECT rowid,id,data FROM active_task_contexts ORDER BY rowid").all()),
    batches: JSON.stringify(db.prepare("SELECT * FROM delivery_batches ORDER BY rowid").all()),
  };
}

function addWorkspace(plan: Map<string, WorkspacePlan>, path: string, registered: boolean, now: string): WorkspacePlan {
  const canonical = canonicalWorkspacePath(path);
  const existing = plan.get(canonical);
  if (existing) {
    if (registered && !existing.registered) existing.registered = true;
    return existing;
  }
  const row = { id: workspaceIdFor(canonical), path: canonical, registered, createdAt: now, updatedAt: now };
  plan.set(canonical, row);
  return row;
}

function homePath(home: string, hostPath: string): string {
  return typeof home === "string" && home.trim() && !home.includes("\0") ? canonicalWorkspacePath(home) : hostPath;
}

interface V2TransformResult {
  workspaceRows: WorkspacePlan[];
  conflicts: MigrationConflict[];
  inserted: Record<string, number>;
}

export function transformV2ToV3(
  db: DatabaseSync, home: string, source: V2Source, now = new Date().toISOString(),
): V2TransformResult {
  const hostPath = canonicalWorkspacePath(home);
  const plan = new Map<string, WorkspacePlan>();
  addWorkspace(plan, hostPath, true, now);
  const conflicts: MigrationConflict[] = [];
  const taskById = new Map(source.tasks.map(task => [task.id, task]));
  const validArtifacts = source.artifacts.filter(artifact => {
    if (artifact.name !== null && !ARTIFACT_NAME_PATTERN.test(artifact.name)) {
      conflicts.push({ kind: "invalid_artifact_name", source: "board.db", id: artifact.id,
        detail: `Artifact name is not a valid slug: ${artifact.name}` });
      return false;
    }
    if (artifact.assetScope.kind === "task" && !taskById.has(artifact.assetScope.taskId)) {
      conflicts.push({ kind: "missing_task", source: "board.db", id: artifact.id,
        detail: `Artifact references missing task ${artifact.assetScope.taskId}` });
      return false;
    }
    return true;
  });
  const artifactIds = new Set(validArtifacts.map(artifact => artifact.id));

  for (const path of source.registry?.workspaces ?? []) addWorkspace(plan, path, isDirectory(path), now);
  if (source.registry?.defaultWorkspace) addWorkspace(plan, source.registry.defaultWorkspace, isDirectory(source.registry.defaultWorkspace), now);
  for (const task of source.tasks) addWorkspace(plan, task.workspace, false, now);
  for (const artifact of validArtifacts) {
    if (artifact.assetScope.kind === "workspace") addWorkspace(plan, homePath(artifact.home, hostPath), false, now);
  }
  for (const item of source.items) {
    if (item.assetScope.kind === "task" || item.taskId !== undefined) continue;
    addWorkspace(plan, homePath(item.home, hostPath), false, now);
  }

  db.exec("DROP INDEX IF EXISTS tasks_status; DROP INDEX IF EXISTS tasks_epoch; DROP INDEX IF EXISTS tasks_updated;");
  db.exec(`ALTER TABLE tasks RENAME TO legacy_v2_tasks;
    ALTER TABLE items RENAME TO legacy_v2_items;
    ALTER TABLE artifacts RENAME TO legacy_v2_artifacts;
    ALTER TABLE workspaces RENAME TO legacy_v2_workspaces;`);
  db.exec(V3_CORE_SCHEMA);

  const insertWorkspace = db.prepare(`INSERT INTO workspaces(id,canonical_path,registered,created_at,updated_at)
    VALUES (?,?,?,?,?)`);
  for (const row of plan.values()) {
    insertWorkspace.run(row.id, row.path, row.registered ? 1 : 0, row.createdAt, row.updatedAt);
  }
  const inserted: Record<string, number> = {
    workspaces: plan.size, registry: 0, tasks: 0, asks: 0, artifacts: 0, task_artifacts: 0, ask_artifacts: 0, task_files: 0,
  };
  const hostRow = plan.get(hostPath)!;
  const defaultPath = source.registry?.defaultWorkspace ?? null;
  const defaultRow = defaultPath ? plan.get(defaultPath) : undefined;
  const defaultId = defaultRow?.registered ? defaultRow.id : null;
  const defaultMissing = defaultPath && !defaultId ? defaultPath : null;
  db.prepare(`INSERT INTO registry(host_id,default_id,configured_default,default_missing_path,updated_at)
    VALUES (?,?,?,?,?)`).run(hostRow.id, defaultId, source.registry?.configDefaultWorkspace ?? null, defaultMissing, now);
  inserted.registry = 1;

  const insertTask = db.prepare("INSERT INTO tasks(id,workspace_id,data,revision) VALUES (?,?,?,?)");
  const insertFile = db.prepare(`INSERT INTO task_files(task_id,storage_name,kind,event_id,display_name,mime,position)
    VALUES (?,?,?,?,?,?,?)`);
  for (const task of source.tasks) {
    const workspace = plan.get(canonicalWorkspacePath(task.workspace))!;
    insertTask.run(task.id, workspace.id, taskDataForStorage(task), task.revision);
    inserted.tasks += 1;
    for (const file of taskFilesFor(task)) {
      insertFile.run(task.id, file.storageName, file.kind, file.eventId, file.displayName, file.mime, file.position);
      inserted.task_files += 1;
    }
  }

  const insertArtifact = db.prepare(`INSERT INTO artifacts(id,scope_kind,scope_id,name,title,scope,kind,source_type,
      source,entry,read_token,home,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  for (const artifact of validArtifacts) {
    const scopeKind = artifact.assetScope.kind;
    const scopeId = scopeKind === "task"
      ? artifact.assetScope.taskId
      : plan.get(homePath(artifact.home, hostPath))!.id;
    insertArtifact.run(artifact.id, scopeKind, scopeId, artifact.name, artifact.title, artifact.scope, artifact.kind,
      artifact.sourceType, artifact.source, artifact.entry, artifact.readToken, artifact.home, artifact.createdAt, artifact.updatedAt);
    inserted.artifacts += 1;
  }

  const insertAsk = db.prepare(`INSERT INTO asks(id,scope_kind,scope_id,status,asker_role_id,asked_epoch,reply_to,
      created_at,answered_at,updated_at,fields,answers,delivery,data) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  const insertAskRef = db.prepare("INSERT OR IGNORE INTO ask_artifacts(ask_id,artifact_id) VALUES (?,?)");
  for (const item of source.items) {
    let scopeKind: "workspace" | "task";
    let scopeId: string;
    let meta: AskMeta = {};
    if (item.assetScope.kind === "task" || item.taskId !== undefined) {
      const taskId = item.assetScope.kind === "task" ? item.assetScope.taskId : item.taskId!;
      const task = taskById.get(taskId);
      if (!task) {
        conflicts.push({ kind: "missing_task", source: "board.db", id: item.id, detail: `Ask declares missing task ${taskId}` });
        continue;
      }
      scopeKind = "task";
      scopeId = taskId;
      const askEvent = task.timeline.find(event => event.kind === "ask" && event.itemId === item.id);
      const asker = askEvent?.kind === "ask" && askEvent.askerId
        ? askEvent.askerId
        : task.roles.find(role => role.role === "owner" && role.active)?.id ?? "owner";
      meta = { askerRoleId: asker, askedEpoch: task.ownerEpoch };
    } else {
      scopeKind = "workspace";
      scopeId = plan.get(homePath(item.home, hostPath))!.id;
    }
    const row = itemToAskRow({ ...item, assetScope: scopeKind === "task"
      ? { kind: "task", taskId: scopeId } : { kind: "workspace", workspaceId: scopeId } }, meta);
    insertAsk.run(row.id, row.scope_kind, row.scope_id, row.status, row.asker_role_id, row.asked_epoch, row.reply_to,
      row.created_at, row.answered_at, row.updated_at, row.fields, row.answers, row.delivery, row.data);
    inserted.asks += 1;
    for (const artifactId of item.artifacts ?? []) {
      if (!artifactIds.has(artifactId)) {
        conflicts.push({ kind: "missing_artifact", source: "board.db", id: item.id, detail: `Ask references missing artifact ${artifactId}` });
        continue;
      }
      insertAskRef.run(item.id, artifactId);
      inserted.ask_artifacts += 1;
    }
  }

  const insertTaskRef = db.prepare("INSERT OR IGNORE INTO task_artifacts(task_id,artifact_id) VALUES (?,?)");
  for (const task of source.tasks) {
    for (const artifactId of taskArtifactsFor(task)) {
      if (!artifactIds.has(artifactId)) {
        conflicts.push({ kind: "missing_artifact", source: "board.db", id: task.id, detail: `Task references missing artifact ${artifactId}` });
        continue;
      }
      insertTaskRef.run(task.id, artifactId);
      inserted.task_artifacts += 1;
    }
  }

  verifyTransformed(db, source, plan, hostPath, artifactIds);
  db.exec("DROP TABLE legacy_v2_tasks; DROP TABLE legacy_v2_items; DROP TABLE legacy_v2_artifacts; DROP TABLE legacy_v2_workspaces;");
  return { workspaceRows: [...plan.values()], conflicts, inserted };
}

function verifyTransformed(
  db: DatabaseSync, source: V2Source, plan: Map<string, WorkspacePlan>, hostPath: string, artifactIds: Set<string>,
): void {
  if (db.prepare("PRAGMA foreign_key_check").all().length > 0) throw new Error("Failed migration verification: foreign_key_check");
  const integrity = db.prepare("PRAGMA integrity_check").get() as { integrity_check?: string } | undefined;
  if (integrity?.integrity_check !== "ok") throw new Error("Failed migration verification: integrity_check");
  const taskIds = db.prepare("SELECT id FROM tasks ORDER BY id").all().map(row => String((row as Record<string, unknown>).id));
  if (JSON.stringify(taskIds) !== JSON.stringify(source.tasks.map(task => task.id).sort())) {
    throw new Error("Failed migration verification: task ids");
  }
  for (const expected of source.tasks) {
    const raw = selectTaskRaw(db, expected.id);
    if (!raw) throw new Error(`Failed migration verification: task ${expected.id}`);
    const actual = validateTaskRecord(raw);
    if (canonicalTask(actual) !== canonicalTask(expected)) {
      throw new Error(`Failed migration verification: task ${expected.id} semantics`);
    }
    const rows = db.prepare("SELECT storage_name,kind,event_id,display_name,mime,position FROM task_files WHERE task_id=? ORDER BY position")
      .all(expected.id).map(row => ({ ...(row as Record<string, unknown>) }));
    const derived = taskFilesFor(expected).map(file => ({
      storage_name: file.storageName, kind: file.kind, event_id: file.eventId,
      display_name: file.displayName, mime: file.mime, position: file.position,
    }));
    if (JSON.stringify(rows) !== JSON.stringify(derived)) throw new Error(`Failed migration verification: task ${expected.id} files`);
  }
  const askIds = db.prepare("SELECT id FROM asks ORDER BY id").all().map(row => String((row as Record<string, unknown>).id));
  const expectedAskIds = source.items.filter(item => item.assetScope.kind !== "task"
    || source.tasks.some(task => task.id === item.taskId)).map(item => item.id).sort();
  if (JSON.stringify(askIds) !== JSON.stringify(expectedAskIds)) throw new Error("Failed migration verification: ask ids");
  for (const item of source.items) {
    const row = db.prepare("SELECT * FROM asks WHERE id=?").get(item.id) as Record<string, unknown> | undefined;
    if (!row) continue;
    const actual = askRowToItem(row);
    if (!actual || actual.status !== item.status || actual.title !== item.title
      || JSON.stringify(actual.answers ?? null) !== JSON.stringify(item.answers ?? null)
      || JSON.stringify(actual.delivery) !== JSON.stringify(item.delivery)) {
      throw new Error(`Failed migration verification: ask ${item.id}`);
    }
  }
  const artifactRows = db.prepare("SELECT * FROM artifacts ORDER BY rowid").all();
  const actualArtifactIds = artifactRows.map(row => String((row as Record<string, unknown>).id)).sort();
  if (JSON.stringify(actualArtifactIds) !== JSON.stringify([...artifactIds].sort())) {
    throw new Error("Failed migration verification: artifacts");
  }
  for (const row of artifactRows) {
    const actual = artifactRowToArtifact(row as Record<string, unknown>);
    const expected = source.artifacts.find(item => item.id === actual?.id);
    if (!actual || !expected || actual.title !== expected.title || actual.name !== expected.name
      || actual.readToken !== expected.readToken || actual.updatedAt !== expected.updatedAt) {
      throw new Error(`Failed migration verification: artifact ${String((row as Record<string, unknown>).id)}`);
    }
  }
  if (JSON.stringify(db.prepare("SELECT seq,id,status,data FROM delivery_queue ORDER BY seq").all()) !== source.queue) {
    throw new Error("Failed migration verification: delivery queue");
  }
  if (JSON.stringify(db.prepare("SELECT rowid,id,data FROM active_task_contexts ORDER BY rowid").all()) !== source.contexts) {
    throw new Error("Failed migration verification: task contexts");
  }
  if (JSON.stringify(db.prepare("SELECT * FROM delivery_batches ORDER BY rowid").all()) !== source.batches) {
    throw new Error("Failed migration verification: delivery batches");
  }
  const registry = db.prepare("SELECT host_id,default_id FROM registry").get() as Record<string, unknown> | undefined;
  if (!registry || registry.host_id !== plan.get(hostPath)?.id) throw new Error("Failed migration verification: registry");
  if (registry.default_id !== null) {
    const target = db.prepare("SELECT registered FROM workspaces WHERE id=?").get(String(registry.default_id));
    if (target?.registered !== 1) throw new Error("Failed migration verification: registry default");
  }
}

export function canonicalTask(task: TaskRecord): string {
  return JSON.stringify({
    id: task.id, title: task.title, prompt: task.prompt, summary: task.summary, scope: task.scope,
    workspace: task.workspace, cwd: task.cwd, status: task.status, ownerEpoch: task.ownerEpoch,
    roles: task.roles, timeline: task.timeline, files: task.files, artifacts: task.artifacts,
    subtasks: task.subtasks, parentTaskId: task.parentTaskId, source: task.source,
    createdAt: task.createdAt, updatedAt: task.updatedAt, doneAt: task.doneAt,
  });
}
