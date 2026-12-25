// TUI 模态框基类与编辑器主题。
import {
  Editor, Input, Key, matchesKey, decodePrintableKey, ProcessTerminal, TuiAltScreen,
  truncateToWidth, visibleWidth, hyperlink,
  type Component, type EditorTheme, type Focusable, type SelectListTheme, type TUI,
} from "./pi-tui.js";
import { bold, dim, fitText, padText } from "./ansi.js";

export const editorSelectTheme: SelectListTheme = {
  selectedPrefix: text => text,
  selectedText: text => text,
  description: text => dim(text),
  scrollInfo: text => dim(text),
  noMatch: text => dim(text),
};

export const editorTheme: EditorTheme = {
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

