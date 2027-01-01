import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { validateTaskRecord } from "@herdr-bots/protocol/task-validation";
import { isRecord } from "@herdr-bots/protocol/types";
import { fingerprint } from "../fingerprint.js";
import { canonicalWorkspacePath } from "../workspace-identity.js";
import { ensureWorkspaceRow, readRegistryRow } from "../sqlite/workspaces-store.js";
import { askRowToItem, artifactRowToArtifact, itemToAskRow, type AskMeta } from "../sqlite/asset-rows.js";
import { selectTaskRaw, taskArtifactsFor, taskDataForStorage, taskFilesFor } from "../sqlite/task-rows.js";
import { canonicalTask } from "./v2-to-v3.js";
import type { MigrationConflict } from "./errors.js";
import type { scanLegacy } from "./import-json.js";
import type { LegacyRecord, LegacyRowOf } from "./records.js";

type Scan = ReturnType<typeof scanLegacy>;
type RowOf<T extends LegacyRecord["table"]> = LegacyRowOf<T> & { sources: Set<string> };

interface DeferredTaskArtifact { taskId: string; artifactId: string; source: string }
interface DeferredAskArtifact { askId: string; artifactId: string; source: string }

interface ImportContext {
  db: DatabaseSync;
  home: string;
  hostRow: { id: string };
  inserted: Record<string, number>;
  conflicts: MigrationConflict[];
  deferredTaskArtifacts: DeferredTaskArtifact[];
  deferredAskArtifacts: DeferredAskArtifact[];
  certify: { run(table: string, id: string, hash: string): unknown };
  reportIssue: (source: string, error: unknown) => void;
  workspaceFor: (path: unknown) => { id: string; registered: boolean };
  imported: number;
}

function rowData(db: DatabaseSync, table: string, id: string): Record<string, unknown> | undefined {
  return db.prepare(`SELECT * FROM ${table} WHERE id=?`).get(id) as Record<string, unknown> | undefined;
}

function firstSource(sources: Set<string>, fallback: string): string {
  return sources.values().next().value ?? fallback;
}

function recordConflict(ctx: ImportContext, row: { id: string; table: string; sources: Set<string> }, detail: string): void {
  ctx.conflicts.push({ kind: "content_mismatch", source: firstSource(row.sources, row.table), id: row.id, detail });
  for (const source of row.sources) ctx.reportIssue(source, detail);
}

function artifactComparable(artifact: LegacyRowOf<"artifacts">["data"]): string {
  return JSON.stringify({
    id: artifact.id, name: artifact.name, title: artifact.title, scope: artifact.scope,
    assetScope: artifact.assetScope, kind: artifact.kind, sourceType: artifact.sourceType,
    source: artifact.source, entry: artifact.entry, readToken: artifact.readToken,
    home: artifact.home, createdAt: artifact.createdAt, updatedAt: artifact.updatedAt,
  });
}

function itemComparable(item: LegacyRowOf<"items">["data"]): string {
  return JSON.stringify({
    id: item.id, home: item.home, title: item.title, summary: item.summary, scope: item.scope,
    assetScope: item.assetScope, replyTo: item.replyTo, taskId: item.taskId ?? null,
    bot: item.bot, team: item.team, role: item.role, runId: item.runId, status: item.status,
    fields: item.fields, files: item.files, artifacts: item.artifacts ?? null, answers: item.answers ?? null,
    answeredAt: item.answeredAt ?? null, createdAt: item.createdAt, updatedAt: item.updatedAt ?? null,
    delivery: item.delivery,
  });
}

function askMetaForTask(db: DatabaseSync, taskId: string, itemId: string): AskMeta | null {
  const raw = selectTaskRaw(db, taskId);
  if (!raw) return null;
  const task = validateTaskRecord(raw);
  const event = task.timeline.find(entry => entry.kind === "ask" && entry.itemId === itemId);
  const asker = event?.kind === "ask" && event.askerId
    ? event.askerId
    : task.roles.find(role => role.role === "owner" && role.active)?.id ?? "owner";
  return { askerRoleId: asker, askedEpoch: task.ownerEpoch };
}

function importTaskRecord(ctx: ImportContext, row: RowOf<"tasks">, hash: string): void {
  const { db, inserted, certify } = ctx;
  const task = validateTaskRecord(row.data);
  const existing = selectTaskRaw(db, row.id);
  if (existing && canonicalTask(validateTaskRecord(existing)) !== canonicalTask(task)) {
    recordConflict(ctx, row, `Conflicting tasks id ${row.id}`);
    return;
  }
  if (!existing) {
    const workspace = ctx.workspaceFor(task.workspace);
    db.prepare("INSERT INTO tasks(id,workspace_id,data,revision) VALUES (?,?,?,?)")
      .run(task.id, workspace.id, taskDataForStorage(task), task.revision);
    const insertFile = db.prepare(`INSERT INTO task_files(task_id,storage_name,kind,event_id,display_name,mime,position)
      VALUES (?,?,?,?,?,?,?)`);
    for (const file of taskFilesFor(task)) {
      insertFile.run(task.id, file.storageName, file.kind, file.eventId, file.displayName, file.mime, file.position);
      inserted.task_files += 1;
    }
    inserted.tasks += 1;
    ctx.imported += 1;
    for (const artifactId of taskArtifactsFor(task)) {
      ctx.deferredTaskArtifacts.push({ taskId: row.id, artifactId, source: firstSource(row.sources, row.table) });
    }
  }
  certify.run(row.table, row.id, hash);
}

function importArtifactRecord(ctx: ImportContext, row: RowOf<"artifacts">, hash: string): void {
  const { db, inserted, certify } = ctx;
  const artifact = row.data;
  const existingRow = rowData(db, "artifacts", row.id);
  if (existingRow) {
    const existing = artifactRowToArtifact(existingRow);
    if (!existing || artifactComparable(existing) !== artifactComparable(artifact)) {
      recordConflict(ctx, row, `Conflicting artifacts id ${row.id}`);
      return;
    }
    certify.run(row.table, row.id, hash);
    return;
  }
  const scope = artifact.assetScope.kind === "task"
    ? { kind: "task" as const, scopeId: artifact.assetScope.taskId }
    : { kind: "workspace" as const, scopeId: ctx.workspaceFor(artifact.home).id };
  if (scope.kind === "task" && !rowData(db, "tasks", scope.scopeId)) {
    const source = firstSource(row.sources, row.table);
    ctx.conflicts.push({ kind: "missing_task", source, id: row.id, detail: `Artifact references missing task ${scope.scopeId}` });
    for (const entry of row.sources) ctx.reportIssue(entry, `Missing task ${scope.scopeId}`);
    return;
  }
  if (artifact.name !== null) {
    const sameName = db.prepare("SELECT id FROM artifacts WHERE scope_kind=? AND scope_id=? AND name=?")
      .get(scope.kind, scope.scopeId, artifact.name) as { id?: unknown } | undefined;
    if (sameName && sameName.id !== artifact.id) {
      ctx.conflicts.push({ kind: "duplicate_name", source: firstSource(row.sources, row.table), id: row.id,
        detail: `Artifact name "${artifact.name}" already exists in this scope as ${String(sameName.id)}` });
      for (const source of row.sources) ctx.reportIssue(source, `Conflicting artifact name ${artifact.name}`);
      return;
    }
  }
  db.prepare(`INSERT INTO artifacts(id,scope_kind,scope_id,name,title,scope,kind,source_type,source,entry,
      read_token,home,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(artifact.id, scope.kind, scope.scopeId, artifact.name, artifact.title, artifact.scope, artifact.kind,
      artifact.sourceType, artifact.source, artifact.entry, artifact.readToken, artifact.home,
      artifact.createdAt, artifact.updatedAt);
  inserted.artifacts += 1;
  ctx.imported += 1;
  certify.run(row.table, row.id, hash);
}

function resolveAskScope(
  ctx: ImportContext, row: RowOf<"items">, item: LegacyRowOf<"items">["data"],
): { scopeKind: "workspace" | "task"; scopeId: string; meta: AskMeta } | null {
  if (item.assetScope.kind !== "task") {
    return { scopeKind: "workspace", scopeId: ctx.workspaceFor(item.home || ctx.hostRow.id).id, meta: {} };
  }
  const meta = askMetaForTask(ctx.db, item.assetScope.taskId, item.id);
  if (meta) return { scopeKind: "task", scopeId: item.assetScope.taskId, meta };
  ctx.conflicts.push({ kind: "missing_task", source: firstSource(row.sources, row.table), id: row.id,
    detail: `Ask declares missing task ${item.assetScope.taskId}` });
  for (const source of row.sources) ctx.reportIssue(source, `Missing task ${item.assetScope.taskId}`);
  return null;
}

function importItemRecord(ctx: ImportContext, row: RowOf<"items">, hash: string): void {
  const { db, inserted, certify } = ctx;
  const item = row.data;
  const existingRow = rowData(db, "asks", row.id);
  if (existingRow) {
    const existing = askRowToItem(existingRow);
    if (!existing || itemComparable(existing) !== itemComparable(item)) {
      recordConflict(ctx, row, `Conflicting items id ${row.id}`);
      return;
    }
    certify.run(row.table, row.id, hash);
    return;
  }
  const resolved = resolveAskScope(ctx, row, item);
  if (!resolved) return;
  const assetScope = resolved.scopeKind === "task"
    ? { kind: "task" as const, taskId: resolved.scopeId }
    : { kind: "workspace" as const, workspaceId: resolved.scopeId };
  const ask = itemToAskRow({ ...item, assetScope }, resolved.meta);
  db.prepare(`INSERT INTO asks(id,scope_kind,scope_id,status,asker_role_id,asked_epoch,reply_to,
      created_at,answered_at,updated_at,fields,answers,delivery,data) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(ask.id, ask.scope_kind, ask.scope_id, ask.status, ask.asker_role_id, ask.asked_epoch, ask.reply_to,
      ask.created_at, ask.answered_at, ask.updated_at, ask.fields, ask.answers, ask.delivery, ask.data);
  inserted.asks += 1;
  ctx.imported += 1;
  for (const artifactId of item.artifacts ?? []) {
    ctx.deferredAskArtifacts.push({ askId: row.id, artifactId, source: firstSource(row.sources, row.table) });
  }
  certify.run(row.table, row.id, hash);
}

function importWorkspaceRecord(ctx: ImportContext, row: RowOf<"workspaces">, hash: string): void {
  const { db, inserted, certify } = ctx;
  const registry = readRegistryRow(db);
  if (registry && (registry.hostId !== ctx.hostRow.id || registry.defaultId !== null
    || registry.configuredDefault !== null || registry.defaultMissing !== null)) {
    recordConflict(ctx, row, "Conflicting workspaces id registry");
    return;
  }
  const legacy = row.data;
  const now = new Date().toISOString();
  for (const path of legacy.workspaces) {
    if (path.trim()) ensureWorkspaceRow(db, path, true, now);
  }
  let defaultId: string | null = null;
  if (legacy.defaultWorkspace?.trim()) {
    const target = ctx.workspaceFor(legacy.defaultWorkspace);
    if (target.registered) defaultId = target.id;
  }
  db.prepare("UPDATE registry SET default_id=?, configured_default=?, default_missing_path=NULL WHERE host_id=?")
    .run(defaultId, legacy.configDefaultWorkspace ?? null, ctx.hostRow.id);
  inserted.registry += 1;
  ctx.imported += 1;
  certify.run(row.table, row.id, hash);
}

function importContextRecord(ctx: ImportContext, row: RowOf<"active_task_contexts">, hash: string): void {
  const { db, inserted, certify } = ctx;
  const existing = rowData(db, "active_task_contexts", row.id);
  if (existing) {
    if (existing.data !== JSON.stringify(row.data)) {
      recordConflict(ctx, row, `Conflicting active_task_contexts id ${row.id}`);
    } else certify.run(row.table, row.id, hash);
    return;
  }
  db.prepare("INSERT INTO active_task_contexts(id,data) VALUES (?,?)").run(row.id, JSON.stringify(row.data));
  inserted.active_task_contexts += 1;
  ctx.imported += 1;
  certify.run(row.table, row.id, hash);
}

function importQueueRecord(ctx: ImportContext, row: RowOf<"delivery_queue">, hash: string): void {
  const { db, inserted, certify } = ctx;
  const existing = rowData(db, "delivery_queue", row.id);
  const encoded = JSON.stringify(row.data);
  if (existing) {
    if (existing.data !== encoded) {
      recordConflict(ctx, row, `Conflicting delivery_queue id ${row.id}`);
    } else certify.run(row.table, row.id, hash);
    return;
  }
  const status = isRecord(row.data) && typeof row.data.status === "string" ? row.data.status : "queued";
  db.prepare("INSERT INTO delivery_queue(id,data,status) VALUES (?,?,?)").run(row.id, encoded, status);
  inserted.delivery_queue += 1;
  ctx.imported += 1;
  certify.run(row.table, row.id, hash);
}

function applyDeferredReferences(ctx: ImportContext): void {
  const { db, inserted } = ctx;
  const insertTaskRef = db.prepare("INSERT OR IGNORE INTO task_artifacts(task_id,artifact_id) VALUES (?,?)");
  for (const ref of ctx.deferredTaskArtifacts) {
    if (!rowData(db, "artifacts", ref.artifactId)) {
      ctx.conflicts.push({ kind: "missing_artifact", source: ref.source, id: ref.taskId,
        detail: `Task references missing artifact ${ref.artifactId}` });
      continue;
    }
    insertTaskRef.run(ref.taskId, ref.artifactId);
    inserted.task_artifacts += 1;
  }
  const insertAskRef = db.prepare("INSERT OR IGNORE INTO ask_artifacts(ask_id,artifact_id) VALUES (?,?)");
  for (const ref of ctx.deferredAskArtifacts) {
    if (!rowData(db, "artifacts", ref.artifactId)) {
      ctx.conflicts.push({ kind: "missing_artifact", source: ref.source, id: ref.askId,
        detail: `Ask references missing artifact ${ref.artifactId}` });
      continue;
    }
    insertAskRef.run(ref.askId, ref.artifactId);
    inserted.ask_artifacts += 1;
  }
}

function verifyCounts(ctx: ImportContext, before: Map<string, number>): void {
  const countOf = (table: string) => Number((ctx.db.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n?: unknown } | undefined)?.n ?? 0);
  const checks: Array<[string, number]> = [
    ["tasks", ctx.inserted.tasks], ["asks", ctx.inserted.asks], ["artifacts", ctx.inserted.artifacts],
    ["task_files", ctx.inserted.task_files], ["task_artifacts", ctx.inserted.task_artifacts],
    ["ask_artifacts", ctx.inserted.ask_artifacts], ["active_task_contexts", ctx.inserted.active_task_contexts],
    ["delivery_queue", ctx.inserted.delivery_queue],
  ];
  for (const [table, delta] of checks) {
    if (countOf(table) !== (before.get(table) ?? 0) + delta) {
      throw new Error(`Failed migration verification: count check for ${table}`);
    }
  }
}

export function importLegacyV3(
  db: DatabaseSync, home: string, scan: Scan,
): { inserted: Record<string, number>; conflicts: MigrationConflict[]; imported: number } {
  const { rows, files, reportIssue } = scan;
  const inserted: Record<string, number> = {
    workspaces: 0, registry: 0, tasks: 0, asks: 0, artifacts: 0, task_artifacts: 0, ask_artifacts: 0,
    task_files: 0, delivery_queue: 0, active_task_contexts: 0,
  };
  const countOf = (table: string) => Number((db.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n?: unknown } | undefined)?.n ?? 0);
  const before = new Map<string, number>(["tasks", "asks", "artifacts", "task_files", "task_artifacts",
    "ask_artifacts", "active_task_contexts", "delivery_queue"].map(table => [table, countOf(table)]));
  const hostPath = canonicalWorkspacePath(home);
  const hostRow = ensureWorkspaceRow(db, hostPath, true);
  const ctx: ImportContext = {
    db, home, hostRow, inserted, conflicts: [], deferredTaskArtifacts: [], deferredAskArtifacts: [],
    certify: db.prepare("INSERT INTO legacy_imports(table_name,id,hash) VALUES (?,?,?)"),
    reportIssue, workspaceFor: path => ensureWorkspaceRow(db, typeof path === "string" && path.trim() ? path : hostPath, false),
    imported: 0,
  };
  const receipt = db.prepare("SELECT hash FROM legacy_imports WHERE table_name=? AND id=?");
  for (const row of rows.values()) {
    const hash = fingerprint(JSON.stringify(row.data));
    const previous = receipt.get(row.table, row.id) as { hash?: unknown } | undefined;
    if (previous) {
      if (previous.hash !== hash) for (const source of row.sources) reportIssue(source, `Changed legacy ${row.table} id ${row.id}`);
      continue;
    }
    switch (row.table) {
      case "tasks": importTaskRecord(ctx, row, hash); break;
      case "artifacts": importArtifactRecord(ctx, row, hash); break;
      case "items": importItemRecord(ctx, row, hash); break;
      case "workspaces": importWorkspaceRecord(ctx, row, hash); break;
      case "active_task_contexts": importContextRecord(ctx, row, hash); break;
      case "delivery_queue": importQueueRecord(ctx, row, hash); break;
    }
  }
  applyDeferredReferences(ctx);
  verifyCounts(ctx, before);
  const backup = `legacy-json-backup-${Date.now()}-${randomUUID()}`;
  const save = db.prepare("INSERT OR IGNORE INTO legacy_archive(source,hash,backup) VALUES (?,?,?)");
  for (const [source, hash] of files) save.run(source, hash, backup);
  return { inserted, conflicts: ctx.conflicts, imported: ctx.imported };
}
