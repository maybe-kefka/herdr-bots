import type { BoardField, BoardItem, BoardView, InboxView } from "./types.js";

export type DraftMap = Record<string, unknown>;
export type ErrorMap = Record<string, string>;

export function fieldDraftValue(field: BoardField, draft: DraftMap): unknown {
  return Object.prototype.hasOwnProperty.call(draft, field.name) ? draft[field.name] : field.defaultValue;
}

export function toggleMultiSelection(current: unknown, option: string, checked: boolean): string[] {
  const list = Array.isArray(current) ? current.filter((entry): entry is string => typeof entry === "string") : [];
  return checked ? [...new Set([...list, option])] : list.filter(entry => entry !== option);
}

export interface AskValidationResult {
  answers: Record<string, unknown>;
  errors: ErrorMap;
}

export function validateAskAnswers(fields: BoardField[], draft: DraftMap): AskValidationResult {
  const answers: Record<string, unknown> = {};
  const errors: ErrorMap = {};
  for (const field of fields ?? []) {
    const rawValue = fieldDraftValue(field, draft);
    if (field.type === "boolean") {
      answers[field.name] = Boolean(rawValue);
    } else if (field.type === "multiselect") {
      const selected = Array.isArray(rawValue)
        ? rawValue.filter((entry): entry is string => typeof entry === "string" && Boolean(field.options?.includes(entry)))
        : [];
      answers[field.name] = selected;
      if (field.required && selected.length === 0) errors[field.name] = "请至少勾选一项";
    } else if (field.type === "select") {
      const value = typeof rawValue === "string" ? rawValue : "";
      if (field.required && !value) errors[field.name] = "此项为必填，请先选择";
      if (value !== "") answers[field.name] = value;
    } else {
      const value = typeof rawValue === "string" ? rawValue : "";
      if (field.required && !value.trim()) errors[field.name] = "此项为必填，请补充后再提交";
      if (field.required || value.trim() !== "") answers[field.name] = value;
    }
  }
  return { answers, errors };
}

export function itemKey(item: Pick<BoardItem, "home" | "id">): string {
  return `${item.home}|${item.id}`;
}

export function itemAssetScopeLabel(item: Pick<BoardItem, "assetScope">): string {
  return item.assetScope.kind === "task"
    ? `task:${item.assetScope.taskId}`
    : `workspace:${item.assetScope.workspaceId}`;
}

export function deliveryStatus(item: BoardItem): BoardItem["delivery"]["status"] {
  return item.delivery?.status ?? "pending";
}

export function isOpenItem(item: BoardItem): boolean {
  return item.status === "open";
}

export function isDelivering(item: BoardItem): boolean {
  return deliveryStatus(item) === "delivering";
}

export function isFailedItem(item: BoardItem): boolean {
  return deliveryStatus(item) === "delivery_failed";
}

export function isArchivedItem(item: BoardItem): boolean {
  return !isOpenItem(item) && !isFailedItem(item);
}

export function reconcileItemUpdate(current: BoardItem | undefined, incoming: BoardItem): BoardItem {
  if (!current) return incoming;
  if (current.delivery?.status === "delivered" && incoming.delivery?.status !== "delivered") return current;
  if (current.status === "answered" && incoming.status === "open") return current;
  return incoming;
}

export function sortItems(list: BoardItem[]): BoardItem[] {
  return list.slice().sort((a, b) => {
    const byTime = String(b.createdAt).localeCompare(String(a.createdAt));
    return byTime || String(a.id).localeCompare(String(b.id));
  });
}

export function itemDotClass(item: BoardItem): "warn" | "working pulse" | "danger" | "idle" {
  if (isOpenItem(item)) return "warn";
  if (isDelivering(item)) return "working pulse";
  if (isFailedItem(item)) return "danger";
  return "idle";
}

export function itemStatusText(item: BoardItem): string {
  if (isOpenItem(item)) return "待回答";
  if (isDelivering(item)) return "投递中";
  if (isFailedItem(item)) return "投递失败";
  return "已送达";
}

export interface InboxBuckets {
  filtered: BoardItem[];
  inbox: BoardItem[];
  failed: BoardItem[];
  archived: BoardItem[];
  list: BoardItem[];
  heading: string;
}

export function selectInboxBuckets(items: BoardItem[], selectedWorkspace: string, view: BoardView): InboxBuckets {
  const filtered = items.filter(item => selectedWorkspace === "all" || item.home === selectedWorkspace);
  const inbox = filtered.filter(isOpenItem);
  const failed = filtered.filter(isFailedItem);
  const archived = filtered.filter(isArchivedItem);
  const list: BoardItem[] =
    view === "failed" ? failed
      : view === "archived" ? archived
        : view === "all" ? filtered
          : inbox;
  const heading =
    view === "failed" ? "投递异常"
      : view === "archived" ? "已归档"
        : view === "all" ? "全部条目"
          : "待决收件箱";
  return { filtered, inbox, failed, archived, list, heading };
}

export function viewForItem(item: BoardItem): InboxView {
  return isFailedItem(item) ? "failed" : isOpenItem(item) ? "inbox" : "archived";
}
