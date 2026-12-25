import type { BoardItem, BoardView, InboxView } from "./types.js";

export function itemKey(item: Pick<BoardItem, "home" | "id">): string {
  return `${item.home}|${item.id}`;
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
  return !isOpenItem(item) && !isDelivering(item) && !isFailedItem(item);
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
  const inbox = filtered.filter(item => isOpenItem(item) || isDelivering(item));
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
  return isFailedItem(item) ? "failed" : (isOpenItem(item) || isDelivering(item)) ? "inbox" : "archived";
}
