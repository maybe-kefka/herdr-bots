import { existsSync, realpathSync } from "node:fs";
import { basename, isAbsolute, join, resolve } from "node:path";
import { isDirectory, sameBoardHome } from "../adapters/paths.js";
import type {
  BoardWorkspaceDefaultSource, BoardWorkspaceEntry, BoardWorkspacesPayload,
} from "@herdr-bots/protocol/catalog";
import { expandTilde, normalizeHomePath } from "@herdr-bots/bots/workspace";
import { isDeepStrictEqual } from "node:util";
import { boardTransaction, withDatabase } from "../adapters/sqlite/connection.js";
import {
  listWorkspaceRows, readRegistryRow, writeRegistryRow, type RegistryRow, type WorkspaceRow,
} from "../adapters/sqlite/workspaces-store.js";
import { canonicalWorkspacePath, workspaceIdFor } from "../adapters/workspace-identity.js";

function fail(message: string, statusCode: number): never {
  throw Object.assign(new Error(message), { statusCode });
}

function normalizeWorkspacePath(raw: unknown, label = "workspace path"): string {
  if (typeof raw !== "string" || !raw.trim() || raw.includes("\0")) {
    fail(`Expected a non-empty ${label} (field "home")`, 400);
  }
  const trimmed = raw.trim();
  const expanded = expandTilde(trimmed);
  return normalizeHomePath(isAbsolute(expanded) ? expanded : resolve(expanded));
}

function displayName(path: string): string {
  return basename(path) || path;
}

interface RegistryState {
  rows: WorkspaceRow[];
  registry: RegistryRow | null;
}

export interface RegisterWorkspaceResult {
  readonly workspace: string;
  readonly added: boolean;
}

export interface RemoveWorkspaceResult {
  readonly removed: string;
  readonly defaultReset: boolean;
}

export class WorkspaceRegistry {
  readonly host: string;
  private readonly hostPath: string;
  private stored: RegistryState | null = null;
  private readonly configuredDefault: string | null;
  private paths: string[];
  private persistedDefault: string | null = null;
  private storedConfigDefault: string | null = null;
  private missingDefault: string | null = null;
  private effectiveDefault: string;
  private source: BoardWorkspaceDefaultSource = "host";
  private defaultError: string | null = null;
  private missingDefaultTarget: string | null = null;

  constructor(host: string, options: { configuredDefault?: string | null } = {}) {
    this.host = resolve(host);
    this.hostPath = canonicalWorkspacePath(this.host);
    this.configuredDefault = options.configuredDefault === undefined || options.configuredDefault === null
      ? null
      : normalizeWorkspacePath(options.configuredDefault, "default workspace path");
    this.paths = [this.hostPath];
    this.effectiveDefault = this.host;
  }

  get workspaces(): string[] {
    this.refresh();
    return this.paths;
  }

  private readState(): RegistryState | null {
    if (!existsSync(join(this.host, ".herdr-bots"))) return null;
    return withDatabase(this.host, db => ({ rows: listWorkspaceRows(db), registry: readRegistryRow(db) }));
  }

  private refresh(): void {
    const state = this.readState();
    if (!isDeepStrictEqual(state, this.stored)) this.load(state);
  }

  load(state: RegistryState | null = this.readState()): void {
    this.stored = state;
    this.effectiveDefault = this.host;
    this.source = "host";
    this.defaultError = null;
    this.missingDefaultTarget = null;
    this.paths = [this.hostPath];
    this.persistedDefault = null;
    this.storedConfigDefault = null;
    this.missingDefault = null;
    if (state) {
      for (const row of state.rows) {
        if (!row.registered) continue;
        if (!this.find(row.canonicalPath)) this.paths.push(row.canonicalPath);
      }
      if (state.registry?.defaultId) {
        const target = state.rows.find(row => row.id === state.registry?.defaultId);
        if (target?.registered) this.persistedDefault = target.canonicalPath;
        else if (target) this.missingDefault = target.canonicalPath;
      }
      if (state.registry?.defaultMissing) this.missingDefault = state.registry.defaultMissing;
      this.storedConfigDefault = state.registry?.configuredDefault ?? null;
    }
    this.resolveDefaultOnLoad();
  }

  persist(): void {
    this.update(() => this.save());
  }

  private update<T>(change: () => T): T {
    return boardTransaction(this.host, () => {
      this.refresh();
      return change();
    });
  }

  private save(): void {
    withDatabase(this.host, db => {
      const now = new Date().toISOString();
      for (const path of this.paths) {
        const canonical = canonicalWorkspacePath(path);
        const existing = db.prepare("SELECT id FROM workspaces WHERE canonical_path=?").get(canonical);
        if (existing) {
          db.prepare("UPDATE workspaces SET registered=1, updated_at=? WHERE canonical_path=?").run(now, canonical);
        } else {
          db.prepare("INSERT INTO workspaces(id,canonical_path,registered,created_at,updated_at) VALUES (?,?,1,?,?)")
            .run(workspaceIdFor(canonical), canonical, now, now);
        }
      }
      const hostId = workspaceIdFor(this.hostPath);
      const defaultId = this.persistedDefault ? workspaceIdFor(this.persistedDefault) : null;
      writeRegistryRow(db, {
        hostId, defaultId, configuredDefault: this.configuredDefault, defaultMissing: this.missingDefault, updatedAt: now,
      });
      this.stored = { rows: listWorkspaceRows(db), registry: readRegistryRow(db) };
    });
  }

  snapshot(): BoardWorkspacesPayload {
    this.refresh();
    this.refreshEffective();
    const entries: BoardWorkspaceEntry[] = this.paths.map(path => ({
      path,
      name: displayName(path),
      host: sameBoardHome(path, this.host),
      valid: isDirectory(path),
      isDefault: sameBoardHome(path, this.effectiveDefault),
    }));
    return {
      hostHome: this.host,
      workspaces: [...this.paths],
      defaultWorkspace: this.effectiveDefault,
      defaultWorkspaceSource: this.source,
      defaultWorkspaceError: this.defaultError,
      entries,
    };
  }

  findRegistered(homePath: string): string | null {
    this.refresh();
    return this.find(homePath);
  }

  private find(homePath: string): string | null {
    try {
      return this.paths.find(workspace => sameBoardHome(workspace, homePath)) ?? null;
    } catch {
      return null;
    }
  }

  register(rawHome: unknown): RegisterWorkspaceResult {
    return this.update(() => {
      const candidate = normalizeWorkspacePath(rawHome, "workspace path");
      let real: string;
      try {
        real = realpathSync(candidate);
      } catch {
        fail(`Workspace directory not found: ${candidate}`, 400);
      }
      if (!isDirectory(real)) fail(`Workspace is not a directory: ${real}`, 400);
      const existing = this.find(real);
      if (existing) return { workspace: existing, added: false };
      const canonical = canonicalWorkspacePath(real);
      this.paths.push(canonical);
      if (this.missingDefault && sameBoardHome(canonical, this.missingDefault)) this.missingDefault = null;
      this.save();
      return { workspace: canonical, added: true };
    });
  }

  remove(rawHome: unknown): RemoveWorkspaceResult {
    return this.update(() => {
      const candidate = normalizeWorkspacePath(rawHome, "workspace path");
      const found = this.find(candidate);
      if (!found) fail("workspace not registered", 404);
      if (sameBoardHome(found, this.host)) fail("host workspace cannot be removed", 400);
      this.paths = this.paths.filter(workspace => !sameBoardHome(workspace, found));
      const wasEffectiveDefault = sameBoardHome(found, this.effectiveDefault);
      const wasPersistedDefault = Boolean(this.persistedDefault && sameBoardHome(found, this.persistedDefault));
      const wasErrorTarget = Boolean(
        this.missingDefaultTarget && sameBoardHome(found, this.missingDefaultTarget),
      );
      if (wasPersistedDefault) this.persistedDefault = null;
      const defaultReset = wasEffectiveDefault || wasPersistedDefault || wasErrorTarget;
      if (defaultReset) {
        if (wasEffectiveDefault || wasPersistedDefault || !this.persistedDefault) {
          this.effectiveDefault = this.host;
          this.source = "host";
        }
        if (wasErrorTarget || wasPersistedDefault) {
          this.defaultError = null;
          this.missingDefaultTarget = null;
          this.missingDefault = null;
        }
      }
      withDatabase(this.host, db => db.prepare("UPDATE workspaces SET registered=0, updated_at=? WHERE canonical_path=?")
        .run(new Date().toISOString(), canonicalWorkspacePath(found)));
      this.save();
      return { removed: found, defaultReset };
    });
  }

  setDefault(rawHome: unknown): string {
    return this.update(() => {
      const candidate = normalizeWorkspacePath(rawHome, "workspace path");
      const found = this.find(candidate);
      if (!found) fail("workspace not registered", 404);
      if (!isDirectory(found)) fail(`Workspace directory not found: ${found}`, 400);
      this.persistedDefault = found;
      this.effectiveDefault = found;
      this.source = "board";
      this.defaultError = null;
      this.missingDefaultTarget = null;
      this.missingDefault = null;
      this.save();
      return found;
    });
  }

  private refreshEffective(): void {
    if (sameBoardHome(this.effectiveDefault, this.host)) return;
    if (isDirectory(this.effectiveDefault)) return;
    const missing = this.effectiveDefault;
    this.effectiveDefault = this.host;
    this.source = "host";
    this.defaultError = `Default workspace directory not found: ${missing}`;
    this.missingDefaultTarget = missing;
  }

  private resolveDefaultOnLoad(): void {
    const configChanged = this.configuredDefault !== null &&
      (this.storedConfigDefault === null || this.configuredDefault !== this.storedConfigDefault);
    const useConfig = this.configuredDefault !== null && (configChanged || !this.persistedDefault);

    if (!useConfig && this.persistedDefault) {
      const registered = this.find(this.persistedDefault);
      if (registered) {
        if (isDirectory(registered)) {
          this.effectiveDefault = registered;
          this.source = "board";
          this.defaultError = null;
          this.missingDefaultTarget = null;
          return;
        }
        this.effectiveDefault = this.host;
        this.source = "host";
        this.defaultError = `Default workspace directory not found: ${registered}`;
        this.missingDefaultTarget = registered;
        return;
      }
    }
    if (!useConfig && this.missingDefault) {
      const missing = this.missingDefault;
      if (!isDirectory(missing)) {
        this.effectiveDefault = this.host;
        this.source = "host";
        this.defaultError = `Default workspace directory not found: ${missing}`;
        this.missingDefaultTarget = missing;
      }
      return;
    }
    if (!useConfig) return;

    const configured = this.configuredDefault!;
    const existing = this.find(configured);
    const target = existing ?? configured;
    if (!isDirectory(target)) {
      const reason = existing ? "not a directory" : "directory not found";
      this.effectiveDefault = this.host;
      this.source = "host";
      this.defaultError = `Configured default workspace ${reason}: ${target}`;
      this.missingDefaultTarget = target;
      return;
    }
    let registered = existing;
    if (!registered) {
      try {
        registered = canonicalWorkspacePath(configured);
      } catch {
        registered = configured;
      }
      if (!isDirectory(registered)) {
        this.effectiveDefault = this.host;
        this.source = "host";
        this.defaultError = `Configured default workspace directory not found: ${registered}`;
        this.missingDefaultTarget = registered;
        return;
      }
      if (!this.find(registered)) this.paths.push(registered);
    }
    this.effectiveDefault = registered;
    this.source = "config";
    this.defaultError = null;
    this.missingDefaultTarget = null;
  }
}
