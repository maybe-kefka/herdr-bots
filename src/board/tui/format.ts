// TUI 表单值与卡片/终端状态展示辅助。
import type { BoardField, BoardItem } from "../store/index.js";
import { decodePrintableKey } from "./pi-tui.js";
import { cyan, dim, gray, green, red, yellow } from "./ansi.js";
import { deliveryStatusOf, isOpenItem } from "./state.js";

export function printableChar(data: string): string | null {
  const decoded = decodePrintableKey(data);
  if (typeof decoded === "string" && decoded.length > 0) return decoded;
  return data.length === 1 ? data : null;
}

export function formatValuePreview(field: BoardField, value: unknown): string {
  if (field.type === "boolean") return value ? "是" : "否";
  if (field.type === "multiselect") {
    return Array.isArray(value) && value.length ? value.map(String).join(" / ") : "（未选）";
  }
  if (field.type === "select") return typeof value === "string" && value ? value : "（未选）";
  const text = typeof value === "string" ? value : "";
  if (!text) return "（未填写）";
  if (field.type === "textarea") return text.replace(/\r?\n/g, " ⏎ ");
  return text;
}

export function baseName(path: string): string {
  const parts = path.split(/[\\/]/).filter(Boolean);
  return parts.length ? parts[parts.length - 1] : path;
}

export function groupBadge(group: string): string {
  if (group === "needs_attention") return red("● 需关注");
  if (group === "working") return cyan("● 运行中");
  if (group === "finished") return gray("○ 已结束");
  return gray("○ 空闲");
}

export function statusIcon(item: BoardItem): string {
  if (isOpenItem(item)) return yellow("?");
  const delivery = deliveryStatusOf(item);
  if (delivery === "delivered") return green("✓");
  if (delivery === "delivery_failed") return red("×");
  if (delivery === "delivering") return yellow("…");
  return dim("•");
}

export function itemStatusLabel(item: BoardItem): string {
  if (isOpenItem(item)) return "待回答";
  const delivery = deliveryStatusOf(item);
  if (delivery === "delivered") return "已送达";
  if (delivery === "delivery_failed") return "投递失败";
  if (delivery === "delivering") return "投递中";
  return "已保存";
}
