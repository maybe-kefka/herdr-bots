// TUI 作用域、筛选、收件箱表单与标题状态纯函数。
import type { BoardDeliveryStatus, BoardField, BoardItem } from "../store/index.js";
import { isInsideDir, sameBoardHome } from "../store/index.js";
import type { BoardTerminalView } from "../shared/terminal-types.js";
import { decodePrintableKey } from "./pi-tui.js";
export type TuiScope = "tree" | "workspace" | "all";
export type TuiInboxFilter = "inbox" | "all";
export type TuiTerminal = Pick<BoardTerminalView, "address" | "name" | "parent" | "workspace" | "cwd" | "group">;
export type FormDraft = Record<string, unknown>;
export type FormErrors = Record<string, string>;
export const TUI_SCOPE_ORDER: readonly TuiScope[] = ["tree", "workspace", "all"];
const SCOPE_LABELS: Record<TuiScope, string> = { tree: "本树", workspace: "本工作区", all: "全部工作区" };
const FILTER_LABELS: Record<TuiInboxFilter, string> = { inbox: "待处理", all: "全部" };
export function scopeLabel(scope: TuiScope): string {
  return SCOPE_LABELS[scope];
}
export function inboxFilterLabel(filter: TuiInboxFilter): string {
  return FILTER_LABELS[filter];
}
export function cycleScope(current: TuiScope): TuiScope {
  return TUI_SCOPE_ORDER[(TUI_SCOPE_ORDER.indexOf(current) + 1) % TUI_SCOPE_ORDER.length];
}
export function cycleInboxFilter(current: TuiInboxFilter): TuiInboxFilter {
  return current === "inbox" ? "all" : "inbox";
}
export function deliveryStatusOf(item: Pick<BoardItem, "delivery">): BoardDeliveryStatus {
  return item.delivery?.status ?? "pending";
}
export function isOpenItem(item: Pick<BoardItem, "status">): boolean {
  return item.status === "open";
}
export function isFailedItem(item: Pick<BoardItem, "delivery">): boolean {
  return deliveryStatusOf(item) === "delivery_failed";
}
export function isInboxPending(item: Pick<BoardItem, "status" | "delivery">): boolean {
  return !(item.status === "answered" && deliveryStatusOf(item) === "delivered");
}
export function sortBoardItems<T extends Pick<BoardItem, "id" | "createdAt">>(items: readonly T[]): T[] {
  return items.slice().sort((a, b) => {
    const byTime = String(b.createdAt).localeCompare(String(a.createdAt));
    return byTime || String(a.id).localeCompare(String(b.id));
  });
}
export function filterItemsByInboxFilter<T extends Pick<BoardItem, "status" | "delivery">>(
  items: readonly T[],
  filter: TuiInboxFilter,
): T[] {
  return filter === "all" ? items.slice() : items.filter(isInboxPending);
}
export interface TreeScopeContext {
  treeRoot: string | null;
  treeAddresses: ReadonlySet<string>;
  treeNames?: ReadonlySet<string>;
  home: string;
}
export function emptyTreeContext(home: string, treeRoot: string | null = null): TreeScopeContext {
  return { treeRoot, treeAddresses: new Set(treeRoot ? [treeRoot] : []), treeNames: new Set(), home };
}
export function collectTreeTerminalScope(
  terminals: readonly TuiTerminal[],
  treeRoot: string | null,
  home: string,
): TreeScopeContext {
  if (!treeRoot) return emptyTreeContext(home, null);
  const addresses = new Set<string>([treeRoot]);
  const names = new Set<string>();
  let changed = true;
  while (changed) {
    changed = false;
    for (const terminal of terminals) {
      if (addresses.has(terminal.address)) continue;
      if (terminal.parent && addresses.has(terminal.parent)) {
        addresses.add(terminal.address);
        changed = true;
      }
    }
  }
  for (const terminal of terminals) {
    if (addresses.has(terminal.address) && terminal.name) names.add(terminal.name);
  }
  return { treeRoot, treeAddresses: addresses, treeNames: names, home };
}
export function filterTerminalsForScope<T extends TuiTerminal>(
  terminals: readonly T[],
  scope: TuiScope,
  context: TreeScopeContext,
): T[] {
  if (scope === "all") return terminals.slice();
  if (scope === "tree") {
    if (!context.treeRoot) return [];
    return terminals.filter(terminal => context.treeAddresses.has(terminal.address));
  }
  return terminals.filter(terminal => {
    if (terminal.workspace) return sameBoardHome(context.home, terminal.workspace);
    if (terminal.cwd) return isInsideDir(terminal.cwd, context.home);
    return false;
  });
}
function itemTargets(item: Pick<BoardItem, "replyTo" | "delivery">): string[] {
  const targets: string[] = [];
  if (typeof item.replyTo === "string" && item.replyTo) targets.push(item.replyTo);
  if (typeof item.delivery?.target === "string" && item.delivery.target) targets.push(item.delivery.target);
  return targets;
}
export function itemMatchesTree(item: Pick<BoardItem, "home" | "replyTo" | "delivery">, context: TreeScopeContext): boolean {
  if (!context.treeRoot) return false;
  const targets = itemTargets(item);
  if (targets.length === 0) return sameBoardHome(item.home, context.home);
  return targets.some(target => context.treeAddresses.has(target) || Boolean(context.treeNames?.has(target)));
}
export function filterItemsForScope<T extends Pick<BoardItem, "home" | "replyTo" | "delivery">>(
  items: readonly T[],
  scope: TuiScope,
  context: TreeScopeContext,
): T[] {
  if (scope === "all") return items.slice();
  if (scope === "tree") return items.filter(item => itemMatchesTree(item, context));
  return items.filter(item => sameBoardHome(item.home, context.home));
}
export interface ScopeCounts {
  pendingCards: number;
  blockedTerminals: number;
}
export function countScopeStatus(
  items: readonly Pick<BoardItem, "status">[],
  terminals: readonly Pick<TuiTerminal, "group">[],
): ScopeCounts {
  return {
    pendingCards: items.filter(isOpenItem).length,
    blockedTerminals: terminals.filter(terminal => terminal.group === "needs_attention").length,
  };
}
export function formatBoardLinkTitle(pendingCards: number, blockedTerminals: number): string {
  const parts = ["bots-board"];
  if (pendingCards > 0) parts.push(`${pendingCards} 待决`);
  if (blockedTerminals > 0) parts.push(`${blockedTerminals} 阻塞`);
  return parts.join(" · ");
}
export function buildBoardLinkTitle(
  items: readonly Pick<BoardItem, "home" | "status" | "replyTo" | "delivery">[],
  terminals: readonly TuiTerminal[],
  context: TreeScopeContext,
): string {
  const counts = countScopeStatus(filterItemsForScope(items, "tree", context), filterTerminalsForScope(terminals, "tree", context));
  return formatBoardLinkTitle(counts.pendingCards, counts.blockedTerminals);
}
export interface LifecycleLike {
  activeSessions: number;
  autoShutdown: boolean;
  idleGraceMs: number;
  shutdownAt: string | null;
}
export function formatSessionSummary(lifecycle: LifecycleLike, now: number = Date.now()): string {
  const count = lifecycle.activeSessions;
  if (!lifecycle.autoShutdown) return `${count} 连接 · 常驻`;
  const graceSec = Math.max(0, Math.ceil(lifecycle.idleGraceMs / 1000));
  if (count === 0) {
    const shutdownMs = lifecycle.shutdownAt ? Date.parse(lifecycle.shutdownAt) : NaN;
    if (Number.isFinite(shutdownMs)) {
      const remaining = Math.max(0, Math.ceil((shutdownMs - now) / 1000));
      return `${count} 连接 · ${remaining}s 后自动关停`;
    }
    return `${count} 连接 · 自动关停（空闲 ${graceSec}s）`;
  }
  return `${count} 连接 · 自动关停（空闲 ${graceSec}s）`;
}
export function itemKey(item: Pick<BoardItem, "home" | "id">): string {
  return `${item.home}|${item.id}`;
}
export function formatAnswerDisplay(value: unknown): string {
  if (Array.isArray(value)) return value.length ? value.map(String).join(" / ") : "（未选）";
  if (typeof value === "boolean") return value ? "是（true）" : "否（false）";
  if (value === undefined || value === null || value === "") return "（未填写）";
  return String(value);
}
export function fieldValue(field: BoardField, draft: FormDraft): unknown {
  return Object.prototype.hasOwnProperty.call(draft, field.name) ? draft[field.name] : field.defaultValue;
}
export function setDraftField(draft: FormDraft, fieldName: string, value: unknown): FormDraft {
  return { ...draft, [fieldName]: value };
}
export interface AnswersResult {
  answers: Record<string, unknown>;
  errors: FormErrors;
}
export function buildAnswers(item: Pick<BoardItem, "fields">, draft: FormDraft): AnswersResult {
  const answers: Record<string, unknown> = {};
  const errors: FormErrors = {};
  for (const field of item.fields ?? []) {
    const rawValue = fieldValue(field, draft);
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
export interface OpenTargetInput {
  selectedItem: Pick<BoardItem, "id" | "title"> | null;
  itemUrl: (id: string) => string | null;
  openUrl: string | null;
}
export interface OpenTargetResult {
  url: string | null;
  cardId: string | null;
}
export function resolveOpenTarget(input: OpenTargetInput): OpenTargetResult {
  if (input.selectedItem) {
    const url = input.itemUrl(input.selectedItem.id);
    if (url) return { url, cardId: input.selectedItem.id };
  }
  return { url: input.openUrl, cardId: null };
}
export function stripAnsiEscapes(input: string): string {
  return input
    .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, "")
    .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "")
    .replace(/\x1b./g, "")
    .replace(/\r/g, "");
}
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
