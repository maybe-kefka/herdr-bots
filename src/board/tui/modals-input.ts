// TUI 单行输入与多行编辑器模态框。
import {
  Editor, Input, Key, matchesKey, decodePrintableKey, ProcessTerminal, TuiAltScreen,
  truncateToWidth, visibleWidth, hyperlink,
  type Component, type EditorTheme, type Focusable, type SelectListTheme, type TUI,
} from "./pi-tui.js";
import { bold, dim, fitText } from "./ansi.js";
import { BaseModal, editorTheme } from "./modals-base.js";

export class InputModal extends BaseModal {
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

export class EditorModal extends BaseModal {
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

