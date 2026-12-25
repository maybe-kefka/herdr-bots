// TUI 作用域、过滤、计数与标题状态纯函数。
import type { BoardDeliveryStatus, BoardItem } from "../store/index.js";
import { isInsideDir, sameBoardHome } from "../store/index.js";

export type TuiScope = "tree" | "workspace" | "all";
export type TuiView = "inbox" | "tree" | "feed";
export type TuiInboxFilter = "inbox" | "failed" | "archived" | "all";

export interface TuiTerminal {
  address: string;
  name?: string | null;
  parent?: string | null;
  state?: string;
  status?: string | null;
  turn?: number | null;
  group?: string;
  exitCode?: number | null;
  kind?: string | null;
  labels?: Record<string, string>;
  workspace?: string | null;
  workspaceMatch?: boolean;
  cwd?: string | null;
  agent?: string | null;
  where?: string | null;
}

export const TUI_SCOPE_ORDER: readonly TuiScope[] = ["tree", "workspace", "all"];
export const TUI_VIEW_ORDER: readonly TuiView[] = ["inbox", "tree", "feed"];
export const TUI_INBOX_FILTER_ORDER: readonly TuiInboxFilter[] = ["inbox", "failed", "archived", "all"];
export const ACTIVITY_CAPACITY = 200;

const SCOPE_LABELS: Record<TuiScope, string> = { tree: "本树", workspace: "本工作区", all: "全部工作区" };
const FILTER_LABELS: Record<TuiInboxFilter, string> = {
  inbox: "待处理", failed: "投递异常", archived: "已归档", all: "全部",
};
const VIEW_LABELS: Record<TuiView, string> = { inbox: "收件箱", tree: "子树", feed: "动态" };

export function scopeLabel(scope: TuiScope): string {
  return SCOPE_LABELS[scope];
}

export function viewLabel(view: TuiView): string {
  return VIEW_LABELS[view];
}

export function inboxFilterLabel(filter: TuiInboxFilter): string {
  return FILTER_LABELS[filter];
}

export function cycleScope(current: TuiScope): TuiScope {
  const index = TUI_SCOPE_ORDER.indexOf(current);
  return TUI_SCOPE_ORDER[(index + 1) % TUI_SCOPE_ORDER.length];
}

export function cycleView(current: TuiView): TuiView {
  const index = TUI_VIEW_ORDER.indexOf(current);
  return TUI_VIEW_ORDER[(index + 1) % TUI_VIEW_ORDER.length];
}

export function cycleInboxFilter(current: TuiInboxFilter): TuiInboxFilter {
  const index = TUI_INBOX_FILTER_ORDER.indexOf(current);
  return TUI_INBOX_FILTER_ORDER[(index + 1) % TUI_INBOX_FILTER_ORDER.length];
}

export function isProtectedTerminal(terminal: Pick<TuiTerminal, "kind" | "labels">): boolean {
  const kind = terminal.kind ?? terminal.labels?.kind ?? null;
  return kind === "board" || kind === "board-link";
}

export function deliveryStatusOf(item: Pick<BoardItem, "delivery">): BoardDeliveryStatus {
  return item.delivery?.status ?? "pending";
}

export function isOpenItem(item: Pick<BoardItem, "status">): boolean {
  return item.status === "open";
}

export function isDeliveringItem(item: Pick<BoardItem, "delivery">): boolean {
  return deliveryStatusOf(item) === "delivering";
}

export function isFailedItem(item: Pick<BoardItem, "delivery">): boolean {
  return deliveryStatusOf(item) === "delivery_failed";
}

export function isArchivedItem(item: Pick<BoardItem, "status" | "delivery">): boolean {
  return !isOpenItem(item) && !isDeliveringItem(item) && !isFailedItem(item);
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
  if (filter === "all") return items.slice();
  if (filter === "failed") return items.filter(isFailedItem);
  if (filter === "archived") return items.filter(isArchivedItem);
  return items.filter(item => isOpenItem(item) || isDeliveringItem(item));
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
  const byAddress = new Map<string, TuiTerminal>();
  for (const terminal of terminals) byAddress.set(terminal.address, terminal);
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
  for (const address of addresses) {
    const terminal = byAddress.get(address);
    if (terminal?.name) names.add(terminal.name);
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
  const scopedItems = filterItemsForScope(items, "tree", context);
  const scopedTerminals = filterTerminalsForScope(terminals, "tree", context);
  const counts = countScopeStatus(scopedItems, scopedTerminals);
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

export type ActivityKind = "system" | "card" | "delivery" | "terminal" | "radio";

export interface ActivityRef {
  type: "item" | "terminal";
  id: string;
}

export interface ActivityEntry {
  id: number;
  at: string;
  kind: ActivityKind;
  text: string;
  ref?: ActivityRef;
}
