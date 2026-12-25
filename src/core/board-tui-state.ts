import type { BoardDeliveryStatus, BoardField, BoardItem } from "./board.js";
import { isInsideDir, sameBoardHome } from "./board.js";
import { renderSafeMarkdown, type SafeMarkdownNode } from "./board-markdown.js";
import { visibleWidth, wrapTextWithAnsi } from "@earendil-works/pi-tui/dist/utils.js";
import { buildTerminalForest, type TerminalTreeGroup, type TerminalTreeNode, type TerminalTreeRow } from "./terminal-tree.js";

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

export type FormDraft = Record<string, unknown>;
export type FormErrors = Record<string, string>;

export function fieldValue(field: BoardField, draft: FormDraft): unknown {
  return Object.prototype.hasOwnProperty.call(draft, field.name) ? draft[field.name] : field.defaultValue;
}

export function setDraftField(draft: FormDraft, fieldName: string, value: unknown): FormDraft {
  return { ...draft, [fieldName]: value };
}

export function toggleMultiOption(current: unknown, option: string, checked: boolean): string[] {
  const list = Array.isArray(current) ? current.filter((entry): entry is string => typeof entry === "string") : [];
  return checked ? [...new Set([...list, option])] : list.filter(entry => entry !== option);
}

export interface AnswersResult {
  answers: Record<string, unknown>;
  errors: FormErrors;
}

export function buildAnswers(
  item: Pick<BoardItem, "fields">,
  draft: FormDraft,
): AnswersResult {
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
  view: TuiView;
  selectedItem: Pick<BoardItem, "id" | "title"> | null;
  selectedFeedEntry: Pick<ActivityEntry, "ref"> | null;
  items: readonly Pick<BoardItem, "id" | "title">[];
  itemUrl: (id: string) => string | null;
  openUrl: string | null;
}

export interface OpenTargetResult {
  url: string | null;
  cardId: string | null;
}

export function resolveOpenTarget(input: OpenTargetInput): OpenTargetResult {
  if (input.view === "inbox" && input.selectedItem) {
    const url = input.itemUrl(input.selectedItem.id);
    if (url) return { url, cardId: input.selectedItem.id };
  }
  if (input.view === "feed" && input.selectedFeedEntry?.ref?.type === "item") {
    const item = input.items.find(entry => entry.id === input.selectedFeedEntry?.ref?.id);
    if (item) {
      const url = input.itemUrl(item.id);
      if (url) return { url, cardId: item.id };
    }
  }
  return { url: input.openUrl, cardId: null };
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

interface TerminalSnapshot {
  state: string;
  status: string;
  group: string;
  exitCode: number | null;
  name: string;
}

interface ItemSnapshot {
  status: string;
  deliveryStatus: string;
  target: string | null;
  error: string | null;
  title: string;
}

function terminalStateLabel(terminal: Pick<TuiTerminal, "group" | "state" | "status">): string {
  if (terminal.group) return terminal.group === "needs_attention" ? "blocked" : terminal.group;
  if (terminal.state && terminal.state !== "live") return "finished";
  if (terminal.status === "blocked" || terminal.status === "error") return "blocked";
  if (terminal.status === "working") return "working";
  return "idle";
}

function terminalDisplayName(terminal: Pick<TuiTerminal, "name" | "address">): string {
  return terminal.name || terminal.address;
}

export class ActivityFeed {
  private entries: ActivityEntry[] = [];
  private nextId = 1;
  private termSnapshots = new Map<string, TerminalSnapshot>();
  private itemSnapshots = new Map<string, ItemSnapshot>();
  private seededTerminals = false;
  private seededItems = false;
  readonly capacity: number;

  constructor(capacity = ACTIVITY_CAPACITY) {
    this.capacity = Math.max(1, Math.floor(capacity));
  }

  get size(): number {
    return this.entries.length;
  }

  snapshot(): ActivityEntry[] {
    return this.entries.slice();
  }

  record(kind: ActivityKind, text: string, ref?: ActivityRef, now: number = Date.now()): ActivityEntry {
    const entry: ActivityEntry = {
      id: this.nextId++,
      at: new Date(now).toISOString(),
      kind,
      text,
    };
    if (ref) entry.ref = ref;
    this.entries.push(entry);
    if (this.entries.length > this.capacity) {
      this.entries.splice(0, this.entries.length - this.capacity);
    }
    return entry;
  }

  recordRadioSend(terminal: Pick<TuiTerminal, "address" | "name">, text: string, now: number = Date.now()): ActivityEntry {
    const preview = text.trim().replace(/\s+/g, " ");
    const clipped = preview.length > 80 ? `${preview.slice(0, 77)}...` : preview;
    return this.record("radio", `对讲机发送 → ${terminalDisplayName(terminal)}: ${clipped}`, { type: "terminal", id: terminal.address }, now);
  }

  recordTerminalInterrupt(terminal: Pick<TuiTerminal, "address" | "name">, now: number = Date.now()): ActivityEntry {
    return this.record("radio", `温和中断 → ${terminalDisplayName(terminal)}`, { type: "terminal", id: terminal.address }, now);
  }

  ingestTerminals(terminals: readonly TuiTerminal[], now: number = Date.now()): ActivityEntry[] {
    const emitted: ActivityEntry[] = [];
    const seen = new Set<string>();
    for (const terminal of terminals) {
      seen.add(terminal.address);
      const next: TerminalSnapshot = {
        state: terminal.state ?? "unknown",
        status: terminal.status ?? "",
        group: terminal.group ?? "",
        exitCode: terminal.exitCode ?? null,
        name: terminalDisplayName(terminal),
      };
      const previous = this.termSnapshots.get(terminal.address);
      this.termSnapshots.set(terminal.address, next);
      if (!previous) {
        if (this.seededTerminals) {
          const parent = terminal.parent ? ` · 父 ${terminal.parent}` : "";
          emitted.push(this.record("terminal", `子终端创建 ${next.name} (${terminal.address})${parent}`, {
            type: "terminal", id: terminal.address,
          }, now));
        }
        continue;
      }
      const prevState = terminalStateLabel({ group: previous.group, state: previous.state, status: previous.status });
      const nextState = terminalStateLabel({ group: next.group, state: next.state, status: next.status });
      const finishedNow = next.state !== "live" || next.group === "finished" || next.exitCode !== null;
      const finishedBefore = previous.state !== "live" || previous.group === "finished" || previous.exitCode !== null;
      if (!finishedBefore && finishedNow) {
        const code = next.exitCode !== null ? String(next.exitCode) : "-";
        emitted.push(this.record("terminal", `终端结束 ${next.name} (${terminal.address}) · exit ${code}`, {
          type: "terminal", id: terminal.address,
        }, now));
      } else if (prevState !== nextState || previous.status !== next.status) {
        const code = next.exitCode !== null ? ` · exit ${next.exitCode}` : "";
        emitted.push(this.record("terminal", `状态切变 ${next.name}: ${prevState} → ${nextState}${code}`, {
          type: "terminal", id: terminal.address,
        }, now));
      }
    }
    this.seededTerminals = true;
    return emitted;
  }

  ingestItems(items: readonly BoardItem[], now: number = Date.now()): ActivityEntry[] {
    const emitted: ActivityEntry[] = [];
    for (const item of items) {
      const key = itemKey(item);
      const next: ItemSnapshot = {
        status: item.status,
        deliveryStatus: deliveryStatusOf(item),
        target: item.delivery?.target ?? item.replyTo ?? null,
        error: item.delivery?.error ?? null,
        title: item.title,
      };
      const previous = this.itemSnapshots.get(key);
      this.itemSnapshots.set(key, next);
      if (!previous) {
        if (this.seededItems) {
          emitted.push(this.record("card", `卡片创建 #${item.id} ${item.title}`, { type: "item", id: item.id }, now));
        }
        continue;
      }
      if (previous.status === "open" && next.status === "answered") {
        emitted.push(this.record("delivery", `[BOARD_REPLY] 已提交 #${item.id}`, { type: "item", id: item.id }, now));
      }
      if (previous.deliveryStatus !== next.deliveryStatus) {
        const target = next.target ?? "-";
        if (next.deliveryStatus === "delivered") {
          emitted.push(this.record("delivery", `[BOARD_REPLY] 投递成功 #${item.id} → ${target}`, { type: "item", id: item.id }, now));
        } else if (next.deliveryStatus === "delivery_failed") {
          const detail = next.error ? `（${next.error}）` : "";
          emitted.push(this.record("delivery", `[BOARD_REPLY] 投递失败 #${item.id} → ${target}${detail}`, { type: "item", id: item.id }, now));
        } else if (next.deliveryStatus === "delivering") {
          emitted.push(this.record("delivery", `[BOARD_REPLY] 投递中 #${item.id} → ${target}`, { type: "item", id: item.id }, now));
        }
      }
    }
    this.seededItems = true;
    return emitted;
  }
}

export function stripAnsiEscapes(input: string): string {
  return input
    .replace(/\x1b\][^\x07]*(?:\x07|\x1b\\)/g, "")
    .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "")
    .replace(/\x1b./g, "")
    .replace(/\r/g, "");
}

function markdownNodesToLines(nodes: readonly SafeMarkdownNode[], prefix = ""): string[] {
  const lines: string[] = [];
  for (const node of nodes) {
    if (node.kind === "text") {
      const parts = node.text.split(/\r?\n/);
      for (const part of parts) lines.push(`${prefix}${part}`);
      continue;
    }
    const tag = node.tag;
    if (tag === "br") { lines.push(""); continue; }
    if (tag === "hr") { lines.push(`${prefix}---`); continue; }
    if (tag === "pre") {
      const code = flattenInline(node.children);
      for (const line of code.split(/\r?\n/)) lines.push(`${prefix}${line}`);
      continue;
    }
    if (tag === "h1" || tag === "h2" || tag === "h3" || tag === "h4" || tag === "h5" || tag === "h6") {
      const level = Number(tag.slice(1));
      lines.push(`${prefix}${"#".repeat(level)} ${flattenInline(node.children)}`);
      continue;
    }
    if (tag === "ul" || tag === "ol") {
      let index = typeof node.start === "number" ? node.start : 1;
      for (const child of node.children) {
        if (child.kind !== "element" || child.tag !== "li") {
          lines.push(...markdownNodesToLines([child], `${prefix}  `));
          continue;
        }
        const bullet = tag === "ol" ? `${index++}. ` : "- ";
        const childLines = markdownNodesToLines(child.children, "");
        if (childLines.length === 0) lines.push(`${prefix}${bullet}`);
        else {
          lines.push(`${prefix}${bullet}${childLines[0]}`);
          for (const extra of childLines.slice(1)) lines.push(`${prefix}  ${extra}`);
        }
      }
      continue;
    }
    if (tag === "blockquote") {
      for (const line of markdownNodesToLines(node.children, prefix)) lines.push(`> ${line}`);
      continue;
    }
    if (tag === "table") {
      for (const child of node.children) {
        if (child.kind !== "element") continue;
        for (const row of child.children) {
          if (row.kind !== "element" || row.tag !== "tr") continue;
          const cells = row.children.map(cell => cell.kind === "element" ? flattenInline(cell.children) : cell.text);
          lines.push(`${prefix}${cells.join(" | ")}`);
        }
      }
      continue;
    }
    if (tag === "p") {
      const content = flattenInline(node.children);
      for (const line of content.split(/\r?\n/)) lines.push(`${prefix}${line}`);
      lines.push("");
      continue;
    }
    lines.push(...markdownNodesToLines(node.children, prefix));
  }
  return lines;
}

function flattenInline(nodes: readonly SafeMarkdownNode[]): string {
  let text = "";
  for (const node of nodes) {
    if (node.kind === "text") text += node.text;
    else if (node.tag === "br") text += "\n";
    else if (node.tag === "a") text += flattenInline(node.children) + (node.href ? "" : "");
    else text += flattenInline(node.children);
  }
  return text;
}

export function markdownToPlainLines(source: string): string[] {
  const nodes = renderSafeMarkdown(source);
  const lines = markdownNodesToLines(nodes);
  while (lines.length > 0 && lines[lines.length - 1].trim() === "") lines.pop();
  return lines.length > 0 ? lines : [""];
}

export function isMarkdownPath(path: string): boolean {
  return /\.(?:md|markdown|mdx|mkd)$/i.test(path);
}

export function wrapDisplayLines(lines: readonly string[], width: number): string[] {
  const safeWidth = Math.max(1, Math.floor(width));
  const out: string[] = [];
  for (const raw of lines) {
    const line = raw.replace(/\r/g, "");
    if (line === "") { out.push(""); continue; }
    if (visibleWidth(line) <= safeWidth) {
      out.push(line);
      continue;
    }
    const wrapped = wrapTextWithAnsi(line, safeWidth);
    for (const entry of wrapped.length ? wrapped : [""]) out.push(entry);
  }
  return out.length > 0 ? out : [""];
}

export function wrapPreviewContent(path: string, content: string, width: number): string[] {
  const source = stripAnsiEscapes(content);
  const lines = isMarkdownPath(path) ? markdownToPlainLines(source) : source.split(/\r?\n/);
  return wrapDisplayLines(lines, width);
}

const TERMINAL_GROUPS = new Set<TerminalTreeGroup>(["working", "needs_attention", "idle", "finished"]);

function normalizeTerminalGroup(terminal: TuiTerminal): TerminalTreeGroup {
  if (terminal.group && TERMINAL_GROUPS.has(terminal.group as TerminalTreeGroup)) {
    return terminal.group as TerminalTreeGroup;
  }
  if (terminal.exitCode !== null && terminal.exitCode !== undefined) return "finished";
  if (terminal.state && terminal.state !== "live") return "finished";
  if (terminal.status === "blocked" || terminal.status === "error") return "needs_attention";
  if (terminal.status === "working") return "working";
  return "idle";
}

interface TreeWrapNode extends TerminalTreeNode {
  original: TuiTerminal;
}

export interface TuiTreeEntry<T extends TuiTerminal = TuiTerminal> {
  terminal: T;
  depth: number;
  hasChildren: boolean;
  collapsed: boolean;
}

export interface TuiTreeFlattened<T extends TuiTerminal = TuiTerminal> {
  active: TuiTreeEntry<T>[];
  finished: TuiTreeEntry<T>[];
  finishedCount: number;
}

function flattenTreeRows<T extends TuiTerminal>(
  rows: readonly TerminalTreeRow<TreeWrapNode>[],
  depth: number,
  collapsed: ReadonlySet<string>,
  outActive: TuiTreeEntry<T>[],
  outFinished: TuiTreeEntry<T>[],
): void {
  for (const row of rows) {
    const address = row.terminal.address;
    const hasChildren = row.children.length > 0;
    const collapsedHere = hasChildren && collapsed.has(address);
    const entry: TuiTreeEntry<T> = {
      terminal: row.terminal.original as T,
      depth,
      hasChildren,
      collapsed: collapsedHere,
    };
    const normalized = normalizeTerminalGroup(row.terminal.original);
    if (normalized === "finished") {
      outFinished.push(entry);
      if (hasChildren && !collapsedHere) {
        flattenTreeRows(row.children, depth + 1, collapsed, outActive, outFinished);
      }
      continue;
    }
    outActive.push(entry);
    if (hasChildren && !collapsedHere) {
      flattenTreeRows(row.children, depth + 1, collapsed, outActive, outFinished);
    }
  }
}

export function flattenTerminalForest<T extends TuiTerminal>(
  terminals: readonly T[],
  options: { collapsed?: ReadonlySet<string>; finishedExpanded?: boolean } = {},
): TuiTreeFlattened<T> {
  const collapsed = options.collapsed ?? new Set<string>();
  const wrapped: TreeWrapNode[] = terminals.map(terminal => ({
    address: terminal.address,
    name: terminal.name ?? null,
    parent: terminal.parent ?? null,
    group: normalizeTerminalGroup(terminal),
    state: terminal.state,
    original: terminal,
  }));
  const forest = buildTerminalForest(wrapped);
  const active: TuiTreeEntry<T>[] = [];
  const finished: TuiTreeEntry<T>[] = [];
  const finishedCount = terminals.filter(terminal => normalizeTerminalGroup(terminal) === "finished").length;
  const finishExpanded = Boolean(options.finishedExpanded);
  flattenTreeRows(forest.active.map(root => root.node), 0, collapsed, active, finished);
  for (const root of forest.finished) {
    flattenTreeRows([root.node], 0, collapsed, active, finished);
  }
  return { active, finished: finishExpanded ? finished : [], finishedCount };
}

export function filterActivityEntries(
  entries: readonly ActivityEntry[],
  itemIds: ReadonlySet<string>,
  terminalAddresses: ReadonlySet<string>,
): ActivityEntry[] {
  return entries.filter(entry => {
    if (!entry.ref) return true;
    if (entry.ref.type === "item") return itemIds.has(entry.ref.id);
    return terminalAddresses.has(entry.ref.id);
  });
}
