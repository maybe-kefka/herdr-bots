// 文件视图 UI 状态持久化：只保存各 home 的展开路径与上次工作区，绝不写入文件内容。
export const FS_UI_STORAGE_KEY = "herdr-bots.board.fs-ui.v1";
export const FS_UI_STORAGE_LEGACY_KEYS = ["boardskill.fsui.v1"] as const;
export const FS_UI_STORAGE_VERSION = 1 as const;
const MAX_PATH_LENGTH = 4096;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export interface FsHomeUiState {
  readonly expandedPaths: readonly string[];
}

export interface FsPersistedUiState {
  readonly version: typeof FS_UI_STORAGE_VERSION;
  readonly lastWorkspace: string | null;
  readonly homes: Readonly<Record<string, FsHomeUiState>>;
}

function emptyState(): FsPersistedUiState {
  return { version: FS_UI_STORAGE_VERSION, lastWorkspace: null, homes: {} };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function safePath(value: unknown): string | null {
  if (typeof value !== "string" || !value || value.length > MAX_PATH_LENGTH) return null;
  if (value.includes("\0") || value.includes("\\") || value.startsWith("/") || /^[A-Za-z]:/.test(value)) return null;
  const segments = value.split("/");
  if (segments.some(segment => !segment || segment === "." || segment === "..")) return null;
  return value;
}

function parentPath(path: string): string {
  const index = path.lastIndexOf("/");
  return index < 0 ? "" : path.slice(0, index);
}

export function sanitizeExpandedPaths(paths: unknown): string[] {
  if (!Array.isArray(paths)) return [];
  const valid = new Set<string>();
  for (const item of paths) {
    const path = safePath(item);
    if (path) valid.add(path);
  }
  const kept: string[] = [];
  for (const path of valid) {
    const parent = parentPath(path);
    if (parent && !valid.has(parent)) continue;
    kept.push(path);
  }
  return kept.sort();
}

export function defaultUiStorage(): StorageLike | null {
  try {
    const scope = globalThis as unknown as { localStorage?: StorageLike };
    return scope.localStorage ?? null;
  } catch {
    return null;
  }
}

function parseStored(raw: string | null): FsPersistedUiState {
  if (!raw) return emptyState();
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return emptyState();
  }
  if (!isRecord(parsed) || parsed.version !== FS_UI_STORAGE_VERSION) return emptyState();
  const lastWorkspace = typeof parsed.lastWorkspace === "string" &&
    parsed.lastWorkspace && parsed.lastWorkspace.length <= MAX_PATH_LENGTH && !parsed.lastWorkspace.includes("\0")
    ? parsed.lastWorkspace
    : null;
  const homes: Record<string, FsHomeUiState> = {};
  if (isRecord(parsed.homes)) {
    for (const [home, value] of Object.entries(parsed.homes)) {
      if (!home || home.length > MAX_PATH_LENGTH || home.includes("\0") || !isRecord(value)) continue;
      homes[home] = { expandedPaths: sanitizeExpandedPaths(value.expandedPaths) };
    }
  }
  return { version: FS_UI_STORAGE_VERSION, lastWorkspace, homes };
}

function readPersistedRaw(storage: StorageLike): string | null {
  const current = storage.getItem(FS_UI_STORAGE_KEY);
  if (current !== null) return current;
  for (const legacyKey of FS_UI_STORAGE_LEGACY_KEYS) {
    const legacyRaw = storage.getItem(legacyKey);
    if (legacyRaw === null) continue;
    try {
      storage.setItem(FS_UI_STORAGE_KEY, legacyRaw);
      storage.removeItem?.(legacyKey);
    } catch {
      // 迁移写入失败时仍返回旧数据，下次保存重试。
    }
    return legacyRaw;
  }
  return null;
}

export function loadFsUiState(storage: StorageLike | null): FsPersistedUiState {
  if (!storage) return emptyState();
  try {
    return parseStored(readPersistedRaw(storage));
  } catch {
    return emptyState();
  }
}

export function saveFsUiState(storage: StorageLike | null, state: FsPersistedUiState): boolean {
  if (!storage) return false;
  const homes: Record<string, FsHomeUiState> = {};
  for (const [home, value] of Object.entries(state.homes ?? {})) {
    if (!home || home.length > MAX_PATH_LENGTH || home.includes("\0")) continue;
    const expandedPaths = sanitizeExpandedPaths(value?.expandedPaths);
    if (expandedPaths.length > 0) homes[home] = { expandedPaths };
  }
  const lastWorkspace = typeof state.lastWorkspace === "string" && state.lastWorkspace &&
    state.lastWorkspace.length <= MAX_PATH_LENGTH && !state.lastWorkspace.includes("\0")
    ? state.lastWorkspace
    : null;
  const payload: FsPersistedUiState = {
    version: FS_UI_STORAGE_VERSION,
    lastWorkspace,
    homes,
  };
  try {
    storage.setItem(FS_UI_STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

function samePaths(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

export function loadHomeExpandedPaths(storage: StorageLike | null, home: string): string[] {
  if (!home) return [];
  const state = loadFsUiState(storage);
  return [...(state.homes[home]?.expandedPaths ?? [])];
}

export function saveHomeExpandedPaths(storage: StorageLike | null, home: string, paths: readonly string[]): boolean {
  if (!storage || !home || home.length > MAX_PATH_LENGTH || home.includes("\0")) return false;
  const current = loadFsUiState(storage);
  const sanitized = sanitizeExpandedPaths(paths);
  const previous = current.homes[home]?.expandedPaths ?? [];
  if (samePaths(previous, sanitized)) return false;
  const homes: Record<string, FsHomeUiState> = { ...current.homes };
  if (sanitized.length > 0) homes[home] = { expandedPaths: sanitized };
  else delete homes[home];
  return saveFsUiState(storage, { ...current, homes });
}

export function loadLastWorkspace(storage: StorageLike | null): string | null {
  return loadFsUiState(storage).lastWorkspace;
}

export function saveLastWorkspace(storage: StorageLike | null, workspace: string | null): boolean {
  if (!storage) return false;
  const current = loadFsUiState(storage);
  const next = typeof workspace === "string" && workspace &&
    workspace.length <= MAX_PATH_LENGTH && !workspace.includes("\0")
    ? workspace
    : null;
  if (current.lastWorkspace === next) return false;
  return saveFsUiState(storage, { ...current, lastWorkspace: next });
}

export function resolveLastWorkspace(storage: StorageLike | null, available: readonly string[]): string | null {
  const saved = loadLastWorkspace(storage);
  if (!saved) return null;
  if (saved === "all") return "all";
  return available.includes(saved) ? saved : null;
}
