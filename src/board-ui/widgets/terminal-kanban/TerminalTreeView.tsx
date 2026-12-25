import { Icon } from "../../shared/ui/Icon.js";
import { buildTerminalForest, countTreeNodes, type TerminalTreeRow } from "../../../core/terminal-tree.js";
import { terminalStateLabel, terminalTreeMeta } from "../../entities/terminal/model.js";
import type { TerminalView } from "../../entities/terminal/types.js";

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
}) {
  const forest = buildTerminalForest(visibleTerminals);
  const activeCount = forest.active.reduce((sum, root) => sum + countTreeNodes(root.node), 0);
  const finishedCount = forest.finished.reduce((sum, root) => sum + countTreeNodes(root.node), 0);
  if (!activeCount && !finishedCount) {
    return <div class="empty-state">当前筛选条件下暂无运行终端。可尝试开启“全部 hc”。</div>;
  }
  return (
    <div class="term-tree-view">
      {forest.active.length ? (
        <section class="term-tree-panel" aria-label="活跃终端层级">
          <div class="term-tree-panel-head">
            <span class="term-tree-panel-title"><Icon name="branch" size={14} /><span>活跃层级</span></span>
            <span class="chip num">{activeCount} 终端</span>
          </div>
          <div class="term-tree-body">
            <TreeRows
              rows={forest.active.map(root => root.node)}
              selectedTerminalId={selectedTerminalId}
              linkedAskFor={linkedAskFor}
              collapsedTreeIds={collapsedTreeIds}
              onToggleTree={onToggleTree}
              onOpenTerminal={onOpenTerminal}
              onJumpItem={onJumpItem}
            />
          </div>
        </section>
      ) : <div class="empty-state">暂无活跃终端。</div>}
      {forest.finished.length ? (
        <section class="term-tree-history" aria-label="已结束历史终端">
          <button
            type="button"
            class="term-tree-history-toggle"
            aria-expanded={finishedExpanded}
            onClick={onToggleFinished}
          >
            <span class={`term-tree-history-chevron${finishedExpanded ? " open" : ""}`} aria-hidden="true">
              <Icon name="chevronDown" size={12} />
            </span>
            <span class="term-tree-history-title">已结束历史终端 ({finishedCount})</span>
            <span class="term-tree-history-hint">{finishedExpanded ? "收起" : "展开"}</span>
          </button>
          {finishedExpanded ? (
            <div class="term-tree-body term-tree-history-body">
              <TreeRows
                rows={forest.finished.map(root => root.node)}
                selectedTerminalId={selectedTerminalId}
                linkedAskFor={linkedAskFor}
                collapsedTreeIds={collapsedTreeIds}
                onToggleTree={onToggleTree}
                onOpenTerminal={onOpenTerminal}
                onJumpItem={onJumpItem}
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
}: {
  rows: TerminalTreeRow<TerminalView>[];
  nested?: boolean;
  selectedTerminalId: string | null;
  linkedAskFor: (terminal: TerminalView) => string | null;
  collapsedTreeIds: Set<string>;
  onToggleTree: (address: string) => void;
  onOpenTerminal: (address: string) => void;
  onJumpItem: (id: string) => void;
}) {
  return (
    <ul class={`term-tree-list${nested ? " term-tree-children" : ""}`}>
      {rows.map(row => {
        const terminal = row.terminal;
        const hasChildren = row.children.length > 0;
        const collapsed = collapsedTreeIds.has(terminal.address);
        const linkedAskId = linkedAskFor(terminal);
        const label = terminal.name || terminal.address;
        const meta = terminalTreeMeta(terminal);
        return (
          <li class="term-tree-item" key={terminal.address}>
            <div class={`term-tree-row${selectedTerminalId === terminal.address ? " selected" : ""}${terminal.group === "needs_attention" ? " attention" : ""}`}>
              {hasChildren ? (
                <button
                  type="button"
                  class={`term-tree-chevron${collapsed ? "" : " open"}`}
                  aria-expanded={!collapsed}
                  aria-label={`${collapsed ? "展开" : "折叠"} ${label}`}
                  onClick={event => {
                    event.stopPropagation();
                    onToggleTree(terminal.address);
                  }}
                >
                  <Icon name="chevronDown" size={12} />
                </button>
              ) : <span class="term-tree-chevron-spacer" aria-hidden="true" />}
              <div
                class="term-tree-main"
                role="button"
                tabIndex={0}
                aria-label={`查看终端 ${label}`}
                onClick={() => onOpenTerminal(terminal.address)}
                onKeyDown={event => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onOpenTerminal(terminal.address);
                  }
                }}
              >
                <span class={`dot ${terminal.group}${terminal.group === "working" ? " pulse" : ""}`} />
                <span class="term-tree-title">{label}</span>
                <span class="term-tree-addr mono">{terminal.address}</span>
                <span class="term-tree-meta">{meta}</span>
                {linkedAskId ? (
                  <button
                    type="button"
                    class="term-tree-ask"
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
              />
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
