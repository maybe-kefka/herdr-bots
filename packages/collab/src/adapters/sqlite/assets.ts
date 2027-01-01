import { existsSync } from "node:fs";
import type { DatabaseSync } from "node:sqlite";
import type { AssetScope } from "@herdr-bots/protocol/asset-scope";
import { isRecord, type BoardItem } from "@herdr-bots/protocol/types";
import type { BoardArtifact } from "../../model/records.js";
import { ArtifactError, TaskStoreError, type ArtifactReferences } from "../../model/errors.js";
import { parseArtifact, validItem } from "../codecs.js";
import { boardItemFile, boardPaths } from "../paths.js";
import { workspaceIdFor } from "../workspace-identity.js";
import { boardTransaction, withDatabase, withReadableDatabase } from "./connection.js";
import { askRowToItem, artifactRowToArtifact, artifactToRow, itemToAskRow, type AskMeta } from "./asset-rows.js";
import { queryArtifacts, queryBoardItems } from "./queries.js";

export { isCommandItem } from "../codecs.js";

const ASK_JOIN = `FROM asks a
  LEFT JOIN tasks t ON a.scope_kind='task' AND t.id=a.scope_id
  LEFT JOIN workspaces w ON w.id = CASE WHEN a.scope_kind='workspace' THEN a.scope_id ELSE t.workspace_id END`;

const ARTIFACT_JOIN = `FROM artifacts a
  LEFT JOIN tasks t ON a.scope_kind='task' AND t.id=a.scope_id
  LEFT JOIN workspaces w ON w.id = CASE WHEN a.scope_kind='workspace' THEN a.scope_id ELSE t.workspace_id END`;

function readRow(db: DatabaseSync, table: string, id: string): Record<string, unknown> | undefined {
  return db.prepare(`SELECT * FROM ${table} WHERE id=?`).get(id) as Record<string, unknown> | undefined;
}

function scopeKey(scope: AssetScope): { kind: AssetScope["kind"]; id: string } {
  return { kind: scope.kind, id: scope.kind === "task" ? scope.taskId : scope.workspaceId };
}

interface WorkspaceLocation {
  readonly id: string;
  readonly canonicalPath: string;
  readonly registered: boolean;
}

function rowHome(row: Record<string, unknown>): string | null {
  return typeof row.resolved_home === "string" ? row.resolved_home : null;
}

function readScopeLocation(db: DatabaseSync, scope: AssetScope): WorkspaceLocation | null {
  const row = scope.kind === "workspace"
    ? db.prepare("SELECT id,canonical_path,registered FROM workspaces WHERE id=?").get(scope.workspaceId)
    : db.prepare(`SELECT w.id AS id,w.canonical_path AS canonical_path,w.registered AS registered
        FROM tasks t JOIN workspaces w ON w.id=t.workspace_id WHERE t.id=?`).get(scope.taskId);
  if (!isRecord(row)) return null;
  return { id: String(row.id), canonicalPath: String(row.canonical_path), registered: Number(row.registered) === 1 };
}

function assertAskScope(db: DatabaseSync, home: string, scope: AssetScope): WorkspaceLocation {
  const location = readScopeLocation(db, scope);
  if (!location) {
    const id = scope.kind === "task" ? scope.taskId : scope.workspaceId;
    throw new TaskStoreError(`${scope.kind === "task" ? "Task" : "Workspace"} scope not found: ${id}`, 404, "scope_not_found");
  }
  if (scope.kind === "workspace" && !location.registered && location.id !== workspaceIdFor(home)) {
    throw new TaskStoreError(`Workspace is not registered: ${location.id}`, 403, "workspace_not_registered");
  }
  return location;
}

export function readWorkspaceLocation(home: string, workspaceId: string): WorkspaceLocation | null {
  return withReadableDatabase<WorkspaceLocation | null>(home, () => null, db =>
    readScopeLocation(db, { kind: "workspace", workspaceId }));
}

export function readTaskWorkspaceLocation(home: string, taskId: string): WorkspaceLocation | null {
  return withReadableDatabase<WorkspaceLocation | null>(home, () => null, db =>
    readScopeLocation(db, { kind: "task", taskId }));
}

export function readTaskWorkspaceId(home: string, taskId: string): string | null {
  const location = readTaskWorkspaceLocation(home, taskId);
  return location?.id ?? null;
}

export function listStoredItems(home: string): BoardItem[] {
  return queryBoardItems(home, { status: "all" }).items;
}

export function listStoredItemsForScope(home: string, scope: AssetScope): BoardItem[] {
  const { kind, id } = scopeKey(scope);
  const sql = `SELECT a.*, w.canonical_path AS resolved_home ${ASK_JOIN}
    WHERE a.scope_kind=? AND a.scope_id=? ORDER BY a.created_at DESC, a.id ASC`;
  return withReadableDatabase<BoardItem[]>(home, () => [], db => db.prepare(sql).all(kind, id)
    .map(raw => {
      const row = raw as Record<string, unknown>;
      return askRowToItem(row, rowHome(row));
    })
    .filter((item): item is BoardItem => item !== null && validItem(item)));
}

export function readStoredItem(home: string, id: string): BoardItem | null {
  const sql = `SELECT a.*, w.canonical_path AS resolved_home ${ASK_JOIN} WHERE a.id=?`;
  const item = withReadableDatabase<BoardItem | null>(home, () => null, db => {
    const row = db.prepare(sql).get(id) as Record<string, unknown> | undefined;
    return row ? askRowToItem(row, rowHome(row)) : null;
  });
  return item && validItem(item) && item.id === id ? item : null;
}

export function readAskMeta(home: string, id: string): AskMeta | null {
  const row = withReadableDatabase<Record<string, unknown> | undefined>(home, () => undefined, db =>
    db.prepare("SELECT asker_role_id,asked_epoch FROM asks WHERE id=?").get(id) as Record<string, unknown> | undefined);
  if (!row) return null;
  return {
    askerRoleId: typeof row.asker_role_id === "string" ? row.asker_role_id : null,
    askedEpoch: typeof row.asked_epoch === "number" ? row.asked_epoch : null,
  };
}

function taskAskMeta(db: DatabaseSync, taskId: string): AskMeta {
  const task = db.prepare("SELECT data, owner_epoch FROM tasks WHERE id=?").get(taskId) as
    { data?: unknown; owner_epoch?: unknown } | undefined;
  if (!task || typeof task.data !== "string") return {};
  try {
    const parsed: unknown = JSON.parse(task.data);
    if (!isRecord(parsed) || !Array.isArray(parsed.roles)) return {};
    let askerRoleId: string | null = null;
    for (const role of parsed.roles) {
      if (isRecord(role) && role.role === "owner" && role.active === true && typeof role.id === "string") {
        askerRoleId = role.id;
        break;
      }
    }
    return { askerRoleId, askedEpoch: typeof task.owner_epoch === "number" ? task.owner_epoch : null };
  } catch {
    return {};
  }
}

function upsertAsk(db: DatabaseSync, home: string, item: BoardItem, meta?: AskMeta, requireOpen = false): number {
  boardItemFile(home, item.id);
  assertAskScope(db, home, item.assetScope);
  const existing = readRow(db, "asks", item.id);
  const scope = scopeKey(item.assetScope);
  if (existing && (existing.scope_kind !== scope.kind || existing.scope_id !== scope.id)) {
    throw new Error("Board item scope cannot change");
  }
  let effectiveMeta: AskMeta = meta ?? {};
  if (item.assetScope.kind === "task") {
    const fallback = taskAskMeta(db, item.assetScope.taskId);
    effectiveMeta = {
      askerRoleId: meta?.askerRoleId ?? (typeof existing?.asker_role_id === "string" ? existing.asker_role_id : fallback.askerRoleId),
      askedEpoch: meta?.askedEpoch ?? (typeof existing?.asked_epoch === "number" ? existing.asked_epoch : fallback.askedEpoch),
    };
  }
  const row = itemToAskRow(item, effectiveMeta);
  if (item.assetScope.kind === "task" && (row.asker_role_id === null || row.asked_epoch === null)) {
    throw new Error(`Task ask ${item.id} requires asker role and epoch`);
  }
  const result = db.prepare(`INSERT INTO asks(id,scope_kind,scope_id,status,asker_role_id,asked_epoch,reply_to,
      created_at,answered_at,updated_at,fields,answers,delivery,data)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET status=excluded.status, asker_role_id=excluded.asker_role_id,
      asked_epoch=excluded.asked_epoch, reply_to=excluded.reply_to, answered_at=excluded.answered_at,
      updated_at=excluded.updated_at, fields=excluded.fields, answers=excluded.answers, delivery=excluded.delivery,
      data=excluded.data${requireOpen ? " WHERE asks.status='open'" : ""}`)
    .run(row.id, row.scope_kind, row.scope_id, row.status, row.asker_role_id, row.asked_epoch, row.reply_to,
      row.created_at, row.answered_at, row.updated_at, row.fields, row.answers, row.delivery, row.data);
  const changes = Number(result.changes);
  if (changes === 0) return 0;
  db.prepare("DELETE FROM ask_artifacts WHERE ask_id=?").run(item.id);
  const insertRef = db.prepare("INSERT OR IGNORE INTO ask_artifacts(ask_id,artifact_id) VALUES (?,?)");
  for (const artifactId of item.artifacts ?? []) {
    if (db.prepare("SELECT 1 FROM artifacts WHERE id=?").get(artifactId)) insertRef.run(item.id, artifactId);
  }
  return changes;
}

function rejectMissingStoreScope(home: string, scope: AssetScope): void {
  if (existsSync(boardPaths(home).database)) return;
  if (scope.kind === "workspace" && scope.workspaceId === workspaceIdFor(home)) return;
  const id = scope.kind === "task" ? scope.taskId : scope.workspaceId;
  throw new TaskStoreError(`${scope.kind === "task" ? "Task" : "Workspace"} scope not found: ${id}`, 404, "scope_not_found");
}

export function storeItem(home: string, item: BoardItem, meta?: AskMeta): void {
  rejectMissingStoreScope(home, item.assetScope);
  boardTransaction(home, () => {
    withDatabase(home, db => { upsertAsk(db, home, item, meta); });
  });
}

export function storeOpenAnswer(home: string, item: BoardItem): void {
  boardTransaction(home, () => {
    withDatabase(home, db => {
      if (upsertAsk(db, home, item, undefined, true) === 0) {
        throw new TaskStoreError(`Board item ${item.id} is already answered`, 409, "already_answered");
      }
    });
  });
}

function readStoredArtifactRow(home: string, id: string): Record<string, unknown> | undefined {
  const sql = `SELECT a.*, w.canonical_path AS resolved_home ${ARTIFACT_JOIN} WHERE a.id=?`;
  return withReadableDatabase<Record<string, unknown> | undefined>(home, () => undefined, db =>
    db.prepare(sql).get(id) as Record<string, unknown> | undefined);
}

export function readStoredArtifact(home: string, id: string): BoardArtifact | null {
  return storedArtifactFromRow(readStoredArtifactRow(home, id));
}

function storedArtifactFromRow(row: Record<string, unknown> | undefined): BoardArtifact | null {
  const artifact = row ? artifactRowToArtifact(row, rowHome(row)) : null;
  return artifact && parseArtifact(artifact.home, artifact) ? artifact : null;
}

function readStoredArtifactByName(home: string, scope: AssetScope, name: string): BoardArtifact | null {
  const { kind, id } = scopeKey(scope);
  const sql = `SELECT a.*, w.canonical_path AS resolved_home ${ARTIFACT_JOIN}
    WHERE a.scope_kind=? AND a.scope_id=? AND a.name=?`;
  const row = withReadableDatabase<Record<string, unknown> | undefined>(home, () => undefined, db =>
    db.prepare(sql).get(kind, id, name) as Record<string, unknown> | undefined);
  return storedArtifactFromRow(row);
}

export function listStoredArtifacts(home: string): BoardArtifact[] {
  return queryArtifacts(home).artifacts;
}

export function listStoredArtifactsForScope(home: string, scope: AssetScope): BoardArtifact[] {
  const { kind, id } = scopeKey(scope);
  const sql = `SELECT a.*, w.canonical_path AS resolved_home ${ARTIFACT_JOIN}
    WHERE a.scope_kind=? AND a.scope_id=? ORDER BY a.updated_at DESC, a.id ASC`;
  return withReadableDatabase<BoardArtifact[]>(home, () => [], db => {
    const artifacts: BoardArtifact[] = [];
    for (const raw of db.prepare(sql).all(kind, id)) {
      const artifact = storedArtifactFromRow(raw as Record<string, unknown>);
      if (artifact) artifacts.push(artifact);
    }
    return artifacts;
  });
}

interface StoredArtifactReferenceCounts extends ArtifactReferences {
  readonly taskIds: readonly string[];
  readonly askIds: readonly string[];
}

export function artifactReferences(home: string, artifactId: string): StoredArtifactReferenceCounts {
  const empty: StoredArtifactReferenceCounts = { tasks: 0, asks: 0, total: 0, taskIds: [], askIds: [] };
  return withReadableDatabase<StoredArtifactReferenceCounts>(home, () => empty, db => {
    const taskIds = db.prepare("SELECT task_id FROM task_artifacts WHERE artifact_id=? ORDER BY task_id").all(artifactId)
      .map(row => String((row as Record<string, unknown>).task_id));
    const askIds = db.prepare("SELECT ask_id FROM ask_artifacts WHERE artifact_id=? ORDER BY ask_id").all(artifactId)
      .map(row => String((row as Record<string, unknown>).ask_id));
    return { tasks: taskIds.length, asks: askIds.length, total: taskIds.length + askIds.length, taskIds, askIds };
  });
}

function assertArtifactScope(db: DatabaseSync, home: string, scope: AssetScope): WorkspaceLocation {
  const location = readScopeLocation(db, scope);
  if (!location) {
    const id = scope.kind === "task" ? scope.taskId : scope.workspaceId;
    throw new ArtifactError(`${scope.kind === "task" ? "Task" : "Workspace"} scope not found: ${id}`, 404, "scope_not_found");
  }
  if (scope.kind === "workspace" && !location.registered && location.id !== workspaceIdFor(home)) {
    throw new ArtifactError(`Workspace is not registered: ${location.id}`, 403, "workspace_not_registered");
  }
  return location;
}

function upsertArtifact(db: DatabaseSync, artifact: BoardArtifact): void {
  const row = artifactToRow(artifact);
  const existing = readRow(db, "artifacts", row.id);
  if (existing && (existing.scope_kind !== row.scope_kind || existing.scope_id !== row.scope_id)) {
    throw new Error("Artifact scope cannot change");
  }
  db.prepare(`INSERT INTO artifacts(id,scope_kind,scope_id,name,title,scope,kind,source_type,source,entry,
      read_token,home,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET name=excluded.name, title=excluded.title, scope=excluded.scope,
      kind=excluded.kind, source_type=excluded.source_type, source=excluded.source,
      entry=excluded.entry, read_token=excluded.read_token, home=excluded.home,
      created_at=excluded.created_at, updated_at=excluded.updated_at`)
    .run(row.id, row.scope_kind, row.scope_id, row.name, row.title, row.scope, row.kind, row.source_type, row.source,
      row.entry, row.read_token, row.home, row.created_at, row.updated_at);
}

export function commitArtifact(
  home: string, scope: AssetScope, name: string | null, change: (existing: BoardArtifact | null) => BoardArtifact,
): { artifact: BoardArtifact; created: boolean; updated: boolean } {
  return boardTransaction(home, () => withDatabase(home, db => {
    const location = assertArtifactScope(db, home, scope);
    const existing = name ? readStoredArtifactByName(home, scope, name) : null;
    const artifact = change(existing);
    if (artifact.assetScope.kind !== scope.kind || scopeKey(artifact.assetScope).id !== scopeKey(scope).id) {
      throw new ArtifactError("Artifact scope cannot change", 409, "scope_mismatch");
    }
    const next = { ...artifact, home: location.canonicalPath };
    upsertArtifact(db, next);
    return { artifact: next, created: !existing, updated: Boolean(existing) };
  }));
}

export function deleteArtifact(home: string, resolveArtifact: () => BoardArtifact): BoardArtifact {
  return boardTransaction(home, () => withDatabase(home, db => {
    const artifact = resolveArtifact();
    assertArtifactScope(db, home, artifact.assetScope);
    const refs = artifactReferences(home, artifact.id);
    if (refs.total > 0) {
      const references = { tasks: refs.tasks, asks: refs.asks, total: refs.total };
      throw new ArtifactError(
        `Artifact ${artifact.id} is referenced by ${refs.tasks} task(s) and ${refs.asks} ask(s)`,
        409, "artifact_referenced", { ...references, references }, references,
      );
    }
    db.prepare("DELETE FROM artifacts WHERE id=?").run(artifact.id);
    return artifact;
  }));
}
