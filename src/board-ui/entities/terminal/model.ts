import { baseName } from "../../shared/lib/path.js";
import { GROUP_LABELS, type TerminalView } from "./types.js";

export function terminalStateLabel(terminal: TerminalView): string {
  if (terminal.state === "live") return GROUP_LABELS[terminal.group] ?? terminal.group;
  return terminal.exitCode !== null ? `exit ${terminal.exitCode}` : terminal.state;
}

export function terminalCardMeta(terminal: TerminalView): string[] {
  const teamRun = terminal.labels.team ? `${terminal.labels.team}${terminal.labels.run ? `/${terminal.labels.run}` : ""}` : null;
  const parts = [terminal.agent ?? "-", baseName(terminal.workspace ?? terminal.cwd)];
  if (teamRun) parts.push(teamRun);
  if (terminal.labels.owner) parts.push(`owner:${terminal.labels.owner}`);
  if (!terminal.workspaceMatch) parts.push("外部终端");
  if (terminal.state !== "live") parts.push(terminal.exitCode !== null ? `exit ${terminal.exitCode}` : terminal.state);
  return parts;
}

export function terminalTreeMeta(terminal: TerminalView): string {
  const where = terminal.where ?? baseName(terminal.workspace ?? terminal.cwd);
  return [
    terminal.agent,
    where,
    terminal.turn !== null ? `turn ${terminal.turn}` : null,
    terminalStateLabel(terminal),
  ].filter(Boolean).join(" · ");
}

export interface WorkspaceTerminalRun {
  readonly key: string;
  readonly team: string;
  readonly runId: string | null;
  readonly members: TerminalView[];
  readonly leader: TerminalView;
  readonly scope: string | undefined;
}

export interface WorkspaceTerminalGroups {
  readonly runs: WorkspaceTerminalRun[];
  readonly standalone: TerminalView[];
}

function isNonSessionTerminal(terminal: TerminalView): boolean {
  const kind = terminal.labels.kind ?? terminal.kind ?? null;
  return kind === "board" || kind === "board-link" || kind === "watcher" || kind === "job";
}

function runLeader(members: TerminalView[]): TerminalView {
  const addresses = new Set(members.map(member => member.address));
  return members.find(member => member.labels.role === "leader")
    ?? members.find(member => !member.parent || !addresses.has(member.parent))
    ?? members[0];
}

function nestTeamRuns(runs: WorkspaceTerminalRun[]): WorkspaceTerminalRun[] {
  const byId = new Map(runs.filter(run => run.runId).map(run => [run.runId, run]));
  const children = new Map<WorkspaceTerminalRun, WorkspaceTerminalRun[]>();
  const roots: WorkspaceTerminalRun[] = [];
  for (const run of runs) {
    const parentId = run.members.find(member => member.labels.parent_run)?.labels.parent_run.trim();
    const parent = parentId && byId.get(parentId);
    if (!parent || parent === run) {
      roots.push(run);
      continue;
    }
    const siblings = children.get(parent) ?? [];
    siblings.push(run);
    children.set(parent, siblings);
  }

  const visited = new Set<WorkspaceTerminalRun>();
  function collect(run: WorkspaceTerminalRun, members: TerminalView[], parent?: WorkspaceTerminalRun) {
    if (visited.has(run)) return;
    visited.add(run);
    for (const member of run.members) {
      // Keep hc's actual spawning terminal when available. A detached child still belongs to its parent run.
      if (parent && member === run.leader && !parent.members.some(entry => entry.address === member.parent)) {
        members.push({ ...member, parent: parent.leader.address });
      } else {
        members.push(member);
      }
    }
    for (const child of children.get(run) ?? []) collect(child, members, run);
  }

  const result: WorkspaceTerminalRun[] = [];
  // A cycle in stale parent_run labels must not hide every member of the cycle.
  for (const run of [...roots, ...runs]) {
    if (visited.has(run)) continue;
    const members: TerminalView[] = [];
    collect(run, members);
    result.push({ ...run, members });
  }
  return result;
}

export function workspaceTerminalGroups(
  terminals: readonly TerminalView[],
  workspace: string,
): WorkspaceTerminalGroups {
  const runs = new Map<string, { team: string; runId: string | null; members: TerminalView[] }>();
  const standalone: TerminalView[] = [];
  for (const terminal of terminals) {
    if (terminal.workspace !== workspace || isNonSessionTerminal(terminal)) continue;
    const team = terminal.labels.team?.trim() ?? "";
    if (!team) {
      standalone.push(terminal);
      continue;
    }
    const rawRun = terminal.labels.run?.trim() ?? "";
    const key = `${team}::${rawRun}`;
    const entry = runs.get(key) ?? { team, runId: rawRun || null, members: [] };
    entry.members.push(terminal);
    runs.set(key, entry);
  }
  const sortedRuns = [...runs.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, entry]) => {
      const members = entry.members.sort((a, b) => a.address.localeCompare(b.address));
      const leader = runLeader(members);
      const scope = leader.labels.scope || members.find(member => member.labels.scope)?.labels.scope;
      return { key, team: entry.team, runId: entry.runId, members, leader, scope };
    });
  standalone.sort((a, b) => a.address.localeCompare(b.address));
  return { runs: nestTeamRuns(sortedRuns), standalone };
}

export function filterVisibleTerminals(
  terminals: TerminalView[],
  selectedWorkspace: string,
  scopeAll: boolean,
): TerminalView[] {
  return terminals.filter(terminal => {
    if (!scopeAll && !terminal.workspaceMatch) return false;
    if (selectedWorkspace !== "all") {
      if (terminal.workspace) return terminal.workspace === selectedWorkspace;
      return scopeAll;
    }
    return true;
  });
}


export function isManageableTerminal(terminal: TerminalView): boolean {
  if (!terminal.address || terminal.address.includes("/")) return false;
  const kind = terminal.kind ?? terminal.labels?.kind ?? null;
  return kind !== "board" && kind !== "board-link";
}

export function isFinishedTerminal(terminal: TerminalView): boolean {
  return terminal.state !== "live";
}

export function pruneTerminalSelection(selectedIds: Iterable<string>, terminals: TerminalView[]): Set<string> {
  const selectable = new Set(terminals.filter(isManageableTerminal).map(terminal => terminal.address));
  return new Set([...selectedIds].filter(id => selectable.has(id)));
}

export function selectAllFinishedTerminals(terminals: TerminalView[]): Set<string> {
  return new Set(
    terminals
      .filter(terminal => isManageableTerminal(terminal) && isFinishedTerminal(terminal))
      .map(terminal => terminal.address),
  );
}

export function selectAllCurrentTerminals(terminals: TerminalView[]): Set<string> {
  return new Set(terminals.filter(isManageableTerminal).map(terminal => terminal.address));
}

export interface BatchCleanSelectionSummary {
  total: number;
  liveCount: number;
  finishedCount: number;
  items: TerminalView[];
  excludedIds: string[];
}

export function buildBatchCleanSummary(terminals: TerminalView[], selectedIds: Iterable<string>): BatchCleanSelectionSummary {
  const byAddress = new Map(terminals.map(terminal => [terminal.address, terminal]));
  const seen = new Set<string>();
  const items: TerminalView[] = [];
  const excludedIds: string[] = [];
  for (const id of selectedIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    const terminal = byAddress.get(id);
    if (!terminal || !isManageableTerminal(terminal)) {
      excludedIds.push(id);
      continue;
    }
    items.push(terminal);
  }
  return {
    total: items.length,
    liveCount: items.filter(terminal => !isFinishedTerminal(terminal)).length,
    finishedCount: items.filter(isFinishedTerminal).length,
    items,
    excludedIds,
  };
}

export interface BatchCleanResultItemLike {
  id: string;
  address?: string;
  name?: string | null;
  ok: boolean;
  error?: string;
  stage?: string;
  operation?: string;
  initialState?: string;
}

export interface BatchCleanResponseLike {
  ok: boolean;
  total: number;
  succeeded: number;
  failed: number;
  live?: number;
  finished?: number;
  results: BatchCleanResultItemLike[];
}

export interface BatchCleanFailure {
  id: string;
  label: string;
  reason: string;
  stage: string | null;
}

export interface BatchCleanOutcomeSummary {
  ok: boolean;
  total: number;
  succeeded: number;
  failed: number;
  message: string;
  failures: BatchCleanFailure[];
  succeededIds: string[];
  failedIds: string[];
}

export function summarizeBatchCleanResult(response: BatchCleanResponseLike): BatchCleanOutcomeSummary {
  const succeededIds = response.results.filter(result => result.ok).map(result => result.id);
  const failedResults = response.results.filter(result => !result.ok);
  const failures: BatchCleanFailure[] = failedResults.map(result => ({
    id: result.id,
    label: result.name || result.address || result.id,
    reason: result.error || "清理失败",
    stage: result.stage ?? null,
  }));
  const total = typeof response.total === "number" ? response.total : response.results.length;
  const succeeded = typeof response.succeeded === "number" ? response.succeeded : succeededIds.length;
  const failed = typeof response.failed === "number" ? response.failed : failures.length;
  const message = failed === 0
    ? `已清理 ${succeeded} 个终端`
    : `已清理 ${succeeded} 个终端，${failed} 个失败`;
  return {
    ok: Boolean(response.ok) && failed === 0,
    total,
    succeeded,
    failed,
    message,
    failures,
    succeededIds,
    failedIds: failures.map(failure => failure.id),
  };
}


export interface BatchCleanRequestResult {
  ok: boolean;
  outcome?: BatchCleanOutcomeSummary;
  error?: string;
}

export async function runBatchCleanRequest(
  ids: string[],
  request: (ids: string[]) => Promise<BatchCleanResponseLike>,
): Promise<BatchCleanRequestResult> {
  try {
    const response = await request(ids);
    return { ok: true, outcome: summarizeBatchCleanResult(response) };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
