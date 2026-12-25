import type { TerminalView } from "../../entities/terminal/types.js";
import { SEG_BTN, SEG_BTN_ACTIVE, SEG_BTN_IDLE, SEG_CONTROL } from "../../shared/ui/classes.js";
import { TerminalTreeView } from "./TerminalTreeView.js";
import { TerminalColumnsView } from "./TerminalColumnsView.js";
import { TerminalRunsView } from "./TerminalRunsView.js";

export function TerminalKanban({
  visibleTerminals,
  terminalsAvailable,
  kanbanMode,
  onKanbanModeChange,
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
  terminalsAvailable: boolean;
  kanbanMode: "tree" | "columns" | "runs";
  onKanbanModeChange: (mode: "tree" | "columns" | "runs") => void;
  selectedTerminalId: string | null;
  linkedAskFor: (terminal: TerminalView) => string | null;
  collapsedTreeIds: Set<string>;
  onToggleTree: (address: string) => void;
  finishedExpanded: boolean;
  onToggleFinished: () => void;
  onOpenTerminal: (address: string) => void;
  onJumpItem: (id: string) => void;
}) {
  const segClass = (active: boolean) => `${SEG_BTN} ${active ? SEG_BTN_ACTIVE : SEG_BTN_IDLE}`;
  return (
    <div class="min-h-0 flex-1 overflow-y-auto bg-canvas-soft px-[26px] pt-6 pb-[72px]">
      <div class="mb-[18px] flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-baseline gap-2.5">
          <h1 class="m-0 text-[18px] font-[680] tracking-[-0.02em]">运行终端</h1>
          <span class="text-[12.5px] tabular-nums text-muted">{visibleTerminals.length} 个终端</span>
        </div>
        <div class={SEG_CONTROL}>
          <button type="button" class={segClass(kanbanMode === "tree")} onClick={() => onKanbanModeChange("tree")}>hc tree</button>
          <button type="button" class={segClass(kanbanMode === "columns")} onClick={() => onKanbanModeChange("columns")}>状态列</button>
          <button type="button" class={segClass(kanbanMode === "runs")} onClick={() => onKanbanModeChange("runs")}>Team / Run</button>
        </div>
      </div>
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
        />
      ) : kanbanMode === "runs" ? (
        <TerminalRunsView
          visibleTerminals={visibleTerminals}
          selectedTerminalId={selectedTerminalId}
          linkedAskFor={linkedAskFor}
          onOpenTerminal={onOpenTerminal}
          onJumpItem={onJumpItem}
        />
      ) : (
        <TerminalColumnsView
          visibleTerminals={visibleTerminals}
          terminalsAvailable={terminalsAvailable}
          selectedTerminalId={selectedTerminalId}
          linkedAskFor={linkedAskFor}
          onOpenTerminal={onOpenTerminal}
          onJumpItem={onJumpItem}
        />
      )}
    </div>
  );
}
