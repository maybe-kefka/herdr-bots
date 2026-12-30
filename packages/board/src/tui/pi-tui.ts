export { Key, matchesKey, decodePrintableKey } from "@earendil-works/pi-tui/dist/keys.js";
export { ProcessTerminal } from "@earendil-works/pi-tui/dist/terminal.js";
export { truncateToWidth, visibleWidth, wrapTextWithAnsi } from "@earendil-works/pi-tui/dist/utils.js";
export type { Component, Focusable, TUI } from "@earendil-works/pi-tui";

export interface OverlayHandle {
  hide(): void;
  setHidden(hidden?: boolean): void;
  isHidden(): boolean;
  focus(): void;
  unfocus(): void;
  isFocused(): boolean;
  getBounds(): unknown;
}
export interface TuiHost {
  requestRender(): void;
  setFocus(component: unknown): void;
  showOverlay(component: { render(width: number): readonly string[] }, options?: unknown): OverlayHandle;
}
