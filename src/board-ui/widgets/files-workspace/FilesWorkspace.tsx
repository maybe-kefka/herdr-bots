import { EMPTY_STATE } from "../../shared/ui/classes.js";
import { Icon } from "../../shared/ui/Icon.js";
import { baseName } from "../../shared/lib/path.js";
import { FsTreeView } from "../../features/fs-tree-browser/FsTreeView.js";
import { useFsBrowser } from "../../features/fs-tree-browser/useFsBrowser.js";
import { usePersistedFileWorkspace } from "../../features/fs-tree-browser/usePersistedFileWorkspace.js";
import { QuickLaunchBar } from "../../features/quick-launch/QuickLaunchBar.js";
import type { QuickLaunchPrompt } from "../../features/quick-launch/model.js";
import { FsPreviewPane } from "./FsPreviewPane.js";

export function FilesWorkspace({
  selectedWorkspace,
  hostHome,
  workspaces,
  onSelectWorkspace,
  onOpenQuickLaunch,
}: {
  selectedWorkspace: string;
  hostHome: string | null;
  workspaces: string[];
  onSelectWorkspace: (workspace: string) => void;
  onOpenQuickLaunch: (prompt: QuickLaunchPrompt) => void;
}) {
  const effectiveHome = selectedWorkspace === "all"
    ? (hostHome ?? workspaces[0] ?? null)
    : selectedWorkspace;
  usePersistedFileWorkspace(selectedWorkspace, workspaces, onSelectWorkspace);
  const browser = useFsBrowser(effectiveHome);
  return (
    <div class="flex min-h-0 min-w-0 flex-1 flex-col bg-canvas">
      <div class="flex h-[42px] shrink-0 flex-wrap items-center justify-between gap-2 border-b border-hairline bg-surface px-3.5">
        <div class="flex min-w-0 items-center gap-2">
          <Icon name="folder" size={14} />
          <span class="text-[13px] font-semibold text-ink">文件</span>
          <select
            class="min-w-0 max-w-[220px] rounded-sm border border-control bg-surface px-2 py-1 text-[12px] text-ink focus:border-focus focus:outline-none"
            aria-label="切换文件工作区"
            value={selectedWorkspace}
            onChange={event => onSelectWorkspace(event.currentTarget.value)}
          >
            <option value="all">全部工作区</option>
            {workspaces.map(workspace => (
              <option value={workspace} key={workspace}>
                {baseName(workspace)}{workspace === hostHome ? "（主）" : ""}
              </option>
            ))}
          </select>
          {selectedWorkspace === "all" ? (
            <span class="truncate text-[11.5px] text-muted" title={effectiveHome ?? ""}>
              当前显示主工作区{effectiveHome ? ` · ${baseName(effectiveHome)}` : ""}
            </span>
          ) : null}
        </div>
        <span class="min-w-0 truncate font-mono text-[11px] text-muted" title={effectiveHome ?? ""}>
          {effectiveHome ?? "未选择工作区"}
        </span>
      </div>
      <QuickLaunchBar home={effectiveHome} onOpenQuickLaunch={onOpenQuickLaunch} />
      {!effectiveHome ? (
        <div class="flex min-h-0 flex-1 items-center justify-center p-6">
          <div class={`${EMPTY_STATE} max-w-[420px]`}>尚未注册工作区，无法浏览文件。</div>
        </div>
      ) : (
        <div class="grid min-h-0 flex-1 grid-cols-[320px_minmax(0,1fr)] max-[1180px]:grid-cols-[256px_minmax(0,1fr)] max-[820px]:grid-cols-[minmax(0,1fr)]">
          <section
            class="flex min-h-0 min-w-0 flex-col border-r border-hairline bg-canvas-soft max-[820px]:max-h-[300px] max-[820px]:border-r-0 max-[820px]:border-b max-[820px]:border-hairline"
            aria-label="工作区文件树"
          >
            <FsTreeView
              state={browser.state}
              live={browser.live}
              onToggleDir={browser.toggleDir}
              onRefreshDir={browser.refreshDir}
              onOpenFile={browser.openFile}
            />
          </section>
          <section class="flex min-h-0 min-w-0 flex-col bg-canvas" aria-label="文件只读预览">
            <FsPreviewPane preview={browser.state.preview} onClose={browser.closeFile} onRetry={browser.retryPreview} />
          </section>
        </div>
      )}
    </div>
  );
}
