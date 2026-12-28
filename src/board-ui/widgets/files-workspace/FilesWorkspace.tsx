import { useEffect, useRef, useState } from "preact/hooks";
import { BTN_BASE, BTN_GHOST, BTN_SM, EMPTY_STATE } from "../../shared/ui/classes.js";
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
  launchDirectoryFor,
  relativeCopyPath,
  type FsContextMenuAction,
  type FsContextMenuPlan,
  type FsContextMenuPoint,
} from "../../features/fs-tree-context-menu/model.js";
import type { QuickLaunchPrompt } from "../../features/quick-launch/model.js";
import { FsPreviewPane } from "./FsPreviewPane.js";

interface OpenFsContextMenu {
  readonly menu: TreeContextMenuState;
  readonly anchor: FsContextMenuPoint;
}

export type FsTreeSelection = { readonly path: string; readonly kind: "dir" | "file" };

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
  const [selection, setSelection] = useState<FsTreeSelection | null>(null);
  const treeRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setOpenMenu(null);
    setSelection(null);
  }, [effectiveHome]);

  const requestContextMenu = (menu: TreeContextMenuState, anchor: FsContextMenuPoint | null) => {
    const point = anchor ?? (menu.x !== null && menu.y !== null ? { x: menu.x, y: menu.y } : { x: 24, y: 24 });
    setOpenMenu({ menu, anchor: point });
  };

  const dismissMenu = () => {
    setOpenMenu(null);
  };

  const closeMenu = (restoreFocus = false) => {
    setOpenMenu(null);
    if (!restoreFocus) return;
    treeRef.current?.focus();
  };

  const handleSelection = (next: FsTreeSelection | null) => {
    setSelection(previous => {
      if (previous === next) return previous;
      if (previous && next && previous.path === next.path && previous.kind === next.kind) return previous;
      return next;
    });
  };

  const handleMenuAction = (action: FsContextMenuAction, plan: FsContextMenuPlan) => {
    void executeFsContextMenuAction(action, plan, {
      copyText: copyTextToClipboard,
      onToast,
      onOpenQuickLaunch: prompt => onOpenQuickLaunch(prompt),
      onClose: () => closeMenu(true),
    });
  };

  const launchInDirectory = (initialKind: "bot" | "team", relativeDir: string) => {
    if (!effectiveHome) return;
    onOpenQuickLaunch(buildDirectoryLaunchPrompt(effectiveHome, relativeDir, initialKind));
  };

  const activeTarget: FsTreeSelection | null = selection
    ?? (browser.state.preview ? { path: browser.state.preview.path, kind: "file" } : null);
  const activePath = activeTarget?.path ?? "";
  const displayPath = relativeCopyPath(activePath);
  const launchDir = activeTarget ? launchDirectoryFor(activeTarget.kind, activePath) : "";

  const handleCopyPath = () => {
    void copyTextToClipboard(displayPath)
      .catch(() => false)
      .then(copied => onToast(copied ? `已复制路径：${displayPath}` : `复制路径失败：${displayPath}`, copied ? "ok" : "error"));
  };

  if (!effectiveHome) {
    return (
      <div class="flex min-h-0 flex-1 items-center justify-center p-6" data-files-workspace="true">
        <div class={`${EMPTY_STATE} max-w-[420px]`}>尚未注册工作区，无法浏览文件。</div>
      </div>
    );
  }

  return (
    <div class="flex min-h-0 flex-1 flex-col" data-files-workspace="true">
      <div
        class="grid min-h-0 flex-1 overflow-hidden rounded-[16px] border border-hairline bg-surface grid-cols-[276px_minmax(0,1fr)] max-[1180px]:grid-cols-[240px_minmax(0,1fr)] max-[820px]:grid-cols-[minmax(0,1fr)] max-[820px]:auto-rows-min"
        data-fs-shell="true"
      >
        <section
          class="flex min-h-0 min-w-0 flex-col border-r border-hairline bg-canvas-soft max-[820px]:max-h-[300px] max-[820px]:border-r-0 max-[820px]:border-b max-[820px]:border-hairline"
          aria-label="工作区文件树"
        >
          <div class="flex h-[46px] shrink-0 items-center justify-between gap-2 border-b border-hairline px-3" data-fs-tree-head="true">
            <span class="min-w-0 flex-1 truncate font-mono text-[11.5px] text-muted" title={effectiveHome}>{effectiveHome}</span>
            <button
              type="button"
              class={`${BTN_BASE} ${BTN_SM} ${BTN_GHOST} h-7 w-7 shrink-0 px-0`}
              data-fs-tree-refresh="true"
              title="刷新目录树"
              aria-label="刷新目录树"
              onClick={browser.refreshTree}
            >
              <Icon name="refresh" size={13} />
            </button>
          </div>
          <FsTreeView
            state={browser.state}
            live={browser.live}
            onToggleDir={browser.toggleDir}
            onLaunchDir={path => launchInDirectory("bot", path)}
            onOpenFile={browser.openFile}
            onSelectPath={handleSelection}
            onContextMenuRequest={requestContextMenu}
            onContextMenuClose={dismissMenu}
            contextMenu={openMenu?.menu ?? null}
            treeRef={treeRef}
          />
        </section>
        <section class="flex min-h-0 min-w-0 flex-col bg-surface" aria-label="文件只读预览">
          <FsPreviewPane
            preview={browser.state.preview}
            workspaceName={baseName(effectiveHome)}
            displayPath={displayPath}
            onCopyPath={handleCopyPath}
            onLaunchDirectory={() => launchInDirectory("bot", launchDir)}
            onClose={browser.closeFile}
            onRetry={browser.retryPreview}
          />
        </section>
      </div>
      {openMenu ? (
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
