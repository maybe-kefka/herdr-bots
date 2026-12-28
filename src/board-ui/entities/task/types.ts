import type { TaskRecord } from "../../../board/shared/tasks.js";
import type { TaskHandlerEntry } from "../../../board/shared/task-handlers.js";

export type {
  TaskMessageEvent, TaskOwnerRole, TaskRecord, TaskRole, TaskStatus, TaskTimelineEvent, TaskWorkerRole,
} from "../../../board/shared/tasks.js";
export type {
  TaskHandlerCatalogPayload, TaskHandlerEntry, TaskHandlerIssue, TaskHandlerSession,
} from "../../../board/shared/task-handlers.js";

export type TaskFilter = "all" | "waiting" | "live" | "done";

export interface TaskAttachmentView {
  readonly name: string;
  readonly mime: string;
  readonly isImage: boolean;
  readonly url: string;
}

export interface TaskHandlerGroup {
  readonly workspace: string;
  readonly handlers: readonly TaskHandlerEntry[];
}

export interface TaskHandlerGroups {
  readonly defaultWorkspace: string | null;
  readonly defaultHandlers: readonly TaskHandlerEntry[];
  readonly otherGroups: readonly TaskHandlerGroup[];
}

export type TaskRecordView = TaskRecord;
