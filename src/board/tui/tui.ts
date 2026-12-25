// TUI 控制器与运行入口。
import {
  Editor, Input, Key, matchesKey, decodePrintableKey, ProcessTerminal, TuiAltScreen,
  truncateToWidth, visibleWidth, hyperlink,
  type Component, type EditorTheme, type Focusable, type SelectListTheme, type TUI,
} from "./pi-tui.js";
import type { BoardTuiDataSource } from "./data.js";
import { BoardTuiApp } from "./app.js";
import type { BoardTuiOptions } from "./app-base.js";

export class BoardTui {
  private readonly terminal: ProcessTerminal;
  private readonly tui: TuiAltScreen;
  private readonly app: BoardTuiApp;
  private readonly source: BoardTuiDataSource;
  private readonly stdout: NodeJS.WriteStream;
  private readonly onQuit: () => void;
  private started = false;
  private stopped = false;
  private unsubscribe: (() => void) | null = null;
  private pollTimer: NodeJS.Timeout | null = null;
  private clockTimer: NodeJS.Timeout | null = null;

  constructor(options: BoardTuiOptions) {
    this.source = options.source;
    this.stdout = options.stdout ?? process.stdout;
    this.onQuit = options.onQuit ?? (() => undefined);
    this.terminal = new ProcessTerminal();
    this.tui = new TuiAltScreen(this.terminal);
    this.app = new BoardTuiApp(
      this.tui,
      options,
      () => this.terminal.columns || this.stdout.columns || 80,
      () => this.terminal.rows || this.stdout.rows || 24,
    );
  }

  start(): void {
    if (this.started || this.stopped) return;
    this.started = true;
    this.tui.addChild(this.app);
    this.tui.setFocus(this.app);
    this.tui.addInputListener(data => {
      if (matchesKey(data, Key.ctrl("c"))) {
        this.onQuit();
        return { consume: true };
      }
      return undefined;
    });
    this.tui.setSuspendSignalHandler(() => {
      this.onQuit();
    });
    this.tui.start();
    this.unsubscribe = this.source.subscribe({
      onEvent: (event, data) => this.app.handleSourceEvent(event, data),
      onState: state => this.app.setConnection(state),
    });
    this.pollTimer = setInterval(() => {
      if (this.stopped) return;
      if (this.app.stateNeedsPoll()) void this.app.refreshData();
    }, 5000);
    this.pollTimer.unref?.();
    this.clockTimer = setInterval(() => {
      if (!this.stopped) this.tui.requestRender();
    }, 1000);
    this.clockTimer.unref?.();
    void this.app.refreshData();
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
      try { this.tui.stop({ preserveScreen: true }); } catch { /* terminal already closed */ }
    }
    this.app.restoreTitle();
    try { this.stdout.write("\x1b[0m\x1b[?25h"); } catch { /* ignore */ }
  }

  get isStopped(): boolean { return this.stopped; }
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
