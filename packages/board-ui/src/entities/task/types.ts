import type { TaskRecord } from "@herdr-bots/protocol/tasks";
import type { TaskHandlerEntry, TaskHandlerWorkspaceGroup } from "@herdr-bots/protocol/task-handlers";

export type {
  TaskActivity, TaskMessageEvent, TaskOwnerRole, TaskRecord, TaskRole, TaskStatus, TaskTimelineEvent, TaskWorkerRole,
} from "@herdr-bots/protocol/tasks";
export type {
  TaskHandlerCatalogPayload, TaskHandlerEntry, TaskHandlerIssue, TaskHandlerOrigin, TaskHandlerSession, TaskHandlerWorkspaceGroup,
} from "@herdr-bots/protocol/task-handlers";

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
