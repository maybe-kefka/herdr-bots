// TUI 信息、滚动文本与附件预览模态框。
import {
  Key, matchesKey, type TUI,
} from "./pi-tui.js";
import { cyan, dim, fitText, osc8Link, red } from "./ansi.js";
import { printableChar } from "./format.js";
import { isMarkdownPath, stripAnsiEscapes, wrapDisplayLines, wrapPreviewContent } from "./state.js";
import { BaseModal } from "./modals-base.js";
import { hasMermaidFence, renderMarkdownPreviewLines } from "./mermaid.js";

export class InfoModal extends BaseModal {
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

export class ScrollTextModal extends BaseModal {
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

export class PreviewModal extends BaseModal {
  readonly titleText: string;
  private readonly files: string[];
  private readonly loadFile: (path: string) => Promise<{ content: string }>;
  private index = 0;
  private content: string | null = null;
  private loading = false;
  private error: string | null = null;
  private scroll = 0;
  private loadToken = 0;
  private renderToken = 0;
  private mermaidKey: string | null = null;
  private renderedLines: string[] = [];
  private renderedWidth = 0;
  private renderedContent: string | null = null;

  override dispose(): void {
    super.dispose();
    this.loadToken += 1;
    this.renderToken += 1;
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
    this.renderedWidth = 0;
    this.renderedContent = null;
    this.mermaidKey = null;
    const token = ++this.loadToken;
    this.renderToken += 1;
    this.redraw();
    try {
      const data = await this.loadFile(this.files[this.index]);
      if (token !== this.loadToken || this.disposed) return;
      this.content = data.content;
      this.renderedLines = [];
      this.renderedWidth = 0;
      this.renderedContent = null;
      this.mermaidKey = null;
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

  private async renderMermaidContent(
    loadToken: number,
    renderToken: number,
    width: number,
    path: string,
    content: string,
  ): Promise<void> {
    try {
      const lines = await renderMarkdownPreviewLines(content, width);
      if (this.disposed || loadToken !== this.loadToken || renderToken !== this.renderToken) return;
      this.renderedLines = lines;
      this.renderedWidth = width;
      this.renderedContent = content;
    } catch (error) {
      if (this.disposed || loadToken !== this.loadToken || renderToken !== this.renderToken) return;
      const reason = stripAnsiEscapes(error instanceof Error ? error.message : String(error));
      this.renderedLines = [red(`Mermaid 预览失败，已回退原文: ${reason}`), ...wrapPreviewContent(path, content, width)];
      this.renderedWidth = width;
      this.renderedContent = content;
    } finally {
      if (!this.disposed && loadToken === this.loadToken) {
        if (renderToken === this.renderToken) this.mermaidKey = null;
        this.redraw();
      }
    }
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
      const cacheValid = this.renderedContent === content && this.renderedWidth === width && this.renderedLines.length > 0;
      if (!cacheValid) {
        const needsMermaid = isMarkdownPath(path) && hasMermaidFence(content);
        if (needsMermaid) {
          const key = `${this.loadToken}:${width}`;
          if (this.mermaidKey !== key) {
            const renderToken = ++this.renderToken;
            this.mermaidKey = key;
            this.renderedLines = [dim("正在渲染 Mermaid 图...")];
            this.renderedWidth = width;
            this.renderedContent = null;
            void this.renderMermaidContent(this.loadToken, renderToken, width, path, content);
          }
        } else {
          this.renderToken += 1;
          this.mermaidKey = null;
          this.renderedLines = wrapPreviewContent(path, content, width);
          this.renderedWidth = width;
          this.renderedContent = content;
        }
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
