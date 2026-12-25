// TUI 活动流、终端列表去重与活动过滤。
import type { BoardItem } from "../store/index.js";
import { buildTerminalForest, type TerminalTreeGroup, type TerminalTreeNode, type TerminalTreeRow } from "../shared/terminal-tree.js";
import type { ActivityEntry, ActivityKind, ActivityRef, TuiInboxFilter, TuiScope, TuiTerminal, TuiView } from "./state-core.js";
import { ACTIVITY_CAPACITY, deliveryStatusOf } from "./state-core.js";
import { formatAnswerDisplay, itemKey } from "./state-core.js";
import { stripAnsiEscapes } from "./state-forms.js";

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
