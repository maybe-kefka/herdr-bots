import type { WorkspaceTab } from "../../entities/ask-item/types.js";
import type { CatalogTarget } from "../../entities/workspace-catalog/types.js";
import type { TerminalView } from "../../entities/terminal/types.js";
import type { QuickLaunchPrompt } from "../../features/quick-launch/model.js";
import { SPLIT_VIEWPORT } from "../../shared/ui/classes.js";
import { FilesWorkspace } from "../../widgets/files-workspace/FilesWorkspace.js";
import { WorkspaceAssetsTab } from "../../widgets/workspace-page/WorkspaceAssetsTab.js";
import { WorkspaceRunsTab } from "../../widgets/workspace-page/WorkspaceRunsTab.js";

const PAGE_WIDTH = "mx-auto flex min-h-0 w-full max-w-[1240px] flex-1 flex-col";
const PAGE_VIEWPORT = "flex min-h-0 flex-1 flex-col overflow-y-auto [scrollbar-gutter:stable] bg-canvas px-[22px] pt-1.5 pb-6 max-[820px]:px-[14px]";

export function WorkspacePage({
  tab,
  workspace,
  hostHome,
  defaultWorkspace = null,
  workspaces,
  selectedWorkspace,
  terminals,
  onSelectWorkspace,
  onLaunchTarget,
  onOpenQuickLaunch,
  onOpenTerminal,
  onToast,
}: {
  tab: WorkspaceTab;
  workspace: string | null;
  hostHome: string | null;
  defaultWorkspace?: string | null;
  workspaces: string[];
  selectedWorkspace: string;
  terminals: TerminalView[];
  onSelectWorkspace: (workspace: string) => void;
  onLaunchTarget: (home: string, target: CatalogTarget) => void;
  onOpenQuickLaunch: (prompt: QuickLaunchPrompt) => void;
  onOpenTerminal: (address: string) => void;
  onToast: (message: string, kind?: "ok" | "error") => void;
}) {
  const files = tab === "files";
  return (
    <div class={files ? SPLIT_VIEWPORT : PAGE_VIEWPORT} data-workspace-viewport="true" data-workspace-view={tab}>
      <div class={files ? "flex min-h-0 w-full flex-1 flex-col" : PAGE_WIDTH} data-page-content="true" data-workspace-panel={tab}>
        {files ? (
          <FilesWorkspace
            selectedWorkspace={selectedWorkspace}
            hostHome={hostHome}
            workspaces={workspaces}
            onSelectWorkspace={onSelectWorkspace}
            onOpenQuickLaunch={onOpenQuickLaunch}
            onToast={onToast}
          />
        ) : tab === "assets" ? (
          <WorkspaceAssetsTab
            home={workspace}
            defaultWorkspace={defaultWorkspace}
            onLaunchTarget={onLaunchTarget}
            onBorrowDefault={workspace && defaultWorkspace && defaultWorkspace !== workspace
              ? (kind) => onOpenQuickLaunch({ entry: "directory", home: defaultWorkspace, cwd: workspace, initialKind: kind })
              : undefined}
          />
        ) : (
          <WorkspaceRunsTab home={workspace} terminals={terminals} onOpenTerminal={onOpenTerminal} />
        )}
      </div>
    </div>
  );
}
