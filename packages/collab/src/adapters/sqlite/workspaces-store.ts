import type { DatabaseSync } from "node:sqlite";
import { canonicalWorkspacePath, workspaceIdFor } from "../workspace-identity.js";

export interface WorkspaceRow {
  id: string;
  canonicalPath: string;
  registered: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RegistryRow {
  hostId: string;
  defaultId: string | null;
  configuredDefault: string | null;
  defaultMissing: string | null;
  updatedAt: string;
}

function rowToWorkspace(raw: Record<string, unknown>): WorkspaceRow {
  return {
    id: String(raw.id),
    canonicalPath: String(raw.canonical_path),
    registered: Number(raw.registered) === 1,
    createdAt: String(raw.created_at),
    updatedAt: String(raw.updated_at),
  };
}

export function listWorkspaceRows(db: DatabaseSync): WorkspaceRow[] {
  return db.prepare("SELECT id,canonical_path,registered,created_at,updated_at FROM workspaces ORDER BY rowid")
    .all().map(raw => rowToWorkspace(raw as Record<string, unknown>));
}

function findWorkspaceByPath(db: DatabaseSync, path: string): WorkspaceRow | null {
  const raw = db.prepare("SELECT id,canonical_path,registered,created_at,updated_at FROM workspaces WHERE canonical_path=?")
    .get(canonicalWorkspacePath(path)) as Record<string, unknown> | undefined;
  return raw ? rowToWorkspace(raw) : null;
}

export function ensureWorkspaceRow(
  db: DatabaseSync, path: string, registered: boolean, now = new Date().toISOString(),
): WorkspaceRow {
  const canonical = canonicalWorkspacePath(path);
  const existing = findWorkspaceByPath(db, canonical);
  if (existing) {
    if (registered && !existing.registered) {
      db.prepare("UPDATE workspaces SET registered=1, updated_at=? WHERE id=?").run(now, existing.id);
      return { ...existing, registered: true, updatedAt: now };
    }
    return existing;
  }
  const id = workspaceIdFor(canonical);
  db.prepare("INSERT INTO workspaces(id,canonical_path,registered,created_at,updated_at) VALUES (?,?,?,?,?)")
    .run(id, canonical, registered ? 1 : 0, now, now);
  return { id, canonicalPath: canonical, registered, createdAt: now, updatedAt: now };
}

export function readRegistryRow(db: DatabaseSync): RegistryRow | null {
  const raw = db.prepare("SELECT host_id,default_id,configured_default,default_missing_path,updated_at FROM registry LIMIT 1")
    .get() as Record<string, unknown> | undefined;
  if (!raw) return null;
  return {
    hostId: String(raw.host_id),
    defaultId: typeof raw.default_id === "string" ? raw.default_id : null,
    configuredDefault: typeof raw.configured_default === "string" ? raw.configured_default : null,
    defaultMissing: typeof raw.default_missing_path === "string" ? raw.default_missing_path : null,
    updatedAt: String(raw.updated_at),
  };
}

export function writeRegistryRow(db: DatabaseSync, row: RegistryRow): void {
  db.prepare("DELETE FROM registry").run();
  db.prepare(`INSERT INTO registry(host_id,default_id,configured_default,default_missing_path,updated_at)
    VALUES (?,?,?,?,?)`)
    .run(row.hostId, row.defaultId, row.configuredDefault, row.defaultMissing, row.updatedAt);
}

export function ensureHostWorkspace(db: DatabaseSync, host: string, now = new Date().toISOString()): WorkspaceRow {
  const canonical = canonicalWorkspacePath(host);
  let row = findWorkspaceByPath(db, canonical);
  if (!row) {
    const id = workspaceIdFor(canonical);
    db.prepare("INSERT INTO workspaces(id,canonical_path,registered,created_at,updated_at) VALUES (?,?,1,?,?)")
      .run(id, canonical, now, now);
    row = { id, canonicalPath: canonical, registered: true, createdAt: now, updatedAt: now };
  } else if (!row.registered) {
    db.prepare("UPDATE workspaces SET registered=1, updated_at=? WHERE id=?").run(now, row.id);
    row = { ...row, registered: true, updatedAt: now };
  }
  const registry = readRegistryRow(db);
  if (!registry) {
    db.prepare(`INSERT INTO registry(host_id,default_id,configured_default,default_missing_path,updated_at)
      VALUES (?,?,?,?,?)`).run(row.id, null, null, null, now);
  } else if (registry.hostId !== row.id) {
    writeRegistryRow(db, { ...registry, hostId: row.id, updatedAt: now });
  }
  return row;
}
