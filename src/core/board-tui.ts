import {
  Editor, Input, Key, matchesKey, decodePrintableKey, ProcessTerminal, TuiAltScreen,
  truncateToWidth, visibleWidth, hyperlink,
  type Component, type EditorTheme, type Focusable, type SelectListTheme, type TUI,
} from "./pi-tui.js";
import type { BoardField, BoardItem } from "./board.js";
import type { BoardTerminalView } from "./board-server.js";
import type { BoardTuiDataSource, TuiConnectionState } from "./board-tui-data.js";
import {
  ActivityFeed, buildAnswers, buildBoardLinkTitle, collectTreeTerminalScope, countScopeStatus,
  cycleInboxFilter, cycleScope, cycleView, deliveryStatusOf, fieldValue, filterActivityEntries,
  filterItemsByInboxFilter, filterItemsForScope, filterTerminalsForScope, flattenTerminalForest,
  formatAnswerDisplay, formatSessionSummary, inboxFilterLabel, isFailedItem, isOpenItem, resolveOpenTarget,
  isProtectedTerminal, itemKey, scopeLabel, setDraftField, sortBoardItems, toggleMultiOption,
  viewLabel, wrapDisplayLines, wrapPreviewContent, stripAnsiEscapes,
  type FormDraft, type FormErrors, type LifecycleLike, type TreeScopeContext, type TuiInboxFilter,
  type TuiScope, type TuiTreeEntry, type TuiView,
} from "./board-tui-state.js";

const ANSI = {
  reset: "\x1b[0m",
  bold: "\x1b[1m",
  dim: "\x1b[2m",
  reverse: "\x1b[7m",
  red: "\x1b[31m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  blue: "\x1b[34m",
  magenta: "\x1b[35m",
  cyan: "\x1b[36m",
  gray: "\x1b[90m",
};

function bold(text: string): string { return `${ANSI.bold}${text}${ANSI.reset}`; }
function dim(text: string): string { return `${ANSI.dim}${text}${ANSI.reset}`; }
function red(text: string): string { return `${ANSI.red}${text}${ANSI.reset}`; }
function green(text: string): string { return `${ANSI.green}${text}${ANSI.reset}`; }
function yellow(text: string): string { return `${ANSI.yellow}${text}${ANSI.reset}`; }
function cyan(text: string): string { return `${ANSI.cyan}${text}${ANSI.reset}`; }
function gray(text: string): string { return `${ANSI.gray}${text}${ANSI.reset}`; }

function fitText(text: string, width: number): string {
  return truncateToWidth(text, Math.max(0, width), "");
}

function padText(text: string, width: number): string {
  const safeWidth = Math.max(0, width);
  const trimmed = fitText(text, safeWidth);
  const visible = visibleWidth(trimmed);
  return visible >= safeWidth ? trimmed : `${trimmed}${" ".repeat(safeWidth - visible)}`;
}

export function oscTitleSequence(title: string): string {
  const clean = title.replace(/[\x00-\x1f\x7f]/g, " ").trim() || "bots-board";
  return `\x1b]0;${clean}\x07\x1b]2;${clean}\x07`;
}

export function osc8Link(url: string, label: string): string {
  const cleanUrl = url.replace(/[\x00-\x1f\x7f]/g, "");
  return hyperlink(label, cleanUrl);
}

export function osc52CopySequence(text: string): string {
  return `\x1b]52;c;${Buffer.from(text, "utf8").toString("base64")}\x07`;
}

export { shouldUsePlainTui } from "./board-tui-mode.js";

const editorSelectTheme: SelectListTheme = {
  selectedPrefix: text => text,
  selectedText: text => text,
  description: text => dim(text),
  scrollInfo: text => dim(text),
  noMatch: text => dim(text),
};

const editorTheme: EditorTheme = {
  borderColor: text => dim(text),
  selectList: editorSelectTheme,
};

export abstract class BaseModal implements Component, Focusable {
  private _focused = false;
  protected disposed = false;
  readonly preferredWidth: number;
  abstract readonly titleText: string;
  protected constructor(
    protected readonly tui: TUI,
    protected readonly closeModal: () => void,
    preferredWidth = 64,
    protected readonly getRows: () => number = () => 24,
  ) {
    this.preferredWidth = preferredWidth;
  }

  get focused(): boolean { return this._focused; }
  set focused(value: boolean) {
    this._focused = value;
    this.onFocusChange(value);
  }

  protected onFocusChange(_value: boolean): void { /* optional */ }

  dispose(): void {
    this.disposed = true;
  }

  abstract renderBody(width: number): string[];
  abstract handleInput(data: string): void;
  invalidate(): void { /* subclasses rebuild per render */ }

  render(width: number): readonly string[] {
    const safeWidth = Math.max(8, width);
    const inner = Math.max(1, safeWidth - 4);
    const body = this.renderBody(inner);
    const lines = [bold(fitText(this.titleText, inner))];
    for (const line of body) {
      for (const piece of String(line).split("\n")) lines.push(piece);
    }
    const top = `┌${"─".repeat(Math.max(0, safeWidth - 2))}┐`;
    const bottom = `└${"─".repeat(Math.max(0, safeWidth - 2))}┘`;
    return [top, ...lines.map(line => `│ ${padText(line, inner)} │`), bottom];
  }
}

class InputModal extends BaseModal {
  readonly titleText: string;
  private readonly input: Input;
  private readonly hint: string;
  private readonly submitValue: (value: string) => void;

  constructor(
    tui: TUI,
    closeModal: () => void,
    options: {
      title: string;
      initial?: string;
      placeholder?: string;
      hint?: string;
      preferredWidth?: number;
      onSubmit: (value: string) => void;
    },
    getRows?: () => number,
  ) {
    super(tui, closeModal, options.preferredWidth ?? 64, getRows);
    this.titleText = options.title;
    this.hint = options.hint ?? "Enter 确认 · Esc 取消";
    this.submitValue = options.onSubmit;
    this.input = new Input({ placeholder: options.placeholder });
    if (options.initial) this.input.setValue(options.initial);
    this.input.onSubmit = value => {
      this.closeModal();
      this.submitValue(value);
    };
    this.input.onEscape = () => this.closeModal();
  }

  protected onFocusChange(value: boolean): void {
    this.input.focused = value;
  }

  renderBody(width: number): string[] {
    const inputLines = this.input.render(width);
    return [inputLines[0] ?? "", dim(this.hint)];
  }

  handleInput(data: string): void {
    if (matchesKey(data, Key.escape)) { this.closeModal(); return; }
    this.input.handleInput(data);
  }
}

class EditorModal extends BaseModal {
  readonly titleText: string;
  private readonly editor: Editor;
  private readonly hint = "Enter 保存 · Shift+Enter / Ctrl+J 换行 · Esc 取消";

  constructor(
    tui: TUI,
    closeModal: () => void,
    options: { title: string; initial?: string; preferredWidth?: number; onSubmit: (value: string) => void },
    getRows?: () => number,
  ) {
    super(tui, closeModal, options.preferredWidth ?? 80, getRows);
    this.titleText = options.title;
    this.editor = new Editor(tui, editorTheme);
    this.editor.setText(options.initial ?? "");
    this.editor.onSubmit = value => {
      this.closeModal();
      options.onSubmit(value);
    };
  }

  protected onFocusChange(value: boolean): void {
    this.editor.focused = value;
  }

  renderBody(width: number): string[] {
    const maxLines = Math.max(4, this.getRows() - 9);
    const editorLines = this.editor.render(width).slice(0, maxLines);
    return [dim(this.hint), ...editorLines];
  }

  handleInput(data: string): void {
    if (matchesKey(data, Key.escape)) { this.closeModal(); return; }
    this.editor.handleInput(data);
  }
}

interface OptionItem {
  value: string;
  label: string;
}

class OptionModal extends BaseModal {
  readonly titleText: string;
  private readonly options: OptionItem[];
  private readonly multi: boolean;
  private readonly submitValues: (values: string[]) => void;
  private readonly checked = new Set<string>();
  private index = 0;

  constructor(
    tui: TUI,
    closeModal: () => void,
    options: {
      title: string;
      items: OptionItem[];
      multi?: boolean;
      initial?: string | string[] | unknown;
      preferredWidth?: number;
      onSubmit: (values: string[]) => void;
    },
    getRows?: () => number,
  ) {
    super(tui, closeModal, options.preferredWidth ?? 56, getRows);
    this.titleText = options.title;
    this.options = options.items.slice();
    this.multi = Boolean(options.multi);
    this.submitValues = options.onSubmit;
    if (this.multi) {
      const initial = Array.isArray(options.initial) ? options.initial : [];
      for (const value of initial) if (typeof value === "string") this.checked.add(value);
    } else {
      const initial = typeof options.initial === "string" ? options.initial : "";
      const found = this.options.findIndex(item => item.value === initial);
      this.index = found >= 0 ? found : 0;
    }
  }

  private move(delta: number): void {
    if (this.options.length === 0) return;
    this.index = Math.max(0, Math.min(this.options.length - 1, this.index + delta));
    this.tui.requestRender();
  }

  private toggleCurrent(): void {
    const item = this.options[this.index];
    if (!item) return;
    if (this.checked.has(item.value)) this.checked.delete(item.value);
    else this.checked.add(item.value);
    this.tui.requestRender();
  }

  renderBody(width: number): string[] {
    const lines: string[] = [];
    if (this.options.length === 0) lines.push(dim("（无可选项）"));
    const maxVisible = Math.max(3, Math.min(this.options.length || 1, this.getRows() - 9));
    let start = Math.max(0, this.index - Math.floor(maxVisible / 2));
    start = Math.min(start, Math.max(0, this.options.length - maxVisible));
    const visible = this.options.slice(start, start + maxVisible);
    for (let offset = 0; offset < visible.length; offset += 1) {
      const option = visible[offset];
      const absoluteIndex = start + offset;
      const selected = absoluteIndex === this.index;
      const prefix = selected ? "> " : "  ";
      const check = this.multi ? `${this.checked.has(option.value) ? "[x]" : "[ ]"} ` : "";
      const line = `${prefix}${check}${option.label}`;
      lines.push(selected ? `${ANSI.reverse}${padText(fitText(line, width), width)}${ANSI.reset}` : fitText(line, width));
    }
    const hint = this.multi
      ? `${this.checked.size} 已选 · Space 勾选 · Enter 确认 · Esc 取消`
      : "↑/↓ 或 j/k 选择 · Enter 确认 · Esc 取消";
    lines.push(dim(fitText(hint, width)));
    return lines;
  }

  handleInput(data: string): void {
    if (matchesKey(data, Key.escape)) { this.closeModal(); return; }
    const char = printableChar(data);
    if (matchesKey(data, Key.up) || char === "k") { this.move(-1); return; }
    if (matchesKey(data, Key.down) || char === "j") { this.move(1); return; }
    if (matchesKey(data, Key.space)) {
      if (this.multi) { this.toggleCurrent(); return; }
      const item = this.options[this.index];
      if (item) { this.closeModal(); this.submitValues([item.value]); }
      return;
    }
    if (matchesKey(data, Key.enter)) {
      if (this.multi) {
        const values = this.options.filter(item => this.checked.has(item.value)).map(item => item.value);
        this.closeModal();
        this.submitValues(values);
      } else {
        const item = this.options[this.index];
        if (item) { this.closeModal(); this.submitValues([item.value]); }
      }
      return;
    }
    if (this.multi && char === "a") {
      if (this.checked.size === this.options.length) this.checked.clear();
      else for (const item of this.options) this.checked.add(item.value);
      this.tui.requestRender();
    }
  }
}

class ConfirmModal extends BaseModal {
  readonly titleText: string;
  private readonly lines: string[];
  private readonly onConfirm: () => void;

  constructor(
    tui: TUI,
    closeModal: () => void,
    options: { title: string; message: string | string[]; onConfirm: () => void; preferredWidth?: number },
    getRows?: () => number,
  ) {
    super(tui, closeModal, options.preferredWidth ?? 60, getRows);
    this.titleText = options.title;
    this.lines = Array.isArray(options.message) ? options.message : [options.message];
    this.onConfirm = options.onConfirm;
  }

  renderBody(width: number): string[] {
    const lines = this.lines.flatMap(line => wrapDisplayLines([line], width));
    lines.push(dim("y 确认 · n / Esc 取消"));
    return lines;
  }

  handleInput(data: string): void {
    if (matchesKey(data, Key.escape)) { this.closeModal(); return; }
    const char = printableChar(data);
    if (char === "y" || char === "Y") {
      this.closeModal();
      this.onConfirm();
      return;
    }
    if (char === "n" || char === "N" || char === "q") {
      this.closeModal();
    }
  }
}

class InfoModal extends BaseModal {
  readonly titleText: string;
  private readonly url: string;
  private readonly note: string;
  private readonly extraLines: string[];

  constructor(
    tui: TUI,
    closeModal: () => void,
    options: { title: string; url?: string; note?: string; extraLines?: string[]; preferredWidth?: number },
    getRows?: () => number,
  ) {
    super(tui, closeModal, options.preferredWidth ?? 72, getRows);
    this.titleText = options.title;
    this.url = options.url ?? "";
    this.note = options.note ?? "";
    this.extraLines = options.extraLines ?? [];
  }

  renderBody(width: number): string[] {
    const lines: string[] = [];
    if (this.note) lines.push(...wrapDisplayLines([this.note], width));
    for (const extra of this.extraLines) lines.push(...wrapDisplayLines([extra], width));
    if (this.url) {
      lines.push(osc8Link(this.url, cyan("↗ 点击打开 Web UI（OSC 8）")));
      lines.push("");
      lines.push(...wrapDisplayLines([this.url], width));
    }
    lines.push(dim("按任意键关闭"));
    return lines;
  }

  handleInput(_data: string): void {
    this.closeModal();
  }
}

class ScrollTextModal extends BaseModal {
  readonly titleText: string;
  private readonly content: string;
  private readonly meta: string;
  private scroll = 0;
  private wrapped: string[] = [];
  private wrappedWidth = 0;

  constructor(
    tui: TUI,
    closeModal: () => void,
    options: { title: string; content: string; meta?: string; preferredWidth?: number },
    getRows?: () => number,
  ) {
    super(tui, closeModal, options.preferredWidth ?? Math.max(60, 100), getRows);
    this.titleText = options.title;
    this.content = options.content;
    this.meta = options.meta ?? "";
  }

  private pageSize(): number {
    return Math.max(3, this.getRows() - 8);
  }

  renderBody(width: number): string[] {
    if (this.wrappedWidth !== width || this.wrapped.length === 0) {
      this.wrapped = wrapDisplayLines(stripAnsiEscapes(this.content).split(/\r?\n/), width);
      this.wrappedWidth = width;
    }
    const total = this.wrapped.length;
    const page = this.pageSize();
    const maxScroll = Math.max(0, total - page);
    this.scroll = Math.max(0, Math.min(maxScroll, this.scroll));
    const lines: string[] = [];
    if (this.meta) lines.push(dim(fitText(this.meta, width)));
    const slice = this.wrapped.slice(this.scroll, this.scroll + page);
    lines.push(...(slice.length ? slice : [dim("（无输出）")]));
    const info = total > page ? `  [${this.scroll + 1}-${Math.min(total, this.scroll + page)}/${total}]` : "";
    lines.push(dim(fitText(`j/k 滚动 · PgUp/PgDn 翻页 · Home/End · Esc 关闭${info}`, width)));
    return lines;
  }

  handleInput(data: string): void {
    if (matchesKey(data, Key.escape)) { this.closeModal(); return; }
    const char = printableChar(data);
    if (char === "q") { this.closeModal(); return; }
    if (matchesKey(data, Key.down) || char === "j") { this.scroll += 1; this.tui.requestRender(); return; }
    if (matchesKey(data, Key.up) || char === "k") { this.scroll = Math.max(0, this.scroll - 1); this.tui.requestRender(); return; }
    if (matchesKey(data, Key.pageDown) || matchesKey(data, Key.ctrl("f")) || char === " ") {
      this.scroll += this.pageSize();
      this.tui.requestRender();
      return;
    }
    if (matchesKey(data, Key.pageUp) || matchesKey(data, Key.ctrl("b"))) {
      this.scroll = Math.max(0, this.scroll - this.pageSize());
      this.tui.requestRender();
      return;
    }
    if (matchesKey(data, Key.home)) { this.scroll = 0; this.tui.requestRender(); return; }
    if (matchesKey(data, Key.end)) { this.scroll = Number.MAX_SAFE_INTEGER; this.tui.requestRender(); }
  }
}

class PreviewModal extends BaseModal {
  readonly titleText: string;
  private readonly files: string[];
  private readonly loadFile: (path: string) => Promise<{ content: string }>;
  private index = 0;
  private content: string | null = null;
  private loading = false;
  private error: string | null = null;
  private scroll = 0;
  private loadToken = 0;
  private renderedLines: string[] = [];
  private renderedWidth = 0;

  override dispose(): void {
    super.dispose();
    this.loadToken += 1;
  }

  private redraw(): void {
    if (!this.disposed) this.tui.requestRender();
  }

  constructor(
    tui: TUI,
    closeModal: () => void,
    options: {
      title: string;
      files: string[];
      loadFile: (path: string) => Promise<{ content: string }>;
      preferredWidth?: number;
    },
    getRows?: () => number,
  ) {
    super(tui, closeModal, options.preferredWidth ?? 100, getRows);
    this.titleText = options.title;
    this.files = options.files.slice();
    this.loadFile = options.loadFile;
    void this.load(0);
  }

  private async load(index: number): Promise<void> {
    if (this.files.length === 0) { this.loading = false; this.error = "没有附件"; return; }
    this.index = Math.max(0, Math.min(this.files.length - 1, index));
    this.scroll = 0;
    this.loading = true;
    this.error = null;
    this.content = null;
    this.renderedLines = [];
    const token = ++this.loadToken;
    this.redraw();
    try {
      const data = await this.loadFile(this.files[this.index]);
      if (token !== this.loadToken || this.disposed) return;
      this.content = data.content;
      this.loading = false;
      this.redraw();
    } catch (error) {
      if (token !== this.loadToken || this.disposed) return;
      this.loading = false;
      this.error = error instanceof Error ? error.message : String(error);
      this.redraw();
    }
  }

  private pageSize(): number {
    return Math.max(3, this.getRows() - 10);
  }

  renderBody(width: number): string[] {
    const path = this.files[this.index] ?? "";
    const headerParts = [`文件 ${this.index + 1}/${this.files.length || 1}`, path];
    const lines: string[] = [cyan(fitText(headerParts.join(" · "), width))];
    if (this.loading) {
      lines.push(dim("加载中..."));
    } else if (this.error) {
      lines.push(red(`预览失败: ${this.error}`));
    } else {
      const content = this.content ?? "";
      if (this.renderedWidth !== width || this.renderedLines.length === 0) {
        this.renderedLines = wrapPreviewContent(path, content, width);
        this.renderedWidth = width;
      }
      const total = this.renderedLines.length;
      const visibleRows = this.pageSize();
      const maxScroll = Math.max(0, total - visibleRows);
      this.scroll = Math.max(0, Math.min(maxScroll, this.scroll));
      const slice = this.renderedLines.slice(this.scroll, this.scroll + visibleRows);
      lines.push(...slice);
      const scrollInfo = total > visibleRows ? `  [${this.scroll + 1}-${Math.min(total, this.scroll + visibleRows)}/${total}]` : "";
      lines.push(dim(fitText(`j/k 滚动 · PgUp/PgDn 翻页 · [ ] 切换文件 · r 重载 · Esc 关闭${scrollInfo}`, width)));
    }
    if (this.loading || this.error) {
      lines.push(dim(fitText("[ ] 切换文件 · r 重载 · Esc 关闭", width)));
    }
    return lines;
  }

  handleInput(data: string): void {
    if (matchesKey(data, Key.escape)) { this.closeModal(); return; }
    const char = printableChar(data);
    if (char === "q") { this.closeModal(); return; }
    if (matchesKey(data, Key.down) || char === "j") { this.scroll += 1; this.tui.requestRender(); return; }
    if (matchesKey(data, Key.up) || char === "k") { this.scroll = Math.max(0, this.scroll - 1); this.tui.requestRender(); return; }
    if (matchesKey(data, Key.pageDown) || matchesKey(data, Key.ctrl("f")) || char === " ") {
      this.scroll += this.pageSize();
      this.tui.requestRender();
      return;
    }
    if (matchesKey(data, Key.pageUp) || matchesKey(data, Key.ctrl("b"))) {
      this.scroll = Math.max(0, this.scroll - this.pageSize());
      this.tui.requestRender();
      return;
    }
    if (matchesKey(data, Key.home)) { this.scroll = 0; this.tui.requestRender(); return; }
    if (matchesKey(data, Key.end)) { this.scroll = Number.MAX_SAFE_INTEGER; this.tui.requestRender(); return; }
    if (matchesKey(data, Key.right) || char === "]") {
      void this.load(this.index + 1);
      return;
    }
    if (matchesKey(data, Key.left) || char === "[") {
      void this.load(this.index - 1);
      return;
    }
    if (char === "r") { void this.load(this.index); }
  }
}

function printableChar(data: string): string | null {
  const decoded = decodePrintableKey(data);
  if (typeof decoded === "string" && decoded.length > 0) return decoded;
  return data.length === 1 ? data : null;
}

function formatValuePreview(field: BoardField, value: unknown): string {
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

function baseName(path: string): string {
  const parts = path.split(/[\\/]/).filter(Boolean);
  return parts.length ? parts[parts.length - 1] : path;
}

function groupBadge(group: string): string {
  if (group === "needs_attention") return red("● 需关注");
  if (group === "working") return cyan("● 运行中");
  if (group === "finished") return gray("○ 已结束");
  return gray("○ 空闲");
}

function statusIcon(item: BoardItem): string {
  if (isOpenItem(item)) return yellow("?");
  const delivery = deliveryStatusOf(item);
  if (delivery === "delivered") return green("✓");
  if (delivery === "delivery_failed") return red("×");
  if (delivery === "delivering") return yellow("…");
  return dim("•");
}

function itemStatusLabel(item: BoardItem): string {
  if (isOpenItem(item)) return "待回答";
  const delivery = deliveryStatusOf(item);
  if (delivery === "delivered") return "已送达";
  if (delivery === "delivery_failed") return "投递失败";
  if (delivery === "delivering") return "投递中";
  return "已保存";
}

export interface BoardTuiOptions {
  source: BoardTuiDataSource;
  home: string;
  treeRoot: string | null;
  appLabel?: string;
  initialScope?: TuiScope;
  stdout?: NodeJS.WriteStream;
  onQuit?: () => void;
}

export class BoardTuiApp implements Component, Focusable {
  focused = false;
  private readonly source: BoardTuiDataSource;
  private readonly home: string;
  private readonly stdout: NodeJS.WriteStream;
  private readonly treeRoot: string | null;
  private readonly onQuit: () => void;
  private readonly appLabel: string;
  private view: TuiView = "inbox";
  private scope: TuiScope = "tree";
  private inboxFilter: TuiInboxFilter = "inbox";
  private items: BoardItem[] = [];
  private terminals: BoardTerminalView[] = [];
  private lifecycle: LifecycleLike = { activeSessions: 0, autoShutdown: false, idleGraceMs: 0, shutdownAt: null };
  private connection: TuiConnectionState = "reconnecting";
  private treeContext: TreeScopeContext;
  private drafts = new Map<string, FormDraft>();
  private errors = new Map<string, FormErrors>();
  private submitting = new Set<string>();
  private selectedItemKey: string | null = null;
  private selectedTerminalAddress: string | null = null;
  private selectedFeedId: number | null = null;
  private inboxFocus: "list" | "form" = "list";
  private formFieldIndex = 0;
  private collapsedTerminals = new Set<string>();
  private finishedExpanded = false;
  private feed = new ActivityFeed();
  private toast: { text: string; kind: "ok" | "error"; timer: NodeJS.Timeout } | null = null;
  private loading = true;
  private closed = false;
  private lastTitle = "bots-board";
  private terminalAvailable = true;
  private overlayActive = false;
  private currentModal: BaseModal | null = null;

  constructor(
    private readonly tui: TUI,
    options: BoardTuiOptions,
    private readonly getCols: () => number,
    private readonly getRows: () => number,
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

  private requestRender(): void {
    if (!this.closed) this.tui.requestRender();
  }

  private showToast(text: string, kind: "ok" | "error" = "ok"): void {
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

  private updateTreeContext(): void {
    this.treeContext = collectTreeTerminalScope(this.terminals, this.treeRoot, this.home);
  }

  private updateTitle(): void {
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

  private scopedItems(): BoardItem[] {
    return filterItemsForScope(this.items, this.scope, {
      ...this.treeContext,
      home: this.home,
    });
  }

  private visibleInboxItems(): BoardItem[] {
    return filterItemsByInboxFilter(this.scopedItems(), this.inboxFilter);
  }

  private scopedTerminals(): BoardTerminalView[] {
    return filterTerminalsForScope(this.terminals, this.scope, {
      ...this.treeContext,
      home: this.home,
    });
  }

  private selectedItem(): BoardItem | null {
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

  private selectedTerminalEntry(): TuiTreeEntry<BoardTerminalView> | null {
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

  private treeEntries() {
    return flattenTerminalForest(this.scopedTerminals(), {
      collapsed: this.collapsedTerminals,
      finishedExpanded: this.finishedExpanded,
    });
  }

  private visibleFeedEntries() {
    const itemIds = new Set(this.scopedItems().map(item => item.id));
    const terminalIds = new Set(this.scopedTerminals().map(terminal => terminal.address));
    return filterActivityEntries(this.feed.snapshot(), itemIds, terminalIds);
  }

  private selectedFeedEntry() {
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

  private openModal(modal: BaseModal): void {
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

  private overlayHandle: ReturnType<TUI["showOverlay"]> | null = null;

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

  private openInputModal(options: { title: string; initial?: string; placeholder?: string; hint?: string; onSubmit: (value: string) => void }): void {
    const modal = new InputModal(this.tui, () => this.closeModal(), options, () => this.getRows());
    this.openModal(modal);
  }

  private openEditorModal(options: { title: string; initial?: string; onSubmit: (value: string) => void }): void {
    const modal = new EditorModal(this.tui, () => this.closeModal(), options, () => this.getRows());
    this.openModal(modal);
  }

  private openOptionModal(options: { title: string; items: OptionItem[]; multi?: boolean; initial?: unknown; onSubmit: (values: string[]) => void }): void {
    const modal = new OptionModal(this.tui, () => this.closeModal(), options, () => this.getRows());
    this.openModal(modal);
  }

  private openConfirmModal(options: { title: string; message: string | string[]; onConfirm: () => void }): void {
    const modal = new ConfirmModal(this.tui, () => this.closeModal(), options, () => this.getRows());
    this.openModal(modal);
  }

  private openInfoModal(options: { title: string; url?: string; note?: string; extraLines?: string[] }): void {
    const modal = new InfoModal(this.tui, () => this.closeModal(), options, () => this.getRows());
    this.openModal(modal);
  }

  private openUrlForCurrent(): void {
    if (this.closed) return;
    const target = resolveOpenTarget({
      view: this.view,
      selectedItem: this.view === "inbox" ? this.selectedItem() : null,
      selectedFeedEntry: this.view === "feed" ? this.selectedFeedEntry() : null,
      items: this.items,
      itemUrl: id => this.source.itemUrl(id),
      openUrl: this.source.openUrl,
    });
    if (!target.url) {
      this.showToast("看板未运行，暂无直达链接（可先运行 bots board --bg）", "error");
      return;
    }
    try { this.stdout.write(osc52CopySequence(target.url)); } catch { /* fallback link only */ }
    const note = target.cardId
      ? `卡片 #${target.cardId} 直达链接（已通过 OSC 52 复制）`
      : "看板直达链接（已通过 OSC 52 复制）";
    this.openInfoModal({ title: "打开 Web UI", url: target.url, note });
  }

  private openPreviewForItem(item: BoardItem): void {
    if (!item.files.length) {
      this.showToast("该卡片没有附件", "error");
      return;
    }
    const modal = new PreviewModal(
      this.tui,
      () => this.closeModal(),
      {
        title: `附件预览 #${item.id}`,
        files: item.files,
        loadFile: path => this.source.fetchFile(item, path),
      },
      () => this.getRows(),
    );
    this.openModal(modal);
  }

  private editField(item: BoardItem, field: BoardField): void {
    const key = itemKey(item);
    const draft = this.drafts.get(key) ?? {};
    const current = fieldValue(field, draft);
    const updateDraft = (value: unknown): void => {
      const nextDraft = setDraftField(this.drafts.get(key) ?? {}, field.name, value);
      this.drafts.set(key, nextDraft);
      const errors = this.errors.get(key);
      if (errors && errors[field.name]) {
        const rest = { ...errors };
        delete rest[field.name];
        if (Object.keys(rest).length) this.errors.set(key, rest);
        else this.errors.delete(key);
      }
      this.requestRender();
    };
    if (field.type === "boolean") {
      updateDraft(!Boolean(current));
      return;
    }
    if (field.type === "select") {
      const options = (field.options ?? []).map(option => ({ value: option, label: option }));
      this.openOptionModal({
        title: `${field.label || field.name} · 单选`,
        items: options,
        initial: typeof current === "string" ? current : "",
        onSubmit: values => updateDraft(values[0] ?? ""),
      });
      return;
    }
    if (field.type === "multiselect") {
      const options = (field.options ?? []).map(option => ({ value: option, label: option }));
      this.openOptionModal({
        title: `${field.label || field.name} · 多选`,
        items: options,
        multi: true,
        initial: Array.isArray(current) ? current : [],
        onSubmit: values => updateDraft(values),
      });
      return;
    }
    if (field.type === "textarea") {
      this.openEditorModal({
        title: `${field.label || field.name} · 多行输入`,
        initial: typeof current === "string" ? current : "",
        onSubmit: value => updateDraft(value),
      });
      return;
    }
    this.openInputModal({
      title: `${field.label || field.name} · 文本输入`,
      initial: typeof current === "string" ? current : "",
      placeholder: field.required ? "必填" : "可留空",
      onSubmit: value => updateDraft(value),
    });
  }

  private submitCurrentItem(item: BoardItem): void {
    const key = itemKey(item);
    if (!isOpenItem(item)) {
      this.showToast("该卡片已作答，答案只读", "error");
      return;
    }
    if (this.submitting.has(key)) return;
    const draft = this.drafts.get(key) ?? {};
    const { answers, errors } = buildAnswers(item, draft);
    if (Object.keys(errors).length > 0) {
      this.errors.set(key, errors);
      this.showToast("请先补全表单中的必填字段", "error");
      this.requestRender();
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
    }).finally(() => {
      this.submitting.delete(key);
    });
  }

  private retryDelivery(item: BoardItem, replyTo: string | null = null): void {
    if (!isFailedItem(item)) {
      this.showToast("仅投递失败的卡片可重试或转发", "error");
      return;
    }
    void this.source.deliverItem(item, replyTo).then(saved => {
      const next = this.items.map(entry => (itemKey(entry) === itemKey(saved) ? saved : entry));
      this.applyItems(next);
      this.showToast(replyTo ? `已转发至 ${replyTo}` : "已重新投递", "ok");
    }).catch(error => {
      this.showToast(error instanceof Error ? error.message : String(error), "error");
    });
  }

  private openForwardModal(item: BoardItem): void {
    if (!isFailedItem(item)) {
      this.showToast("仅投递失败的卡片可重试或转发", "error");
      return;
    }
    const candidates = this.scopedTerminals().filter(terminal =>
      terminal.state === "live" && !isProtectedTerminal(terminal) && terminal.address !== item.replyTo);
    if (candidates.length === 0) {
      this.showToast("当前作用域没有其他存活终端可转发", "error");
      return;
    }
    this.openOptionModal({
      title: `转发 #${item.id} 到存活终端`,
      items: candidates.map(terminal => ({
        value: terminal.address,
        label: `${terminal.name || terminal.address} · ${terminal.address}${terminal.workspace ? ` · ${baseName(terminal.workspace)}` : ""}`,
      })),
      onSubmit: values => {
        if (values[0]) this.retryDelivery(item, values[0]);
      },
    });
  }

  private terminalActionsTarget(): BoardTerminalView | null {
    const entry = this.selectedTerminalEntry();
    return entry ? entry.terminal : null;
  }

  private guardTerminalAction(terminal: BoardTerminalView, action: string): boolean {
    if (isProtectedTerminal(terminal)) {
      this.showToast(`禁止对看板/链接终端执行 ${action}`, "error");
      return false;
    }
    return true;
  }

  private peekTerminal(terminal: BoardTerminalView): void {
    if (!this.guardTerminalAction(terminal, "窥屏")) return;
    if (this.source.kind === "offline") {
      this.showToast("看板未运行，无法窥屏", "error");
      return;
    }
    void this.source.readTerminal(terminal.address, 200).then(result => {
      if (this.closed) return;
      const content = stripAnsiEscapes(result.output ?? "");
      const meta = result.complete === false ? "输出快照可能不完整（终端忙碌）" : "";
      const preview = new ScrollTextModal(
        this.tui,
        () => this.closeModal(),
        {
          title: `窥屏: ${terminal.name || terminal.address} (${terminal.address})`,
          content,
          meta,
          preferredWidth: Math.max(40, Math.min(this.getCols() - 4, 110)),
        },
        () => this.getRows(),
      );
      this.openModal(preview);
    }).catch(error => {
      this.showToast(error instanceof Error ? error.message : String(error), "error");
    });
  }

  private sendToTerminal(terminal: BoardTerminalView): void {
    if (!this.guardTerminalAction(terminal, "插话")) return;
    if (this.source.kind === "offline") {
      this.showToast("看板未运行，无法发送消息", "error");
      return;
    }
    if (terminal.state !== "live") {
      this.showToast(`终端 ${terminal.address} 不是 live 状态`, "error");
      return;
    }
    this.openInputModal({
      title: `快捷插话 → ${terminal.name || terminal.address} (${terminal.address})`,
      placeholder: "输入要发送到该终端的消息",
      hint: "Enter 发送 · Esc 取消",
      onSubmit: text => {
        if (!text.trim()) {
          this.showToast("消息不能为空", "error");
          return;
        }
        void this.source.sendTerminal(terminal.address, text).then(() => {
          this.feed.recordRadioSend(terminal, text);
          this.showToast(`已发送到 ${terminal.address}`, "ok");
        }).catch(error => {
          this.showToast(error instanceof Error ? error.message : String(error), "error");
        });
      },
    });
  }

  private interruptTerminal(terminal: BoardTerminalView): void {
    if (!this.guardTerminalAction(terminal, "中断")) return;
    if (this.source.kind === "offline") {
      this.showToast("看板未运行，无法中断终端", "error");
      return;
    }
    if (terminal.state !== "live") {
      this.showToast(`终端 ${terminal.address} 不是 live 状态`, "error");
      return;
    }
    void this.source.interruptTerminal(terminal.address).then(() => {
      this.feed.recordTerminalInterrupt(terminal);
      this.showToast(`已发送温和中断（进程保留）: ${terminal.address}`, "ok");
    }).catch(error => {
      this.showToast(error instanceof Error ? error.message : String(error), "error");
    });
  }

  private removeTerminal(terminal: BoardTerminalView): void {
    if (!this.guardTerminalAction(terminal, "清理")) return;
    if (terminal.state === "live" || terminal.group !== "finished") {
      this.showToast("只能清理已结束的终端", "error");
      return;
    }
    this.openConfirmModal({
      title: "清理已结束终端",
      message: `确认清理终端 ${terminal.name || terminal.address} (${terminal.address})？`,
      onConfirm: () => {
        void this.source.rmTerminal(terminal.address).then(() => {
          this.showToast(`已清理终端记录 ${terminal.address}`, "ok");
          void this.refreshData();
        }).catch(error => {
          this.showToast(error instanceof Error ? error.message : String(error), "error");
        });
      },
    });
  }

  private removeAllFinished(): void {
    const targets = this.scopedTerminals()
      .filter(terminal => terminal.group === "finished" && terminal.state !== "live" && !isProtectedTerminal(terminal));
    if (targets.length === 0) {
      this.showToast("当前作用域没有可清理的已结束终端", "error");
      return;
    }
    this.openConfirmModal({
      title: "清理全部已结束终端",
      message: [
        `确认清理当前作用域内 ${targets.length} 个已结束终端？`,
        `范围: ${scopeLabel(this.scope)} · 不会触碰看板/链接终端`,
      ],
      onConfirm: () => {
        void (async () => {
          let removed = 0;
          const failures: string[] = [];
          for (const terminal of targets) {
            try {
              await this.source.rmTerminal(terminal.address);
              removed += 1;
            } catch (error) {
              failures.push(`${terminal.address}: ${error instanceof Error ? error.message : String(error)}`);
            }
          }
          await this.refreshData();
          if (failures.length) this.showToast(`已清理 ${removed} 个，失败 ${failures.length} 个`, "error");
          else this.showToast(`已清理 ${removed} 个已结束终端`, "ok");
        })();
      },
    });
  }

  jumpToItem(itemId: string): void {
    const allItems = this.items;
    const item = allItems.find(entry => entry.id === itemId);
    if (!item) {
      this.showToast(`未找到卡片 ${itemId}`, "error");
      return;
    }
    const scoped = this.scopedItems().some(entry => itemKey(entry) === itemKey(item));
    if (!scoped) this.scope = "all";
    const delivery = deliveryStatusOf(item);
    this.inboxFilter = isFailedItem(item) ? "failed"
      : (isOpenItem(item) || delivery === "delivering") ? "inbox"
        : "archived";
    this.view = "inbox";
    this.inboxFocus = "list";
    this.selectedItemKey = itemKey(item);
    this.formFieldIndex = 0;
    this.requestRender();
  }

  jumpToTerminal(address: string): void {
    const terminal = this.terminals.find(entry => entry.address === address);
    if (!terminal) {
      this.showToast(`未找到终端 ${address}`, "error");
      return;
    }
    if (!this.scopedTerminals().some(entry => entry.address === address)) this.scope = "all";
    this.view = "tree";
    this.selectedTerminalAddress = address;
    if (terminal.group === "finished") this.finishedExpanded = true;
    this.requestRender();
  }

  stateNeedsPoll(): boolean {
    return this.connection !== "live" || this.source.kind === "offline";
  }

  refreshData(): Promise<void> {
    return (async () => {
      if (this.closed) return;
      try {
        const [items, terminals] = await Promise.all([
          this.source.fetchItems(),
          this.source.fetchTerminals(),
        ]);
        if (this.closed) return;
        this.applyItems(items);
        this.applyTerminals(terminals.terminals, terminals.available);
      } catch (error) {
        if (!this.closed) this.showToast(error instanceof Error ? error.message : String(error), "error");
      }
    })();
  }

  private renderHeader(width: number): string[] {
    const connection = this.connection === "live" ? green("SSE 实时")
      : this.connection === "offline" ? gray("离线模式")
        : yellow("SSE 重连");
    const session = formatSessionSummary(this.lifecycle, Date.now());
    const boardUrl = this.source.boardBaseUrl ?? "未连接看板";
    const line1 = `${bold(cyan(this.appLabel))} · ${connection} · ${session} · ${dim(fitText(boardUrl, Math.max(8, width - 50)))}`;
    const tabs = (["inbox", "tree", "feed"] as TuiView[]).map((view, index) => {
      const label = `${index + 1} ${viewLabel(view)}`;
      return view === this.view ? `${ANSI.reverse}${label}${ANSI.reset}` : dim(label);
    }).join("  ");
    const scopedItems = this.scopedItems();
    const scopedTerminals = this.scopedTerminals();
    const counts = countScopeStatus(scopedItems, scopedTerminals);
    const line2 = `${tabs} · 范围: ${bold(scopeLabel(this.scope))} · 待决 ${counts.pendingCards} · 阻塞 ${counts.blockedTerminals}`;
    return [fitText(line1, width), fitText(line2, width)];
  }

  private renderFooter(width: number): string {
    if (this.toast) {
      const color = this.toast.kind === "error" ? red : green;
      return fitText(color(`提示: ${this.toast.text}`), width);
    }
    let hint: string;
    if (this.view === "inbox") {
      hint = this.inboxFocus === "form"
        ? "j/k 字段 · Enter 编辑 · s 提交 · Esc 列表 · f 预览 · o 链接 · w 范围 · q 退出"
        : "j/k 选卡 · Enter 编辑 · v 筛选 · f 预览 · R 重试失败 · T 转发失败 · o 链接 · w 范围 · Tab 视图 · q 退出";
    } else if (this.view === "tree") {
      hint = "j/k 终端 · Enter 折叠 · h 历史 · p 窥屏 · m 插话 · i 中断 · x 清理 · X 清理全部 · o 链接 · w 范围 · q 退出";
    } else {
      hint = "j/k 动态 · Enter 跳转 · w 范围 · o 链接 · Tab 视图 · q 退出";
    }
    return fitText(dim(hint), width);
  }

  private renderInboxBody(width: number, height: number): string[] {
    const items = this.visibleInboxItems();
    const listWidth = width >= 72 ? Math.min(38, Math.max(26, Math.floor(width * 0.34))) : Math.max(18, Math.floor(width / 2));
    const rightWidth = Math.max(10, width - listWidth - 1);
    const selected = this.selectedItem();
    const leftLines: string[] = [];
    leftLines.push(`${bold("收件箱")} ${dim(`筛选: ${inboxFilterLabel(this.inboxFilter)} (v)`)} · ${items.length} 张`);
    if (this.loading && items.length === 0) {
      leftLines.push(dim("加载中..."));
    } else if (items.length === 0) {
      leftLines.push(dim(`当前范围（${scopeLabel(this.scope)}）没有${inboxFilterLabel(this.inboxFilter)}卡片`));
    } else {
      for (const item of items) {
        const selectedRow = selected && itemKey(item) === itemKey(selected);
        const marker = selectedRow ? ">" : " ";
        const line = `${marker} ${statusIcon(item)} ${item.title}`;
        const padded = padText(fitText(line, listWidth), listWidth);
        leftLines.push(selectedRow
          ? `${ANSI.reverse}${padded}${ANSI.reset}`
          : padded);
      }
    }
    if (items.length > height - 1) {
      leftLines.splice(height - 1);
      leftLines[height - 1] = dim(fitText(`… 共 ${items.length} 张，v 筛选 / w 范围`, listWidth));
    }
    const rightLines = selected ? this.renderItemDetail(selected, rightWidth) : [dim("请选择左侧卡片")];
    const rows: string[] = [];
    for (let row = 0; row < height; row += 1) {
      const left = padText(fitText(leftLines[row] ?? "", listWidth), listWidth);
      const right = fitText(rightLines[row] ?? "", rightWidth);
      rows.push(`${left}${dim("│")}${right}`);
    }
    return rows;
  }

  private renderItemDetail(item: BoardItem, width: number): string[] {
    const key = itemKey(item);
    const draft = this.drafts.get(key) ?? {};
    const errors = this.errors.get(key) ?? {};
    const lines: string[] = [];
    lines.push(bold(fitText(item.title, width)));
    const meta = [`#${item.id}`, item.home === this.home ? baseName(item.home) : item.home, `${itemStatusLabel(item)}/${deliveryStatusOf(item)}`];
    if (item.scope) meta.push(`scope=${item.scope}`);
    if (item.replyTo) meta.push(`reply=${item.replyTo}`);
    lines.push(dim(fitText(meta.join(" · "), width)));
    if (item.summary) {
      lines.push(...wrapDisplayLines([item.summary], width).map(line => fitText(line, width)));
    }
    if (item.files.length) {
      lines.push(cyan(fitText(`附件(${item.files.length}): ${item.files.map(baseName).join(", ")}  [f 预览]`, width)));
    }
    lines.push(dim("─".repeat(Math.max(0, width))));
    if (item.status === "open") {
      const fields = item.fields ?? [];
      if (fields.length === 0) lines.push(dim("此卡片没有表单字段，按 s 提交或直接保存"));
      for (let index = 0; index < fields.length; index += 1) {
        const field = fields[index];
        const value = fieldValue(field, draft);
        const selected = this.inboxFocus === "form" && index === this.formFieldIndex;
        const error = errors[field.name];
        const required = field.required ? red("*") : "";
        const marker = selected ? bold("> ") : "  ";
        const valueText = formatValuePreview(field, value);
        const line = `${marker}${field.label || field.name}${required} [${field.type}] ${dim("=")} ${valueText}`;
        lines.push(selected ? `${ANSI.reverse}${padText(fitText(line, width), width)}${ANSI.reset}` : fitText(line, width));
        if (field.type === "multiselect") {
          const values = Array.isArray(value) ? value.map(String) : [];
          const options = (field.options ?? []).map(opt => `${values.includes(opt) ? "[x]" : "[ ]"} ${opt}`).join("  ");
          lines.push(dim(fitText(`    ${options}`, width)));
        }
        if (error) lines.push(red(fitText(`    ! ${error}`, width)));
      }
      if (Object.keys(draft).length > 0) lines.push(yellow("草稿已保留（SSE 刷新不会清空）"));
      if (this.inboxFocus === "list") {
        lines.push(dim("按 Enter 进入表单编辑，s 也可直接提交"));
      } else {
        lines.push(dim("j/k 选字段 · Enter 编辑 · s 提交 · Esc 返回列表"));
      }
    } else {
      const answers = item.answers ?? {};
      for (const field of item.fields ?? []) {
        const value = Object.prototype.hasOwnProperty.call(answers, field.name) ? answers[field.name] : undefined;
        lines.push(fitText(`${bold(field.label || field.name)}: ${formatAnswerDisplay(value)}`, width));
      }
      const delivery = item.delivery ?? { status: "pending", target: null, attempts: 0 };
      const status = delivery.status;
      const statusColored = status === "delivered" ? green("已送达")
        : status === "delivery_failed" ? red("投递失败")
          : status === "delivering" ? yellow("投递中") : dim(String(status));
      lines.push(fitText(`投递: ${statusColored} · 目标 ${delivery.target || item.replyTo || "-"} · 尝试 ${delivery.attempts ?? 0} 次`, width));
      if (delivery.error) lines.push(red(fitText(`错误: ${delivery.error}`, width)));
      if (status === "delivery_failed") lines.push(dim("R 重试投递 · T 选择存活终端转发"));
      else if (status === "delivering") lines.push(dim("投递进行中，等待目标终端空闲"));
    }
    return lines;
  }

  private renderTreeBody(width: number, height: number): string[] {
    if (this.terminals.length === 0 && !this.terminalAvailable) {
      return [dim("离线或 hc 不可用：当前无法读取终端树。")];
    }
    const entries = this.treeEntries();
    const selectedAddress = this.selectedTerminalEntry()?.terminal.address ?? null;
    const lines: string[] = [];
    const askTargets = new Map<string, string[]>();
    for (const item of this.scopedItems()) {
      if (!isOpenItem(item) && deliveryStatusOf(item) !== "delivery_failed") continue;
      const targets = [item.replyTo, item.delivery?.target].filter((value): value is string => Boolean(value));
      for (const target of targets) {
        const list = askTargets.get(target) ?? [];
        list.push(item.id);
        askTargets.set(target, list);
      }
    }
    const renderEntry = (entry: TuiTreeEntry<BoardTerminalView>, selected: boolean): string => {
      const terminal = entry.terminal;
      const indent = "  ".repeat(entry.depth);
      const chevron = entry.hasChildren ? (entry.collapsed ? "▸ " : "▾ ") : "· ";
      const group = terminal.group ?? "idle";
      const name = terminal.name || terminal.address;
      const turn = terminal.turn !== null && terminal.turn !== undefined ? ` T${terminal.turn}` : "";
      const state = terminal.state && terminal.state !== "live" ? ` exit ${terminal.exitCode ?? terminal.state}` : (terminal.status ? ` ${terminal.status}` : "");
      const linkedIds = askTargets.get(terminal.address) ?? (terminal.name ? askTargets.get(terminal.name) ?? [] : []);
      const ask = linkedIds.length ? `  [待决 ${linkedIds.join(",")}]` : "";
      const line = `${indent}${chevron}${groupBadge(group)} ${bold(name)} ${dim(terminal.address)}${turn}${state}${ask}`;
      return selected ? `${ANSI.reverse}${padText(fitText(line, width), width)}${ANSI.reset}` : fitText(line, width);
    };
    const allRows: string[] = [];
    const active = entries.active;
    for (const entry of active) {
      const selected = entry.terminal.address === selectedAddress;
      allRows.push(renderEntry(entry, selected));
    }
    if (entries.finishedCount > 0) {
      allRows.push(dim(fitText(`${this.finishedExpanded ? "▾" : "▸"} 已结束历史终端 (${entries.finishedCount})  [h ${this.finishedExpanded ? "收起" : "展开"}]`, width)));
      if (this.finishedExpanded) {
        for (const entry of entries.finished) {
          const selected = entry.terminal.address === selectedAddress;
          allRows.push(renderEntry(entry, selected));
        }
      }
    }
    if (allRows.length === 0) {
      allRows.push(dim(`当前范围（${scopeLabel(this.scope)}）暂无终端`));
    }
    // Keep the selected terminal visible in the viewport.
    let start = 0;
    if (allRows.length > height && selectedAddress) {
      const selectedLine = allRows.findIndex(line => line.includes(selectedAddress));
      if (selectedLine >= 0) start = Math.max(0, Math.min(allRows.length - height, selectedLine - Math.floor(height / 2)));
    }
    const slice = allRows.slice(start, start + height);
    lines.push(...slice);
    return lines.slice(0, height);
  }

  private renderFeedBody(width: number, height: number): string[] {
    const entries = this.visibleFeedEntries();
    if (entries.length === 0) return [dim("暂无动态事件。子终端创建/状态切变、卡片、投递与对讲机记录会按时间出现在这里。")];
    const selected = this.selectedFeedEntry();
    const selectedId = selected?.id ?? entries[entries.length - 1].id;
    const selectedIndex = Math.max(0, entries.findIndex(entry => entry.id === selectedId));
    const start = Math.max(0, Math.min(Math.max(0, entries.length - height), selectedIndex - Math.floor(height / 2)));
    const slice = entries.slice(start, start + height);
    const kindColor = (kind: string): string => kind === "radio" ? magentaColor(kind) : kind === "delivery" ? yellow(kind) : kind === "terminal" ? cyan(kind) : kind === "card" ? green(kind) : dim(kind);
    return slice.map(entry => {
      const time = entry.at.length >= 19 ? entry.at.slice(11, 19) : entry.at;
      const line = `${time} [${entry.kind}] ${entry.text}`;
      if (entry.id === selectedId) return `${ANSI.reverse}${padText(fitText(line, width), width)}${ANSI.reset}`;
      return fitText(`${dim(time)} ${kindColor(entry.kind)} ${entry.text}`, width);
    });
  }

  render(width: number): readonly string[] {
    const safeWidth = Math.max(1, Math.floor(width));
    const rows = Math.max(6, Math.floor(this.getRows() || 24));
    const header = this.renderHeader(safeWidth);
    const bodyHeight = Math.max(1, rows - 5);
    let body: string[];
    if (this.view === "inbox") body = this.renderInboxBody(safeWidth, bodyHeight);
    else if (this.view === "tree") body = this.renderTreeBody(safeWidth, bodyHeight);
    else body = this.renderFeedBody(safeWidth, bodyHeight);
    while (body.length < bodyHeight) body.push("");
    body = body.slice(0, bodyHeight);
    const separator = dim("─".repeat(safeWidth));
    const footer = this.renderFooter(safeWidth);
    const output = [
      header[0],
      header[1],
      separator,
      ...body.map(line => fitText(line, safeWidth)),
      separator,
      footer,
    ];
    return output.map(line => fitText(line, safeWidth));
  }

  private moveInboxSelection(delta: number): void {
    const list = this.visibleInboxItems();
    if (list.length === 0) return;
    const current = this.selectedItem();
    const index = current ? list.findIndex(item => itemKey(item) === itemKey(current)) : 0;
    const next = list[Math.max(0, Math.min(list.length - 1, (index < 0 ? 0 : index) + delta))];
    if (next) {
      this.selectedItemKey = itemKey(next);
      this.inboxFocus = "list";
      this.formFieldIndex = 0;
    }
    this.requestRender();
  }

  private moveFormField(delta: number, item: BoardItem): void {
    const count = item.fields?.length ?? 0;
    if (count === 0) return;
    this.formFieldIndex = Math.max(0, Math.min(count - 1, this.formFieldIndex + delta));
    this.requestRender();
  }

  private moveTerminalSelection(delta: number): void {
    const entries = this.treeEntries();
    const all = [...entries.active, ...entries.finished];
    if (all.length === 0) return;
    const current = this.selectedTerminalEntry();
    const index = current ? all.findIndex(entry => entry.terminal.address === current.terminal.address) : 0;
    const next = all[Math.max(0, Math.min(all.length - 1, (index < 0 ? 0 : index) + delta))];
    if (next) this.selectedTerminalAddress = next.terminal.address;
    this.requestRender();
  }

  private moveFeedSelection(delta: number): void {
    const entries = this.visibleFeedEntries();
    if (entries.length === 0) return;
    const current = this.selectedFeedEntry();
    const index = current ? entries.findIndex(entry => entry.id === current.id) : entries.length - 1;
    const next = entries[Math.max(0, Math.min(entries.length - 1, (index < 0 ? entries.length - 1 : index) + delta))];
    if (next) this.selectedFeedId = next.id;
    this.requestRender();
  }

  invalidate(): void { /* render is state-driven each frame */ }

  handleInput(data: string): void {
    if (this.closed || this.overlayActive) return;
    const char = printableChar(data);
    if (matchesKey(data, Key.ctrl("c")) || char === "q") {
      this.onQuit();
      return;
    }
    if (matchesKey(data, Key.tab)) { this.view = cycleView(this.view); this.requestRender(); return; }
    if (matchesKey(data, Key.shift("tab"))) {
      this.view = cycleView(cycleView(this.view));
      this.requestRender();
      return;
    }
    if (char === "1") { this.view = "inbox"; this.requestRender(); return; }
    if (char === "2") { this.view = "tree"; this.requestRender(); return; }
    if (char === "3") { this.view = "feed"; this.requestRender(); return; }
    if (char === "w") {
      this.scope = cycleScope(this.scope);
      this.inboxFocus = "list";
      this.formFieldIndex = 0;
      this.requestRender();
      return;
    }
    if (char === "o") { this.openUrlForCurrent(); return; }
    if (char === "?") {
      this.openInfoModal({
        title: "按键帮助",
        extraLines: [
          "1/2/3 或 Tab: 收件箱 / 子树 / 动态 · w: 本树 / 本工作区 / 全部工作区",
          "收件箱: j/k 选卡 · Enter 编辑/查看 · v 筛选 · f 附件 · R 重试 · T 转发 · s 提交",
          "表单: j/k 选字段 · Enter 编辑 · Esc 返回列表",
          "子树: j/k 选终端 · Enter 折叠 · h 历史 · p 窥屏 · m 插话 · i 中断 · x 清理 · X 清理全部",
          "动态: j/k 浏览 · Enter 跳转 · o 打开 Web UI · q 退出",
        ],
        note: "查看与操作均复用单实例看板；离线 inbox 仅可读写当前工作区卡片。",
      });
      return;
    }

    if (this.view === "inbox") {
      const item = this.selectedItem();
      if (this.inboxFocus === "form" && item && isOpenItem(item)) {
        if (matchesKey(data, Key.escape)) { this.inboxFocus = "list"; this.requestRender(); return; }
        if (matchesKey(data, Key.up) || char === "k") { this.moveFormField(-1, item); return; }
        if (matchesKey(data, Key.down) || char === "j") { this.moveFormField(1, item); return; }
        if (char === "s") { this.submitCurrentItem(item); return; }
        if (char === "f") { this.openPreviewForItem(item); return; }
        if (matchesKey(data, Key.enter) || matchesKey(data, Key.space)) {
          const field = item.fields?.[this.formFieldIndex];
          if (field) this.editField(item, field);
          return;
        }
        return;
      }
      if (char === "j") { this.moveInboxSelection(1); return; }
      if (char === "k") { this.moveInboxSelection(-1); return; }
      if (matchesKey(data, Key.down)) { this.moveInboxSelection(1); return; }
      if (matchesKey(data, Key.up)) { this.moveInboxSelection(-1); return; }
      if (char === "v") { this.inboxFilter = cycleInboxFilter(this.inboxFilter); this.selectedItemKey = null; this.requestRender(); return; }
      if (char === "s" && item) { this.submitCurrentItem(item); return; }
      if (char === "R" && item) {
        if (isFailedItem(item)) this.retryDelivery(item);
        else this.showToast("仅投递失败的卡片可重试或转发", "error");
        return;
      }
      if (char === "T" && item) {
        if (isFailedItem(item)) this.openForwardModal(item);
        else this.showToast("仅投递失败的卡片可重试或转发", "error");
        return;
      }
      if (char === "f" && item) { this.openPreviewForItem(item); return; }
      if (matchesKey(data, Key.enter)) {
        if (!item) return;
        if (isOpenItem(item)) {
          this.inboxFocus = "form";
          this.formFieldIndex = 0;
        } else if (item.delivery?.status === "delivery_failed") {
          this.retryDelivery(item);
        }
        this.requestRender();
      }
      return;
    }

    if (this.view === "tree") {
      if (char === "j") { this.moveTerminalSelection(1); return; }
      if (char === "k") { this.moveTerminalSelection(-1); return; }
      if (matchesKey(data, Key.down)) { this.moveTerminalSelection(1); return; }
      if (matchesKey(data, Key.up)) { this.moveTerminalSelection(-1); return; }
      if (char === "h") { this.finishedExpanded = !this.finishedExpanded; this.requestRender(); return; }
      if (char === "p") { const t = this.terminalActionsTarget(); if (t) this.peekTerminal(t); return; }
      if (char === "m") { const t = this.terminalActionsTarget(); if (t) this.sendToTerminal(t); return; }
      if (char === "i") { const t = this.terminalActionsTarget(); if (t) this.interruptTerminal(t); return; }
      if (char === "x") { const t = this.terminalActionsTarget(); if (t) this.removeTerminal(t); return; }
      if (char === "X") { this.removeAllFinished(); return; }
      if (matchesKey(data, Key.enter) || matchesKey(data, Key.space)) {
        const entry = this.selectedTerminalEntry();
        if (entry?.hasChildren) {
          if (this.collapsedTerminals.has(entry.terminal.address)) this.collapsedTerminals.delete(entry.terminal.address);
          else this.collapsedTerminals.add(entry.terminal.address);
          this.requestRender();
        }
        return;
      }
      return;
    }

    if (this.view === "feed") {
      if (char === "j") { this.moveFeedSelection(1); return; }
      if (char === "k") { this.moveFeedSelection(-1); return; }
      if (matchesKey(data, Key.down)) { this.moveFeedSelection(1); return; }
      if (matchesKey(data, Key.up)) { this.moveFeedSelection(-1); return; }
      if (matchesKey(data, Key.enter)) {
        const entry = this.selectedFeedEntry();
        if (!entry?.ref) return;
        if (entry.ref.type === "item") this.jumpToItem(entry.ref.id);
        else this.jumpToTerminal(entry.ref.id);
        return;
      }
    }
  }
}

function magentaColor(text: string): string { return `${ANSI.magenta}${text}${ANSI.reset}`; }

export class BoardTui {
  private readonly terminal: ProcessTerminal;
  private readonly tui: TuiAltScreen;
  private readonly app: BoardTuiApp;
  private readonly source: BoardTuiDataSource;
  private readonly stdout: NodeJS.WriteStream;
  private readonly onQuit: () => void;
  private started = false;
  private stopped = false;
  private unsubscribe: (() => void) | null = null;
  private pollTimer: NodeJS.Timeout | null = null;
  private clockTimer: NodeJS.Timeout | null = null;

  constructor(options: BoardTuiOptions) {
    this.source = options.source;
    this.stdout = options.stdout ?? process.stdout;
    this.onQuit = options.onQuit ?? (() => undefined);
    this.terminal = new ProcessTerminal();
    this.tui = new TuiAltScreen(this.terminal);
    this.app = new BoardTuiApp(
      this.tui,
      options,
      () => this.terminal.columns || this.stdout.columns || 80,
      () => this.terminal.rows || this.stdout.rows || 24,
    );
  }

  start(): void {
    if (this.started || this.stopped) return;
    this.started = true;
    this.tui.addChild(this.app);
    this.tui.setFocus(this.app);
    this.tui.addInputListener(data => {
      if (matchesKey(data, Key.ctrl("c"))) {
        this.onQuit();
        return { consume: true };
      }
      return undefined;
    });
    this.tui.setSuspendSignalHandler(() => {
      this.onQuit();
    });
    this.tui.start();
    this.unsubscribe = this.source.subscribe({
      onEvent: (event, data) => this.app.handleSourceEvent(event, data),
      onState: state => this.app.setConnection(state),
    });
    this.pollTimer = setInterval(() => {
      if (this.stopped) return;
      if (this.app.stateNeedsPoll()) void this.app.refreshData();
    }, 5000);
    this.pollTimer.unref?.();
    this.clockTimer = setInterval(() => {
      if (!this.stopped) this.tui.requestRender();
    }, 1000);
    this.clockTimer.unref?.();
    void this.app.refreshData();
  }

  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    this.app.markClosed();
    if (this.unsubscribe) { try { this.unsubscribe(); } catch { /* ignore */ } this.unsubscribe = null; }
    if (this.pollTimer) { clearInterval(this.pollTimer); this.pollTimer = null; }
    if (this.clockTimer) { clearInterval(this.clockTimer); this.clockTimer = null; }
    try { this.source.close(); } catch { /* ignore */ }
    if (this.started) {
      try { this.tui.stop({ preserveScreen: true }); } catch { /* terminal already closed */ }
    }
    this.app.restoreTitle();
    try { this.stdout.write("\x1b[0m\x1b[?25h"); } catch { /* ignore */ }
  }

  get isStopped(): boolean { return this.stopped; }
}

export async function runBoardTui(options: BoardTuiOptions): Promise<number> {
  return await new Promise<number>(resolvePromise => {
    let resolved = false;
    const session = new BoardTui({ ...options, onQuit: () => finish(0) });
    const onSignal = (): void => finish(0);
    const cleanup = (): void => {
      process.removeListener("SIGINT", onSignal);
      process.removeListener("SIGTERM", onSignal);
      process.removeListener("SIGHUP", onSignal);
    };
    const finish = (code: number): void => {
      if (resolved) return;
      resolved = true;
      cleanup();
      session.stop();
      resolvePromise(code);
    };
    process.once("SIGINT", onSignal);
    process.once("SIGTERM", onSignal);
    process.once("SIGHUP", onSignal);
    session.start();
  });
}
