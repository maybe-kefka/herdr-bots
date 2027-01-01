import { existsSync } from "node:fs";
import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import type { AssetScope } from "@herdr-bots/protocol/asset-scope";
import { isRecord, type BoardItem } from "@herdr-bots/protocol/types";
import type { BoardArtifact } from "../../model/records.js";
import { ArtifactError, TaskStoreError, type ArtifactReferences } from "../../model/errors.js";
import { parseArtifact, validItem } from "../codecs.js";
import { boardItemFile } from "../paths.js";
import { boardTransaction, withDatabase } from "./connection.js";
import { askRowToItem, artifactRowToArtifact, artifactToRow, itemToAskRow, type AskMeta } from "./asset-rows.js";

export { isCommandItem } from "../codecs.js";

function initialized(home: string): boolean {
  return existsSync(join(home, ".herdr-bots"));
}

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

export function readWorkspaceLocation(home: string, workspaceId: string): WorkspaceLocation | null {
  if (!initialized(home)) return null;
  const row = withDatabase(home, db =>
    db.prepare("SELECT id,canonical_path,registered FROM workspaces WHERE id=?").get(workspaceId) as
      Record<string, unknown> | undefined);
  if (!row) return null;
  return { id: String(row.id), canonicalPath: String(row.canonical_path), registered: Number(row.registered) === 1 };
}

export function readTaskWorkspaceId(home: string, taskId: string): string | null {
  if (!initialized(home)) return null;
  const row = withDatabase(home, db =>
    db.prepare("SELECT workspace_id FROM tasks WHERE id=?").get(taskId) as Record<string, unknown> | undefined);
  return row && typeof row.workspace_id === "string" ? row.workspace_id : null;
}

export function listStoredItems(home: string): BoardItem[] {
  if (!initialized(home)) return [];
  return withDatabase(home, db => db.prepare("SELECT * FROM asks ORDER BY rowid").all()
    .map(row => askRowToItem(row as Record<string, unknown>))
    .filter((item): item is BoardItem => item !== null && validItem(item)));
}

export function listStoredItemsForScope(home: string, scope: AssetScope): BoardItem[] {
  if (!initialized(home)) return [];
  const { kind, id } = scopeKey(scope);
  return withDatabase(home, db => db.prepare(
    "SELECT * FROM asks WHERE scope_kind=? AND scope_id=? ORDER BY rowid",
  ).all(kind, id)
    .map(row => askRowToItem(row as Record<string, unknown>))
    .filter((item): item is BoardItem => item !== null && validItem(item)));
}

export function readStoredItem(home: string, id: string): BoardItem | null {
  if (!initialized(home)) return null;
  const item = withDatabase(home, db => {
    const row = readRow(db, "asks", id);
    return row ? askRowToItem(row) : null;
  });
  return item && validItem(item) && item.id === id ? item : null;
}

export function readAskMeta(home: string, id: string): AskMeta | null {
  if (!initialized(home)) return null;
  const row = withDatabase(home, db =>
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

export function storeItem(home: string, item: BoardItem, meta?: AskMeta): void {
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

export function readStoredArtifact(home: string, id: string): BoardArtifact | null {
  if (!initialized(home)) return null;
  const row = withDatabase(home, db => readRow(db, "artifacts", id));
  const artifact = row ? artifactRowToArtifact(row) : null;
  return artifact && parseArtifact(artifact.home, artifact) ? artifact : null;
}

function storedArtifactFromRow(row: Record<string, unknown> | undefined): BoardArtifact | null {
  const artifact = row ? artifactRowToArtifact(row) : null;
  return artifact && parseArtifact(artifact.home, artifact) ? artifact : null;
}

function readStoredArtifactByName(home: string, scope: AssetScope, name: string): BoardArtifact | null {
  if (!initialized(home)) return null;
  const { kind, id } = scopeKey(scope);
  const row = withDatabase(home, db =>
    db.prepare("SELECT * FROM artifacts WHERE scope_kind=? AND scope_id=? AND name=?").get(kind, id, name) as
      Record<string, unknown> | undefined);
  return storedArtifactFromRow(row);
}

export function listStoredArtifacts(home: string): BoardArtifact[] {
  if (!initialized(home)) return [];
  const result: BoardArtifact[] = [];
  for (const row of withDatabase(home, db => db.prepare("SELECT * FROM artifacts ORDER BY rowid").all())) {
    const artifact = storedArtifactFromRow(row as Record<string, unknown>);
    if (artifact) result.push(artifact);
  }
  return result;
}

export function listStoredArtifactsForScope(home: string, scope: AssetScope): BoardArtifact[] {
  if (!initialized(home)) return [];
  const { kind, id } = scopeKey(scope);
  const result: BoardArtifact[] = [];
  for (const row of withDatabase(home, db => db.prepare(
    "SELECT * FROM artifacts WHERE scope_kind=? AND scope_id=? ORDER BY rowid",
  ).all(kind, id))) {
    const artifact = storedArtifactFromRow(row as Record<string, unknown>);
    if (artifact) result.push(artifact);
  }
  return result;
}

interface StoredArtifactReferenceCounts extends ArtifactReferences {
  readonly taskIds: readonly string[];
  readonly askIds: readonly string[];
}

export function artifactReferences(home: string, artifactId: string): StoredArtifactReferenceCounts {
  if (!initialized(home)) return { tasks: 0, asks: 0, total: 0, taskIds: [], askIds: [] };
  return withDatabase(home, db => {
    const taskIds = db.prepare("SELECT task_id FROM task_artifacts WHERE artifact_id=? ORDER BY task_id").all(artifactId)
      .map(row => String((row as Record<string, unknown>).task_id));
    const askIds = db.prepare("SELECT ask_id FROM ask_artifacts WHERE artifact_id=? ORDER BY ask_id").all(artifactId)
      .map(row => String((row as Record<string, unknown>).ask_id));
    return { tasks: taskIds.length, asks: askIds.length, total: taskIds.length + askIds.length, taskIds, askIds };
  });
}

function assertArtifactScope(db: DatabaseSync, scope: AssetScope): void {
  const { kind, id } = scopeKey(scope);
  const exists = kind === "task"
    ? db.prepare("SELECT 1 FROM tasks WHERE id=?").get(id)
    : db.prepare("SELECT 1 FROM workspaces WHERE id=?").get(id);
  if (!exists) {
    throw new ArtifactError(`${kind === "task" ? "Task" : "Workspace"} scope not found: ${id}`, 404, "scope_not_found");
  }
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
  return boardTransaction(home, () => {
    withDatabase(home, db => assertArtifactScope(db, scope));
    const existing = name ? readStoredArtifactByName(home, scope, name) : null;
    const artifact = change(existing);
    if (artifact.assetScope.kind !== scope.kind || scopeKey(artifact.assetScope).id !== scopeKey(scope).id) {
      throw new ArtifactError("Artifact scope cannot change", 409, "scope_mismatch");
    }
    withDatabase(home, db => upsertArtifact(db, artifact));
    return { artifact, created: !existing, updated: Boolean(existing) };
  });
}

export function deleteArtifact(home: string, resolveArtifact: () => BoardArtifact): BoardArtifact {
  return boardTransaction(home, () => {
    const artifact = resolveArtifact();
    const refs = artifactReferences(home, artifact.id);
    if (refs.total > 0) {
      const references = { tasks: refs.tasks, asks: refs.asks, total: refs.total };
      throw new ArtifactError(
        `Artifact ${artifact.id} is referenced by ${refs.tasks} task(s) and ${refs.asks} ask(s)`,
        409, "artifact_referenced", { ...references, references }, references,
      );
    }
    withDatabase(home, db => db.prepare("DELETE FROM artifacts WHERE id=?").run(artifact.id));
    return artifact;
  });
}
