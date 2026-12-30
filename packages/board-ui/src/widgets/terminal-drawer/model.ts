// 终端抽屉几何单一来源：文件视图并排宽度与覆盖式窄屏策略同时服务组件决策与几何测试。
export const TERMINAL_DRAWER_MAX_WIDTH = 920;
export const TERMINAL_DRAWER_NARROW_VIEWPORT = 820;
export const FILES_SPLIT_MIN_VIEWPORT = 900;
export const BOARD_NARROW_BREAKPOINT = 1180;
export const BOARD_SIDEBAR_WIDE = 214;
export const BOARD_SIDEBAR_NARROW = 196;
export const FILES_TREE_WIDE = 276;
export const FILES_TREE_NARROW = 240;
export const FILES_PAGE_PADDING = 22;

export interface TerminalDrawerRect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly width: number;
  readonly height: number;
}

export interface TerminalDrawerLayout {
  readonly mode: "overlay" | "docked";
  readonly backdrop: boolean;
  readonly drawer: TerminalDrawerRect;
  readonly tree: TerminalDrawerRect | null;
  readonly overlapsTree: boolean;
}

export interface TerminalDrawerLayoutOptions {
  readonly viewportWidth: number;
  readonly viewportHeight?: number;
  readonly view?: "files" | "other";
  readonly expanded?: boolean;
}

function rect(left: number, top: number, width: number, height: number): TerminalDrawerRect {
  const safeWidth = Math.max(0, Math.round(width));
  const safeHeight = Math.max(0, Math.round(height));
  const safeLeft = Math.round(left);
  const safeTop = Math.round(top);
  return {
    left: safeLeft,
    top: safeTop,
    right: safeLeft + safeWidth,
    bottom: safeTop + safeHeight,
    width: safeWidth,
    height: safeHeight,
  };
}

export function filesTreeRegion(viewportWidth: number, viewportHeight = 800): TerminalDrawerRect {
  if (viewportWidth <= TERMINAL_DRAWER_NARROW_VIEWPORT) {
    return rect(0, 0, viewportWidth, viewportHeight);
  }
  const narrow = viewportWidth <= BOARD_NARROW_BREAKPOINT;
  const sidebar = narrow ? BOARD_SIDEBAR_NARROW : BOARD_SIDEBAR_WIDE;
  const tree = narrow ? FILES_TREE_NARROW : FILES_TREE_WIDE;
  return rect(sidebar + FILES_PAGE_PADDING, 0, tree, viewportHeight);
}

export function resolveTerminalDrawerLayout(options: TerminalDrawerLayoutOptions): TerminalDrawerLayout {
  const viewportWidth = Number.isFinite(options.viewportWidth) ? Math.max(0, options.viewportWidth) : 1280;
  const viewportHeight = Number.isFinite(options.viewportHeight) ? Math.max(0, options.viewportHeight ?? 800) : 800;
  const isFiles = options.view === "files";
  const expanded = Boolean(options.expanded);
  const tree = isFiles ? filesTreeRegion(viewportWidth, viewportHeight) : null;
  const docked = isFiles && viewportWidth >= FILES_SPLIT_MIN_VIEWPORT;
  const reserved = docked && tree ? tree.right : 0;
  let width: number;
  if (docked) {
    const available = Math.max(0, viewportWidth - reserved);
    width = expanded ? available : Math.min(TERMINAL_DRAWER_MAX_WIDTH, available);
  } else if (expanded || viewportWidth <= TERMINAL_DRAWER_NARROW_VIEWPORT) {
    width = viewportWidth;
  } else {
    width = Math.min(TERMINAL_DRAWER_MAX_WIDTH, viewportWidth * 0.92);
  }
  const drawer = rect(viewportWidth - width, 0, width, viewportHeight);
  const overlapsTree = tree !== null
    && drawer.left < tree.right && drawer.right > tree.left
    && drawer.top < tree.bottom && drawer.bottom > tree.top;
  return {
    mode: docked ? "docked" : "overlay",
    backdrop: !docked,
    drawer,
    tree,
    overlapsTree,
  };
}
