// TUI 应用渲染：页眉页脚、收件箱、子树、动态流与选择移动。
import {
  countScopeStatus,
  deliveryStatusOf, fieldValue, formatAnswerDisplay, formatSessionSummary, inboxFilterLabel, isOpenItem, itemKey, scopeLabel, viewLabel, wrapDisplayLines, type TuiTreeEntry, type TuiView,
} from "./state.js";
import type { BoardItem } from "../store/index.js";
import type { BoardTerminalView } from "../shared/terminal-types.js";
import { ANSI, bold, cyan, dim, fitText, gray, green, magentaColor, osc8Link, padText, red, underline, yellow } from "./ansi.js";
import { baseName, formatValuePreview, groupBadge, itemStatusLabel, statusIcon } from "./format.js";
import { BoardTuiAppActions } from "./app-actions.js";

export abstract class BoardTuiAppRender extends BoardTuiAppActions {
  protected renderHeader(width: number): string[] {
    const connection = this.connection === "live" ? green("SSE 实时")
      : this.connection === "offline" ? gray("离线模式")
        : yellow("SSE 重连");
    const session = formatSessionSummary(this.lifecycle, Date.now());
    const openUrl = this.source.openUrl;
    const hostLabel = (this.source.boardBaseUrl ?? "").replace(/^https?:\/\//i, "") || "board";
    const boardLink = openUrl
      ? osc8Link(openUrl, cyan(underline(fitText(`↗ ${hostLabel}`, Math.max(8, width - 50)))))
      : dim(fitText(this.source.boardBaseUrl ?? "未连接看板", Math.max(8, width - 50)));
    const brand = openUrl ? osc8Link(openUrl, bold(cyan(this.appLabel))) : bold(cyan(this.appLabel));
    const line1 = `${brand} · ${connection} · ${session} · ${boardLink}`;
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

  protected renderFooter(width: number): string {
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
    } else if (this.feedMode === "diagram") {
      hint = "j/k 滚动 · PgUp/PgDn 翻页 · Home/End · g 切图/列表 · w 范围 · o 链接 · Tab 视图 · q 退出";
    } else {
      hint = "j/k 动态 · Enter 跳转 · g 切图/列表 · w 范围 · o 链接 · Tab 视图 · q 退出";
    }
    return fitText(dim(hint), width);
  }

  protected renderInboxBody(width: number, height: number): string[] {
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

  protected renderItemDetail(item: BoardItem, width: number): string[] {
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

  protected renderTreeBody(width: number, height: number): string[] {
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

  protected renderFeedBody(width: number, height: number): string[] {
    this.feedViewportWidth = width;
    this.feedViewportHeight = height;
    if (this.feedMode === "diagram") return this.renderFeedDiagramBody(width, height);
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

  protected renderFeedDiagramBody(width: number, height: number): string[] {
    const title = dim(fitText(`Mermaid 时序图 · 范围: ${scopeLabel(this.scope)} · g 切图/列表`, width));
    if (width < 56) {
      return [title, dim(fitText("终端宽度 < 56 列，无法清晰渲染 Mermaid 时序图（增大终端宽度或按 g 返回列表）", width))];
    }
    const entries = this.visibleFeedEntries();
    if (entries.length === 0) {
      return [title, dim(fitText("当前范围暂无动态事件；收到新事件或切换范围后自动刷新（g 返回列表）", width))];
    }
    if (this.feedDiagramDirty || (this.feedDiagramWidth !== width && !this.feedDiagramLoading)) void this.renderFeedDiagram();
    if (this.feedDiagramError) {
      return [title, red(fitText(`Mermaid 渲染失败: ${this.feedDiagramError}`, width))];
    }
    if (this.feedDiagramLines.length === 0) {
      return [title, dim(fitText("正在渲染 Mermaid 图...", width))];
    }
    const availableRows = Math.max(1, height - 1);
    const maxScroll = Math.max(0, this.feedDiagramLines.length - availableRows);
    this.feedDiagramScroll = Math.max(0, Math.min(this.feedDiagramScroll, maxScroll));
    const slice = this.feedDiagramLines.slice(this.feedDiagramScroll, this.feedDiagramScroll + availableRows);
    return [title, ...slice];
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

  protected moveInboxSelection(delta: number): void {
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

  protected moveFormField(delta: number, item: BoardItem): void {
    const count = item.fields?.length ?? 0;
    if (count === 0) return;
    this.formFieldIndex = Math.max(0, Math.min(count - 1, this.formFieldIndex + delta));
    this.requestRender();
  }

  protected moveTerminalSelection(delta: number): void {
    const entries = this.treeEntries();
    const all = [...entries.active, ...entries.finished];
    if (all.length === 0) return;
    const current = this.selectedTerminalEntry();
    const index = current ? all.findIndex(entry => entry.terminal.address === current.terminal.address) : 0;
    const next = all[Math.max(0, Math.min(all.length - 1, (index < 0 ? 0 : index) + delta))];
    if (next) this.selectedTerminalAddress = next.terminal.address;
    this.requestRender();
  }

  protected moveFeedSelection(delta: number): void {
    const entries = this.visibleFeedEntries();
    if (entries.length === 0) return;
    const current = this.selectedFeedEntry();
    const index = current ? entries.findIndex(entry => entry.id === current.id) : entries.length - 1;
    const next = entries[Math.max(0, Math.min(entries.length - 1, (index < 0 ? entries.length - 1 : index) + delta))];
    if (next) this.selectedFeedId = next.id;
    this.requestRender();
  }

  invalidate(): void { /* render is state-driven each frame */ }

}
