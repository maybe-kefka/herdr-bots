import { existsSync, readFileSync } from "node:fs";
import { fingerprint } from "../fingerprint.js";
import { canonicalWorkspacePath } from "../workspace-identity.js";
import type { BoardImportReport, BoardImportSourceReport } from "./import-multi-types.js";
import { analyzeBoardImport, type ImportAnalysis } from "./import-multi-analyze.js";
import { cleanupAttachmentPrep, prepareAttachments, type AttachmentPrepResult } from "./import-multi-attachments.js";
import { executeDatabaseImport, type DatabaseImportResult } from "./import-multi-db.js";
import { acquireFreezeLock, readArchiveMarker, releaseFreezeLock } from "./import-multi-lock.js";
import { archiveSourceDatabase } from "./import-multi-archive.js";
import { resolveImportInputs } from "./import-multi-manifest.js";
import { randomToken, sourceFingerprintFromFiles } from "./import-multi-util.js";

interface LockHandle { readonly home: string; readonly token: string }
interface ArchiveOutcome { readonly archived: boolean; readonly backupDir: string; readonly error?: string }

export class BoardImportBlockedError extends Error {
  readonly report: BoardImportReport;
  constructor(message: string, report: BoardImportReport) {
    super(message);
    this.name = "BoardImportBlockedError";
    this.report = report;
  }
}

function blockedMessage(report: BoardImportReport): string {
  const reasons = report.blockedReasons.slice(0, 6).join("; ");
  const more = report.blockedReasons.length > 6 ? ` (+${report.blockedReasons.length - 6} more)` : "";
  return `Board import blocked: ${report.conflicts.length} conflict(s), ${report.blockedReasons.length} reason(s): ${reasons}${more}`;
}

function assertExecutable(analysis: ImportAnalysis, stage: string): void {
  if (analysis.fingerprintMismatch) throw new Error(`Import fingerprint mismatch: ${analysis.fingerprintMismatch}`);
  if (analysis.report.blocked || analysis.allConflicts.length > 0) {
    throw new BoardImportBlockedError(`${blockedMessage(analysis.report)} (${stage})`, analysis.report);
  }
}

function releaseAllLocks(handles: readonly LockHandle[]): void {
  for (const handle of handles) releaseFreezeLock(handle.home, handle.token);
}

function acquireLocks(analysis: ImportAnalysis, token: string): LockHandle[] {
  const handles: LockHandle[] = [];
  try {
    for (const source of analysis.sources) {
      if (source.completed) continue;
      const report = source.report;
      const archiveDir = source.marker?.archiveDir
        ?? (source.lockState.state !== "none" ? source.lockState.lock?.archiveDir : undefined)
        ?? source.archiveReceipt?.backup ?? undefined;
      const result = acquireFreezeLock(report.home, {
        sourceId: report.sourceId, fingerprint: report.fingerprint,
      }, token, archiveDir);
      if (!result.ok) throw new Error(`Cannot freeze source ${report.home}: ${result.reason ?? "lock failed"}`);
      handles.push({ home: report.home, token });
    }
    return handles;
  } catch (error) {
    releaseAllLocks(handles);
    throw error;
  }
}

function verifySourcesUnchanged(analysis: ImportAnalysis): void {
  for (const source of analysis.sources) {
    if (source.completed) continue;
    const report = source.report;
    if (!source.files.database || !existsSync(source.files.database)) {
      throw new Error(`Import source changed during execution: ${report.home}`);
    }
    const current = sourceFingerprintFromFiles(report.sourceId, source.files);
    if (current !== report.fingerprint) {
      throw new Error(`Import source changed during execution: ${report.home}`);
    }
  }
}

function verifyAttachmentsUnchanged(analysis: ImportAnalysis): void {
  for (const attachment of analysis.plan.attachments) {
    if (attachment.action !== "prepare" && attachment.action !== "reuse") continue;
    let stat;
    try { stat = readFileSync(attachment.sourcePath); }
    catch { throw new Error(`Source attachment disappeared during import: ${attachment.sourcePath}`); }
    if (fingerprint(stat) !== attachment.hash) {
      throw new Error(`Source attachment changed during import: ${attachment.sourcePath}`);
    }
  }
}

function planHasEntries(analysis: ImportAnalysis): boolean {
  const plan = analysis.plan;
  return plan.tasks.length > 0 || plan.taskFiles.length > 0 || plan.taskArtifacts.length > 0
    || plan.asks.length > 0 || plan.askArtifacts.length > 0 || plan.artifacts.length > 0
    || plan.activeContexts.length > 0 || plan.queue.length > 0 || plan.batches.length > 0
    || plan.workspaces.length > 0;
}

function finalSourceReports(
  analysis: ImportAnalysis, outcomes: Map<string, ArchiveOutcome>, warnings: string[],
): BoardImportSourceReport[] {
  return analysis.report.sources.map(report => {
    const source = analysis.sources.find(item => item.report.sourceId === report.sourceId);
    const outcome = outcomes.get(report.sourceId);
    if (source?.completed) {
      return { ...report, status: "archived", archived: true, pendingArchive: false,
        backupDir: outcome?.backupDir ?? report.backupDir };
    }
    if (outcome?.error) {
      warnings.push(outcome.error);
      return { ...report, status: "pending_archive", archived: false, pendingArchive: true,
        backupDir: outcome.backupDir };
    }
    return { ...report, status: "archived", archived: true, pendingArchive: false,
      backupDir: outcome?.backupDir ?? report.backupDir };
  });
}

function archiveSources(
  analysis: ImportAnalysis, targetHome: string, token: string,
): { outcomes: Map<string, ArchiveOutcome>; archived: number } {
  const outcomes = new Map<string, ArchiveOutcome>();
  let archived = 0;
  for (const source of analysis.sources) {
    const sourceId = source.report.sourceId;
    if (source.completed) {
      outcomes.set(sourceId, { archived: false, backupDir: source.report.backupDir });
      continue;
    }
    try {
      const result = archiveSourceDatabase(source, targetHome, token);
      outcomes.set(sourceId, { archived: result.archived, backupDir: result.backupDir });
      if (result.archived) archived += 1;
    } catch (error) {
      const marker = readArchiveMarker(source.report.home);
      const detail = error instanceof Error ? error.message : String(error);
      outcomes.set(sourceId, {
        archived: false, backupDir: marker?.archiveDir ?? source.report.backupDir,
        error: `Archive failed for ${sourceId}: ${detail}`,
      });
    }
  }
  return { outcomes, archived };
}

function finalReport(
  analysis: ImportAnalysis, dbResult: DatabaseImportResult, prep: AttachmentPrepResult,
  outcomes: Map<string, ArchiveOutcome>, archived: number, warnings: string[], resumed: boolean,
): BoardImportReport {
  const extraSkipped = analysis.report.planned.skipped - analysis.plan.skipped;
  const sources = finalSourceReports(analysis, outcomes, warnings);
  const counts = dbResult.closureCounts;
  return {
    ...analysis.report, dryRun: false, sources,
    conflicts: [], blocked: false, blockedReasons: [],
    target: { ...analysis.report.target, exists: true, willCreate: false, version: 3, counts, estimatedCounts: counts },
    imported: dbResult.imported, skipped: dbResult.skipped + extraSkipped, archived,
    resumed, executed: true,
    importedByTable: dbResult.importedByTable, skippedByTable: dbResult.skippedByTable,
    attachments: { total: analysis.plan.attachments.length, prepared: prep.prepared, reused: prep.reused },
    closure: { counts, attachments: analysis.plan.attachments.length },
    warnings,
  };
}

export function executeBoardImportRequest(
  targetHomeInput: string, request: { importFrom?: readonly string[]; manifest?: string; fingerprint?: string },
): BoardImportReport {
  const resolved = resolveImportInputs(request.importFrom, request.manifest);
  const targetHome = canonicalWorkspacePath(targetHomeInput);
  const preflight = analyzeBoardImport(targetHome, {
    sources: resolved.sources, fingerprint: request.fingerprint, manifestFingerprint: resolved.manifestFingerprint,
  });
  assertExecutable(preflight, "preflight");
  const token = randomToken("import");
  const handles = acquireLocks(preflight, token);
  try {
    const locked = analyzeBoardImport(targetHome, {
      sources: resolved.sources, fingerprint: request.fingerprint,
      manifestFingerprint: resolved.manifestFingerprint, ownLockToken: token,
    });
    if (locked.fingerprintMismatch) throw new Error(`Import fingerprint mismatch: ${locked.fingerprintMismatch}`);
    if (locked.fingerprint !== preflight.fingerprint) {
      throw new Error("Import source changed between preflight and freeze");
    }
    assertExecutable(locked, "locked analysis");
    verifySourcesUnchanged(locked);
    const prep = prepareAttachments(targetHome, locked.plan, token);
    let dbResult: DatabaseImportResult;
    try {
      verifySourcesUnchanged(locked);
      verifyAttachmentsUnchanged(locked);
      dbResult = planHasEntries(locked)
        ? executeDatabaseImport(targetHome, locked.plan)
        : {
          imported: 0, skipped: 0, importedByTable: {}, skippedByTable: {},
          closureCounts: locked.target.counts, receipts: 0,
        };
    } catch (error) {
      cleanupAttachmentPrep(prep);
      throw error;
    }
    const archive = archiveSources(locked, targetHome, token);
    const warnings = [...locked.report.warnings];
    const report = finalReport(locked, dbResult, prep, archive.outcomes, archive.archived, warnings,
      preflight.resumedHint || locked.resumedHint);
    return report;
  } finally {
    releaseAllLocks(handles);
  }
}

export function previewBoardImportRequest(
  targetHomeInput: string, request: { importFrom?: readonly string[]; manifest?: string; fingerprint?: string },
): BoardImportReport {
  const resolved = resolveImportInputs(request.importFrom, request.manifest);
  const targetHome = canonicalWorkspacePath(targetHomeInput);
  const analysis = analyzeBoardImport(targetHome, {
    sources: resolved.sources, fingerprint: request.fingerprint, manifestFingerprint: resolved.manifestFingerprint,
  });
  return analysis.report;
}
