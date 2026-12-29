import type { BoardView, WorkspaceTab } from "../../entities/ask-item/types.js";
import type { TaskFilter } from "../../entities/task/types.js";
import { baseName } from "../../shared/lib/path.js";
import { TopStrip } from "./TopStrip.js";
import {
  TaskFilterTabs, TaskHeaderActions, TerminalHeaderActions, TerminalModeTabs,
  WorkspaceHeaderActions, WorkspaceTabs,
} from "./WorkspaceControls.js";

export function BoardHeader({
  view,
  heading,
  staleBuild,
  workspace,
  defaultWorkspace,
  workspaceTab,
  terminalCount,
  visibleTerminalCount,
  taskFilter,
  kanbanMode,
  terminalBatchMode,
  scopeAll,
  onScopeAllChange,
  onSetDefault,
  onLaunch,
  onWorkspaceTabChange,
  onTaskFilterChange,
  onOpenTaskPublish,
  onKanbanModeChange,
  onToggleTerminalBatch,
}: {
  view: BoardView;
  heading: string;
  staleBuild: boolean;
  workspace: string | null;
  defaultWorkspace: string | null;
  workspaceTab: WorkspaceTab;
  terminalCount: number;
  visibleTerminalCount: number;
  taskFilter: TaskFilter;
  kanbanMode: "tree" | "columns" | "runs";
  terminalBatchMode: boolean;
  scopeAll: boolean;
  onScopeAllChange: (next: boolean) => void;
  onSetDefault: () => void;
  onLaunch: () => void;
  onWorkspaceTabChange: (tab: WorkspaceTab) => void;
  onTaskFilterChange: (next: TaskFilter) => void;
  onOpenTaskPublish: () => void;
  onKanbanModeChange: (mode: "tree" | "columns" | "runs") => void;
  onToggleTerminalBatch: () => void;
}) {
  const title = view === "workspace" && workspace ? (
    <>
      <span>{baseName(workspace)}</span>
      {workspace === defaultWorkspace ? (
        <span class="ml-2 rounded-[4px] border border-hairline bg-canvas px-1.5 py-px font-mono text-[10.5px] font-medium text-muted">默认</span>
      ) : null}
    </>
  ) : view === "tasks" ? "任务"
    : view === "artifacts" ? "制品"
      : view === "terminals" ? (
        <>
          <span>终端</span>
          <span class="ml-2 font-mono text-[11.5px] font-normal tabular-nums text-muted">{visibleTerminalCount}</span>
        </>
      ) : "收件箱";
  const subtitle = view === "tasks" || view === "terminals" || view === "workspace" || view === "artifacts"
    ? undefined
    : heading;
  const tabs = view === "workspace" && workspace ? (
    <WorkspaceTabs tab={workspaceTab} terminalCount={terminalCount} onChange={onWorkspaceTabChange} />
  ) : view === "tasks" ? (
    <TaskFilterTabs filter={taskFilter} onChange={onTaskFilterChange} />
  ) : view === "terminals" ? (
    <TerminalModeTabs mode={kanbanMode} onChange={onKanbanModeChange} />
  ) : undefined;
  const right = view === "terminals" ? (
    <TerminalHeaderActions
      scopeAll={scopeAll}
      onScopeAllChange={onScopeAllChange}
      batchMode={terminalBatchMode}
      onToggleBatch={onToggleTerminalBatch}
    />
  ) : view === "tasks" ? (
    <TaskHeaderActions onPublish={onOpenTaskPublish} />
  ) : view === "workspace" && workspace ? (
    <WorkspaceHeaderActions
      isDefault={workspace === defaultWorkspace}
      onSetDefault={onSetDefault}
      onLaunch={onLaunch}
    />
  ) : undefined;
  return (
    <TopStrip
      title={title}
      subtitle={subtitle}
      staleBuild={staleBuild}
      tabs={tabs}
      right={right}
    />
  );
}
