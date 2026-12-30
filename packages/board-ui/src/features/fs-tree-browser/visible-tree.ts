import { FS_TREE_ROW_HEIGHT } from "../../entities/fs-tree/anchor.js";
import type { VisibleTreeRow } from "./model.js";

export const VIRTUAL_ROW_THRESHOLD = 80;
export const VIRTUAL_ROW_OVERSCAN = 6;
export const DEFAULT_TREE_VIEWPORT_HEIGHT = 420;

export interface VirtualWindowOptions {
  readonly threshold?: number;
  readonly rowHeight?: number;
  readonly overscan?: number;
}

export interface VirtualTreeSlice {
  readonly start: number;
  readonly end: number;
  readonly count: number;
  readonly virtualized: boolean;
  readonly topSpacer: number;
  readonly bottomSpacer: number;
  readonly totalHeight: number;
  readonly rowHeight: number;
}

export interface TreeScrollState {
  readonly scrollTop: number;
  readonly viewportHeight: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function maxScrollTop(rowCount: number, viewportHeight: number, rowHeight: number): number {
  return Math.max(0, rowCount * rowHeight - viewportHeight);
}

export function virtualTreeSlice(
  rowCount: number,
  scrollTop: number,
  viewportHeight: number,
  options: VirtualWindowOptions = {},
): VirtualTreeSlice {
  const count = Math.max(0, Math.floor(rowCount));
  const threshold = options.threshold ?? VIRTUAL_ROW_THRESHOLD;
  const rowHeight = options.rowHeight ?? FS_TREE_ROW_HEIGHT;
  const overscan = Math.max(0, Math.floor(options.overscan ?? VIRTUAL_ROW_OVERSCAN));
  const height = Math.max(0, viewportHeight);
  const totalHeight = count * rowHeight;
  if (count <= threshold) {
    return {
      start: 0,
      end: count,
      count,
      virtualized: false,
      topSpacer: 0,
      bottomSpacer: 0,
      totalHeight,
      rowHeight,
    };
  }
  const clamped = clamp(scrollTop, 0, maxScrollTop(count, height, rowHeight));
  const firstVisible = Math.floor(clamped / rowHeight);
  const rawEnd = height > 0
    ? Math.max(firstVisible + 1, Math.ceil((clamped + height) / rowHeight))
    : firstVisible + 1;
  const start = clamp(firstVisible - overscan, 0, count);
  const end = clamp(rawEnd + overscan, 0, count);
  return {
    start,
    end,
    count,
    virtualized: true,
    topSpacer: start * rowHeight,
    bottomSpacer: (count - end) * rowHeight,
    totalHeight,
    rowHeight,
  };
}

export function visibleWindowRows(rows: readonly VisibleTreeRow[], slice: VirtualTreeSlice): VisibleTreeRow[] {
  return rows.slice(slice.start, slice.end);
}

export function createTreeScrollState(viewportHeight = DEFAULT_TREE_VIEWPORT_HEIGHT): TreeScrollState {
  return { scrollTop: 0, viewportHeight: Math.max(0, viewportHeight) };
}

export function scrollTreeTo(
  state: TreeScrollState,
  scrollTop: number,
  rowCount: number,
  options: VirtualWindowOptions = {},
): TreeScrollState {
  const rowHeight = options.rowHeight ?? FS_TREE_ROW_HEIGHT;
  const clamped = clamp(scrollTop, 0, maxScrollTop(rowCount, state.viewportHeight, rowHeight));
  if (clamped === state.scrollTop) return state;
  return { ...state, scrollTop: clamped };
}

export function resizeTreeViewport(
  state: TreeScrollState,
  viewportHeight: number,
  rowCount: number,
  options: VirtualWindowOptions = {},
): TreeScrollState {
  const rowHeight = options.rowHeight ?? FS_TREE_ROW_HEIGHT;
  const height = Math.max(0, viewportHeight);
  const clamped = clamp(state.scrollTop, 0, maxScrollTop(rowCount, height, rowHeight));
  if (height === state.viewportHeight && clamped === state.scrollTop) return state;
  return { scrollTop: clamped, viewportHeight: height };
}

export function revealTreeRow(
  state: TreeScrollState,
  rowIndex: number,
  rowCount: number,
  options: VirtualWindowOptions = {},
): TreeScrollState {
  if (rowCount <= 0) return state;
  const rowHeight = options.rowHeight ?? FS_TREE_ROW_HEIGHT;
  const index = clamp(Math.floor(rowIndex), 0, rowCount - 1);
  const rowTop = index * rowHeight;
  const rowBottom = rowTop + rowHeight;
  let next = state.scrollTop;
  if (rowTop < state.scrollTop) next = rowTop;
  else if (rowBottom > state.scrollTop + state.viewportHeight) next = rowBottom - state.viewportHeight;
  const clamped = clamp(next, 0, maxScrollTop(rowCount, state.viewportHeight, rowHeight));
  if (clamped === state.scrollTop) return state;
  return { ...state, scrollTop: clamped };
}
