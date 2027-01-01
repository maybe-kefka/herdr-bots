import type { TaskRecord } from "@herdr-bots/protocol/tasks";
import type { BoardArtifact } from "../../model/records.js";

export interface BoardImportConflict {
  readonly kind: string;
  readonly source: string;
  readonly id?: string;
  readonly detail: string;
  readonly table?: string;
  readonly scope?: { readonly kind: string; readonly id: string };
  readonly name?: string;
  readonly existing?: { readonly source: string; readonly id: string };
  readonly incoming?: { readonly source: string; readonly id: string };
  readonly suggestion?: string;
}

export interface BoardImportSourceWorkspace {
  readonly path: string;
  readonly workspaceId: string;
  readonly storedId: string;
  readonly registered: boolean;
}

export interface BoardImportActiveTask {
  readonly kind: "task" | "board" | "delivery_holder" | "lock";
  readonly taskId?: string;
  readonly status?: string;
  readonly ownerTerminalId?: string | null;
  readonly roles?: readonly {
    readonly role: string;
    readonly id: string;
    readonly name: string;
    readonly terminalId: string | null;
    readonly status?: string;
  }[];
  readonly pid?: number;
  readonly path?: string;
  readonly detail?: string;
}

export interface BoardImportQueueIssue {
  readonly kind: "delivery_queue" | "ask" | "task";
  readonly id: string;
  readonly status: string;
  readonly detail?: string;
}

export interface BoardImportMissingFile {
  readonly taskId: string;
  readonly storageName: string;
  readonly path: string;
  readonly detail: string;
}

export interface BoardImportSourceReport {
  readonly input: string;
  readonly home: string;
  readonly sourceId: string;
  readonly database: string;
  readonly fingerprint: string;
  readonly version: number | null;
  readonly status: "ready" | "blocked" | "archived" | "pending_archive" | "missing";
  readonly counts: Record<string, number>;
  readonly scopeCounts: BoardImportScopeCounts;
  readonly workspaces: readonly BoardImportSourceWorkspace[];
  readonly activeTerminals: readonly BoardImportActiveTask[];
  readonly activeTaskContexts: readonly Record<string, unknown>[];
  readonly inflightQueue: readonly BoardImportQueueIssue[];
  readonly unknownDeliveries: readonly BoardImportQueueIssue[];
  readonly taskFiles: { readonly total: number; readonly upload: number; readonly missing: readonly BoardImportMissingFile[] };
  readonly deliveryBatches: number;
  readonly conflicts: readonly BoardImportConflict[];
  readonly blockedReasons: readonly string[];
  readonly archived: boolean;
  readonly backupDir: string;
  readonly completed: boolean;
  readonly pendingArchive: boolean;
  readonly staleLock: boolean;
}

export interface BoardImportScopeCounts {
  readonly workspace: { readonly asks: number; readonly artifacts: number };
  readonly task: { readonly asks: number; readonly artifacts: number; readonly files: number };
}

export interface BoardImportImpactRow {
  readonly sourceId: string;
  readonly sourceHome: string;
  readonly path: string;
  readonly workspaceId: string;
  readonly registered: boolean;
  readonly tasks: number;
  readonly asks: number;
  readonly artifacts: number;
  readonly files: number;
}

export interface BoardImportReport {
  readonly kind: "board-multi-import";
  readonly database: string;
  readonly targetHome: string;
  readonly dryRun: boolean;
  readonly sources: readonly BoardImportSourceReport[];
  readonly fingerprint: string;
  readonly conflicts: readonly BoardImportConflict[];
  readonly blocked: boolean;
  readonly blockedReasons: readonly string[];
  readonly globalInboxScopeImpact: {
    readonly note: string;
    readonly workspaces: readonly BoardImportImpactRow[];
  };
  readonly target: {
    readonly database: string;
    readonly exists: boolean;
    readonly willCreate: boolean;
    readonly version: number | null;
    readonly counts: Record<string, number>;
    readonly estimatedCounts: Record<string, number>;
    readonly workspaces: readonly { readonly id: string; readonly path: string; readonly registered: boolean }[];
  };
  readonly planned: {
    readonly inserted: number;
    readonly skipped: number;
    readonly byTable: Record<string, { readonly insert: number; readonly skipped: number }>;
  };
  readonly imported: number;
  readonly skipped: number;
  readonly archived: number;
  readonly resumed: boolean;
  readonly executed: boolean;
  readonly importedByTable: Record<string, number>;
  readonly skippedByTable: Record<string, number>;
  readonly attachments: { readonly total: number; readonly prepared: number; readonly reused: number };
  readonly closure: { readonly counts: Record<string, number>; readonly attachments: number };
  readonly warnings: readonly string[];
}

export interface TaskRowSource {
  readonly id: string;
  readonly workspaceId: string;
  readonly workspacePath: string;
  readonly task: TaskRecord;
  readonly revision: number;
  readonly hash: string;
}

export interface TaskFileSource {
  readonly taskId: string;
  readonly storageName: string;
  readonly kind: "upload" | "reference";
  readonly eventId: string | null;
  readonly displayName: string | null;
  readonly mime: string | null;
  readonly position: number;
  readonly hash: string;
}

export interface TaskArtifactSource {
  readonly taskId: string;
  readonly artifactId: string;
  readonly hash: string;
}

export interface AskRowSource {
  readonly id: string;
  readonly scopeKind: "workspace" | "task";
  readonly scopeId: string;
  readonly status: "open" | "answered";
  readonly askerRoleId: string | null;
  readonly askedEpoch: number | null;
  readonly replyTo: string | null;
  readonly createdAt: string;
  readonly answeredAt: string | null;
  readonly updatedAt: string | null;
  readonly fields: string;
  readonly answers: string | null;
  readonly delivery: string;
  readonly data: string;
  readonly hash: string;
}

export interface AskArtifactSource {
  readonly askId: string;
  readonly artifactId: string;
  readonly hash: string;
}

export interface ArtifactRowSource {
  readonly artifact: BoardArtifact;
  readonly scopeKind: "workspace" | "task";
  readonly scopeId: string;
  readonly home: string;
  readonly hash: string;
}

export interface ActiveContextSource {
  readonly id: string;
  readonly data: string;
  readonly hash: string;
}

export interface QueueRowSource {
  readonly seq: number;
  readonly id: string;
  readonly data: string;
  readonly target: string;
  readonly status: string;
  readonly hash: string;
}

export interface BatchRowSource {
  readonly headId: string;
  readonly digest: string;
  readonly taskId: string;
  readonly ownerEpoch: number;
  readonly target: string;
  readonly members: string;
  readonly hash: string;
}

interface DatasetRecordMaps {
  readonly tasks: Map<string, TaskRowSource>;
  readonly taskFiles: Map<string, TaskFileSource>;
  readonly taskArtifacts: Map<string, TaskArtifactSource>;
  readonly asks: Map<string, AskRowSource>;
  readonly askArtifacts: Map<string, AskArtifactSource>;
  readonly artifacts: Map<string, ArtifactRowSource>;
  readonly activeContexts: Map<string, ActiveContextSource>;
  readonly queue: Map<string, QueueRowSource>;
  readonly batches: Map<string, BatchRowSource>;
}

export interface SourceDataset extends DatasetRecordMaps {
  readonly sourceId: string;
  readonly home: string;
  readonly database: string;
  readonly fingerprint: string;
  readonly version: number | null;
  readonly workspaces: Map<string, { id: string; canonicalPath: string; storedId: string; registered: boolean; createdAt: string; updatedAt: string }>;
  readonly workspaceById: Map<string, { id: string; canonicalPath: string; storedId: string; registered: boolean; createdAt: string; updatedAt: string }>;
  readonly counts: Record<string, number>;
  readonly scopeCounts: BoardImportScopeCounts;
  readonly conflicts: BoardImportConflict[];
}

export interface TargetDataset extends DatasetRecordMaps {
  readonly exists: boolean;
  readonly version: number | null;
  readonly workspaces: Map<string, { id: string; canonicalPath: string; registered: boolean }>;
  readonly workspaceById: Map<string, { id: string; canonicalPath: string; registered: boolean }>;
  readonly receipts: Map<string, string>;
  readonly archiveReceipts: Map<string, { hash: string; backup: string }>;
  readonly counts: Record<string, number>;
  readonly conflicts: BoardImportConflict[];
}
