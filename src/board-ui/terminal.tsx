import { useEffect, useRef, useState } from "preact/hooks";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { Icon } from "./icons.js";
import { copyTextToClipboard } from "./clipboard.js";
import { resolveTerminalModeView } from "./terminal-mode.js";
import {
  cursorScrollTop, findLastContentRow, resolveFollowAfterScroll, resolveScrollTargetRow, resolveWheelRoute,
} from "../core/terminal-scroll.js";
import {
  EMPTY_MOUSE_TRACKING_STATE, encodeUtf8Base64, filterMouseTrackingBytes, filterMouseTrackingText, splitUtf8Text,
  type MouseTrackingFilterState,
} from "../core/terminal-stream.js";

export type TerminalGroup = "working" | "needs_attention" | "idle" | "finished";

export interface TerminalView {
  address: string;
  name: string | null;
  agent: string | null;
  cwd: string | null;
  state: string;
  status: string | null;
  turn: number | null;
  where: string | null;
  parent: string | null;
  exitCode: number | null;
  cols?: number | null;
  rows?: number | null;
  labels: Record<string, string>;
  group: TerminalGroup;
  workspaceMatch: boolean;
  workspace: string | null;
  kind: string | null;
}

export const GROUP_LABELS: Record<TerminalGroup, string> = {
  working: "Working",
  needs_attention: "Needs Attention",
  idle: "Idle",
  finished: "Finished",
};

type StreamPhase = "connecting" | "live" | "reconnecting" | "snapshot";
type TerminalMode = "interactive" | "observe";

interface StreamMetaPayload {
  id?: string;
  mode?: string;
  streamId?: string | null;
  fallbackReason?: string;
  cols?: number | null;
  rows?: number | null;
  state?: string;
}

interface StreamSizePayload {
  id?: string;
  cols?: number | null;
  rows?: number | null;
}

interface SnapshotPayload {
  output?: string;
  cols?: number | null;
  rows?: number | null;
}

function positiveInt(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.floor(value) : null;
}

function decodeBase64Chunk(data: string): Uint8Array {
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function parseEventPayload<T>(event: Event): T | null {
  try {
    return JSON.parse((event as MessageEvent).data) as T;
  } catch {
    return null;
  }
}

function normalizeSnapshotText(source: string): string {
  return String(source ?? "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\n/g, "\r\n");
}

function screenHeightFor(term: Terminal): number {
  const screen = term.element?.querySelector(".xterm-screen") as HTMLElement | null;
  return Number.parseFloat(screen?.style.height ?? "") || screen?.offsetHeight || 0;
}

function wrapVerticalPadding(wrap: HTMLDivElement): { paddingTop: number; paddingBottom: number } {
  if (typeof window === "undefined" || typeof window.getComputedStyle !== "function") {
    return { paddingTop: 0, paddingBottom: 0 };
  }
  const style = window.getComputedStyle(wrap);
  const paddingTop = Number.parseFloat(style.paddingTop ?? "") || 0;
  const paddingBottom = Number.parseFloat(style.paddingBottom ?? "") || 0;
  return { paddingTop, paddingBottom };
}

function targetRowFor(term: Terminal): number {
  const buffer = term.buffer.active;
  const lastContentRow = findLastContentRow(
    term.rows,
    row => buffer.getLine(buffer.baseY + row) ?? buffer.getLine(buffer.viewportY + row),
  );
  return resolveScrollTargetRow(buffer.cursorY, lastContentRow, term.rows);
}

function scrollTerminalToCursor(term: Terminal, wrap: HTMLDivElement | null, onScrollTop?: (top: number) => void, interactive = false): void {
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

export function baseName(path: string | null | undefined): string {
  const parts = String(path ?? "").split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] || path || "-";
}

export function TerminalDrawer({
  terminal,
  linkedAskId,
  onClose,
  onKill,
  onRm,
  onJumpItem,
  onToast,
}: {
  terminal: TerminalView;
  linkedAskId: string | null;
  onClose: () => void;
  onKill: () => void;
  onRm: () => void;
  onJumpItem: (id: string) => void;
  onToast: (message: string) => void;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitNowRef = useRef<(() => void) | null>(null);
  const applyFixedSizeRef = useRef<((cols: number, rows: number, mode?: "live" | "snapshot") => void) | null>(null);
  const clearFixedSizeRef = useRef<(() => void) | null>(null);
  const fixedSizeRef = useRef<{ cols: number; rows: number } | null>(null);
  const stickToBottomRef = useRef(true);
  const observedScrollTopRef = useRef(0);
  const interactiveActiveRef = useRef(false);
  const streamIdRef = useRef<string | null>(null);
  const inputGenerationRef = useRef(0);
  const pendingInputRef = useRef("");
  const inputFlushScheduledRef = useRef(false);
  const inputQueueRef = useRef<Promise<void>>(Promise.resolve());
  const resizeTimerRef = useRef<number>(0);
  const lastSentSizeRef = useRef<{ cols: number; rows: number } | null>(null);
  const requestResizeRef = useRef<((cols: number, rows: number) => void) | null>(null);
  const setInteractiveLayoutRef = useRef<((active: boolean) => void) | null>(null);
  const mouseFilterRef = useRef<MouseTrackingFilterState>(EMPTY_MOUSE_TRACKING_STATE);
  const onToastRef = useRef(onToast);
  onToastRef.current = onToast;
  const copySelectionRef = useRef<() => Promise<void>>(async () => {});
  const [phase, setPhase] = useState<StreamPhase>(terminal.state === "live" ? "connecting" : "snapshot");
  const [dims, setDims] = useState<{ cols: number; rows: number } | null>(null);
  const [lineCount, setLineCount] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [modePref, setModePref] = useState<TerminalMode>("interactive");
  const [interactiveActive, setInteractiveActive] = useState(false);
  const [fallbackReason, setFallbackReason] = useState<string | null>(null);
  const [hasSelection, setHasSelection] = useState(false);
  const [interrupting, setInterrupting] = useState(false);

  const queueTerminalInput = (data: string) => {
    if (!data || !interactiveActiveRef.current || !streamIdRef.current) return;
    pendingInputRef.current += data;
    if (inputFlushScheduledRef.current) return;
    inputFlushScheduledRef.current = true;
    void Promise.resolve().then(() => {
      inputFlushScheduledRef.current = false;
      const text = pendingInputRef.current;
      pendingInputRef.current = "";
      if (!text) return;
      const streamId = streamIdRef.current;
      const generation = inputGenerationRef.current;
      if (!streamId || !interactiveActiveRef.current) return;
      for (const chunk of splitUtf8Text(text)) {
        const payload = encodeUtf8Base64(chunk);
        inputQueueRef.current = inputQueueRef.current.then(async () => {
          if (generation !== inputGenerationRef.current || streamIdRef.current !== streamId) return;
          try {
            await fetch("/api/terminals/input", {
              method: "POST",
              credentials: "same-origin",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ streamId, data: payload }),
            });
          } catch {
            /* input delivery is best-effort; subsequent keystrokes continue in order */
          }
        }).catch(() => undefined);
      }
    });
  };

  const copySelection = async () => {
    const term = termRef.current;
    const selection = term?.getSelection() ?? "";
    if (!selection) return;
    const copied = await copyTextToClipboard(selection);
    onToastRef.current(copied ? "已复制选中内容" : "复制失败，请手动复制");
  };
  copySelectionRef.current = copySelection;

  const interruptCurrent = async () => {
    if (interrupting || terminal.state !== "live") return;
    setInterrupting(true);
    try {
      const response = await fetch("/api/terminals/interrupt", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: terminal.address }),
      });
      let payload: { error?: unknown } | null = null;
      try { payload = await response.json() as { error?: unknown }; } catch { payload = null; }
      if (!response.ok) {
        const message = payload && typeof payload.error === "string" ? payload.error : `HTTP ${response.status}`;
        throw new Error(message);
      }
      onToast(`已发送中断: ${terminal.address}`);
    } catch (error) {
      onToast(error instanceof Error ? error.message : String(error));
    } finally {
      setInterrupting(false);
    }
  };

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;
    let sizeRaf = 0;
    const term = new Terminal({
      disableStdin: true,
      convertEol: false,
      cursorBlink: false,
      cursorStyle: "bar",
      fontFamily: '"JetBrains Mono", "JetBrainsMono Nerd Font", "JetBrainsMono Nerd Font Mono", "CaskaydiaCove Nerd Font", "MesloLGS NF", "FiraCode Nerd Font", "SFMono-Regular", Menlo, Monaco, Consolas, "DejaVu Sans Mono", "Liberation Mono", "Symbols Nerd Font Mono", "Noto Sans Mono CJK SC", "PingFang SC", "Microsoft YaHei", monospace',
      fontSize: 13,
      lineHeight: 1.4,
      rescaleOverlappingGlyphs: true,
      scrollback: 2000,
      theme: {
        background: "#0c1017",
        foreground: "#d7e0eb",
        cursor: "#0c1017",
        selectionBackground: "#334155",
        black: "#0c1017",
        red: "#f87171",
        green: "#34d399",
        yellow: "#fbbf24",
        blue: "#7dd3fc",
        magenta: "#c4b5fd",
        cyan: "#67e8f9",
        white: "#d7e0eb",
        brightBlack: "#64748b",
        brightRed: "#fca5a5",
        brightGreen: "#6ee7b7",
        brightYellow: "#fcd34d",
        brightBlue: "#93c5fd",
        brightMagenta: "#ddd6fe",
        brightCyan: "#a5f3fc",
        brightWhite: "#f8fafc",
      },
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(host);
    termRef.current = term;
    term.attachCustomKeyEventHandler((event: KeyboardEvent) => {
      if (event.type !== "keydown") return true;
      const key = event.key.toLowerCase();
      const commandKey = event.ctrlKey || event.metaKey;
      if (commandKey && !event.altKey && key === "v") return true;
      const hasSelection = term.hasSelection();
      if (hasSelection && commandKey && !event.altKey && key === "c") {
        event.preventDefault();
        event.stopPropagation();
        void copySelectionRef.current();
        return false;
      }
      if (event.metaKey && !event.altKey && key === "c") return true;
      if (event.ctrlKey && !event.shiftKey && !event.altKey && key === "c") {
        return interactiveActiveRef.current;
      }
      return true;
    });
    const selectionDisposable = term.onSelectionChange(() => {
      if (!disposed) setHasSelection(term.hasSelection());
    });
    const dataDisposable = term.onData(data => {
      if (disposed) return;
      queueTerminalInput(data);
    });
    const handleWheel = (event: WheelEvent) => {
      if (disposed) return;
      const wrap = wrapRef.current;
      if (!wrap) return;
      const buffer = term.buffer.active;
      const screenHeight = screenHeightFor(term);
      const rowHeight = term.rows > 0 && screenHeight > 0 ? screenHeight / term.rows : 0;
      const route = resolveWheelRoute({
        deltaX: event.deltaX,
        deltaY: event.deltaY,
        deltaMode: event.deltaMode,
        shiftKey: event.shiftKey,
        pageHeight: wrap.clientHeight,
        lineHeight: rowHeight > 0 ? rowHeight : undefined,
        rowHeight,
        wrapScrollTop: wrap.scrollTop,
        wrapScrollLeft: wrap.scrollLeft,
        wrapScrollHeight: wrap.scrollHeight,
        wrapClientHeight: wrap.clientHeight,
        wrapScrollWidth: wrap.scrollWidth,
        wrapClientWidth: wrap.clientWidth,
        xtermViewportY: buffer.viewportY,
        xtermBaseY: buffer.baseY,
      });
      if (!route.handled) return;
      event.preventDefault();
      event.stopPropagation();
      if (route.xtermScrollLines !== 0) term.scrollLines(route.xtermScrollLines);
      if (Math.abs(route.wrapScrollLeft - wrap.scrollLeft) >= 0.5) wrap.scrollLeft = route.wrapScrollLeft;
      if (Math.abs(route.wrapScrollTop - wrap.scrollTop) >= 0.5) {
        observedScrollTopRef.current = route.wrapScrollTop;
        wrap.scrollTop = route.wrapScrollTop;
      }
      if (route.stickToBottom !== null) stickToBottomRef.current = route.stickToBottom;
    };
    const wrap = wrapRef.current;
    wrap?.addEventListener("wheel", handleWheel, { capture: true, passive: false });
    fixedSizeRef.current = null;
    host.style.width = "";
    host.style.height = "";

    const proposedDimensions = (): { cols: number; rows: number } | null => {
      try {
        const proposed = fit.proposeDimensions();
        if (proposed && Number.isFinite(proposed.cols) && Number.isFinite(proposed.rows) && proposed.cols > 0 && proposed.rows > 0) {
          return { cols: proposed.cols, rows: proposed.rows };
        }
      } catch {
        /* container not laid out yet */
      }
      return null;
    };

    const fitToContainer = () => {
      if (disposed) return;
      const proposed = proposedDimensions();
      if (!proposed) return;
      try {
        fit.fit();
      } catch {
        /* container not laid out yet */
      }
    };

    const fitInteractive = () => {
      if (disposed || !interactiveActiveRef.current) return;
      fixedSizeRef.current = null;
      host.style.width = "";
      host.style.height = "";
      try {
        fit.fit();
      } catch {
        /* container not laid out yet */
      }
      const wrapNow = wrapRef.current;
      if (wrapNow) {
        wrapNow.scrollTop = 0;
        wrapNow.scrollLeft = 0;
        observedScrollTopRef.current = 0;
      }
      stickToBottomRef.current = true;
      const actualCols = Math.max(2, term.cols || 80);
      const actualRows = Math.max(1, term.rows || 24);
      setDims({ cols: actualCols, rows: actualRows });
      requestResizeRef.current?.(actualCols, actualRows);
    };

    const fitNow = () => {
      if (disposed) return;
      if (interactiveActiveRef.current) {
        fitInteractive();
        return;
      }
      if (fixedSizeRef.current) return;
      fitToContainer();
    };
    fitNowRef.current = fitNow;

    const applyInteractiveLayout = (active: boolean) => {
      if (disposed) return;
      interactiveActiveRef.current = active;
      if (active) {
        term.options.disableStdin = false;
        fitInteractive();
        term.focus();
      } else {
        term.options.disableStdin = true;
      }
    };
    setInteractiveLayoutRef.current = applyInteractiveLayout;

    const syncHostToScreen = () => {
      if (disposed) return;
      if (interactiveActiveRef.current) {
        host.style.width = "";
        host.style.height = "";
        return;
      }
      const screen = host.querySelector(".xterm-screen") as HTMLElement | null;
      if (!screen) return;
      const width = Number.parseFloat(screen.style.width) || screen.offsetWidth;
      const height = Number.parseFloat(screen.style.height) || screen.offsetHeight;
      if (width > 0) host.style.width = `${Math.ceil(width)}px`;
      if (height > 0) host.style.height = `${Math.ceil(height)}px`;
      const wrap = wrapRef.current;
      if (wrap) observedScrollTopRef.current = wrap.scrollTop;
    };

    const scheduleScrollToCursor = () => {
      cancelAnimationFrame(sizeRaf);
      sizeRaf = requestAnimationFrame(() => {
        if (disposed) return;
        syncHostToScreen();
        if (!stickToBottomRef.current) return;
        scrollTerminalToCursor(term, wrapRef.current, top => { observedScrollTopRef.current = top; }, interactiveActiveRef.current);
      });
    };

    const applyFixedSize = (cols: number, rows: number, mode: "live" | "snapshot" = "live") => {
      if (disposed) return;
      if (mode === "live" && interactiveActiveRef.current) {
        fitInteractive();
        return;
      }
      let targetCols = Math.max(2, Math.floor(cols));
      const targetRows = Math.max(1, Math.floor(rows));
      if (mode === "snapshot") {
        const proposed = proposedDimensions();
        if (proposed) targetCols = Math.max(targetCols, proposed.cols);
      }
      fixedSizeRef.current = { cols: targetCols, rows: targetRows };
      try {
        term.resize(targetCols, targetRows);
      } catch {
        /* renderer not ready */
      }
      syncHostToScreen();
      scheduleScrollToCursor();
    };
    applyFixedSizeRef.current = applyFixedSize;

    const clearFixedSize = () => {
      if (disposed) return;
      fixedSizeRef.current = null;
      host.style.width = "";
      host.style.height = "";
      fitToContainer();
    };
    clearFixedSizeRef.current = clearFixedSize;

    fitNow();
    const initialRaf = requestAnimationFrame(fitNow);
    window.addEventListener("resize", fitNow);
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(fitNow);
      observer.observe(host);
    }
    const fontsReady = typeof document !== "undefined" ? document.fonts?.ready : undefined;
    if (fontsReady) {
      void fontsReady.then(() => {
        if (disposed) return;
        const fixed = fixedSizeRef.current;
        if (fixed) {
          try {
            term.resize(fixed.cols, fixed.rows);
          } catch {
            /* renderer not ready */
          }
          scheduleScrollToCursor();
        } else {
          fitNow();
        }
      }).catch(() => {
        /* ignore font loading rejection */
      });
    }
    return () => {
      disposed = true;
      cancelAnimationFrame(initialRaf);
      cancelAnimationFrame(sizeRaf);
      wrap?.removeEventListener("wheel", handleWheel, { capture: true });
      window.removeEventListener("resize", fitNow);
      observer?.disconnect();
      selectionDisposable.dispose();
      dataDisposable.dispose();
      fitNowRef.current = null;
      applyFixedSizeRef.current = null;
      clearFixedSizeRef.current = null;
      setInteractiveLayoutRef.current = null;
      interactiveActiveRef.current = false;
      fixedSizeRef.current = null;
      host.style.width = "";
      host.style.height = "";
      term.dispose();
      termRef.current = null;
    };
  }, [terminal.address]);

  useEffect(() => {
    const term = termRef.current;
    if (!term) return;
    const address = terminal.address;
    let disposed = false;
    let source: EventSource | null = null;
    let snapshotRequested = false;
    const controller = new AbortController();
    stickToBottomRef.current = true;
    mouseFilterRef.current = EMPTY_MOUSE_TRACKING_STATE;

    const clearResizeTimer = () => {
      if (resizeTimerRef.current) {
        clearTimeout(resizeTimerRef.current);
        resizeTimerRef.current = 0;
      }
    };

    const resetInteractiveState = () => {
      interactiveActiveRef.current = false;
      streamIdRef.current = null;
      inputGenerationRef.current += 1;
      pendingInputRef.current = "";
      lastSentSizeRef.current = null;
      clearResizeTimer();
      setInteractiveActive(false);
      setInteractiveLayoutRef.current?.(false);
    };

    const scheduleResize = (cols: number, rows: number) => {
      if (disposed) return;
      if (!interactiveActiveRef.current || !streamIdRef.current) return;
      clearResizeTimer();
      resizeTimerRef.current = window.setTimeout(() => {
        resizeTimerRef.current = 0;
        const streamId = streamIdRef.current;
        if (!streamId || !interactiveActiveRef.current) return;
        if (lastSentSizeRef.current && lastSentSizeRef.current.cols === cols && lastSentSizeRef.current.rows === rows) return;
        lastSentSizeRef.current = { cols, rows };
        void fetch("/api/terminals/resize", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ streamId, cols, rows }),
        }).catch(() => { /* transient resize failure */ });
      }, 120);
    };
    requestResizeRef.current = scheduleResize;

    const closeSource = () => {
      if (!source) return;
      try {
        source.close();
      } catch {
        /* already closed */
      }
      source = null;
    };

    const scrollToCursor = () => {
      if (disposed) return;
      term.scrollToBottom();
      scrollTerminalToCursor(term, wrapRef.current, top => { observedScrollTopRef.current = top; }, interactiveActiveRef.current);
    };

    const loadSnapshot = async () => {
      setPhase("snapshot");
      setFallbackReason(null);
      resetInteractiveState();
      try {
        const response = await fetch(`/api/terminals/read?id=${encodeURIComponent(address)}&lines=200`, {
          credentials: "same-origin",
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const payload = await response.json() as SnapshotPayload;
        if (disposed) return;
        const output = typeof payload.output === "string" && payload.output ? payload.output : "（无输出）";
        const cols = positiveInt(payload.cols);
        const rows = positiveInt(payload.rows);
        term.reset();
        mouseFilterRef.current = EMPTY_MOUSE_TRACKING_STATE;
        clearFixedSizeRef.current?.();
        if (cols !== null && rows !== null) {
          setDims({ cols, rows });
          applyFixedSizeRef.current?.(cols, rows, "snapshot");
        } else {
          setDims(null);
        }
        setLineCount(output.split(/\r?\n/).length);
        const filteredSnapshot = filterMouseTrackingText(EMPTY_MOUSE_TRACKING_STATE, normalizeSnapshotText(output));
        mouseFilterRef.current = EMPTY_MOUSE_TRACKING_STATE;
        term.write(filteredSnapshot.text, () => {
          if (disposed || termRef.current !== term) return;
          stickToBottomRef.current = true;
          scrollToCursor();
        });
      } catch (error) {
        if (disposed || (error as { name?: string } | null)?.name === "AbortError") return;
        setLineCount(0);
        term.reset();
        mouseFilterRef.current = EMPTY_MOUSE_TRACKING_STATE;
        term.write(`读取失败: ${error instanceof Error ? error.message : String(error)}`);
      }
    };

    const requestSnapshot = () => {
      if (disposed || snapshotRequested) return;
      snapshotRequested = true;
      closeSource();
      void loadSnapshot();
    };

    clearFixedSizeRef.current?.();
    const wrap = wrapRef.current;
    if (wrap) {
      wrap.scrollTop = 0;
      wrap.scrollLeft = 0;
      observedScrollTopRef.current = 0;
    }
    setDims(null);
    setLineCount(0);
    setFallbackReason(null);
    setInteractiveActive(false);
    interactiveActiveRef.current = false;

    if (terminal.state !== "live") {
      requestSnapshot();
    } else {
      setPhase("connecting");
      term.reset();
      mouseFilterRef.current = EMPTY_MOUSE_TRACKING_STATE;
      fitNowRef.current?.();
      if (typeof EventSource === "undefined") {
        requestSnapshot();
      } else {
        const initialCols = Math.max(2, term.cols || 80);
        const initialRows = Math.max(1, term.rows || 24);
        const modeQuery = modePref === "interactive" ? "interactive" : "observe";
        const sizeQuery = modeQuery === "interactive" ? `&cols=${initialCols}&rows=${initialRows}` : "";
        source = new EventSource(`/api/terminals/stream?id=${encodeURIComponent(address)}&history=200&mode=${modeQuery}${sizeQuery}`);
        let gotMeta = false;
        source.onopen = () => {
          if (!disposed && !gotMeta) setPhase("connecting");
        };
        source.onerror = () => {
          if (disposed || snapshotRequested || !source) return;
          setPhase("reconnecting");
        };
        source.addEventListener("meta", event => {
          if (disposed) return;
          const meta = parseEventPayload<StreamMetaPayload>(event);
          if (!meta) return;
          if (meta.mode === "snapshot") {
            requestSnapshot();
            return;
          }
          if (meta.mode === "interactive" && typeof meta.streamId === "string" && meta.streamId) {
            const reconnected = gotMeta;
            gotMeta = true;
            if (reconnected) {
              term.reset();
              mouseFilterRef.current = EMPTY_MOUSE_TRACKING_STATE;
              stickToBottomRef.current = true;
              const currentWrap = wrapRef.current;
              if (currentWrap) {
                currentWrap.scrollTop = 0;
                currentWrap.scrollLeft = 0;
                observedScrollTopRef.current = 0;
              }
            }
            streamIdRef.current = meta.streamId;
            inputGenerationRef.current += 1;
            pendingInputRef.current = "";
            lastSentSizeRef.current = null;
            setFallbackReason(null);
            setPhase("live");
            setInteractiveActive(true);
            setInteractiveLayoutRef.current?.(true);
            if (!term.cols || !term.rows) {
              setDims({
                cols: positiveInt(meta.cols) ?? 80,
                rows: positiveInt(meta.rows) ?? 24,
              });
            }
            return;
          }
          if (meta.mode !== "live") return;
          const reconnected = gotMeta;
          gotMeta = true;
          if (reconnected) {
            term.reset();
            mouseFilterRef.current = EMPTY_MOUSE_TRACKING_STATE;
            stickToBottomRef.current = true;
            const currentWrap = wrapRef.current;
            if (currentWrap) {
              currentWrap.scrollTop = 0;
              currentWrap.scrollLeft = 0;
              observedScrollTopRef.current = 0;
            }
          }
          streamIdRef.current = null;
          inputGenerationRef.current += 1;
          pendingInputRef.current = "";
          lastSentSizeRef.current = null;
          clearResizeTimer();
          setFallbackReason(typeof meta.fallbackReason === "string" && meta.fallbackReason ? meta.fallbackReason : null);
          setInteractiveActive(false);
          setInteractiveLayoutRef.current?.(false);
          const cols = positiveInt(meta.cols) ?? 80;
          const rows = positiveInt(meta.rows) ?? 24;
          setDims({ cols, rows });
          setPhase("live");
          applyFixedSizeRef.current?.(cols, rows, "live");
        });
        source.addEventListener("chunk", event => {
          if (disposed) return;
          const payload = parseEventPayload<{ data?: string }>(event);
          if (!payload || typeof payload.data !== "string") return;
          let rawBytes: Uint8Array;
          try {
            rawBytes = decodeBase64Chunk(payload.data);
          } catch {
            return;
          }
          const filtered = filterMouseTrackingBytes(mouseFilterRef.current, rawBytes);
          mouseFilterRef.current = filtered.state;
          const bytes = filtered.bytes;
          if (bytes.length === 0) return;
          term.write(bytes, () => {
            if (disposed || termRef.current !== term) return;
            if (stickToBottomRef.current) scrollToCursor();
          });
        });
        source.addEventListener("size", event => {
          if (disposed) return;
          if (interactiveActiveRef.current) return;
          const payload = parseEventPayload<StreamSizePayload>(event);
          if (!payload) return;
          const cols = positiveInt(payload.cols);
          const rows = positiveInt(payload.rows);
          if (cols === null || rows === null) return;
          setDims({ cols, rows });
          applyFixedSizeRef.current?.(cols, rows, "live");
        });
        source.addEventListener("end", () => {
          if (disposed) return;
          requestSnapshot();
        });
      }
    }

    return () => {
      disposed = true;
      closeSource();
      controller.abort();
      requestResizeRef.current = null;
      clearResizeTimer();
      streamIdRef.current = null;
      inputGenerationRef.current += 1;
      pendingInputRef.current = "";
      setInteractiveLayoutRef.current?.(false);
    };
  }, [terminal.address, terminal.state, reloadNonce, modePref]);

  const handleWrapScroll = () => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const top = wrap.scrollTop;
    const previous = observedScrollTopRef.current;
    const term = termRef.current;
    let targetTop = top;
    if (term) {
      const padding = wrapVerticalPadding(wrap);
      targetTop = cursorScrollTop({
        screenHeight: screenHeightFor(term),
        rows: term.rows,
        cursorY: targetRowFor(term),
        scrollTop: top,
        clientHeight: wrap.clientHeight,
        scrollHeight: wrap.scrollHeight,
        paddingTop: padding.paddingTop,
        paddingBottom: padding.paddingBottom,
      });
    }
    const following = resolveFollowAfterScroll({
      previousTop: previous,
      nextTop: top,
      targetTop,
      maxScroll: Math.max(0, wrap.scrollHeight - wrap.clientHeight),
    });
    if (following === null) return;
    observedScrollTopRef.current = top;
    if (!following) {
      stickToBottomRef.current = false;
      return;
    }
    const buffer = term?.buffer.active;
    stickToBottomRef.current = !buffer || buffer.viewportY >= buffer.baseY;
  };

  const modeView = resolveTerminalModeView({
    phase,
    terminalLive: terminal.state === "live",
    modePref,
    interactiveActive,
    fallbackReason,
  });
  const effectiveMode: TerminalMode = modeView.effectiveMode;
  const interactiveDisabled = modeView.interactiveDisabled;
  const statusLabel = phase === "live"
    ? interactiveActive
      ? (dims ? `INTERACTIVE · ${dims.cols}×${dims.rows}` : "INTERACTIVE")
      : (dims ? `LIVE · ${dims.cols}×${dims.rows}` : "LIVE")
    : phase === "reconnecting"
      ? "RECONNECTING"
      : phase === "connecting"
        ? "CONNECTING"
        : "SNAPSHOT";

  const labels = Object.entries(terminal.labels ?? {});
  const meta = [terminal.agent, terminal.cwd].filter(Boolean).join(" · ");

  const copyCommand = async () => {
    const command = `hc attach ${terminal.address}`;
    const copied = await copyTextToClipboard(command);
    if (copied) onToast(`已复制命令: ${command}`);
    else onToast(command);
  };

  return (
    <>
      <div class="drawer-backdrop" aria-hidden="true" onClick={onClose} />
      <div class={`inspector${expanded ? " expanded" : ""}`} role="dialog" aria-modal="false" aria-label="终端检视器">
        <header class="inspector-head">
          <div class="inspector-head-main">
            <h2 class="inspector-title">
              <span class={`dot ${terminal.group}${terminal.group === "working" ? " pulse" : ""}`} />
              <span class="inspector-name">{terminal.name || terminal.address}</span>
              <span class="chip mono">{terminal.address}</span>
              <span class={`badge ${terminal.group === "needs_attention" ? "warn" : terminal.group === "finished" ? "ok" : terminal.group === "idle" ? "neutral" : "working"}`}>
                {GROUP_LABELS[terminal.group] ?? terminal.group}
              </span>
            </h2>
            <div class="inspector-sub mono">
              <span>{meta}</span>
              {terminal.turn !== null ? <><span class="inspector-sep">·</span><span>turn {terminal.turn}</span></> : null}
            </div>
          </div>
          <div class="inspector-head-actions">
            <button
              type="button"
              class="btn btn-ghost btn-sm inspector-expand"
              aria-pressed={expanded}
              aria-label={expanded ? "收起终端检视器" : "展开终端检视器"}
              onClick={() => setExpanded(value => !value)}
            >
              <span>{expanded ? "收起" : "展开"}</span>
            </button>
            <button type="button" class="btn btn-ghost btn-sm inspector-close" aria-label="关闭终端检视器" onClick={onClose}>
              <Icon name="close" size={15} />
            </button>
          </div>
        </header>
        <div class="inspector-toolbar">
          <div class="inspector-cmd-bar">
            <span class="inspector-cmd-prefix" aria-hidden="true">$</span>
            <code class="inspector-cmd-text">hc attach {terminal.address}</code>
            <button type="button" class="inspector-cmd-copy" title="复制 hc attach 命令" onClick={() => void copyCommand()}>
              <Icon name="copy" size={12} /><span>复制</span>
            </button>
          </div>
          <div class="inspector-actions-group">
            <div class="terminal-mode-toggle" role="group" aria-label="终端模式">
              <button
                type="button"
                class={`btn btn-sm${effectiveMode === "interactive" ? " is-active" : ""}`}
                aria-pressed={effectiveMode === "interactive"}
                disabled={interactiveDisabled}
                title={interactiveDisabled && fallbackReason ? fallbackReason : "交互输入与自适应尺寸"}
                onClick={() => setModePref("interactive")}
              >交互</button>
              <button
                type="button"
                class={`btn btn-sm${effectiveMode === "observe" ? " is-active" : ""}`}
                aria-pressed={effectiveMode === "observe"}
                title="只读观察终端"
                onClick={() => setModePref("observe")}
              >只读</button>
            </div>
            <button
              type="button"
              class="btn btn-sm"
              disabled={!hasSelection}
              title="复制选中的终端文本"
              onMouseDown={event => event.preventDefault()}
              onClick={() => void copySelection()}
            >
              <Icon name="copy" size={13} /><span>复制选区</span>
            </button>
            <button type="button" class="btn btn-sm" onClick={() => setReloadNonce(value => value + 1)}>
              <Icon name="refresh" size={13} /><span>刷新</span>
            </button>
            {linkedAskId ? (
              <button type="button" class="btn btn-sm btn-primary" onClick={() => onJumpItem(linkedAskId)}>
                <Icon name="inbox" size={13} /><span>关联问题</span>
              </button>
            ) : null}
            <span class="inspector-divider" aria-hidden="true" />
            <button
              type="button"
              class="btn btn-sm"
              disabled={terminal.state !== "live" || interrupting}
              aria-label="温和中断当前轮次（Agent 发 Esc，普通进程发 Ctrl+C，不结束进程）"
              title="温和中断当前轮次（Agent 发 Esc，普通进程发 Ctrl+C，不结束进程）"
              onClick={() => void interruptCurrent()}
            >
              <Icon name="pause" size={13} /><span>中断</span>
            </button>
            <button type="button" class="btn btn-sm btn-danger-subtle" disabled={terminal.state !== "live"} title="向终端发送 SIGTERM" onClick={onKill}>
              <Icon name="stop" size={13} /><span>kill</span>
            </button>
            <button type="button" class="btn btn-sm btn-danger-subtle" title="清理此终端记录" onClick={onRm}>
              <Icon name="trash" size={13} /><span>rm</span>
            </button>
          </div>
        </div>
        {labels.length ? (
          <div class="inspector-labels">
            {labels.map(([key, value]) => (
              <span class="kv-pill" key={key}>
                <span class="kv-k">{key}</span>
                <span class="kv-v">{value}</span>
              </span>
            ))}
          </div>
        ) : null}
        <div class="terminal-viewport">
          <div class="terminal-viewport-bar">
            <span class="terminal-vp-title mono">
              <Icon name="terminal" size={12} />
              {phase === "snapshot"
                ? `hc read ${terminal.address} · ${lineCount} lines`
                : interactiveActive
                  ? `hc attach ${terminal.address}`
                  : `hc attach --observe ${terminal.address}`}
            </span>
            <div class="terminal-vp-meta mono">
              <span class={`terminal-vp-state ${phase}${interactiveActive ? " interactive" : ""}`}>{statusLabel}</span>
            </div>
          </div>
          <div
            class="terminal-surface-wrap"
            ref={wrapRef}
            onScroll={handleWrapScroll}
            onKeyDown={event => {
              if (event.key === "Escape" && interactiveActiveRef.current) {
                const target = event.target as Node | null;
                if (target && hostRef.current?.contains(target)) {
                  event.stopPropagation();
                }
              }
            }}
          >
            <div
              class="terminal-surface"
              ref={hostRef}
              role="log"
              aria-label="终端输出日志"
              onClick={() => {
                if (interactiveActiveRef.current) termRef.current?.focus();
              }}
            />
          </div>
        </div>
      </div>
    </>
  );
}
