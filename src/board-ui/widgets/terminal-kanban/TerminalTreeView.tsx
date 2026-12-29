import { CHIP_BASE, EMPTY_STATE } from "../../shared/ui/classes.js";
import { BotAvatar } from "../../shared/ui/BotAvatar.js";
import { terminalGroupToAvatarState } from "../../shared/ui/bot-avatar.js";
import { Icon } from "../../shared/ui/Icon.js";
import { buildTerminalForest, countTreeNodes, type TerminalTreeRow } from "../../../board/shared/terminal-tree.js";
import { isManageableTerminal, terminalStateLabel, terminalTreeMeta } from "../../entities/terminal/model.js";
import type { TerminalView } from "../../entities/terminal/types.js";
import { TerminalSelectCheckbox } from "../../entities/terminal/ui.js";

const PANEL = "min-w-0 overflow-hidden rounded-lg border border-hairline bg-surface shadow-card";
const TREE_BODY = "min-w-0 overflow-x-hidden px-2.5 pt-2 pb-2.5";
const CHEVRON = "inline-flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-[4px] border-0 bg-transparent p-0 text-muted hover:bg-inset hover:text-ink";
const NESTED_ROW_CONNECTOR = "before:pointer-events-none before:absolute before:top-1/2 before:-left-[14px] before:w-[14px] before:border-t before:border-hairline before:content-['']";
const NESTED_ITEM_MASK = "last:after:pointer-events-none last:after:absolute last:after:top-1/2 last:after:bottom-0 last:after:-left-[14px] last:after:w-px last:after:bg-surface last:after:content-['']";

export function TerminalTreeView({
  visibleTerminals,
  selectedTerminalId,
  linkedAskFor,
  collapsedTreeIds,
  onToggleTree,
  finishedExpanded,
  onToggleFinished,
  onOpenTerminal,
  onJumpItem,
  batchMode,
  batchSelectedIds,
  onToggleBatchSelect,
}: {
  visibleTerminals: TerminalView[];
  selectedTerminalId: string | null;
  linkedAskFor: (terminal: TerminalView) => string | null;
  collapsedTreeIds: Set<string>;
  onToggleTree: (address: string) => void;
  finishedExpanded: boolean;
  onToggleFinished: () => void;
  onOpenTerminal: (address: string) => void;
  onJumpItem: (id: string) => void;
  batchMode: boolean;
  batchSelectedIds: Set<string>;
  onToggleBatchSelect: (terminal: TerminalView) => void;
}) {
  const forest = buildTerminalForest(visibleTerminals);
  const activeCount = forest.active.reduce((sum, root) => sum + countTreeNodes(root.node), 0);
  const finishedCount = forest.finished.reduce((sum, root) => sum + countTreeNodes(root.node), 0);
  if (!activeCount && !finishedCount) {
    return <div class={EMPTY_STATE}>当前筛选条件下暂无运行终端。可尝试开启“全部 hc”。</div>;
  }
  return (
    <div class="flex min-w-0 flex-col gap-[14px]">
      {forest.active.length ? (
        <section class={PANEL} aria-label="活跃终端层级">
          <div class="flex items-center justify-between gap-2.5 border-b border-hairline bg-subtle px-[14px] py-2.5">
            <span class="inline-flex items-center gap-2 text-[13px] font-semibold text-ink-secondary"><Icon name="branch" size={14} /><span>活跃层级</span></span>
            <span class={`${CHIP_BASE} tabular-nums`}>{activeCount} 终端</span>
          </div>
          <div class={TREE_BODY}>
            <TreeRows
              rows={forest.active.map(root => root.node)}
              selectedTerminalId={selectedTerminalId}
              linkedAskFor={linkedAskFor}
              collapsedTreeIds={collapsedTreeIds}
              onToggleTree={onToggleTree}
              onOpenTerminal={onOpenTerminal}
              onJumpItem={onJumpItem}
              batchMode={batchMode}
              batchSelectedIds={batchSelectedIds}
              onToggleBatchSelect={onToggleBatchSelect}
            />
          </div>
        </section>
      ) : <div class={EMPTY_STATE}>暂无活跃终端。</div>}
      {forest.finished.length ? (
        <section class={PANEL} aria-label="已结束历史终端">
          <button
            type="button"
            class="flex w-full cursor-pointer items-center gap-2 border-0 bg-subtle px-[14px] py-2.5 text-left text-[12.5px] font-semibold text-ink-secondary transition-colors duration-[140ms] ease-out hover:bg-hover"
            aria-expanded={finishedExpanded}
            onClick={onToggleFinished}
          >
            <span class={CHEVRON} aria-hidden="true">
              <Icon name="chevronDown" size={12} class={finishedExpanded ? "rotate-0" : "-rotate-90"} />
            </span>
            <span class="min-w-0 flex-1">已结束历史终端 ({finishedCount})</span>
            <span class="text-[11.5px] font-medium text-muted">{finishedExpanded ? "收起" : "展开"}</span>
          </button>
          {finishedExpanded ? (
            <div class={`${TREE_BODY} border-t border-hairline`}>
              <TreeRows
                rows={forest.finished.map(root => root.node)}
                selectedTerminalId={selectedTerminalId}
                linkedAskFor={linkedAskFor}
                collapsedTreeIds={collapsedTreeIds}
                onToggleTree={onToggleTree}
                onOpenTerminal={onOpenTerminal}
                onJumpItem={onJumpItem}
                batchMode={batchMode}
                batchSelectedIds={batchSelectedIds}
                onToggleBatchSelect={onToggleBatchSelect}
              />
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

function TreeRows({
  rows,
  nested = false,
  selectedTerminalId,
  linkedAskFor,
  collapsedTreeIds,
  onToggleTree,
  onOpenTerminal,
  onJumpItem,
  batchMode,
  batchSelectedIds,
  onToggleBatchSelect,
}: {
  rows: TerminalTreeRow<TerminalView>[];
  nested?: boolean;
  selectedTerminalId: string | null;
  linkedAskFor: (terminal: TerminalView) => string | null;
  collapsedTreeIds: Set<string>;
  onToggleTree: (address: string) => void;
  onOpenTerminal: (address: string) => void;
  onJumpItem: (id: string) => void;
  batchMode: boolean;
  batchSelectedIds: Set<string>;
  onToggleBatchSelect: (terminal: TerminalView) => void;
}) {
  const listClass = nested
    ? "m-0 ml-[17px] min-w-0 list-none border-l border-hairline p-0 pl-[14px]"
    : "m-0 min-w-0 list-none p-0";
  return (
    <ul class={listClass}>
      {rows.map(row => {
        const terminal = row.terminal;
        const hasChildren = row.children.length > 0;
        const collapsed = collapsedTreeIds.has(terminal.address);
        const linkedAskId = linkedAskFor(terminal);
        const label = terminal.name || terminal.address;
        const meta = terminalTreeMeta(terminal);
        const manageable = isManageableTerminal(terminal);
        const batchSelected = batchMode && batchSelectedIds.has(terminal.address);
        const selected = batchMode ? batchSelected : selectedTerminalId === terminal.address;
        const attention = terminal.group === "needs_attention";
        const rowTone = selected
          ? "bg-hover shadow-[inset_2.5px_0_0_var(--color-ink-secondary)]"
          : attention
            ? "bg-[color-mix(in_srgb,var(--color-attention-soft)_55%,transparent)]"
            : "hover:bg-hover";
        const rowAriaLabel = batchMode
          ? (manageable ? `选择终端 ${label}` : `不可管理终端 ${label}`)
          : `查看终端 ${label}`;
        const activate = () => {
          if (batchMode) {
            if (manageable) onToggleBatchSelect(terminal);
            return;
          }
          onOpenTerminal(terminal.address);
        };
        return (
          <li class={`relative min-w-0${nested ? ` ${NESTED_ITEM_MASK}` : ""}`} key={terminal.address}>
            <div class={`relative flex min-w-0 items-center gap-[2px] rounded-sm transition-colors duration-[120ms] ease-out ${batchMode ? "pl-2 " : ""}${rowTone}${nested ? ` ${NESTED_ROW_CONNECTOR}` : ""}`}>
              {batchMode ? (
                <TerminalSelectCheckbox
                  checked={batchSelected}
                  disabled={!manageable}
                  label={manageable ? `选择终端 ${label}` : `不可管理终端 ${label}`}
                  onToggle={() => onToggleBatchSelect(terminal)}
                />
              ) : null}
              {hasChildren ? (
                <button
                  type="button"
                  class={CHEVRON}
                  aria-expanded={!collapsed}
                  aria-label={`${collapsed ? "展开" : "折叠"} ${label}`}
                  onClick={event => {
                    event.stopPropagation();
                    onToggleTree(terminal.address);
                  }}
                >
                  <Icon name="chevronDown" size={12} class={`transition-transform duration-[140ms] ease-out ${collapsed ? "-rotate-90" : "rotate-0"}`} />
                </button>
              ) : <span class="inline-block h-5 w-5 shrink-0" aria-hidden="true" />}
              <div
                class="flex min-w-0 flex-1 cursor-pointer items-center gap-2 py-[7px] pr-2.5 pl-[2px] text-left"
                role="button"
                tabIndex={0}
                aria-label={rowAriaLabel}
                onClick={activate}
                onKeyDown={event => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    activate();
                  }
                }}
              >
                <BotAvatar
                  name={terminal.labels.bot || terminal.labels.role || terminal.agent || label}
                  state={terminalGroupToAvatarState(terminal.group, terminal.state)}
                  size={20}
                />
                <span class="max-w-[36%] min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-[13px] font-semibold text-ink">{label}</span>
                <span class="shrink-0 rounded-[4px] border border-hairline bg-subtle px-1.5 py-px font-mono text-[11.5px] tabular-nums text-muted">{terminal.address}</span>
                {batchMode && !manageable ? (
                  <span class="shrink-0 rounded-[4px] border border-hairline bg-subtle px-1.5 py-px text-[10.5px] text-muted">不可管理</span>
                ) : null}
                <span class="min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap text-[12px] text-muted">{meta}</span>
                {linkedAskId ? (
                  <button
                    type="button"
                    class="inline-flex shrink-0 cursor-pointer items-center gap-[5px] rounded-[5px] border-0 bg-attention-soft px-[7px] py-[2px] text-[11.5px] font-[550] text-attention transition-colors duration-[140ms] ease-out hover:bg-[color-mix(in_srgb,var(--color-attention-soft)_75%,var(--color-attention-border))]"
                    onClick={event => {
                      event.stopPropagation();
                      onJumpItem(linkedAskId);
                    }}
                  >
                    <Icon name="inbox" size={12} /><span>待决 · {linkedAskId}</span><Icon name="arrowUpRight" size={11} />
                  </button>
                ) : null}
              </div>
            </div>
            {hasChildren && !collapsed ? (
              <TreeRows
                rows={row.children}
                nested
                selectedTerminalId={selectedTerminalId}
                linkedAskFor={linkedAskFor}
                collapsedTreeIds={collapsedTreeIds}
                onToggleTree={onToggleTree}
                onOpenTerminal={onOpenTerminal}
                onJumpItem={onJumpItem}
                batchMode={batchMode}
                batchSelectedIds={batchSelectedIds}
                onToggleBatchSelect={onToggleBatchSelect}
              />
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
