export interface CursorScrollInput {
  screenHeight: number;
  rows: number;
  /** xterm scrollback offset; cursorY is already viewport-relative and the wrapper spans only rendered rows. */
  baseY?: number;
  cursorY: number;
  scrollTop: number;
  clientHeight: number;
  scrollHeight: number;
  paddingTop?: number;
  paddingBottom?: number;
}

export interface BufferLineLike {
  translateToString(trimRight?: boolean): string;
}

export function findLastContentRow(
  rows: number,
  lineAt: (row: number) => BufferLineLike | undefined | null,
): number {
  const count = Math.max(1, Math.floor(rows));
  for (let row = count - 1; row >= 0; row -= 1) {
    const line = lineAt(row);
    if (!line) continue;
    if (line.translateToString(true).trim().length > 0) return row;
  }
  return -1;
}

export function resolveScrollTargetRow(cursorY: number, lastContentRow: number, rows: number): number {
  const count = Math.max(1, Math.floor(rows));
  return Math.max(0, Math.min(count - 1, Math.max(Math.floor(cursorY), Math.floor(lastContentRow))));
}

export function cursorScrollTop(input: CursorScrollInput): number {
  const rows = Math.max(1, Math.floor(input.rows));
  const paddingTop = Math.max(0, input.paddingTop ?? 0);
  const paddingBottom = Math.max(0, input.paddingBottom ?? 0);
  const rowHeight = input.screenHeight > 0 ? input.screenHeight / rows : 0;
  const cursorRow = Math.max(0, Math.min(rows - 1, Math.floor(input.cursorY)));
  const maxScroll = Math.max(0, input.scrollHeight - input.clientHeight);
  if (rowHeight <= 0) return maxScroll;
  const cursorTop = paddingTop + cursorRow * rowHeight;
  const cursorBottom = cursorTop + rowHeight;
  const desiredBottom = cursorBottom + paddingBottom;
  const viewBottom = input.scrollTop + input.clientHeight;
  if (desiredBottom > viewBottom) {
    return Math.min(maxScroll, Math.max(0, desiredBottom - input.clientHeight));
  }
  if (cursorTop < input.scrollTop) {
    return Math.min(maxScroll, Math.max(0, cursorTop - rowHeight));
  }
  return Math.min(maxScroll, Math.max(0, input.scrollTop));
}

export function resolveFollowAfterScroll(params: {
  previousTop: number;
  nextTop: number;
  targetTop: number;
  maxScroll: number;
  threshold?: number;
}): boolean | null {
  const threshold = params.threshold ?? 24;
  if (Math.abs(params.nextTop - params.previousTop) < 1) return null;
  if (params.nextTop < params.previousTop) return false;
  const followTarget = Math.min(params.maxScroll, params.targetTop);
  return params.nextTop >= followTarget - threshold || params.maxScroll - params.nextTop <= threshold;
}

export const FOLLOW_BOTTOM_THRESHOLD = 24;

export interface WheelDeltaInput {
  deltaX: number;
  deltaY: number;
  deltaMode: number;
  pageHeight?: number;
  lineHeight?: number;
}

export interface NormalizedWheelDelta {
  x: number;
  y: number;
}

export function normalizeWheelDelta(input: WheelDeltaInput): NormalizedWheelDelta {
  const lineUnit = input.lineHeight && input.lineHeight > 0 ? input.lineHeight : 16;
  const pageUnit = input.pageHeight && input.pageHeight > 0 ? input.pageHeight : 600;
  const unit = input.deltaMode === 1 ? lineUnit : input.deltaMode === 2 ? pageUnit : 1;
  return { x: input.deltaX * unit, y: input.deltaY * unit };
}

export interface WheelRouteInput {
  interactive?: { buffer: "normal" | "alternate"; mouseTracking: boolean };
  deltaX: number;
  deltaY: number;
  deltaMode: number;
  shiftKey?: boolean;
  pageHeight?: number;
  lineHeight?: number;
  rowHeight?: number;
  wrapScrollTop: number;
  wrapScrollLeft: number;
  wrapScrollHeight: number;
  wrapClientHeight: number;
  wrapScrollWidth: number;
  wrapClientWidth: number;
  xtermViewportY: number;
  xtermBaseY: number;
}

export interface WheelRouteResult {
  handled: boolean;
  wrapScrollTop: number;
  wrapScrollLeft: number;
  xtermScrollLines: number;
  stickToBottom: boolean | null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function resolveWheelRoute(input: WheelRouteInput): WheelRouteResult {
  const { interactive, wrapScrollTop: top, wrapScrollLeft: left } = input;
  if (interactive?.buffer === "alternate" || (interactive?.mouseTracking && !input.shiftKey)) {
    return { handled: false, wrapScrollTop: top, wrapScrollLeft: left, xtermScrollLines: 0, stickToBottom: null };
  }
  const normalized = normalizeWheelDelta({
    deltaX: input.deltaX,
    deltaY: input.deltaY,
    deltaMode: input.deltaMode,
    pageHeight: input.pageHeight,
    lineHeight: input.lineHeight,
  });
  let horizontal = normalized.x;
  let vertical = normalized.y;
  if (input.shiftKey && horizontal === 0 && vertical !== 0) {
    horizontal = vertical;
    vertical = 0;
  }

  const maxTop = Math.max(0, input.wrapScrollHeight - input.wrapClientHeight);
  const maxLeft = Math.max(0, input.wrapScrollWidth - input.wrapClientWidth);
  let wrapScrollTop = clamp(input.wrapScrollTop, 0, maxTop);
  let wrapScrollLeft = clamp(input.wrapScrollLeft, 0, maxLeft);
  let xtermScrollLines = 0;
  let handled = false;
  let stickToBottom: boolean | null = null;
  const rowHeight = input.rowHeight && input.rowHeight > 0
    ? input.rowHeight
    : input.lineHeight && input.lineHeight > 0
      ? input.lineHeight
      : 16;

  if (horizontal !== 0 && maxLeft > 0) {
    wrapScrollLeft = clamp(wrapScrollLeft + horizontal, 0, maxLeft);
    handled = true;
  }

  if (vertical < 0) {
    handled = true;
    const amount = -vertical;
    const wrapperClimb = Math.min(amount, wrapScrollTop);
    wrapScrollTop -= wrapperClimb;
    const remaining = amount - wrapperClimb;
    if (remaining > 0 && input.xtermViewportY > 0) {
      const requestedLines = Math.max(1, Math.round(remaining / rowHeight));
      xtermScrollLines = -Math.min(input.xtermViewportY, requestedLines);
    }
    stickToBottom = false;
  } else if (vertical > 0) {
    handled = true;
    const amount = vertical;
    let remaining = amount;
    if (input.xtermViewportY < input.xtermBaseY) {
      const availableLines = input.xtermBaseY - input.xtermViewportY;
      const requestedLines = Math.max(1, Math.round(amount / rowHeight));
      const downLines = Math.min(availableLines, requestedLines);
      xtermScrollLines = downLines;
      remaining = Math.max(0, amount - Math.min(amount, downLines * rowHeight));
    }
    if (remaining > 0) {
      wrapScrollTop = clamp(wrapScrollTop + remaining, 0, maxTop);
    }
    const nextViewportY = Math.max(0, input.xtermViewportY + xtermScrollLines);
    stickToBottom = nextViewportY >= input.xtermBaseY && maxTop - wrapScrollTop <= FOLLOW_BOTTOM_THRESHOLD;
  }

  return { handled, wrapScrollTop, wrapScrollLeft, xtermScrollLines, stickToBottom };
}
