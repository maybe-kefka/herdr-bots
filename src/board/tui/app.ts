// 轻量 Board TUI 应用基类：状态、收件箱表单与操作。
import { type Component, type Focusable, type OverlayHandle, type TuiHost } from "./pi-tui.js";
import type { BoardField, BoardItem } from "../store/index.js";
import type { BoardTerminalView } from "../shared/terminal-types.js";
import type { BoardTuiDataSource, TuiConnectionState } from "./data.js";
import {
  buildAnswers, buildBoardLinkTitle, collectTreeTerminalScope, fieldValue,
  filterItemsByInboxFilter, filterItemsForScope, filterTerminalsForScope, isFailedItem, isOpenItem,
  itemKey, resolveOpenTarget, setDraftField, sortBoardItems,
  type FormDraft, type FormErrors, type LifecycleLike, type TreeScopeContext, type TuiInboxFilter, type TuiScope,
} from "./state.js";
import { osc52CopySequence, oscTitleSequence } from "./ansi.js";
import { EditorModal, InfoModal, InputModal, OptionModal, type BaseModal, type OptionItem } from "./modals.js";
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
  focused = false;
  protected readonly source: BoardTuiDataSource;
  protected readonly home: string;
  protected readonly stdout: NodeJS.WriteStream;
  protected readonly treeRoot: string | null;
  protected readonly onQuit: () => void;
  protected readonly appLabel: string;
  protected scope: TuiScope;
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
  protected inboxFocus: "list" | "form" = "list";
  protected formFieldIndex = 0;
  protected toast: { text: string; kind: "ok" | "error"; timer: NodeJS.Timeout } | null = null;
  protected loading = true;
  protected closed = false;
  protected lastTitle = "bots-board";
  protected overlayActive = false;
  protected currentModal: BaseModal | null = null;
  protected overlayHandle: OverlayHandle | null = null;
  constructor(
    protected readonly tui: TuiHost,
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
  invalidate(): void { /* state-driven render */ }
  abstract render(width: number): readonly string[];
  abstract handleInput(data: string): void;
  protected requestRender(): void { if (!this.closed) this.tui.requestRender(); }
  protected showToast(text: string, kind: "ok" | "error" = "ok"): void {
    if (this.closed) return;
    if (this.toast) clearTimeout(this.toast.timer);
    const timer = setTimeout(() => { if (this.toast?.timer === timer) { this.toast = null; this.requestRender(); } }, 3500);
    timer.unref?.();
    this.toast = { text, kind, timer };
    this.requestRender();
  }
  protected updateTreeContext(): void { this.treeContext = collectTreeTerminalScope(this.terminals, this.treeRoot, this.home); }
  protected updateTitle(): void {
    if (this.closed) return;
    const next = buildBoardLinkTitle(this.items, this.terminals, this.treeContext);
    if (next === this.lastTitle) return;
    this.lastTitle = next;
    try { this.stdout.write(oscTitleSequence(next)); } catch { /* terminal closed */ }
  }
  restoreTitle(): void {
    try { this.stdout.write(oscTitleSequence("bots-board")); } catch { /* terminal closed */ }
    this.lastTitle = "bots-board";
  }
  applyItems(nextItems: BoardItem[]): void {
    if (this.closed) return;
    this.items = sortBoardItems(nextItems);
    this.loading = false;
    if (this.selectedItemKey) {
      const visible = this.visibleInboxItems();
      const all = this.items.find(item => itemKey(item) === this.selectedItemKey);
      if (!all || !visible.some(item => itemKey(item) === this.selectedItemKey)) {
        if (!all) this.selectedItemKey = null;
      }
    }
    const selected = this.selectedItem();
    if (selected) this.selectedItemKey = itemKey(selected);
    this.updateTreeContext();
    this.updateTitle();
    this.requestRender();
  }
  applyTerminals(nextTerminals: BoardTerminalView[]): void {
    if (this.closed) return;
    this.terminals = nextTerminals.slice();
    this.updateTreeContext();
    this.updateTitle();
    this.requestRender();
  }
  applyLifecycle(data: unknown): void {
    if (this.closed || !data || typeof data !== "object") return;
    const record = data as Record<string, unknown>;
    const nested = record.lifecycle && typeof record.lifecycle === "object" ? record.lifecycle as Record<string, unknown> : record;
    const number = (key: string, fallback: number): number => typeof nested[key] === "number" ? nested[key] as number : fallback;
    const boolean = (key: string, fallback: boolean): boolean => typeof nested[key] === "boolean" ? nested[key] as boolean : fallback;
    this.lifecycle = {
      activeSessions: number("activeSessions", this.lifecycle.activeSessions),
      autoShutdown: boolean("autoShutdown", this.lifecycle.autoShutdown),
      idleGraceMs: number("idleGraceMs", this.lifecycle.idleGraceMs),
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
      const record = data as { terminals?: BoardTerminalView[] };
      if (Array.isArray(record.terminals)) this.applyTerminals(record.terminals);
      return;
    }
    if (event === "lifecycle") { this.applyLifecycle(data); return; }
    if (event === "ready" && data && typeof data === "object") {
      const record = data as { lifecycle?: unknown };
      if (record.lifecycle !== undefined) this.applyLifecycle(record.lifecycle);
    }
  }
  setConnection(state: TuiConnectionState): void { if (!this.closed) { this.connection = state; this.requestRender(); } }
  setLoading(value: boolean): void { if (!this.closed) { this.loading = value; this.requestRender(); } }
  protected scopedItems(): BoardItem[] { return filterItemsForScope(this.items, this.scope, { ...this.treeContext, home: this.home }); }
  protected visibleInboxItems(): BoardItem[] { return filterItemsByInboxFilter(this.scopedItems(), this.inboxFilter); }
  protected scopedTerminals(): BoardTerminalView[] {
    return filterTerminalsForScope(this.terminals, this.scope, { ...this.treeContext, home: this.home });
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
  protected openModal(modal: BaseModal): void {
    if (this.closed || this.overlayActive) return;
    this.overlayActive = true;
    this.currentModal = modal;
    const cols = Math.max(20, this.getCols());
    const rows = Math.max(10, this.getRows());
    const width = Math.max(24, Math.min(cols - 4, modal.preferredWidth));
    this.overlayHandle = this.tui.showOverlay(modal, { width, maxHeight: Math.max(6, rows - 2), margin: 1, anchor: "center" });
    this.tui.setFocus(modal);
    this.tui.requestRender();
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
    if (!this.closed) { this.tui.setFocus(this); this.tui.requestRender(); }
  }
  markClosed(): void {
    if (this.closed) return;
    this.closed = true;
    if (this.toast) { clearTimeout(this.toast.timer); this.toast = null; }
    this.currentModal?.dispose();
    this.currentModal = null;
    if (this.overlayHandle) {
      try { this.overlayHandle.hide(); } catch { /* already removed */ }
      this.overlayHandle = null;
    }
    this.overlayActive = false;
  }
  protected moveInboxSelection(delta: number): void {
    const list = this.visibleInboxItems();
    if (list.length === 0) return;
    const current = this.selectedItem();
    const index = current ? list.findIndex(item => itemKey(item) === itemKey(current)) : 0;
    const next = list[Math.max(0, Math.min(list.length - 1, (index < 0 ? 0 : index) + delta))];
    if (next) { this.selectedItemKey = itemKey(next); this.inboxFocus = "list"; this.formFieldIndex = 0; }
    this.requestRender();
  }
  protected moveFormField(delta: number, item: BoardItem): void {
    const count = item.fields?.length ?? 0;
    if (count === 0) return;
    this.formFieldIndex = Math.max(0, Math.min(count - 1, this.formFieldIndex + delta));
    this.requestRender();
  }
  private updateDraft(item: BoardItem, field: BoardField, value: unknown): void {
    const key = itemKey(item);
    this.drafts.set(key, setDraftField(this.drafts.get(key) ?? {}, field.name, value));
    const errors = this.errors.get(key);
    if (errors && errors[field.name]) {
      const rest = { ...errors };
      delete rest[field.name];
      if (Object.keys(rest).length) this.errors.set(key, rest); else this.errors.delete(key);
    }
    this.requestRender();
  }
  protected editField(item: BoardItem, field: BoardField): void {
    const current = fieldValue(field, this.drafts.get(itemKey(item)) ?? {});
    const update = (value: unknown): void => this.updateDraft(item, field, value);
    if (field.type === "boolean") { update(!Boolean(current)); return; }
    const label = field.label || field.name;
    if (field.type === "select" || field.type === "multiselect") {
      const multi = field.type === "multiselect";
      const options: OptionItem[] = (field.options ?? []).map(option => ({ value: option, label: option }));
      this.openModal(new OptionModal(this.tui, () => this.closeModal(), {
        title: `${label} · ${multi ? "多选" : "单选"}`, items: options, multi,
        initial: multi ? (Array.isArray(current) ? current : []) : (typeof current === "string" ? current : ""),
        onSubmit: values => update(multi ? values : values[0] ?? ""),
      }, () => this.getRows()));
      return;
    }
    if (field.type === "textarea") {
      this.openModal(new EditorModal(this.tui, () => this.closeModal(), {
        title: `${label} · 多行输入`, initial: typeof current === "string" ? current : "", onSubmit: update,
      }, () => this.getRows()));
      return;
    }
    this.openModal(new InputModal(this.tui, () => this.closeModal(), {
      title: `${label} · 文本输入`, initial: typeof current === "string" ? current : "",
      placeholder: field.required ? "必填" : "可留空", onSubmit: update,
    }, () => this.getRows()));
  }
  protected submitCurrentItem(item: BoardItem): void {
    const key = itemKey(item);
    if (!isOpenItem(item)) { this.showToast("该卡片已作答，答案只读", "error"); return; }
    if (this.submitting.has(key)) return;
    const { answers, errors } = buildAnswers(item, this.drafts.get(key) ?? {});
    if (Object.keys(errors).length > 0) {
      this.errors.set(key, errors);
      this.showToast("请先补全表单中的必填字段", "error");
      return;
    }
    this.errors.delete(key);
    this.submitting.add(key);
    void this.source.submitAnswers(item, answers).then(saved => {
      this.drafts.delete(key);
      this.errors.delete(key);
      this.inboxFocus = "list";
      this.formFieldIndex = 0;
      const next = this.items.some(entry => itemKey(entry) === key && entry.home === saved.home && entry.id === saved.id)
        ? this.items.map(entry => (itemKey(entry) === itemKey(saved) ? saved : entry))
        : [saved, ...this.items];
      this.applyItems(next);
      this.showToast("已保存答案并开始投递", "ok");
    }).catch(error => {
      this.showToast(error instanceof Error ? error.message : String(error), "error");
    }).finally(() => { this.submitting.delete(key); });
  }
  protected retryDelivery(item: BoardItem): void {
    if (!isFailedItem(item)) { this.showToast("仅投递失败的卡片可重试", "error"); return; }
    void this.source.deliverItem(item, null).then(saved => {
      this.applyItems(this.items.map(entry => (itemKey(entry) === itemKey(saved) ? saved : entry)));
      this.showToast("已重新投递", "ok");
    }).catch(error => {
      this.showToast(error instanceof Error ? error.message : String(error), "error");
    });
  }
  protected openUrlForCurrent(): void {
    const target = resolveOpenTarget({
      selectedItem: this.selectedItem(),
      itemUrl: id => this.source.itemUrl(id),
      openUrl: this.source.openUrl,
    });
    if (!target.url) { this.showToast("看板未运行，暂无直达链接（可先运行 bots board --bg）", "error"); return; }
    try { this.stdout.write(osc52CopySequence(target.url)); } catch { /* fallback link only */ }
    const note = target.cardId
      ? `卡片 #${target.cardId} 直达链接（已通过 OSC 52 复制）`
      : "看板直达链接（已通过 OSC 52 复制）";
    this.openModal(new InfoModal(this.tui, () => this.closeModal(), { title: "打开 Web UI", url: target.url, note }, () => this.getRows()));
  }
  stateNeedsPoll(): boolean { return this.connection !== "live" || this.source.kind === "offline"; }
  refreshData(): Promise<void> {
    return (async () => {
      if (this.closed) return;
      try {
        const [items, terminals] = await Promise.all([this.source.fetchItems(), this.source.fetchTerminals()]);
        if (this.closed) return;
        this.applyItems(items);
        this.applyTerminals(terminals.terminals);
      } catch (error) {
        if (!this.closed) this.showToast(error instanceof Error ? error.message : String(error), "error");
      }
    })();
  }
}
