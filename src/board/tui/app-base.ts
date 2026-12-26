// TUI 应用基类：状态、订阅应用与模态框挂载。
import {
  type Component, type Focusable, type TUI,
} from "./pi-tui.js";
import {
  ActivityFeed, buildBoardLinkTitle, collectTreeTerminalScope, filterActivityEntries,
  filterItemsByInboxFilter, filterItemsForScope, filterTerminalsForScope, flattenTerminalForest,
  itemKey, sortBoardItems, type FormDraft, type FormErrors, type LifecycleLike, type TreeScopeContext,
  type TuiInboxFilter, type TuiScope, type TuiTreeEntry, type TuiView,
} from "./state.js";
import type { BoardTuiDataSource, TuiConnectionState } from "./data.js";
import type { BoardItem } from "../store/index.js";
import type { BoardTerminalView } from "../shared/terminal-types.js";
import { oscTitleSequence } from "./ansi.js";
import { BaseModal } from "./modals-base.js";
import { buildActivityMermaid, renderMermaidToTerminalLines } from "./mermaid.js";
export interface BoardTuiOptions {
  source: BoardTuiDataSource;
  home: string;
  treeRoot: string | null;
  appLabel?: string;
  initialScope?: TuiScope;
  stdout?: NodeJS.WriteStream;
  onQuit?: () => void;
}

export abstract class BoardTuiAppBase implements Component, Focusable {
  abstract render(width: number): readonly string[];
  abstract invalidate(): void;
  focused = false;
  protected readonly source: BoardTuiDataSource;
  protected readonly home: string;
  protected readonly stdout: NodeJS.WriteStream;
  protected readonly treeRoot: string | null;
  protected readonly onQuit: () => void;
  protected readonly appLabel: string;
  protected view: TuiView = "inbox";
  protected scope: TuiScope = "tree";
  protected inboxFilter: TuiInboxFilter = "inbox";
  protected items: BoardItem[] = [];
  protected terminals: BoardTerminalView[] = [];
  protected lifecycle: LifecycleLike = { activeSessions: 0, autoShutdown: false, idleGraceMs: 0, shutdownAt: null };
  protected connection: TuiConnectionState = "reconnecting";
  protected treeContext: TreeScopeContext;
  protected drafts = new Map<string, FormDraft>();
  protected errors = new Map<string, FormErrors>();
  protected submitting = new Set<string>();
  protected selectedItemKey: string | null = null;
  protected selectedTerminalAddress: string | null = null;
  protected selectedFeedId: number | null = null;
  protected inboxFocus: "list" | "form" = "list";
  protected formFieldIndex = 0;
  protected collapsedTerminals = new Set<string>();
  protected finishedExpanded = false;
  protected feed = new ActivityFeed();
  protected feedMode: "list" | "diagram" = "list";
  protected feedDiagramScroll = 0;
  protected feedDiagramLines: string[] = [];
  protected feedDiagramWidth = 0;
  protected feedDiagramLoading = false;
  protected feedDiagramDirty = false;
  protected feedDiagramError: string | null = null;
  protected feedDiagramToken = 0;
  protected feedViewportWidth = 0;
  protected feedViewportHeight = 0;
  protected toast: { text: string; kind: "ok" | "error"; timer: NodeJS.Timeout } | null = null;
  protected loading = true;
  protected closed = false;
  protected lastTitle = "bots-board";
  protected terminalAvailable = true;
  protected overlayActive = false;
  protected currentModal: BaseModal | null = null;

  constructor(
    protected readonly tui: TUI,
    options: BoardTuiOptions,
    protected readonly getCols: () => number,
    protected readonly getRows: () => number,
  ) {
    this.source = options.source;
    this.home = options.home;
    this.stdout = options.stdout ?? process.stdout;
    this.treeRoot = options.treeRoot;
    this.onQuit = options.onQuit ?? (() => undefined);
    this.appLabel = options.appLabel ?? "herdr-bots board";
    this.scope = options.initialScope ?? (this.treeRoot ? "tree" : "workspace");
    this.treeContext = collectTreeTerminalScope([], this.treeRoot, this.home);
  }

  protected requestRender(): void {
    if (!this.closed) this.tui.requestRender();
  }

  protected showToast(text: string, kind: "ok" | "error" = "ok"): void {
    if (this.closed) return;
    if (this.toast) clearTimeout(this.toast.timer);
    const timer = setTimeout(() => {
      if (this.toast?.timer === timer) {
        this.toast = null;
        this.requestRender();
      }
    }, 3500);
    timer.unref?.();
    this.toast = { text, kind, timer };
    this.requestRender();
  }

  protected updateTreeContext(): void {
    this.treeContext = collectTreeTerminalScope(this.terminals, this.treeRoot, this.home);
  }

  protected updateTitle(): void {
    if (this.closed) return;
    const next = buildBoardLinkTitle(this.items, this.terminals, this.treeContext);
    if (next === this.lastTitle) return;
    this.lastTitle = next;
    try {
      this.stdout.write(oscTitleSequence(next));
    } catch { /* terminal closed */ }
  }

  restoreTitle(): void {
    try {
      this.stdout.write(oscTitleSequence("bots-board"));
    } catch { /* terminal closed */ }
    this.lastTitle = "bots-board";
  }

  applyItems(nextItems: BoardItem[]): void {
    if (this.closed) return;
    const sorted = sortBoardItems(nextItems);
    this.feed.ingestItems(sorted);
    this.items = sorted;
    this.loading = false;
    if (this.selectedItemKey) {
      const visible = this.visibleInboxItems();
      if (!visible.some(item => itemKey(item) === this.selectedItemKey)) {
        const all = this.items.find(item => itemKey(item) === this.selectedItemKey);
        if (!all) this.selectedItemKey = null;
      }
    }
    const selected = this.selectedItem();
    if (selected) this.selectedItemKey = itemKey(selected);
    this.updateTreeContext();
    this.updateTitle();
    this.refreshFeedDiagramIfActive();
    this.requestRender();
  }

  applyTerminals(nextTerminals: BoardTerminalView[], available = true): void {
    if (this.closed) return;
    this.feed.ingestTerminals(nextTerminals);
    this.terminals = nextTerminals.slice();
    this.terminalAvailable = available;
    this.updateTreeContext();
    if (this.selectedTerminalAddress) {
      const scoped = this.scopedTerminals();
      if (!scoped.some(terminal => terminal.address === this.selectedTerminalAddress)) {
        this.selectedTerminalAddress = scoped[0]?.address ?? null;
      }
    } else {
      this.selectedTerminalAddress = this.scopedTerminals()[0]?.address ?? null;
    }
    this.updateTitle();
    this.refreshFeedDiagramIfActive();
    this.requestRender();
  }

  applyLifecycle(data: unknown): void {
    if (this.closed || !data || typeof data !== "object") return;
    const record = data as Record<string, unknown>;
    const nested = record.lifecycle && typeof record.lifecycle === "object"
      ? record.lifecycle as Record<string, unknown>
      : record;
    this.lifecycle = {
      activeSessions: typeof nested.activeSessions === "number" ? nested.activeSessions : this.lifecycle.activeSessions,
      autoShutdown: typeof nested.autoShutdown === "boolean" ? nested.autoShutdown : this.lifecycle.autoShutdown,
      idleGraceMs: typeof nested.idleGraceMs === "number" ? nested.idleGraceMs : this.lifecycle.idleGraceMs,
      shutdownAt: typeof nested.shutdownAt === "string" ? nested.shutdownAt : null,
    };
    this.requestRender();
  }

  handleSourceEvent(event: string, data: unknown): void {
    if (this.closed) return;
    if (event === "items" && data && typeof data === "object") {
      const record = data as { items?: BoardItem[]; lifecycle?: unknown };
      if (record.lifecycle !== undefined) this.applyLifecycle(record.lifecycle);
      if (Array.isArray(record.items)) this.applyItems(record.items);
      return;
    }
    if (event === "terminals" && data && typeof data === "object") {
      const record = data as { terminals?: BoardTerminalView[]; available?: boolean };
      if (Array.isArray(record.terminals)) this.applyTerminals(record.terminals, record.available !== false);
      return;
    }
    if (event === "lifecycle") { this.applyLifecycle(data); return; }
    if (event === "ready" && data && typeof data === "object") {
      const record = data as { lifecycle?: unknown };
      if (record.lifecycle !== undefined) this.applyLifecycle(record.lifecycle);
    }
  }

  setConnection(state: TuiConnectionState): void {
    if (this.closed) return;
    this.connection = state;
    this.requestRender();
  }

  setLoading(value: boolean): void {
    if (this.closed) return;
    this.loading = value;
    this.requestRender();
  }

  protected scopedItems(): BoardItem[] {
    return filterItemsForScope(this.items, this.scope, {
      ...this.treeContext,
      home: this.home,
    });
  }

  protected visibleInboxItems(): BoardItem[] {
    return filterItemsByInboxFilter(this.scopedItems(), this.inboxFilter);
  }

  protected scopedTerminals(): BoardTerminalView[] {
    return filterTerminalsForScope(this.terminals, this.scope, {
      ...this.treeContext,
      home: this.home,
    });
  }

  protected selectedItem(): BoardItem | null {
    const list = this.visibleInboxItems();
    if (list.length === 0) return null;
    if (this.selectedItemKey) {
      const found = list.find(item => itemKey(item) === this.selectedItemKey);
      if (found) return found;
    }
    const first = list[0];
    this.selectedItemKey = itemKey(first);
    return first;
  }

  protected selectedTerminalEntry(): TuiTreeEntry<BoardTerminalView> | null {
    const entries = this.treeEntries();
    const all = [...entries.active, ...entries.finished];
    if (all.length === 0) return null;
    if (this.selectedTerminalAddress) {
      const found = all.find(entry => entry.terminal.address === this.selectedTerminalAddress);
      if (found) return found;
    }
    this.selectedTerminalAddress = all[0].terminal.address;
    return all[0];
  }

  protected treeEntries() {
    return flattenTerminalForest(this.scopedTerminals(), {
      collapsed: this.collapsedTerminals,
      finishedExpanded: this.finishedExpanded,
    });
  }

  protected visibleFeedEntries() {
    const itemIds = new Set(this.scopedItems().map(item => item.id));
    const terminalIds = new Set(this.scopedTerminals().map(terminal => terminal.address));
    return filterActivityEntries(this.feed.snapshot(), itemIds, terminalIds);
  }

  protected feedDiagramPageSize(): number {
    if (this.feedViewportHeight > 1) return this.feedViewportHeight - 1;
    return Math.max(1, this.getRows() - 6);
  }

  protected scrollFeedDiagram(delta: number): void {
    const maxScroll = Math.max(0, this.feedDiagramLines.length - this.feedDiagramPageSize());
    this.feedDiagramScroll = Math.max(0, Math.min(maxScroll, this.feedDiagramScroll + delta));
    this.requestRender();
  }

  protected setFeedDiagramScroll(value: number): void {
    const maxScroll = Math.max(0, this.feedDiagramLines.length - this.feedDiagramPageSize());
    this.feedDiagramScroll = Math.max(0, Math.min(maxScroll, value));
    this.requestRender();
  }

  protected refreshFeedDiagramIfActive(): void {
    if (this.closed || this.feedMode !== "diagram") return;
    if (this.view !== "feed") {
      this.feedDiagramDirty = true;
      return;
    }
    void this.renderFeedDiagram();
  }

  protected toggleFeedDiagram(): void {
    if (this.feedMode === "diagram") {
      this.feedMode = "list";
      this.feedDiagramToken += 1;
      this.feedDiagramLoading = false;
      this.requestRender();
      return;
    }
    this.feedMode = "diagram";
    this.feedDiagramScroll = 0;
    this.requestRender();
    this.refreshFeedDiagramIfActive();
  }

  protected async renderFeedDiagram(): Promise<void> {
    if (this.closed || this.view !== "feed" || this.feedMode !== "diagram") return;
    const width = this.feedViewportWidth > 0 ? this.feedViewportWidth : Math.max(1, this.getCols() || 80);
    const entries = this.visibleFeedEntries();
    if (width < 56 || entries.length === 0) {
      this.feedDiagramToken += 1;
      this.feedDiagramLoading = false;
      this.feedDiagramDirty = false;
      this.feedDiagramLines = [];
      this.feedDiagramWidth = width;
      this.feedDiagramError = null;
      return;
    }
    const source = buildActivityMermaid(entries, this.scopedTerminals(), this.scopedItems());
    const token = ++this.feedDiagramToken;
    this.feedDiagramLoading = true;
    this.feedDiagramDirty = false;
    this.feedDiagramWidth = width;
    this.feedDiagramError = null;
    this.requestRender();
    try {
      const lines = await renderMermaidToTerminalLines(source, width);
      if (this.closed || token !== this.feedDiagramToken) return;
      if (this.feedMode !== "diagram" || this.view !== "feed") {
        this.feedDiagramLoading = false;
        this.feedDiagramDirty = true;
        return;
      }
      this.feedDiagramLines = lines;
      this.feedDiagramLoading = false;
      this.feedDiagramDirty = false;
      const maxScroll = Math.max(0, lines.length - this.feedDiagramPageSize());
      this.feedDiagramScroll = Math.max(0, Math.min(this.feedDiagramScroll, maxScroll));
      this.requestRender();
    } catch (error) {
      if (this.closed || token !== this.feedDiagramToken) return;
      this.feedDiagramLoading = false;
      this.feedDiagramDirty = false;
      this.feedDiagramError = error instanceof Error ? error.message : String(error);
      this.feedDiagramLines = [];
      this.requestRender();
    }
  }

  protected selectedFeedEntry() {
    const entries = this.visibleFeedEntries();
    if (entries.length === 0) return null;
    if (this.selectedFeedId !== null) {
      const found = entries.find(entry => entry.id === this.selectedFeedId);
      if (found) return found;
    }
    const last = entries[entries.length - 1];
    this.selectedFeedId = last.id;
    return last;
  }

  protected openModal(modal: BaseModal): void {
    if (this.closed || this.overlayActive) return;
    this.overlayActive = true;
    this.currentModal = modal;
    const cols = Math.max(20, this.getCols());
    const rows = Math.max(10, this.getRows());
    const width = Math.max(24, Math.min(cols - 4, modal.preferredWidth));
    const handle = this.tui.showOverlay(modal, {
      width,
      maxHeight: Math.max(6, rows - 2),
      margin: 1,
      anchor: "center",
    });
    this.tui.setFocus(modal);
    this.tui.requestRender();
    this.overlayHandle = handle;
  }

  protected overlayHandle: ReturnType<TUI["showOverlay"]> | null = null;

  markClosed(): void {
    if (this.closed) return;
    this.closed = true;
    if (this.toast) {
      clearTimeout(this.toast.timer);
      this.toast = null;
    }
    this.currentModal?.dispose();
    this.currentModal = null;
    if (this.overlayHandle) {
      try { this.overlayHandle.hide(); } catch { /* already removed */ }
      this.overlayHandle = null;
    }
    this.overlayActive = false;
  }

  closeModal(): void {
    const modal = this.currentModal;
    this.currentModal = null;
    modal?.dispose();
    if (this.overlayHandle) {
      try { this.overlayHandle.hide(); } catch { /* already removed */ }
      this.overlayHandle = null;
    }
    this.overlayActive = false;
    if (!this.closed) {
      this.tui.setFocus(this);
      this.tui.requestRender();
    }
  }

}
