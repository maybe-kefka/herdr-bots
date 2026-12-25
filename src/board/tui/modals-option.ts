// TUI 选项与确认模态框。
import {
  Editor, Input, Key, matchesKey, decodePrintableKey, ProcessTerminal, TuiAltScreen,
  truncateToWidth, visibleWidth, hyperlink,
  type Component, type EditorTheme, type Focusable, type SelectListTheme, type TUI,
} from "./pi-tui.js";
import { ANSI, bold, dim, fitText, padText } from "./ansi.js";
import { printableChar } from "./format.js";
import { wrapDisplayLines } from "./state.js";
import { BaseModal, editorSelectTheme, editorTheme } from "./modals-base.js";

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

export class ConfirmModal extends BaseModal {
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

