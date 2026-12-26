// TUI 模态框：基类、单行/多行输入、单选/多选与信息框。
import { Key, matchesKey, type Component, type Focusable, type TuiHost } from "./pi-tui.js";
import { ANSI, bold, cyan, dim, fitText, osc8Link, padText, wrapLines } from "./ansi.js";
import { printableChar } from "./state.js";
export abstract class BaseModal implements Component, Focusable {
  private _focused = false;
  protected disposed = false;
  readonly preferredWidth: number;
  abstract readonly titleText: string;
  protected constructor(
    protected readonly tui: TuiHost,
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
  private pasteActive = false;
  private pasteBuffer = "";
  protected splitPaste(data: string): { pasted: string; rest: string } {
    if (this.pasteActive) {
      this.pasteBuffer += data;
      const end = this.pasteBuffer.indexOf("\x1b[201~");
      if (end < 0) return { pasted: "", rest: "" };
      const pasted = this.pasteBuffer.slice(0, end);
      const rest = this.pasteBuffer.slice(end + 6);
      this.pasteActive = false;
      this.pasteBuffer = "";
      return { pasted, rest };
    }
    const start = data.indexOf("\x1b[200~");
    if (start < 0) return { pasted: "", rest: data };
    const before = data.slice(0, start);
    this.pasteBuffer = data.slice(start + 6);
    const end = this.pasteBuffer.indexOf("\x1b[201~");
    if (end < 0) { this.pasteActive = true; return { pasted: "", rest: before }; }
    const pasted = this.pasteBuffer.slice(0, end);
    const rest = before + this.pasteBuffer.slice(end + 6);
    this.pasteBuffer = "";
    return { pasted, rest };
  }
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
function appendText(value: string, data: string): string {
  if (data.startsWith("\x1b")) return value;
  let text = "";
  for (const char of data) {
    const code = char.codePointAt(0) ?? 0;
    if (code >= 32 && code !== 127) text += char;
  }
  return value + text;
}
function isBackspace(data: string): boolean {
  return data === "\x7f" || data === "\x08" || matchesKey(data, Key.backspace);
}
abstract class TextEntryModal extends BaseModal {
  protected value: string;
  private readonly submitValue: (value: string) => void;
  private readonly multiline: boolean;
  protected constructor(
    tui: TuiHost, closeModal: () => void,
    options: { title: string; initial?: string; preferredWidth?: number; onSubmit: (value: string) => void },
    getRows: (() => number) | undefined, multiline: boolean,
  ) {
    super(tui, closeModal, options.preferredWidth ?? (multiline ? 80 : 64), getRows);
    this.value = options.initial ?? "";
    this.submitValue = options.onSubmit;
    this.multiline = multiline;
  }
  handleInput(data: string): void {
    const { pasted, rest } = this.splitPaste(data);
    if (pasted) {
      this.value += this.multiline ? pasted.replace(/\r\n?/g, "\n") : pasted.replace(/\r?\n/g, " ");
      this.tui.requestRender();
    }
    if (!rest) return;
    if (matchesKey(rest, Key.escape)) { this.closeModal(); return; }
    if (this.multiline && (matchesKey(rest, Key.ctrl("j")) || rest === "\n")) {
      this.value += "\n";
      this.tui.requestRender();
      return;
    }
    if (rest === "\r" || rest === "\n" || matchesKey(rest, Key.enter)) {
      const value = this.value;
      this.closeModal();
      this.submitValue(value);
      return;
    }
    if (isBackspace(rest)) {
      this.value = Array.from(this.value).slice(0, -1).join("");
      this.tui.requestRender();
      return;
    }
    const next = appendText(this.value, rest);
    if (next !== this.value) { this.value = next; this.tui.requestRender(); }
  }
}
export class InputModal extends TextEntryModal {
  readonly titleText: string;
  private readonly placeholder: string;
  private readonly hint: string;
  constructor(
    tui: TuiHost, closeModal: () => void,
    options: { title: string; initial?: string; placeholder?: string; hint?: string; preferredWidth?: number; onSubmit: (value: string) => void },
    getRows?: () => number,
  ) {
    super(tui, closeModal, options, getRows, false);
    this.titleText = options.title;
    this.placeholder = options.placeholder ?? "";
    this.hint = options.hint ?? "Enter 确认 · Esc 取消";
  }
  renderBody(width: number): string[] {
    return [fitText(`${this.value || dim(this.placeholder)}▌`, width), dim(fitText(this.hint, width))];
  }
}
export class EditorModal extends TextEntryModal {
  readonly titleText: string;
  private readonly hint = "Enter 保存 · Ctrl+J 换行 · Esc 取消";
  constructor(
    tui: TuiHost, closeModal: () => void,
    options: { title: string; initial?: string; preferredWidth?: number; onSubmit: (value: string) => void },
    getRows?: () => number,
  ) {
    super(tui, closeModal, options, getRows, true);
    this.titleText = options.title;
  }
  renderBody(width: number): string[] {
    const maxLines = Math.max(4, this.getRows() - 9);
    const lines = this.value === "" ? [""] : wrapLines(this.value.split(/\r?\n/), width);
    return [dim(fitText(this.hint, width)), ...lines.slice(Math.max(0, lines.length - maxLines)).map(line => fitText(line, width))];
  }
}
export interface OptionItem {
  value: string;
  label: string;
}
export class OptionModal extends BaseModal {
  readonly titleText: string;
  private readonly options: OptionItem[];
  private readonly multi: boolean;
  private readonly submitValues: (values: string[]) => void;
  private readonly checked = new Set<string>();
  private index = 0;
  constructor(
    tui: TuiHost,
    closeModal: () => void,
    options: { title: string; items: OptionItem[]; multi?: boolean; initial?: unknown; preferredWidth?: number; onSubmit: (values: string[]) => void },
    getRows?: () => number,
  ) {
    super(tui, closeModal, options.preferredWidth ?? 56, getRows);
    this.titleText = options.title;
    this.options = options.items.slice();
    this.multi = Boolean(options.multi);
    this.submitValues = options.onSubmit;
    if (this.multi) {
      for (const value of Array.isArray(options.initial) ? options.initial : []) {
        if (typeof value === "string") this.checked.add(value);
      }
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
      const selected = start + offset === this.index;
      const check = this.multi ? `${this.checked.has(option.value) ? "[x]" : "[ ]"} ` : "";
      const line = `${selected ? "> " : "  "}${check}${option.label}`;
      lines.push(selected ? `${ANSI.reverse}${padText(fitText(line, width), width)}${ANSI.reset}` : fitText(line, width));
    }
    const hint = this.multi
      ? `${this.checked.size} 已选 · Space 勾选 · a 全选/清空 · Enter 确认 · Esc 取消`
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
export class InfoModal extends BaseModal {
  readonly titleText: string;
  private readonly url: string;
  private readonly note: string;
  private readonly extraLines: string[];
  private readonly dismissable: boolean;
  constructor(
    tui: TuiHost,
    closeModal: () => void,
    options: { title: string; url?: string; note?: string; extraLines?: string[]; preferredWidth?: number; dismissable?: boolean },
    getRows?: () => number,
  ) {
    super(tui, closeModal, options.preferredWidth ?? 72, getRows);
    this.titleText = options.title;
    this.url = options.url ?? "";
    this.note = options.note ?? "";
    this.extraLines = options.extraLines ?? [];
    this.dismissable = options.dismissable ?? true;
  }
  renderBody(width: number): string[] {
    const lines: string[] = [];
    if (this.note) lines.push(...wrapLines([this.note], width));
    for (const extra of this.extraLines) lines.push(...wrapLines([extra], width));
    if (this.url) {
      lines.push(osc8Link(this.url, cyan("↗ 点击打开 Web UI（OSC 8）")));
      lines.push("");
      lines.push(...wrapLines([this.url], width));
    }
    if (this.dismissable) lines.push(dim("按任意键关闭"));
    return lines;
  }
  handleInput(_data: string): void {
    if (this.dismissable) this.closeModal();
  }
}
