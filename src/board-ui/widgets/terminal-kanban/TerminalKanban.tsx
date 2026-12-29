import { useEffect, useState } from "preact/hooks";
import {
  buildBatchCleanSummary,
  isManageableTerminal,
  pruneTerminalSelection,
  runBatchCleanRequest,
  selectAllCurrentTerminals,
  selectAllFinishedTerminals,
  type BatchCleanOutcomeSummary,
} from "../../entities/terminal/model.js";
import type { TerminalView } from "../../entities/terminal/types.js";
import { requestBatchCleanTerminals } from "../../shared/api/endpoints.js";
import { BTN_BASE, BTN_DANGER_SUBTLE, BTN_DEFAULT, BTN_GHOST, BTN_SM, CHIP_BASE, SEG_BTN, SEG_BTN_ACTIVE, SEG_BTN_IDLE, SEG_CONTROL } from "../../shared/ui/classes.js";
import { Icon } from "../../shared/ui/Icon.js";
import { BatchCleanDialog } from "../../features/terminal-batch-clean/BatchCleanDialog.js";
import { TerminalTreeView } from "./TerminalTreeView.js";
import { TerminalColumnsView } from "./TerminalColumnsView.js";
import { TerminalRunsView } from "./TerminalRunsView.js";

export function TerminalKanban({
  visibleTerminals,
  terminalsAvailable,
  kanbanMode,
  showModes = true,
  hideHeader = false,
  batchMode: controlledBatchMode,
  onBatchModeChange,
  modes = ["columns", "tree", "runs"],
  onKanbanModeChange,
  selectedTerminalId,
  linkedAskFor,
  collapsedTreeIds,
  onToggleTree,
  finishedExpanded,
  onToggleFinished,
  onOpenTerminal,
  onJumpItem,
  onToast,
  onRefreshTerminals,
  onTerminalsCleaned,
}: {
  visibleTerminals: TerminalView[];
  terminalsAvailable: boolean;
  kanbanMode: "tree" | "columns" | "runs";
  showModes?: boolean;
  hideHeader?: boolean;
  batchMode?: boolean;
  onBatchModeChange?: (open: boolean) => void;
  modes?: readonly ("tree" | "columns" | "runs")[];
  onKanbanModeChange: (mode: "tree" | "columns" | "runs") => void;
  selectedTerminalId: string | null;
  linkedAskFor: (terminal: TerminalView) => string | null;
  collapsedTreeIds: Set<string>;
  onToggleTree: (address: string) => void;
  finishedExpanded: boolean;
  onToggleFinished: () => void;
  onOpenTerminal: (address: string) => void;
  onJumpItem: (id: string) => void;
  onToast: (message: string, kind?: "ok" | "error") => void;
  onRefreshTerminals: () => Promise<void>;
  onTerminalsCleaned: (ids: string[]) => void;
}) {
  const [localBatchMode, setLocalBatchMode] = useState(false);
  const batchMode = controlledBatchMode ?? localBatchMode;
  const setBatchMode = onBatchModeChange ?? setLocalBatchMode;
  const [batchSelectedIds, setBatchSelectedIds] = useState<Set<string>>(() => new Set());
  const [batchDialog, setBatchDialog] = useState<"confirm" | "result" | null>(null);
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchResult, setBatchResult] = useState<BatchCleanOutcomeSummary | null>(null);

  useEffect(() => {
    if (!batchMode) {
      setBatchSelectedIds(new Set());
      setBatchResult(null);
      setBatchDialog(null);
    }
  }, [batchMode]);

  useEffect(() => {
    setBatchSelectedIds(prev => {
      const next = pruneTerminalSelection(prev, visibleTerminals);
      if (next.size === prev.size && [...next].every(id => prev.has(id))) return prev;
      return next;
    });
  }, [visibleTerminals]);

  const batchSummary = buildBatchCleanSummary(visibleTerminals, batchSelectedIds);
  const segClass = (active: boolean) => `${SEG_BTN} ${active ? SEG_BTN_ACTIVE : SEG_BTN_IDLE}`;

  const enterBatchMode = () => {
    setBatchSelectedIds(new Set());
    setBatchResult(null);
    setBatchDialog(null);
    setBatchMode(true);
  };
  const exitBatchMode = () => {
    if (batchBusy) return;
    setBatchMode(false);
    setBatchSelectedIds(new Set());
    setBatchResult(null);
    setBatchDialog(null);
  };
  const toggleBatchSelection = (terminal: TerminalView) => {
    if (!isManageableTerminal(terminal) || batchBusy) return;
    setBatchSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(terminal.address)) next.delete(terminal.address);
      else next.add(terminal.address);
      return next;
    });
  };
  const selectAllFinished = () => {
    if (batchBusy) return;
    setBatchSelectedIds(prev => new Set([...prev, ...selectAllFinishedTerminals(visibleTerminals)]));
  };
  const selectAllCurrent = () => {
    if (batchBusy) return;
    setBatchSelectedIds(selectAllCurrentTerminals(visibleTerminals));
  };
  const clearBatchSelection = () => {
    if (batchBusy) return;
    setBatchSelectedIds(new Set());
  };
  const openBatchConfirm = () => {
    if (batchBusy || !batchSummary.total) return;
    setBatchResult(null);
    setBatchDialog("confirm");
  };
  const confirmBatchClean = async () => {
    if (batchBusy) return;
    const ids = batchSummary.items.map(item => item.address);
    if (!ids.length) return;
    setBatchBusy(true);
    try {
      const request = await runBatchCleanRequest(ids, requestBatchCleanTerminals);
      if (!request.ok || !request.outcome) {
        setBatchDialog(null);
        onToast(request.error ?? "批量清理失败", "error");
        return;
      }
      const outcome = request.outcome;
      setBatchResult(outcome);
      setBatchDialog("result");
      if (outcome.succeededIds.length > 0) onTerminalsCleaned(outcome.succeededIds);
      setBatchSelectedIds(new Set(outcome.failedIds));
      await onRefreshTerminals();
      onToast(outcome.message, outcome.failed > 0 ? "error" : "ok");
    } finally {
      setBatchBusy(false);
    }
  };

  return (
    <div class="min-h-0 flex-1 overflow-y-auto bg-canvas px-[22px] pt-5 pb-[72px] max-[820px]:px-[14px]">
      <div class="mx-auto flex min-h-0 w-full max-w-[1240px] flex-1 flex-col" data-page-content="true">
      {!hideHeader ? (
      <div class="mb-[18px] flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-baseline gap-2.5">
          <h1 class="m-0 text-[18px] font-[680] tracking-[-0.02em]">{showModes ? "运行终端" : "hc 终端"}</h1>
          <span class="text-[12.5px] tabular-nums text-muted">{visibleTerminals.length} 个终端</span>
        </div>
        <div class="flex flex-wrap items-center justify-end gap-2">
          {showModes && modes.length > 1 ? (
            <div class={SEG_CONTROL} role="tablist" aria-label="终端视图切换">
              {modes.includes("columns") ? (
                <button
                  type="button"
                  role="tab"
                  data-terminal-view-mode="columns"
                  aria-pressed={kanbanMode === "columns"}
                  class={segClass(kanbanMode === "columns")}
                  onClick={() => onKanbanModeChange("columns")}
                >
                  看板
                </button>
              ) : null}
              {modes.includes("tree") ? (
                <button
                  type="button"
                  role="tab"
                  data-terminal-view-mode="tree"
                  aria-pressed={kanbanMode === "tree"}
                  class={segClass(kanbanMode === "tree")}
                  onClick={() => onKanbanModeChange("tree")}
                >
                  hc 树
                </button>
              ) : null}
              {modes.includes("runs") ? (
                <button
                  type="button"
                  role="tab"
                  data-terminal-view-mode="runs"
                  aria-pressed={kanbanMode === "runs"}
                  class={segClass(kanbanMode === "runs")}
                  onClick={() => onKanbanModeChange("runs")}
                >
                  Team / Run
                </button>
              ) : null}
            </div>
          ) : null}
          <button
            type="button"
            class={`${BTN_BASE} ${BTN_SM} ${batchMode ? BTN_DEFAULT : BTN_GHOST}`}
            aria-pressed={batchMode}
            disabled={batchBusy}
            onClick={batchMode ? exitBatchMode : enterBatchMode}
          >
            <Icon name="layers" size={13} /><span>批量管理</span>
          </button>
        </div>
      </div>
      ) : null}

      {batchMode ? (
        <div class="mb-[14px] flex flex-wrap items-center justify-between gap-2 rounded-lg border border-hairline bg-surface px-3 py-2.5 shadow-card">
          <div class="flex flex-wrap items-center gap-2 text-[12.5px]">
            <span class="font-semibold text-ink-secondary">批量管理</span>
            <span class={`${CHIP_BASE} tabular-nums`}>已选 {batchSummary.total}</span>
            <span class={`${CHIP_BASE} tabular-nums`}>活跃 {batchSummary.liveCount}</span>
            <span class={`${CHIP_BASE} tabular-nums`}>已结束 {batchSummary.finishedCount}</span>
          </div>
          <div class="flex flex-wrap items-center gap-1.5">
            <button type="button" class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`} disabled={batchBusy} onClick={selectAllFinished}>全选已结束</button>
            <button type="button" class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`} disabled={batchBusy} onClick={selectAllCurrent}>全选当前</button>
            <button type="button" class={`${BTN_BASE} ${BTN_SM} ${BTN_GHOST}`} disabled={batchBusy || !batchSummary.total} onClick={clearBatchSelection}>清空选择</button>
            <button type="button" class={`${BTN_BASE} ${BTN_SM} ${BTN_DANGER_SUBTLE}`} disabled={batchBusy || !batchSummary.total} onClick={openBatchConfirm}>{`批量清理 (${batchSummary.total})`}</button>
            <button type="button" class={`${BTN_BASE} ${BTN_SM} ${BTN_GHOST}`} disabled={batchBusy} onClick={exitBatchMode}>退出批量管理</button>
          </div>
        </div>
      ) : null}

      {kanbanMode === "tree" ? (
        <TerminalTreeView
          visibleTerminals={visibleTerminals}
          selectedTerminalId={selectedTerminalId}
          linkedAskFor={linkedAskFor}
          collapsedTreeIds={collapsedTreeIds}
          onToggleTree={onToggleTree}
          finishedExpanded={finishedExpanded}
          onToggleFinished={onToggleFinished}
          onOpenTerminal={onOpenTerminal}
          onJumpItem={onJumpItem}
          batchMode={batchMode}
          batchSelectedIds={batchSelectedIds}
          onToggleBatchSelect={toggleBatchSelection}
        />
      ) : kanbanMode === "runs" ? (
        <TerminalRunsView
          visibleTerminals={visibleTerminals}
          selectedTerminalId={selectedTerminalId}
          linkedAskFor={linkedAskFor}
          onOpenTerminal={onOpenTerminal}
          onJumpItem={onJumpItem}
          batchMode={batchMode}
          batchSelectedIds={batchSelectedIds}
          onToggleBatchSelect={toggleBatchSelection}
        />
      ) : (
        <TerminalColumnsView
          visibleTerminals={visibleTerminals}
          terminalsAvailable={terminalsAvailable}
          selectedTerminalId={selectedTerminalId}
          linkedAskFor={linkedAskFor}
          onOpenTerminal={onOpenTerminal}
          onJumpItem={onJumpItem}
          batchMode={batchMode}
          batchSelectedIds={batchSelectedIds}
          onToggleBatchSelect={toggleBatchSelection}
        />
      )}

      {batchDialog ? (
        <BatchCleanDialog
          mode={batchDialog}
          summary={batchSummary}
          result={batchResult}
          busy={batchBusy}
          onCancel={() => { if (!batchBusy) setBatchDialog(null); }}
          onConfirm={() => void confirmBatchClean()}
          onClose={() => setBatchDialog(null)}
        />
      ) : null}
      </div>
    </div>
  );
}
