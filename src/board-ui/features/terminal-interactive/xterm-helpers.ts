import type { Terminal } from "@xterm/xterm";
import { findLastContentRow, resolveScrollTargetRow, cursorScrollTop } from "../../../board/shared/terminal-scroll.js";

export function positiveInt(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.floor(value) : null;
}

export function decodeBase64Chunk(data: string): Uint8Array {
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

export function parseEventPayload<T>(event: Event): T | null {
  try {
    return JSON.parse((event as MessageEvent).data) as T;
  } catch {
    return null;
  }
}

export function normalizeSnapshotText(source: string): string {
  return String(source ?? "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\n/g, "\r\n");
}

export function screenHeightFor(term: Terminal): number {
  const screen = term.element?.querySelector(".xterm-screen") as HTMLElement | null;
  return Number.parseFloat(screen?.style.height ?? "") || screen?.offsetHeight || 0;
}

export function wrapVerticalPadding(wrap: HTMLDivElement): { paddingTop: number; paddingBottom: number } {
  if (typeof window === "undefined" || typeof window.getComputedStyle !== "function") {
    return { paddingTop: 0, paddingBottom: 0 };
  }
  const style = window.getComputedStyle(wrap);
  const paddingTop = Number.parseFloat(style.paddingTop ?? "") || 0;
  const paddingBottom = Number.parseFloat(style.paddingBottom ?? "") || 0;
  return { paddingTop, paddingBottom };
}

export function targetRowFor(term: Terminal): number {
  const buffer = term.buffer.active;
  const lastContentRow = findLastContentRow(
    term.rows,
    row => buffer.getLine(buffer.baseY + row) ?? buffer.getLine(buffer.viewportY + row),
  );
  return resolveScrollTargetRow(buffer.cursorY, lastContentRow, term.rows);
}

export function scrollTerminalToCursor(term: Terminal, wrap: HTMLDivElement | null, onScrollTop?: (top: number) => void, interactive = false): void {
  if (!wrap || interactive) return;
  const padding = wrapVerticalPadding(wrap);
  const targetRow = targetRowFor(term);
  const nextTop = cursorScrollTop({
    screenHeight: screenHeightFor(term),
    rows: term.rows,
    cursorY: targetRow,
    scrollTop: wrap.scrollTop,
    clientHeight: wrap.clientHeight,
    scrollHeight: wrap.scrollHeight,
    paddingTop: padding.paddingTop,
    paddingBottom: padding.paddingBottom,
  });
  if (Math.abs(nextTop - wrap.scrollTop) >= 0.5) {
    wrap.scrollTop = nextTop;
    onScrollTop?.(nextTop);
  }
}
