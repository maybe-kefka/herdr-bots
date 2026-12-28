import { joinWorkspacePath } from "../../shared/lib/path.js";

// 文件树右键/键盘菜单的纯模型：项生成、路径复制、视口夹取定位与目录启动提示。

export type FsContextMenuKind = "dir" | "file";
export type FsContextMenuSource = "keyboard" | "context-key" | "pointer";
export type FsContextMenuAction = "copy-relative" | "copy-absolute" | "launch-bot" | "launch-team";

export interface FsContextMenuTarget {
  readonly path: string;
  readonly kind: FsContextMenuKind;
  readonly source?: FsContextMenuSource;
}

export interface FsContextMenuPoint {
  readonly x: number;
  readonly y: number;
}

export interface FsContextMenuSize {
  readonly width: number;
  readonly height: number;
}

export interface FsContextMenuRect {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export interface FsContextMenuItem {
  readonly action: FsContextMenuAction;
  readonly label: string;
  readonly group: "copy" | "launch";
  readonly hint?: string;
}

export interface FsContextMenuPlan {
  readonly home: string;
  readonly path: string;
  readonly kind: FsContextMenuKind;
  readonly launchDir: string;
  readonly launchCwd: string;
  readonly relativeCopy: string;
  readonly absoluteCopy: string;
  readonly items: readonly FsContextMenuItem[];
}

export interface DirectoryLaunchPrompt {
  readonly entry: "directory";
  readonly home: string;
  readonly cwd: string;
  readonly initialKind: "bot" | "team";
}

export interface FsContextMenuActionDeps {
  readonly copyText: (text: string) => Promise<boolean>;
  readonly onToast: (message: string, kind?: "ok" | "error") => void;
  readonly onOpenQuickLaunch: (prompt: DirectoryLaunchPrompt) => void;
  readonly onClose: () => void;
}

export const FS_CONTEXT_MENU_WIDTH = 232;
export const FS_CONTEXT_MENU_MARGIN = 8;
export const FS_CONTEXT_MENU_ITEM_HEIGHT = 30;
export const FS_CONTEXT_MENU_CHROME_HEIGHT = 12;
export const FS_TREE_CONTEXT_ANCHOR_OFFSET_X = 28;
export const FS_TREE_CONTEXT_ANCHOR_PADDING_Y = 4;

const MENU_ITEMS: readonly FsContextMenuItem[] = [
  { action: "copy-relative", label: "复制相对路径", group: "copy" },
  { action: "copy-absolute", label: "复制绝对路径", group: "copy" },
  { action: "launch-bot", label: "在此目录启动 Bot…", group: "launch" },
  { action: "launch-team", label: "在此目录启动 Team…", group: "launch" },
];

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function parentDirectoryPath(path: string): string {
  if (!path) return "";
  const normalized = path.replace(/[\\/]+$/, "");
  const slash = normalized.lastIndexOf("/");
  return slash <= 0 ? "" : normalized.slice(0, slash);
}

export function relativeCopyPath(path: string): string {
  return path === "" ? "." : path;
}

export function launchDirectoryFor(kind: FsContextMenuKind, path: string): string {
  if (kind === "dir") return path === "" ? "" : path.replace(/[\\/]+$/, "");
  return parentDirectoryPath(path);
}

export function planFsContextMenu(home: string, target: FsContextMenuTarget): FsContextMenuPlan {
  const launchDir = launchDirectoryFor(target.kind, target.path);
  return {
    home,
    path: target.path,
    kind: target.kind,
    launchDir,
    launchCwd: joinWorkspacePath(home, launchDir),
    relativeCopy: relativeCopyPath(target.path),
    absoluteCopy: joinWorkspacePath(home, target.path),
    items: MENU_ITEMS,
  };
}

export function buildDirectoryLaunchPrompt(
  home: string,
  relativeDir: string,
  initialKind: "bot" | "team",
): DirectoryLaunchPrompt {
  return {
    entry: "directory",
    home,
    cwd: joinWorkspacePath(home, relativeDir),
    initialKind,
  };
}

export function estimateContextMenuHeight(itemCount: number): number {
  return Math.max(1, itemCount) * FS_CONTEXT_MENU_ITEM_HEIGHT + FS_CONTEXT_MENU_CHROME_HEIGHT;
}

export function positionContextMenu(
  anchor: FsContextMenuPoint,
  viewport: FsContextMenuSize,
  menuSize: FsContextMenuSize,
  margin = FS_CONTEXT_MENU_MARGIN,
): FsContextMenuPoint {
  const axis = (value: number, viewportLength: number, menuLength: number): number => {
    if (!Number.isFinite(value)) return Math.round(margin);
    const max = Math.max(margin, viewportLength - menuLength - margin);
    return Math.round(clamp(value, margin, max));
  };
  return {
    x: axis(anchor.x, viewport.width, menuSize.width),
    y: axis(anchor.y, viewport.height, menuSize.height),
  };
}

export function contextMenuAnchorForRow(
  rowIndex: number,
  scrollTop: number,
  rowHeight: number,
  bounds: FsContextMenuRect,
): FsContextMenuPoint {
  const safeIndex = Number.isFinite(rowIndex) ? Math.max(0, Math.floor(rowIndex)) : 0;
  const safeScroll = Number.isFinite(scrollTop) ? scrollTop : 0;
  const x = bounds.left + FS_TREE_CONTEXT_ANCHOR_OFFSET_X;
  const y = bounds.top + FS_TREE_CONTEXT_ANCHOR_PADDING_Y + (safeIndex + 1) * rowHeight - safeScroll;
  return { x: Math.round(x), y: Math.round(y) };
}

export async function executeFsContextMenuAction(
  action: FsContextMenuAction,
  plan: FsContextMenuPlan,
  deps: FsContextMenuActionDeps,
): Promise<void> {
  if (action === "copy-relative" || action === "copy-absolute") {
    const label = action === "copy-relative" ? "相对路径" : "绝对路径";
    const text = action === "copy-relative" ? plan.relativeCopy : plan.absoluteCopy;
    let copied = false;
    try {
      copied = await deps.copyText(text);
    } catch {
      copied = false;
    }
    if (copied) deps.onToast(`已复制${label}：${text}`, "ok");
    else deps.onToast(`复制${label}失败：${text}`, "error");
    deps.onClose();
    return;
  }
  const initialKind = action === "launch-bot" ? "bot" : "team";
  deps.onClose();
  deps.onOpenQuickLaunch(buildDirectoryLaunchPrompt(plan.home, plan.launchDir, initialKind));
}
