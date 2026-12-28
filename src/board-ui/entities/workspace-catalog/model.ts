import type { WorkspaceCatalogIssue, WorkspaceCatalogPayload } from "../../shared/api/endpoints.js";
import type {
  CatalogLoadStatus, CatalogTarget, CatalogTargetEntry, CatalogWorktreeOption,
} from "./types.js";

export interface WorkspaceCatalogState {
  readonly home: string | null;
  readonly seq: number;
  readonly status: CatalogLoadStatus;
  readonly catalog: WorkspaceCatalogPayload | null;
  readonly error: string | null;
}

export function idleCatalogState(home: string | null = null): WorkspaceCatalogState {
  return { home, seq: 0, status: home ? "loading" : "idle", catalog: null, error: null };
}

export function beginCatalogLoad(
  state: WorkspaceCatalogState, home: string, seq: number,
): WorkspaceCatalogState {
  return {
    home,
    seq,
    status: "loading",
    catalog: state.home === home ? state.catalog : null,
    error: null,
  };
}

export function succeedCatalogLoad(
  state: WorkspaceCatalogState,
  home: string,
  seq: number,
  catalog: WorkspaceCatalogPayload,
): WorkspaceCatalogState {
  if (state.home !== home || state.seq !== seq) return state;
  return { home, seq, status: "ready", catalog, error: null };
}

export function failCatalogLoad(
  state: WorkspaceCatalogState,
  home: string,
  seq: number,
  error: string,
): WorkspaceCatalogState {
  if (state.home !== home || state.seq !== seq) return state;
  return { home, seq, status: "error", catalog: null, error };
}

export function targetKey(target: CatalogTarget): string {
  return target.kind === "bot" ? `bot:${target.bot}` : `team:${target.team}`;
}

export function sameCatalogTarget(left: CatalogTarget | null, right: CatalogTarget | null): boolean {
  if (!left || !right) return false;
  return targetKey(left) === targetKey(right);
}

export function targetLabel(target: CatalogTarget): string {
  return target.kind === "bot" ? `Bot ${target.bot}` : `Team ${target.team}`;
}

function teamMode(team: WorkspaceCatalogPayload["teams"][number]): "ro" | "rw" {
  const leaderRole = team.roles.find(role => role.name === team.leader);
  return leaderRole?.mode ?? "rw";
}

function teamTooltip(team: WorkspaceCatalogPayload["teams"][number]): string {
  const meta = `leader: ${team.leader} · ${team.roles.length} 个角色`;
  const description = team.description.trim();
  return description ? `${description} (${meta})` : meta;
}

export function catalogTargets(payload: WorkspaceCatalogPayload | null): CatalogTargetEntry[] {
  if (!payload) return [];
  const entries: CatalogTargetEntry[] = [];
  for (const bot of payload.bots) {
    entries.push({
      kind: "bot",
      key: `bot:${bot.name}`,
      name: bot.name,
      description: bot.description,
      mode: bot.mode,
      source: bot.source,
      spawn: bot.spawn,
      tooltip: bot.description.trim() || "无简介",
      target: { kind: "bot", bot: bot.name },
    });
  }
  for (const team of payload.teams) {
    entries.push({
      kind: "team",
      key: `team:${team.name}`,
      name: team.name,
      description: team.description,
      mode: teamMode(team),
      leader: team.leader,
      roles: team.roles,
      tooltip: teamTooltip(team),
      target: { kind: "team", team: team.name },
    });
  }
  return entries;
}

export function catalogPresets(payload: WorkspaceCatalogPayload | null): string[] {
  if (!payload) return [];
  const result: string[] = [];
  const seen = new Set<string>();
  for (const raw of payload.launches) {
    if (typeof raw !== "string") continue;
    const name = raw.trim();
    if (!name || seen.has(name)) continue;
    seen.add(name);
    result.push(name);
  }
  return result;
}

function fallbackLabel(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).pop() ?? path;
}

export function catalogWorktreeOptions(payload: WorkspaceCatalogPayload | null): CatalogWorktreeOption[] {
  if (!payload) return [];
  const root = payload.home;
  const prefix = root.endsWith("/") || root.endsWith("\\") ? root : `${root}/`;
  let rootOption: CatalogWorktreeOption | null = null;
  const worktrees: CatalogWorktreeOption[] = [];
  const seen = new Set<string>();
  for (const raw of payload.worktrees) {
    if (typeof raw !== "string" || !raw || seen.has(raw)) continue;
    seen.add(raw);
    if (raw === root) {
      rootOption = { path: raw, label: "工作区根", kind: "root" };
      continue;
    }
    const label = raw.startsWith(prefix) ? raw.slice(prefix.length) : fallbackLabel(raw);
    worktrees.push({ path: raw, label, kind: "worktree" });
  }
  return rootOption ? [rootOption, ...worktrees] : worktrees;
}

export function catalogIssues(payload: WorkspaceCatalogPayload | null): WorkspaceCatalogIssue[] {
  return payload?.issues ? [...payload.issues] : [];
}

export interface CatalogListState {
  readonly phase: "idle" | "loading" | "ready" | "error";
  readonly message: string | null;
  readonly targets: CatalogTargetEntry[];
  readonly presets: string[];
  readonly worktrees: CatalogWorktreeOption[];
  readonly issues: WorkspaceCatalogIssue[];
  readonly emptyTargets: boolean;
  readonly refreshing: boolean;
}

export function catalogListState(input: {
  status: CatalogLoadStatus;
  error?: string | null;
  catalog: WorkspaceCatalogPayload | null;
}): CatalogListState {
  const empty = { targets: [], presets: [], worktrees: [], issues: [], emptyTargets: true, refreshing: false };
  if (input.status === "error") {
    return {
      phase: "error",
      message: input.error?.trim() || "工作区清单读取失败",
      ...empty,
    };
  }
  if (input.status === "idle") {
    return { phase: "idle", message: "未选择工作区", ...empty };
  }
  if (!input.catalog) {
    return { phase: "loading", message: "正在读取工作区清单…", ...empty };
  }
  const targets = catalogTargets(input.catalog);
  return {
    phase: "ready",
    message: null,
    targets,
    presets: catalogPresets(input.catalog),
    worktrees: catalogWorktreeOptions(input.catalog),
    issues: catalogIssues(input.catalog),
    emptyTargets: targets.length === 0,
    refreshing: input.status === "loading",
  };
}
