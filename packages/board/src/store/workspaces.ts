import { realpathSync, statSync } from "node:fs";
import { basename, isAbsolute, resolve } from "node:path";
import { isRecord } from "./types.js";
import { sameBoardHome } from "@herdr-bots/collab/paths";
import type {
  BoardWorkspaceDefaultSource, BoardWorkspaceEntry, BoardWorkspacesPayload,
} from "@herdr-bots/protocol/catalog";
import { expandTilde, normalizeHomePath } from "@herdr-bots/bots/workspace";
import { isDeepStrictEqual } from "node:util";
import { boardTransaction, readRecord, writeRecord } from "./sqlite.js";

function fail(message: string, statusCode: number): never {
  throw Object.assign(new Error(message), { statusCode });
}

function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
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
  private stored: unknown;
  private readonly configuredDefault: string | null;
  private paths: string[];
  private persistedDefault: string | null = null;
  private storedConfigDefault: string | null = null;
  private effectiveDefault: string;
  private source: BoardWorkspaceDefaultSource = "host";
  private defaultError: string | null = null;
  private missingDefaultTarget: string | null = null;

  constructor(host: string, _file: string, options: { configuredDefault?: string | null } = {}) {
    this.host = resolve(host);
    this.configuredDefault = options.configuredDefault === undefined || options.configuredDefault === null
      ? null
      : normalizeWorkspacePath(options.configuredDefault, "default workspace path");
    this.paths = [this.host];
    this.effectiveDefault = this.host;
  }

  get workspaces(): string[] {
    this.refresh();
    return this.paths;
  }

  private refresh(): void {
    const parsed = readRecord(this.host, "workspaces", "registry");
    if (!isDeepStrictEqual(parsed, this.stored)) this.load(parsed);
  }

  load(parsed = readRecord(this.host, "workspaces", "registry")): void {
    this.stored = parsed;
    this.effectiveDefault = this.host;
    this.source = "host";
    this.defaultError = null;
    this.missingDefaultTarget = null;
    this.paths = [this.host];
    this.persistedDefault = null;
    this.storedConfigDefault = null;
    if (isRecord(parsed)) {
      const stored = Array.isArray(parsed.workspaces) ? parsed.workspaces : [];
      for (const entry of stored) {
        if (typeof entry !== "string" || !entry.trim() || entry.includes("\0")) continue;
        const candidate = resolve(entry);
        if (!this.find(candidate)) this.paths.push(candidate);
      }
      if (typeof parsed.defaultWorkspace === "string" && parsed.defaultWorkspace.trim() && !parsed.defaultWorkspace.includes("\0")) {
        this.persistedDefault = resolve(parsed.defaultWorkspace);
      }
      if (typeof parsed.configDefaultWorkspace === "string" && parsed.configDefaultWorkspace.trim()) {
        this.storedConfigDefault = resolve(parsed.configDefaultWorkspace);
      }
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
    const data = {
      workspaces: this.paths,
      ...(this.persistedDefault ? { defaultWorkspace: this.persistedDefault } : {}),
      ...(this.configuredDefault !== null ? { configDefaultWorkspace: this.configuredDefault } : {}),
    };
    writeRecord(this.host, "workspaces", "registry", data);
    this.stored = data;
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
      this.paths.push(real);
      this.save();
      return { workspace: real, added: true };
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
        }
      }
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
        registered = realpathSync(configured);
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
