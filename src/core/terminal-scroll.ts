export interface CursorScrollInput {
  screenHeight: number;
  rows: number;
  baseY: number;
  cursorY: number;
  scrollTop: number;
  clientHeight: number;
  scrollHeight: number;
}

export function cursorScrollTop(input: CursorScrollInput): number {
  const rows = Math.max(1, Math.floor(input.rows));
  const rowHeight = input.screenHeight > 0 ? input.screenHeight / rows : 0;
  const cursorRow = Math.max(0, Math.min(rows - 1, Math.floor(input.cursorY)));
  const maxScroll = Math.max(0, input.scrollHeight - input.clientHeight);
  if (rowHeight <= 0) return maxScroll;
  const cursorTop = (Math.max(0, input.baseY) + cursorRow) * rowHeight;
  const cursorBottom = cursorTop + rowHeight;
  const viewBottom = input.scrollTop + input.clientHeight;
  if (cursorBottom > viewBottom) {
    return Math.min(maxScroll, Math.max(0, cursorBottom - input.clientHeight));
  }
  if (cursorTop < input.scrollTop) {
    return Math.min(maxScroll, Math.max(0, cursorTop));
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
