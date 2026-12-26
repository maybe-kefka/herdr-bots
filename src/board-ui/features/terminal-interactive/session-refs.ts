import type { Terminal } from "@xterm/xterm";
import type { MouseTrackingFilterState } from "../../../board/shared/terminal-stream.js";

export interface TerminalSessionRefs {
  hostRef: { current: HTMLDivElement | null };
  wrapRef: { current: HTMLDivElement | null };
  termRef: { current: Terminal | null };
  fitNowRef: { current: (() => void) | null };
  applyFixedSizeRef: { current: ((cols: number, rows: number, mode?: "live" | "snapshot") => void) | null };
  clearFixedSizeRef: { current: (() => void) | null };
  fixedSizeRef: { current: { cols: number; rows: number } | null };
  stickToBottomRef: { current: boolean };
  observedScrollTopRef: { current: number };
  interactiveActiveRef: { current: boolean };
  streamIdRef: { current: string | null };
  inputGenerationRef: { current: number };
  pendingInputRef: { current: string };
  inputFlushScheduledRef: { current: boolean };
  inputQueueRef: { current: Promise<void> };
  resizeTimerRef: { current: number };
  lastSentSizeRef: { current: { cols: number; rows: number } | null };
  requestResizeRef: { current: ((cols: number, rows: number) => void) | null };
  setInteractiveLayoutRef: { current: ((active: boolean) => void) | null };
  mouseFilterRef: { current: MouseTrackingFilterState };
}
