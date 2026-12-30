import type { TaskRecord } from "../../../board/shared/tasks.js";
import type { TaskHandlerEntry, TaskHandlerWorkspaceGroup } from "../../../board/shared/task-handlers.js";

export type {
  TaskActivity, TaskMessageEvent, TaskOwnerRole, TaskRecord, TaskRole, TaskStatus, TaskTimelineEvent, TaskWorkerRole,
} from "../../../board/shared/tasks.js";
export type {
  TaskHandlerCatalogPayload, TaskHandlerEntry, TaskHandlerIssue, TaskHandlerOrigin, TaskHandlerSession, TaskHandlerWorkspaceGroup,
} from "../../../board/shared/task-handlers.js";

export type TaskFilter = "all" | "waiting" | "live" | "done";

export interface TaskAttachmentView {
  readonly name: string;
  readonly mime: string;
  readonly isImage: boolean;
  readonly url: string;
}

export interface TaskHandlerGroups {
  readonly defaultWorkspace: string | null;
  readonly defaultHandlers: readonly TaskHandlerEntry[];
  readonly otherGroups: readonly TaskHandlerWorkspaceGroup[];
}

export type TaskRecordView = TaskRecord;
