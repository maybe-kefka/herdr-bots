import type { AssetScope } from "@herdr-bots/protocol/asset-scope";
import type { TaskActor, TaskRecord } from "@herdr-bots/protocol/tasks";
import type { TaskAttachmentMime } from "@herdr-bots/protocol/task-attachments";
import type { BoardField, BoardItem } from "@herdr-bots/protocol/types";
import type { ArtifactReferences } from "../../model/errors.js";
import type { BoardArtifact } from "../../model/records.js";
import type { PreparedTaskAttachment } from "../files/attachments.js";

export interface AskProjection {
  readonly askerRoleId: string;
  readonly askedEpoch: number;
  readonly askerName: string;
  readonly defaultReplyTo: string | null;
}

export interface TaskCapabilityHooks {
  authorizeAsk(task: TaskRecord, actor: TaskActor): AskProjection;
  authorizeArtifacts(task: TaskRecord, actor: TaskActor): void;
  onAskOpened(task: TaskRecord, item: BoardItem, projection: AskProjection): TaskRecord;
  onAskAnswered(taskId: string, item: BoardItem): TaskRecord;
  onTaskArtifactsChanged(taskId: string, artifactIds: readonly string[]): TaskRecord;
}

export interface WorkspaceCapabilityBinding {
  readonly home: string;
  readonly workspaceId: string;
  readonly env?: NodeJS.ProcessEnv;
}

export interface TaskCapabilityBinding {
  readonly home: string;
  readonly taskId: string;
  readonly actor: TaskActor;
  readonly env?: NodeJS.ProcessEnv;
  readonly hooks: TaskCapabilityHooks;
}

export interface AskCreateInput {
  readonly title: string;
  readonly summary?: string;
  readonly scope?: string | null;
  readonly replyTo?: string | null;
  readonly fields?: readonly BoardField[];
  readonly files?: readonly string[];
  readonly artifacts?: readonly string[];
  readonly cwd?: string;
  readonly env?: NodeJS.ProcessEnv;
}

export interface AskAnswerOptions {
  readonly noSend?: boolean;
}

export interface AskAnswerOutcome {
  readonly item: BoardItem;
  readonly task: TaskRecord | null;
}

export interface ScopedAsks {
  create(input: AskCreateInput): BoardItem;
  answer(id: string, rawAnswers: unknown, options?: AskAnswerOptions): AskAnswerOutcome;
  list(): BoardItem[];
  read(id: string): BoardItem;
}

export interface TaskAsks extends Omit<ScopedAsks, "create"> {
  create(input: AskCreateInput): { item: BoardItem; task: TaskRecord };
}

export interface ArtifactAddInput {
  readonly target: string;
  readonly name?: string | null;
  readonly title?: string | null;
  readonly scope?: string | null;
  readonly entry?: string | null;
  readonly cwd?: string;
}

export interface ArtifactAddOutcome {
  readonly artifact: BoardArtifact;
  readonly created: boolean;
  readonly updated: boolean;
}

export interface ScopedArtifacts {
  add(input: ArtifactAddInput): ArtifactAddOutcome;
  read(id: string): BoardArtifact;
  list(): BoardArtifact[];
  remove(id: string): BoardArtifact;
  references(id: string): ArtifactReferences;
}

export interface TaskArtifacts extends ScopedArtifacts {
  link(id: string): BoardArtifact;
  unlink(id: string): BoardArtifact;
  linked(): string[];
}

export interface TaskFileRead {
  readonly data: Buffer;
  readonly mime: TaskAttachmentMime;
}

export interface TaskFilesCapability {
  prepare(raw: unknown, kind?: "task" | "followup"): PreparedTaskAttachment[];
  read(storageName: string): TaskFileRead;
}

export interface WorkspaceCapabilities {
  readonly scope: Extract<AssetScope, { kind: "workspace" }>;
  readonly asks: ScopedAsks;
  readonly artifacts: ScopedArtifacts;
}

export interface TaskCapabilities {
  readonly scope: Extract<AssetScope, { kind: "task" }>;
  readonly asks: TaskAsks;
  readonly artifacts: TaskArtifacts;
  readonly files: TaskFilesCapability;
}

export interface Collaboration {
  readonly home: string;
  workspace(workspaceId?: string): WorkspaceCapabilities;
  task(taskId: string, actor: TaskActor): TaskCapabilities;
}
