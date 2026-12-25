import type { TerminalView } from "../../entities/terminal/types.js";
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
  return (
    <div class="c-kanban-scroll">
      <div class="c-kanban-bar">
        <div class="c-kanban-title-wrap">
          <h1 class="c-kanban-h1">运行终端</h1>
          <span class="c-kanban-sub num">{visibleTerminals.length} 个终端</span>
        </div>
        <div class="seg-control">
          <button type="button" class={`seg-btn${kanbanMode === "tree" ? " active" : ""}`} onClick={() => onKanbanModeChange("tree")}>hc tree</button>
          <button type="button" class={`seg-btn${kanbanMode === "columns" ? " active" : ""}`} onClick={() => onKanbanModeChange("columns")}>状态列</button>
          <button type="button" class={`seg-btn${kanbanMode === "runs" ? " active" : ""}`} onClick={() => onKanbanModeChange("runs")}>Team / Run</button>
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
