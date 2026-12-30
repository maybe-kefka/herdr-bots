import type { TaskHandlerCatalogPayload, TaskHandlerEntry } from "@herdr-bots/protocol/task-handlers";
import {
  inferTaskAttachmentMime, taskAttachmentRefs,
} from "@herdr-bots/protocol/task-attachments";
import { activeTaskLaunchFailure, type TaskDeliveryState } from "@herdr-bots/protocol/tasks";
import type {
  TaskAttachmentView, TaskFilter, TaskHandlerGroups, TaskOwnerRole, TaskRecord, TaskStatus, TaskWorkerRole,
} from "./types.js";
import { boardResourceUrl } from "../../shared/api/client.js";
import { baseName } from "../../shared/lib/path.js";

export interface TaskFilterTab {
  readonly key: TaskFilter;
  readonly label: string;
}

export const TASK_FILTERS: readonly TaskFilterTab[] = [
  { key: "all", label: "全部" },
  { key: "waiting", label: "待审批" },
  { key: "live", label: "进行中" },
  { key: "done", label: "已完成" },
];

export const TASK_DELIVERY_LABELS: Record<TaskDeliveryState, string> = {
  delivered: "已投递",
  resumed: "已重拉续接",
  queued: "排队中",
  failed: "投递失败",
  unknown: "投递结果未知",
};

export interface TaskStatusMeta {
  readonly label: string;
  readonly dot: string;
  readonly pill: string;
}

const STATUS_META: Record<TaskStatus, TaskStatusMeta> = {
  working: {
    label: "进行中",
    dot: "bg-accent",
    pill: "border-transparent bg-accent-soft text-accent",
  },
  waiting: {
    label: "待审批",
    dot: "bg-attention",
    pill: "border-transparent bg-attention-soft text-attention",
  },
  done: {
    label: "已完成",
    dot: "bg-ok",
    pill: "border-hairline bg-subtle text-ink-secondary",
  },
};

export function taskStatusMeta(status: TaskStatus): TaskStatusMeta {
  return STATUS_META[status];
}

export function filterTasks(tasks: readonly TaskRecord[], filter: TaskFilter): TaskRecord[] {
  if (filter === "all") return [...tasks];
  return tasks.filter(task => {
    if (filter === "waiting") return task.status === "waiting";
    if (filter === "done") return task.status === "done";
    return task.status === "working";
  });
}

// A mutation response may arrive after SSE has appended events or settled a receipt in place.
export function reconcileTaskUpdate(current: TaskRecord | undefined, incoming: TaskRecord): TaskRecord {
  if (!current) return incoming;
  if (incoming.ownerEpoch < current.ownerEpoch || incoming.timeline.length < current.timeline.length) return current;
  if (incoming.timeline.length !== current.timeline.length) return incoming;
  const lostReceipt = incoming.timeline.some((event, index) => {
    if ((event.kind !== "message" && event.kind !== "owner") || event.delivery !== "queued") return false;
    const previous = current.timeline[index];
    return previous.kind === event.kind && previous.id === event.id && previous.deliveryId === event.deliveryId
      && previous.delivery !== undefined && previous.delivery !== "queued";
  });
  return lostReceipt ? current : incoming;
}

export function taskOwner(task: TaskRecord): TaskOwnerRole | null {
  for (const role of task.roles) {
    if (role.role === "owner" && role.active) return role;
  }
  return null;
}

export function taskOwnerLabel(owner: Pick<TaskOwnerRole, "workspace" | "name">): string {
  return `${baseName(owner.workspace)} / ${owner.name}`;
}

export function taskActiveWorkers(task: TaskRecord): TaskWorkerRole[] {
  return task.roles.filter((role): role is TaskWorkerRole =>
    role.role === "worker" && role.ownerEpoch === task.ownerEpoch && role.status === "running");
}

export function taskTimelineEventCount(task: TaskRecord): number {
  return task.timeline.length;
}

export const taskLaunchFailure = activeTaskLaunchFailure;

export function taskAttachmentView(taskId: string, storageName: string, name = storageName): TaskAttachmentView {
  const mime = inferTaskAttachmentMime(storageName) ?? "application/octet-stream";
  return {
    name,
    mime,
    isImage: mime.startsWith("image/"),
    url: boardResourceUrl(`/api/tasks/${encodeURIComponent(taskId)}/files/${encodeURIComponent(storageName)}`),
  };
}

export function taskAttachments(task: TaskRecord): TaskAttachmentView[] {
  return taskAttachmentRefs(task.files).map(name => taskAttachmentView(task.id, name));
}

export function taskPrimaryImage(task: TaskRecord): TaskAttachmentView | null {
  return taskAttachments(task).find(attachment => attachment.isImage) ?? null;
}

export function taskFeedAvailableWidth(innerWidth: number): number {
  if (innerWidth <= 820) return Math.max(0, innerWidth - 28);
  const sidebar = innerWidth < 1180 ? 196 : 214;
  return Math.max(0, Math.min(innerWidth - sidebar - 44, 1240));
}

export function taskFeedColumnCount(innerWidth: number): number {
  const width = taskFeedAvailableWidth(innerWidth);
  if (width >= 1020) return 4;
  if (width >= 740) return 3;
  if (width >= 480) return 2;
  return 1;
}

function cardHeightEstimate(task: TaskRecord): number {
  return taskPrimaryImage(task) ? 310 : 165;
}

export interface TaskFeedLayout {
  readonly columnCount: number;
  readonly columns: TaskRecord[][];
}

// 最短列优先：逐卡放入当前高度最小的列，避免等宽网格造成行间空白。
export function layoutTaskFeed(tasks: readonly TaskRecord[], innerWidth: number): TaskFeedLayout {
  const columnCount = taskFeedColumnCount(innerWidth);
  const columns: TaskRecord[][] = Array.from({ length: columnCount }, () => []);
  const heights = new Array<number>(columnCount).fill(0);
  for (const task of tasks) {
    let target = 0;
    for (let index = 1; index < columnCount; index += 1) {
      if (heights[index] < heights[target]) target = index;
    }
    columns[target].push(task);
    heights[target] += cardHeightEstimate(task);
  }
  return { columnCount, columns };
}

export function handlerKey(entry: Pick<TaskHandlerEntry, "workspace" | "name">): string {
  return `${entry.workspace}::${entry.name}`;
}

export interface HandlerWorkspaceLabel {
  readonly name: string;
  readonly isDefault: boolean;
  readonly path: string | null;
}

export function handlerWorkspaceLabels(groups: TaskHandlerCatalogPayload["workspaces"]): ReadonlyMap<string, HandlerWorkspaceLabel> {
  const counts = new Map<string, number>();
  const names = groups.map(group => baseName(group.path));
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
  return new Map(groups.map(({ path, isDefault }, index) => {
    const name = names[index];
    return [path, { name, isDefault, path: counts.get(name) === 1 ? null : path }];
  }));
}

export function groupTaskHandlers(payload: TaskHandlerCatalogPayload | null): TaskHandlerGroups {
  return {
    defaultWorkspace: payload?.defaultWorkspace ?? null,
    defaultHandlers: payload?.workspaces.find(group => group.isDefault)?.ownHandlers ?? [],
    otherGroups: payload?.workspaces.filter(group => !group.isDefault) ?? [],
  };
}
