// 文件树行几何与右键菜单锚点的单一来源：行高与菜单锚点偏移被树视图和菜单定位共同引用。

export const FS_TREE_ROW_HEIGHT = 28;
export const FS_TREE_CONTEXT_ANCHOR_OFFSET_X = 28;
export const FS_TREE_CONTEXT_ANCHOR_PADDING_Y = 4;

export interface FsTreeAnchorBounds {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export interface FsTreeAnchorPoint {
  readonly x: number;
  readonly y: number;
}

export function contextMenuAnchorForRow(
  rowIndex: number,
  scrollTop: number,
  rowHeight: number,
  bounds: FsTreeAnchorBounds,
): FsTreeAnchorPoint {
  const safeIndex = Number.isFinite(rowIndex) ? Math.max(0, Math.floor(rowIndex)) : 0;
  const safeScroll = Number.isFinite(scrollTop) ? scrollTop : 0;
  const x = bounds.left + FS_TREE_CONTEXT_ANCHOR_OFFSET_X;
  const y = bounds.top + FS_TREE_CONTEXT_ANCHOR_PADDING_Y + (safeIndex + 1) * rowHeight - safeScroll;
  return { x: Math.round(x), y: Math.round(y) };
}
