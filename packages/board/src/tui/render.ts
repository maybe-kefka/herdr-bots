// 轻量 Board TUI 渲染与按键分发。
import { Key, matchesKey } from "./pi-tui.js";
import type { BoardItem } from "@herdr-bots/protocol";
import {
  baseName, countScopeStatus, cycleInboxFilter, cycleScope, deliveryStatusOf, fieldValue,
  formatAnswerDisplay, formatSessionSummary, formatValuePreview, inboxFilterLabel,
  isFailedItem, isOpenItem, itemKey, printableChar, scopeLabel,
} from "./state.js";
import { ANSI, bold, cyan, dim, fitText, gray, green, osc8Link, padText, red, underline, wrapLines, yellow } from "./ansi.js";
import { BoardTuiAppBase } from "./app.js";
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
function deliveryLabel(status: string): string {
  if (status === "delivered") return green("已送达");
  if (status === "delivery_failed") return red("投递失败");
  if (status === "delivering") return yellow("投递中");
  return dim("待投递");
}
export class BoardTuiApp extends BoardTuiAppBase {
  handleTerminalInput(data: string): void {
    if (this.closed) return;
    if (this.overlayActive && this.currentModal) { this.currentModal.handleInput(data); return; }
    this.handleInput(data);
  }
  handleInput(data: string): void {
    if (this.closed || this.overlayActive) return;
    const char = printableChar(data);
    if (matchesKey(data, Key.ctrl("c")) || char === "q") { this.onQuit(); return; }
    if (char === "w") {
      this.scope = cycleScope(this.scope);
      this.inboxFocus = "list";
      this.formFieldIndex = 0;
      this.requestRender();
      return;
    }
    if (char === "o") { this.openUrlForCurrent(); return; }
    const item = this.selectedItem();
    if (this.inboxFocus === "form" && item && isOpenItem(item)) {
      if (matchesKey(data, Key.escape)) { this.inboxFocus = "list"; this.requestRender(); return; }
      if (matchesKey(data, Key.up) || char === "k") { this.moveFormField(-1, item); return; }
      if (matchesKey(data, Key.down) || char === "j") { this.moveFormField(1, item); return; }
      if (char === "s") { this.submitCurrentItem(item); return; }
      if (matchesKey(data, Key.enter) || matchesKey(data, Key.space)) {
        const field = item.fields?.[this.formFieldIndex];
        if (field) this.editField(item, field);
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
      else this.showToast("仅投递失败的卡片可重试", "error");
      return;
    }
    if (matchesKey(data, Key.enter) && item && isOpenItem(item)) {
      this.inboxFocus = "form";
      this.formFieldIndex = 0;
      this.requestRender();
    }
  }
  private renderHeader(width: number): string[] {
    if (this.protocolError) return [red(fitText(`协议不兼容: ${this.protocolError}`, width)), ""];
    const connection = this.connection === "live" ? green("SSE 实时")
      : this.connection === "offline" ? gray("离线模式") : yellow("SSE 重连");
    const session = formatSessionSummary(this.lifecycle);
    const openUrl = this.source.openUrl;
    const hostLabel = (this.source.boardBaseUrl ?? "").replace(/^https?:\/\//i, "") || "board";
    const boardLink = openUrl
      ? osc8Link(openUrl, cyan(underline(fitText(`↗ ${hostLabel}`, Math.max(8, width - 50)))))
      : dim(fitText(this.source.boardBaseUrl ?? "未连接看板", Math.max(8, width - 50)));
    const brand = openUrl ? osc8Link(openUrl, bold(cyan(this.appLabel))) : bold(cyan(this.appLabel));
    const line1 = `${brand} · ${connection} · ${session} · ${boardLink}`;
    const counts = countScopeStatus(this.scopedItems(), this.scopedTerminals());
    const line2 = `${bold("收件箱")} · 范围: ${bold(scopeLabel(this.scope))} · 筛选: ${inboxFilterLabel(this.inboxFilter)} · 待决 ${counts.pendingCards} · 阻塞 ${counts.blockedTerminals}`;
    return [fitText(line1, width), fitText(line2, width)];
  }
  private renderFooter(width: number): string {
    if (this.toast) return fitText((this.toast.kind === "error" ? red : green)(`提示: ${this.toast.text}`), width);
    const hint = this.inboxFocus === "form"
      ? "j/k 字段 · Enter 编辑 · s 提交 · Esc 列表 · o 链接 · w 范围 · q 退出"
      : "j/k 选卡 · Enter 编辑 · v 筛选 · s 提交 · R 重试失败 · o 链接 · w 范围 · q 退出";
    return fitText(dim(hint), width);
  }
  private renderItemDetail(item: BoardItem, width: number): string[] {
    const key = itemKey(item);
    const draft = this.drafts.get(key) ?? {};
    const errors = this.errors.get(key) ?? {};
    const lines: string[] = [bold(fitText(item.title, width))];
    const meta = [`#${item.id}`, item.home === this.home ? baseName(item.home) : item.home, `${itemStatusLabel(item)}/${deliveryStatusOf(item)}`];
    const assetScope = item.assetScope.kind === "task"
      ? `task=${item.assetScope.taskId}`
      : `workspace=${item.assetScope.workspaceId}`;
    meta.push(assetScope);
    if (item.scope) meta.push(`scope=${item.scope}`);
    if (item.replyTo) meta.push(`reply=${item.replyTo}`);
    lines.push(dim(fitText(meta.join(" · "), width)));
    if (item.summary) lines.push(...wrapLines([item.summary], width).map(line => fitText(line, width)));
    if (item.files.length) lines.push(cyan(fitText(`附件(${item.files.length}): ${item.files.join(", ")}  [Web UI 预览]`, width)));
    if (item.artifacts?.length) lines.push(cyan(fitText(`制品(${item.artifacts.length}): ${item.artifacts.join(", ")}  [Web UI 查看]`, width)));
    lines.push(dim("─".repeat(Math.max(0, width))));
    if (item.status === "open") {
      const fields = item.fields ?? [];
      if (fields.length === 0) lines.push(dim("此卡片没有表单字段，按 s 提交或直接保存"));
      for (let index = 0; index < fields.length; index += 1) {
        const field = fields[index];
        const selected = this.inboxFocus === "form" && index === this.formFieldIndex;
        const raw = fieldValue(field, draft);
        const line = `${selected ? "> " : "  "}${field.label || field.name}${field.required ? red("*") : ""} [${field.type}] ${dim("=")} ${formatValuePreview(field, raw)}`;
        lines.push(selected ? `${ANSI.reverse}${padText(fitText(line, width), width)}${ANSI.reset}` : fitText(line, width));
        if (field.type === "multiselect") {
          const values = Array.isArray(raw) ? raw.map(String) : [];
          const options = (field.options ?? []).map(opt => `${values.includes(opt) ? "[x]" : "[ ]"} ${opt}`).join("  ");
          lines.push(dim(fitText(`    ${options}`, width)));
        }
        if (errors[field.name]) lines.push(red(fitText(`    ! ${errors[field.name]}`, width)));
      }
      if (Object.keys(draft).length > 0) lines.push(yellow("草稿已保留（SSE 刷新不会清空）"));
      lines.push(dim(this.inboxFocus === "list" ? "按 Enter 进入表单编辑，s 也可直接提交" : "j/k 选字段 · Enter 编辑 · s 提交 · Esc 返回列表"));
    } else {
      const answers = item.answers ?? {};
      for (const field of item.fields ?? []) {
        const value = Object.prototype.hasOwnProperty.call(answers, field.name) ? answers[field.name] : undefined;
        lines.push(fitText(`${bold(field.label || field.name)}: ${formatAnswerDisplay(value)}`, width));
      }
      const delivery = item.delivery ?? { status: "pending", target: null, attempts: 0 };
      lines.push(fitText(`投递: ${deliveryLabel(delivery.status)} · 目标 ${delivery.target || item.replyTo || "-"} · 尝试 ${delivery.attempts ?? 0} 次`, width));
      if (delivery.error) lines.push(red(fitText(`错误: ${delivery.error}`, width)));
      if (delivery.status === "delivery_failed") lines.push(dim("R 重试投递 · 在 Web UI 选择存活终端转发"));
      else if (delivery.status === "delivering") lines.push(dim("投递进行中，等待目标终端空闲"));
    }
    return lines;
  }
  private renderInboxBody(width: number, height: number): string[] {
    const items = this.visibleInboxItems();
    const listWidth = width >= 72 ? Math.min(38, Math.max(26, Math.floor(width * 0.34))) : Math.max(18, Math.floor(width / 2));
    const rightWidth = Math.max(10, width - listWidth - 1);
    const selected = this.selectedItem();
    const leftLines: string[] = [`${bold("收件箱")} ${dim(`筛选: ${inboxFilterLabel(this.inboxFilter)} (v)`)} · ${items.length} 张`];
    if (this.loading && items.length === 0) leftLines.push(dim("加载中..."));
    else if (items.length === 0) leftLines.push(dim(`当前范围（${scopeLabel(this.scope)}）没有${inboxFilterLabel(this.inboxFilter)}卡片`));
    else {
      for (const item of items) {
        const selectedRow = selected && itemKey(item) === itemKey(selected);
        const padded = padText(fitText(`${selectedRow ? ">" : " "} ${statusIcon(item)} ${item.title}`, listWidth), listWidth);
        leftLines.push(selectedRow ? `${ANSI.reverse}${padded}${ANSI.reset}` : padded);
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
      rows.push(`${left}${dim("│")}${fitText(rightLines[row] ?? "", rightWidth)}`);
    }
    return rows;
  }
  renderScreen(width: number, rows: number): string[] {
    if (this.overlayActive && this.currentModal) {
      const modalWidth = Math.max(8, Math.min(width - 4, this.currentModal.preferredWidth + 4));
      return [...this.currentModal.render(modalWidth)].slice(0, rows).map(line => fitText(line, width));
    }
    return [...this.render(width)];
  }
  render(width: number): readonly string[] {
    const safeWidth = Math.max(1, Math.floor(width));
    const rows = Math.max(6, Math.floor(this.getRows() || 24));
    const header = this.renderHeader(safeWidth);
    const bodyHeight = Math.max(1, rows - 5);
    const body = this.renderInboxBody(safeWidth, bodyHeight);
    while (body.length < bodyHeight) body.push("");
    const separator = dim("─".repeat(safeWidth));
    return [header[0], header[1], separator, ...body.slice(0, bodyHeight), separator, this.renderFooter(safeWidth)]
      .map(line => fitText(line, safeWidth));
  }
}
