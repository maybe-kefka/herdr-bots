import type { BoardView, WorkspaceTab } from "../../entities/ask-item/types.js";
import { baseName } from "../../shared/lib/path.js";
import { TopStrip } from "./TopStrip.js";
import { TerminalScopeToggle, WorkspaceHeaderActions, WorkspaceTabs } from "./WorkspaceControls.js";

export function BoardHeader({
  view,
  heading,
  staleBuild,
  workspace,
  defaultWorkspace,
  workspaceTab,
  terminalCount,
  scopeAll,
  onScopeAllChange,
  onSetDefault,
  onLaunch,
  onWorkspaceTabChange,
}: {
  view: BoardView;
  heading: string;
  staleBuild: boolean;
  workspace: string | null;
  defaultWorkspace: string | null;
  workspaceTab: WorkspaceTab;
  terminalCount: number;
  scopeAll: boolean;
  onScopeAllChange: (next: boolean) => void;
  onSetDefault: () => void;
  onLaunch: () => void;
  onWorkspaceTabChange: (tab: WorkspaceTab) => void;
}) {
  const title = view === "workspace" && workspace ? (
    <>
      <span>{baseName(workspace)}</span>
      {workspace === defaultWorkspace ? (
        <span class="ml-2 rounded-[4px] border border-hairline bg-canvas px-1.5 py-px font-mono text-[10.5px] font-medium text-muted">默认</span>
      ) : null}
    </>
  ) : view === "tasks" ? "任务" : view === "artifacts" ? "制品" : view === "terminals" ? "终端" : "收件箱";
  const subtitle = view === "tasks" ? "任务工作台"
    : view === "terminals" ? "全局 hc 父子树"
      : view === "workspace" ? (workspaceTab === "files" ? "工作区文件" : workspaceTab === "runs" ? "Teams / Run" : "Bots & Teams")
        : view === "artifacts" ? undefined : heading;
  const tabs = view === "workspace" && workspace ? (
    <WorkspaceTabs tab={workspaceTab} terminalCount={terminalCount} onChange={onWorkspaceTabChange} />
  ) : undefined;
  const right = view === "terminals" ? (
    <TerminalScopeToggle scopeAll={scopeAll} onScopeAllChange={onScopeAllChange} />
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
