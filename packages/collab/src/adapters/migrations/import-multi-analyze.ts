import { boardPaths } from "../paths.js";
import { canonicalWorkspacePath } from "../workspace-identity.js";
import type {
  BoardImportConflict, BoardImportImpactRow, BoardImportReport, BoardImportSourceReport, TargetDataset,
} from "./import-multi-types.js";
import {
  addConflict, combinedImportFingerprint, conflict,
} from "./import-multi-util.js";
import { analyzeSource, type SourceAnalysis } from "./import-multi-source.js";
import { readTargetDataset } from "./import-multi-target.js";
import { buildPlanData, type PlanData } from "./import-multi-plan.js";

interface AnalyzeImportOptions {
  readonly sources: readonly string[];
  readonly fingerprint?: string;
  readonly manifestFingerprint?: string;
  readonly ownLockToken?: string;
}

export interface ImportAnalysis {
  readonly targetHome: string;
  readonly target: TargetDataset;
  readonly sources: readonly SourceAnalysis[];
  readonly plan: PlanData;
  readonly fingerprint: string;
  readonly report: BoardImportReport;
  readonly fingerprintMismatch: string | null;
  readonly allConflicts: readonly BoardImportConflict[];
  readonly resumedHint: boolean;
}

const IMPACT_NOTE = "Independent workspace databases do not enter the host global inbox merely by registration; they stay separate until imported explicitly with board migrate --import-from/--manifest.";

function impactRowsFor(source: SourceAnalysis): BoardImportImpactRow[] {
  const dataset = source.dataset;
  const report = source.report;
  if (!dataset) {
    return report.workspaces.map(workspace => ({
      sourceId: report.sourceId, sourceHome: report.home, path: workspace.path, workspaceId: workspace.workspaceId,
      registered: workspace.registered, tasks: 0, asks: 0, artifacts: 0, files: 0,
    }));
  }
  const workspaceIdByPath = new Map<string, string>();
  for (const workspace of dataset.workspaces.values()) workspaceIdByPath.set(workspace.canonicalPath, workspace.id);
  const tasksByPath = new Map<string, number>();
  for (const task of dataset.tasks.values()) {
    tasksByPath.set(task.workspacePath, (tasksByPath.get(task.workspacePath) ?? 0) + 1);
  }
  const asksByPath = new Map<string, number>();
  for (const ask of dataset.asks.values()) {
    let path: string | undefined;
    if (ask.scopeKind === "task") path = dataset.tasks.get(ask.scopeId)?.workspacePath;
    else path = dataset.workspaceById.get(ask.scopeId)?.canonicalPath;
    if (path) asksByPath.set(path, (asksByPath.get(path) ?? 0) + 1);
  }
  const artifactsByPath = new Map<string, number>();
  for (const artifact of dataset.artifacts.values()) {
    artifactsByPath.set(artifact.home, (artifactsByPath.get(artifact.home) ?? 0) + 1);
  }
  const filesByPath = new Map<string, number>();
  for (const file of dataset.taskFiles.values()) {
    const path = dataset.tasks.get(file.taskId)?.workspacePath;
    if (path) filesByPath.set(path, (filesByPath.get(path) ?? 0) + 1);
  }
  return [...dataset.workspaces.values()].map(workspace => ({
    sourceId: report.sourceId, sourceHome: report.home, path: workspace.canonicalPath,
    workspaceId: workspaceIdByPath.get(workspace.canonicalPath) ?? workspace.id, registered: workspace.registered,
    tasks: tasksByPath.get(workspace.canonicalPath) ?? 0, asks: asksByPath.get(workspace.canonicalPath) ?? 0,
    artifacts: artifactsByPath.get(workspace.canonicalPath) ?? 0, files: filesByPath.get(workspace.canonicalPath) ?? 0,
  }));
}

function blockedReasonsFrom(
  sourceReports: readonly BoardImportSourceReport[],
  conflicts: readonly BoardImportConflict[], fingerprintMismatch: string | null,
): string[] {
  const reasons: string[] = [];
  const add = (reason: string) => { if (!reasons.includes(reason)) reasons.push(reason); };
  for (const report of sourceReports) for (const reason of report.blockedReasons) add(reason);
  for (const item of conflicts) add(`${item.kind}:${item.source}${item.id ? `:${item.id}` : ""}:${item.detail}`);
  if (fingerprintMismatch) add(`fingerprint_mismatch:${fingerprintMismatch}`);
  return reasons;
}

function estimatedTargetCounts(
  target: TargetDataset, targetExists: boolean, plan: PlanData, sources: readonly SourceAnalysis[],
): Record<string, number> {
  const estimated = { ...target.counts };
  for (const [table, count] of Object.entries(plan.physicalInserted)) {
    estimated[table] = (estimated[table] ?? 0) + count;
  }
  if (!targetExists) estimated.registry = (estimated.registry ?? 0) + 1;
  let receiptCount = 0;
  for (const entries of [plan.tasks, plan.taskFiles, plan.taskArtifacts, plan.asks, plan.askArtifacts,
    plan.artifacts, plan.activeContexts, plan.queue, plan.batches]) {
    for (const entry of entries) {
      if (entry.action !== "insert") continue;
      receiptCount += entry.contributors.length;
    }
  }
  estimated.legacy_imports = (estimated.legacy_imports ?? 0) + receiptCount;
  const archiveCount = sources.filter(source => !source.completed && (source.pendingArchive || source.dataset !== null)).length;
  estimated.legacy_archive = (estimated.legacy_archive ?? 0) + archiveCount;
  return estimated;
}

function completedSourceSkipped(target: TargetDataset, sources: readonly SourceAnalysis[]): number {
  let count = 0;
  for (const source of sources) {
    if (!source.completed) continue;
    const prefix = `import:${source.report.sourceId}:`;
    for (const key of target.receipts.keys()) if (key.startsWith(prefix)) count += 1;
  }
  return count;
}

export function analyzeBoardImport(targetHomeInput: string, options: AnalyzeImportOptions): ImportAnalysis {
  if (options.sources.length === 0) throw new Error("No import sources provided");
  const targetHome = canonicalWorkspacePath(targetHomeInput);
  const target = readTargetDataset(targetHome);
  const sources = options.sources.map(input => analyzeSource(input, target, options.ownLockToken));
  const combined = combinedImportFingerprint(sources.map(source => ({
    sourceId: source.report.sourceId, fingerprint: source.report.fingerprint,
  })));
  const mismatchParts: string[] = [];
  if (options.fingerprint !== undefined && options.fingerprint !== combined) {
    mismatchParts.push(`--fingerprint ${options.fingerprint} does not match combined fingerprint ${combined}`);
  }
  if (options.manifestFingerprint !== undefined && options.manifestFingerprint !== combined) {
    mismatchParts.push(`manifest fingerprint ${options.manifestFingerprint} does not match combined fingerprint ${combined}`);
  }
  const fingerprintMismatch = mismatchParts.length ? mismatchParts.join("; ") : null;
  const allConflicts: BoardImportConflict[] = [];
  for (const item of target.conflicts) addConflict(allConflicts, item);
  for (const source of sources) for (const item of source.report.conflicts) addConflict(allConflicts, item);
  if (fingerprintMismatch) {
    addConflict(allConflicts, conflict("options", "fingerprint_mismatch", fingerprintMismatch));
  }
  const pushConflict = (item: BoardImportConflict) => addConflict(allConflicts, item);
  const plan = buildPlanData(targetHome, target, sources, pushConflict);
  const finalSourceReports = sources.map(source => {
    const sourceConflicts = allConflicts.filter(item => item.source === source.report.sourceId);
    const merged: BoardImportConflict[] = [];
    for (const item of sourceConflicts) addConflict(merged, item);
    const blocked = merged.length > 0 || source.report.blockedReasons.length > 0;
    const status: BoardImportSourceReport["status"] = source.completed ? "archived"
      : source.pendingArchive ? (blocked ? "blocked" : "pending_archive")
        : source.report.status === "missing" ? "missing" : blocked ? "blocked" : "ready";
    return { ...source.report, conflicts: merged, status };
  });
  const extraSkipped = completedSourceSkipped(target, sources);
  const blockedReasons = blockedReasonsFrom(finalSourceReports, allConflicts, fingerprintMismatch);
  const blocked = allConflicts.length > 0 || blockedReasons.length > 0;
  const impact: BoardImportImpactRow[] = [];
  for (const source of sources) impact.push(...impactRowsFor(source));
  const { database: databasePath } = boardPaths(targetHome);
  const byTable = plan.byTable;
  const report: BoardImportReport = {
    kind: "board-multi-import", database: databasePath, targetHome, dryRun: true,
    sources: finalSourceReports, fingerprint: combined, conflicts: allConflicts, blocked, blockedReasons,
    globalInboxScopeImpact: { note: IMPACT_NOTE, workspaces: impact },
    target: {
      database: databasePath, exists: target.exists, willCreate: !target.exists, version: target.version,
      counts: target.counts, estimatedCounts: estimatedTargetCounts(target, target.exists, plan, sources),
      workspaces: [...target.workspaces.values()].map(row => ({ id: row.id, path: row.canonicalPath, registered: row.registered })),
    },
    planned: { inserted: plan.inserted, skipped: plan.skipped + extraSkipped, byTable },
    imported: 0, skipped: 0, archived: 0, resumed: false, executed: false,
    importedByTable: {}, skippedByTable: {},
    attachments: {
      total: plan.attachments.length,
      prepared: plan.attachments.filter(attachment => attachment.action === "prepare").length,
      reused: plan.attachments.filter(attachment => attachment.action === "reuse").length,
    },
    closure: { counts: target.counts, attachments: 0 },
    warnings: [],
  };
  const resumedHint = sources.some(source => source.report.staleLock || source.pendingArchive
    || source.completed || source.report.status === "pending_archive")
    || plan.skipped > 0 || plan.attachments.some(attachment => attachment.action === "reuse") || extraSkipped > 0;
  return { targetHome, target, sources, plan, fingerprint: combined, report, fingerprintMismatch, allConflicts, resumedHint };
}
