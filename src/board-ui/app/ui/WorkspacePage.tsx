import type { WorkspaceTab } from "../../entities/ask-item/types.js";
import type { CatalogTarget } from "../../entities/workspace-catalog/types.js";
import type { TerminalView } from "../../entities/terminal/types.js";
import type { QuickLaunchPrompt } from "../../features/quick-launch/model.js";
import { FilesWorkspace } from "../../widgets/files-workspace/FilesWorkspace.js";
import { WorkspaceAssetsTab } from "../../widgets/workspace-page/WorkspaceAssetsTab.js";
import { WorkspaceRunsTab } from "../../widgets/workspace-page/WorkspaceRunsTab.js";

const PAGE_WIDTH = "mx-auto flex min-h-0 w-full max-w-[1240px] flex-1 flex-col";
const SCROLL = "min-h-0 flex-1 overflow-y-auto bg-canvas px-[22px] pt-6 pb-20 max-[820px]:px-[14px]";

export function WorkspacePage({
  tab,
  workspace,
  hostHome,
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
  workspaces: string[];
  selectedWorkspace: string;
  terminals: TerminalView[];
  onSelectWorkspace: (workspace: string) => void;
  onLaunchTarget: (home: string, target: CatalogTarget) => void;
  onOpenQuickLaunch: (prompt: QuickLaunchPrompt) => void;
  onOpenTerminal: (address: string) => void;
  onToast: (message: string, kind?: "ok" | "error") => void;
}) {
  if (tab === "files") {
    return (
      <div class="flex min-h-0 flex-1 flex-col bg-canvas px-[22px] max-[820px]:px-0">
        <div class={`${PAGE_WIDTH} min-h-0 overflow-hidden`} data-page-content="true">
          <FilesWorkspace
            selectedWorkspace={selectedWorkspace}
            hostHome={hostHome}
            workspaces={workspaces}
            onSelectWorkspace={onSelectWorkspace}
            onOpenQuickLaunch={onOpenQuickLaunch}
            onToast={onToast}
          />
        </div>
      </div>
    );
  }
  return (
    <div class={SCROLL}>
      <div class={PAGE_WIDTH} data-page-content="true" data-workspace-panel={tab}>
        {tab === "assets" ? (
          <WorkspaceAssetsTab home={workspace} onLaunchTarget={onLaunchTarget} />
        ) : (
          <WorkspaceRunsTab home={workspace} terminals={terminals} onOpenTerminal={onOpenTerminal} />
        )}
      </div>
    </div>
  );
}
