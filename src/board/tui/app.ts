// TUI 应用最终入口：键盘输入分发。
import {
  Editor, Input, Key, matchesKey, decodePrintableKey, ProcessTerminal, TuiAltScreen,
  truncateToWidth, visibleWidth, hyperlink,
  type Component, type EditorTheme, type Focusable, type SelectListTheme, type TUI,
} from "./pi-tui.js";
import {
  ActivityFeed, buildAnswers, buildBoardLinkTitle, collectTreeTerminalScope, countScopeStatus,
  cycleInboxFilter, cycleScope, cycleView, deliveryStatusOf, fieldValue, filterActivityEntries,
  filterItemsByInboxFilter, filterItemsForScope, filterTerminalsForScope, flattenTerminalForest,
  formatAnswerDisplay, formatSessionSummary, inboxFilterLabel, isFailedItem, isOpenItem, resolveOpenTarget,
  isProtectedTerminal, itemKey, scopeLabel, setDraftField, sortBoardItems, toggleMultiOption,
  viewLabel, wrapDisplayLines, wrapPreviewContent, stripAnsiEscapes,
  type ActivityEntry, type FormDraft, type FormErrors, type LifecycleLike, type TreeScopeContext,
  type TuiInboxFilter, type TuiScope, type TuiTreeEntry, type TuiView,
} from "./state.js";
import type { BoardTuiDataSource, TuiConnectionState } from "./data.js";
import type { BoardField, BoardItem } from "../store/index.js";
import type { BoardTerminalView } from "../shared/terminal-types.js";
import { ANSI, bold, cyan, dim, fitText, gray, green, magentaColor, osc52CopySequence, oscTitleSequence, padText, red, yellow } from "./ansi.js";
import { baseName, formatValuePreview, groupBadge, itemStatusLabel, printableChar, statusIcon } from "./format.js";
import { BaseModal } from "./modals-base.js";
import { InputModal, EditorModal } from "./modals-input.js";
import { OptionModal, ConfirmModal, type OptionItem } from "./modals-option.js";
import { InfoModal, ScrollTextModal, PreviewModal } from "./modals-text.js";

import { BoardTuiAppRender } from "./app-render.js";

export class BoardTuiApp extends BoardTuiAppRender {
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
