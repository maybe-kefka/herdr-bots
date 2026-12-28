import { useEffect, useState } from "preact/hooks";
import { BTN_BASE, BTN_DEFAULT, BTN_SM, EMPTY_STATE } from "../../shared/ui/classes.js";
import { Icon } from "../../shared/ui/Icon.js";
import { baseName } from "../../shared/lib/path.js";
import { copyTextToClipboard } from "../../shared/lib/clipboard.js";
import { FsTreeView } from "../../features/fs-tree-browser/FsTreeView.js";
import { useFsBrowser } from "../../features/fs-tree-browser/useFsBrowser.js";
import { usePersistedFileWorkspace } from "../../features/fs-tree-browser/usePersistedFileWorkspace.js";
import type { TreeContextMenuState } from "../../features/fs-tree-browser/tree-navigation.js";
import { FsContextMenu } from "../../features/fs-tree-context-menu/FsContextMenu.js";
import {
  buildDirectoryLaunchPrompt,
  executeFsContextMenuAction,
  type FsContextMenuAction,
  type FsContextMenuPlan,
  type FsContextMenuPoint,
} from "../../features/fs-tree-context-menu/model.js";
import { QuickLaunchBar } from "../../features/quick-launch/QuickLaunchBar.js";
import type { QuickLaunchPrompt } from "../../features/quick-launch/model.js";
import { FsPreviewPane } from "./FsPreviewPane.js";

interface OpenFsContextMenu {
  readonly menu: TreeContextMenuState;
  readonly anchor: FsContextMenuPoint;
}

export function FilesWorkspace({
  selectedWorkspace,
  hostHome,
  workspaces,
  onSelectWorkspace,
  onOpenQuickLaunch,
  onToast,
}: {
  selectedWorkspace: string;
  hostHome: string | null;
  workspaces: string[];
  onSelectWorkspace: (workspace: string) => void;
  onOpenQuickLaunch: (prompt: QuickLaunchPrompt) => void;
  onToast: (message: string, kind?: "ok" | "error") => void;
}) {
  const effectiveHome = selectedWorkspace === "all"
    ? (hostHome ?? workspaces[0] ?? null)
    : selectedWorkspace;
  usePersistedFileWorkspace(selectedWorkspace, workspaces, onSelectWorkspace);
  const browser = useFsBrowser(effectiveHome);
  const [openMenu, setOpenMenu] = useState<OpenFsContextMenu | null>(null);

  useEffect(() => {
    setOpenMenu(current => (current === null ? current : null));
  }, [effectiveHome]);

  const requestContextMenu = (menu: TreeContextMenuState, anchor: FsContextMenuPoint | null) => {
    const point = anchor ?? (menu.x !== null && menu.y !== null ? { x: menu.x, y: menu.y } : { x: 24, y: 24 });
    setOpenMenu({ menu, anchor: point });
  };

  const dismissMenu = () => {
    setOpenMenu(current => (current === null ? current : null));
  };

  const closeMenu = (restoreFocus = false) => {
    setOpenMenu(null);
    if (!restoreFocus || typeof document === "undefined") return;
    const tree = document.querySelector<HTMLElement>('[role="tree"][aria-label="工作区文件树"]');
    if (tree) tree.focus();
  };

  const handleMenuAction = (action: FsContextMenuAction, plan: FsContextMenuPlan) => {
    void executeFsContextMenuAction(action, plan, {
      copyText: copyTextToClipboard,
      onToast,
      onOpenQuickLaunch: prompt => onOpenQuickLaunch(prompt),
      onClose: () => closeMenu(true),
    });
  };

  const openRootLaunch = (kind: "bot" | "team") => {
    if (!effectiveHome) return;
    onOpenQuickLaunch(buildDirectoryLaunchPrompt(effectiveHome, "", kind));
  };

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
        {effectiveHome ? (
          <div class="flex shrink-0 items-center gap-1.5" data-fs-root-launch-group="true">
            {(["bot", "team"] as const).map(kind => (
              <button
                key={kind}
                type="button"
                class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`}
                data-fs-root-launch={kind}
                title={`在根目录 ${effectiveHome} 启动 ${kind === "bot" ? "Bot" : "Team"}`}
                onClick={() => openRootLaunch(kind)}
              >
                {kind === "bot" ? "根目录启动 Bot" : "根目录启动 Team"}
              </button>
            ))}
          </div>
        ) : null}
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
              onContextMenuRequest={requestContextMenu}
              onContextMenuClose={dismissMenu}
              contextMenu={openMenu?.menu ?? null}
            />
          </section>
          <section class="flex min-h-0 min-w-0 flex-col bg-canvas" aria-label="文件只读预览">
            <FsPreviewPane preview={browser.state.preview} onClose={browser.closeFile} onRetry={browser.retryPreview} />
          </section>
        </div>
      )}
      {openMenu && effectiveHome ? (
        <FsContextMenu
          key={`${openMenu.menu.source}:${openMenu.menu.path}:${openMenu.menu.kind}`}
          target={{ path: openMenu.menu.path, kind: openMenu.menu.kind, source: openMenu.menu.source }}
          anchor={openMenu.anchor}
          home={effectiveHome}
          onAction={handleMenuAction}
          onClose={closeMenu}
        />
      ) : null}
    </div>
  );
}
