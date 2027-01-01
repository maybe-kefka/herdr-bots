// TUI 控制器与运行入口。
import { Key, matchesKey, ProcessTerminal, type OverlayHandle } from "./pi-tui.js";
import type { BoardTuiDataSource } from "./data.js";
import { BoardTuiApp } from "./render.js";
import type { BoardTuiOptions } from "./app.js";
import { fitText } from "./ansi.js";
export class BoardTui {
  private readonly terminal: ProcessTerminal;
  private readonly app: BoardTuiApp;
  private readonly source: BoardTuiDataSource;
  private readonly stdout: NonNullable<BoardTuiOptions["stdout"]>;
  private readonly onQuit: () => void;
  private started = false;
  private stopped = false;
  private unsubscribe: (() => void) | null = null;
  private focusTarget: { focused: boolean } | null = null;
  private overlayStates = new Set<{ hidden: boolean }>();
  private pollTimer: NodeJS.Timeout | null = null;
  private clockTimer: NodeJS.Timeout | null = null;
  constructor(options: BoardTuiOptions) {
    this.source = options.source;
    this.stdout = options.stdout ?? process.stdout;
    this.onQuit = options.onQuit ?? (() => undefined);
    this.terminal = new ProcessTerminal();
    this.app = new BoardTuiApp(this, options, () => this.terminal.columns || this.stdout.columns || 80, () => this.terminal.rows || this.stdout.rows || 24);
  }
  start(): void {
    if (this.started || this.stopped) return;
    this.started = true;
    this.terminal.start(data => {
      if (matchesKey(data, Key.ctrl("c"))) { this.onQuit(); return; }
      this.app.handleTerminalInput(data);
      this.render();
    }, () => this.render());
    this.stdout.write("\x1b[?1049h\x1b[?25l");
    this.render();
    this.unsubscribe = this.source.subscribe({
      onEvent: (event, data) => { this.app.handleSourceEvent(event, data); this.render(); },
      onState: state => { this.app.setConnection(state); this.render(); },
      onError: message => { this.app.setProtocolError(message); this.render(); },
    });
    this.pollTimer = setInterval(() => { if (!this.stopped && this.app.stateNeedsPoll()) void this.app.refreshData(); }, 5000); this.pollTimer.unref?.();
    this.clockTimer = setInterval(() => { if (!this.stopped) this.render(); }, 1000); this.clockTimer.unref?.();
    void this.app.refreshData();
  }
  requestRender(): void { this.render(); }
  setFocus(component: unknown): void {
    const next = component && typeof component === "object" && "focused" in component ? component as { focused: boolean } : null;
    if (this.focusTarget && this.focusTarget !== next) this.focusTarget.focused = false;
    this.focusTarget = next;
    if (next) next.focused = true;
  }
  showOverlay(component: unknown, _options?: unknown): OverlayHandle {
    const state = { hidden: false };
    this.overlayStates.add(state);
    return { hide: () => { state.hidden = true; this.overlayStates.delete(state); }, setHidden: hidden => { state.hidden = Boolean(hidden); }, isHidden: () => state.hidden, focus: () => this.setFocus(component), unfocus: () => { if (this.focusTarget === (component as { focused: boolean })) this.focusTarget = null; }, isFocused: () => this.focusTarget === (component as { focused: boolean }), getBounds: () => undefined };
  }
  render(): void {
    if (this.stopped || !this.started) return;
    const cols = Math.max(20, this.terminal.columns || this.stdout.columns || 80);
    const rows = Math.max(6, this.terminal.rows || this.stdout.rows || 24);
    const lines = this.app.renderScreen(cols, rows).slice(0, rows).map(line => fitText(line, cols));
    while (lines.length < rows) lines.push("");
    try { this.stdout.write(`\x1b[H\x1b[2J${lines.join("\r\n")}`); } catch { /* terminal closed */ }
  }
  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    this.app.markClosed();
    if (this.unsubscribe) { try { this.unsubscribe(); } catch { /* ignore */ } this.unsubscribe = null; }
    if (this.pollTimer) { clearInterval(this.pollTimer); this.pollTimer = null; }
    if (this.clockTimer) { clearInterval(this.clockTimer); this.clockTimer = null; }
    try { this.source.close(); } catch { /* ignore */ }
    if (this.started) {
      try { this.terminal.stop(); } catch { /* terminal already closed */ }
      try { this.stdout.write("\x1b[0m\x1b[?25h\x1b[?1049l"); } catch { /* ignore */ }
    }
    this.app.restoreTitle();
  }
}
export async function runBoardTui(options: BoardTuiOptions): Promise<number> {
  return await new Promise<number>(resolvePromise => {
    let resolved = false;
    const session = new BoardTui({ ...options, onQuit: () => finish(0) });
    const onSignal = (): void => finish(0);
    const cleanup = (): void => {
      process.removeListener("SIGINT", onSignal);
      process.removeListener("SIGTERM", onSignal);
      process.removeListener("SIGHUP", onSignal);
    };
    const finish = (code: number): void => {
      if (resolved) return;
      resolved = true;
      cleanup();
      session.stop();
      resolvePromise(code);
    };
    process.once("SIGINT", onSignal);
    process.once("SIGTERM", onSignal);
    process.once("SIGHUP", onSignal);
    session.start();
  });
}
