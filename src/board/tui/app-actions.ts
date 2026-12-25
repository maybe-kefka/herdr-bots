// TUI 应用动作：打开链接、编辑表单、投递、终端操作与刷新。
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

import { BoardTuiAppBase } from "./app-base.js";

export abstract class BoardTuiAppActions extends BoardTuiAppBase {
  protected openInputModal(options: { title: string; initial?: string; placeholder?: string; hint?: string; onSubmit: (value: string) => void }): void {
    const modal = new InputModal(this.tui, () => this.closeModal(), options, () => this.getRows());
    this.openModal(modal);
  }

  protected openEditorModal(options: { title: string; initial?: string; onSubmit: (value: string) => void }): void {
    const modal = new EditorModal(this.tui, () => this.closeModal(), options, () => this.getRows());
    this.openModal(modal);
  }

  protected openOptionModal(options: { title: string; items: OptionItem[]; multi?: boolean; initial?: unknown; onSubmit: (values: string[]) => void }): void {
    const modal = new OptionModal(this.tui, () => this.closeModal(), options, () => this.getRows());
    this.openModal(modal);
  }

  protected openConfirmModal(options: { title: string; message: string | string[]; onConfirm: () => void }): void {
    const modal = new ConfirmModal(this.tui, () => this.closeModal(), options, () => this.getRows());
    this.openModal(modal);
  }

  protected openInfoModal(options: { title: string; url?: string; note?: string; extraLines?: string[] }): void {
    const modal = new InfoModal(this.tui, () => this.closeModal(), options, () => this.getRows());
    this.openModal(modal);
  }

  protected openUrlForCurrent(): void {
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

  protected openPreviewForItem(item: BoardItem): void {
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

  protected editField(item: BoardItem, field: BoardField): void {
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

  protected submitCurrentItem(item: BoardItem): void {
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

  protected retryDelivery(item: BoardItem, replyTo: string | null = null): void {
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

  protected openForwardModal(item: BoardItem): void {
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

  protected terminalActionsTarget(): BoardTerminalView | null {
    const entry = this.selectedTerminalEntry();
    return entry ? entry.terminal : null;
  }

  protected guardTerminalAction(terminal: BoardTerminalView, action: string): boolean {
    if (isProtectedTerminal(terminal)) {
      this.showToast(`禁止对看板/链接终端执行 ${action}`, "error");
      return false;
    }
    return true;
  }

  protected peekTerminal(terminal: BoardTerminalView): void {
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

  protected sendToTerminal(terminal: BoardTerminalView): void {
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

  protected interruptTerminal(terminal: BoardTerminalView): void {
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

  protected removeTerminal(terminal: BoardTerminalView): void {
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

  protected removeAllFinished(): void {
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

}
