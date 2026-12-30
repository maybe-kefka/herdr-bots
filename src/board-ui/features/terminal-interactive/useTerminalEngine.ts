import { useEffect, useRef } from "preact/hooks";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { copyTextToClipboard } from "../../shared/lib/clipboard.js";
import { cursorScrollTop, resolveFollowAfterScroll, resolveWheelRoute } from "../../../board/shared/terminal-scroll.js";
import { encodeUtf8Base64, splitUtf8Text } from "../../../board/shared/terminal-stream.js";
import { screenHeightFor, scrollTerminalToCursor, targetRowFor, wrapVerticalPadding } from "./xterm-helpers.js";
import { TERMINAL_BACKGROUND, resolveTerminalCursorAppearance } from "./cursor-options.js";
import type { TerminalView } from "../../entities/terminal/types.js";
import type { TerminalSessionRefs } from "./session-refs.js";

export function useTerminalEngine({
  refs,
  terminal,
  setHasSelection,
  setDims,
  onToast,
}: {
  refs: TerminalSessionRefs;
  terminal: TerminalView;
  setHasSelection: (value: boolean) => void;
  setDims: (value: { cols: number; rows: number } | null) => void;
  onToast: (message: string) => void;
}) {
  const {
    hostRef, wrapRef, termRef, fitNowRef, applyFixedSizeRef, clearFixedSizeRef, fixedSizeRef, stickToBottomRef,
    observedScrollTopRef, interactiveActiveRef, streamIdRef, inputGenerationRef, pendingInputRef,
    inputFlushScheduledRef, inputQueueRef, requestResizeRef, setInteractiveLayoutRef,
  } = refs;
  const onToastRef = useRef(onToast);
  onToastRef.current = onToast;
  const copySelectionRef = useRef<() => Promise<void>>(async () => {});

  const queuePayload = (payload: string) => {
    const streamId = streamIdRef.current;
    const generation = inputGenerationRef.current;
    if (!streamId || !interactiveActiveRef.current) return;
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
  };

  const flushTextInput = () => {
    inputFlushScheduledRef.current = false;
    const text = pendingInputRef.current;
    pendingInputRef.current = "";
    for (const chunk of splitUtf8Text(text)) queuePayload(encodeUtf8Base64(chunk));
  };

  const queueTerminalInput = (data: string) => {
    if (!data || !interactiveActiveRef.current || !streamIdRef.current) return;
    pendingInputRef.current += data;
    if (inputFlushScheduledRef.current) return;
    inputFlushScheduledRef.current = true;
    void Promise.resolve().then(flushTextInput);
  };

  const copySelection = async () => {
    const term = termRef.current;
    const selection = term?.getSelection() ?? "";
    if (!selection) return;
    const copied = await copyTextToClipboard(selection);
    onToastRef.current(copied ? "已复制选中内容" : "复制失败，请手动复制");
  };
  copySelectionRef.current = copySelection;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;
    let sizeRaf = 0;
    const initialCursor = resolveTerminalCursorAppearance(false);
    const term = new Terminal({
      disableStdin: true,
      convertEol: false,
      cursorBlink: initialCursor.cursorBlink,
      cursorStyle: initialCursor.cursorStyle,
      cursorInactiveStyle: initialCursor.cursorInactiveStyle,
      fontFamily: '"JetBrains Mono", "JetBrainsMono Nerd Font", "JetBrainsMono Nerd Font Mono", "CaskaydiaCove Nerd Font", "MesloLGS NF", "FiraCode Nerd Font", "SFMono-Regular", Menlo, Monaco, Consolas, "DejaVu Sans Mono", "Liberation Mono", "Symbols Nerd Font Mono", "Noto Sans Mono CJK SC", "PingFang SC", "Microsoft YaHei", monospace',
      fontSize: 13,
      lineHeight: 1.4,
      rescaleOverlappingGlyphs: true,
      scrollback: 2000,
      theme: {
        background: TERMINAL_BACKGROUND,
        foreground: "#d7e0eb",
        cursor: TERMINAL_BACKGROUND,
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
    const syncSelection = () => {
      if (!disposed) setHasSelection(term.hasSelection());
    };
    const selectionDisposable = term.onSelectionChange(syncSelection);
    // After reset xterm can suppress a second selection at the same coordinates.
    host.addEventListener("mouseup", syncSelection);
    const dataDisposable = term.onData(data => {
      if (disposed) return;
      queueTerminalInput(data);
    });
    const binaryDisposable = term.onBinary(data => {
      if (disposed || !data) return;
      // Legacy mouse reports contain raw coordinate bytes. Keep them ordered with UTF-8 input.
      flushTextInput();
      queuePayload(btoa(data));
    });
    const handleWheel = (event: WheelEvent) => {
      if (disposed) return;
      const wrap = wrapRef.current;
      if (!wrap) return;
      const buffer = term.buffer.active;
      const screenHeight = screenHeightFor(term);
      const rowHeight = term.rows > 0 && screenHeight > 0 ? screenHeight / term.rows : 0;
      const route = resolveWheelRoute({
        interactive: interactiveActiveRef.current
          ? { buffer: buffer.type, mouseTracking: term.modes.mouseTrackingMode !== "none" }
          : undefined,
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
      try { fit.fit(); } catch { /* container not laid out yet */ }
    };

    const fitInteractive = () => {
      if (disposed || !interactiveActiveRef.current) return;
      fixedSizeRef.current = null;
      host.style.width = "";
      host.style.height = "";
      try { fit.fit(); } catch { /* container not laid out yet */ }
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

    const applyTerminalCursorAppearance = (value: Terminal, active: boolean) => {
      const appearance = resolveTerminalCursorAppearance(active);
      value.options.cursorBlink = appearance.cursorBlink;
      value.options.cursorStyle = appearance.cursorStyle;
      value.options.cursorInactiveStyle = appearance.cursorInactiveStyle;
      value.options.theme = { ...(value.options.theme ?? {}), cursor: appearance.cursorColor };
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
      applyTerminalCursorAppearance(term, active);
      if (active) {
        term.options.disableStdin = false;
        fitInteractive();
        term.focus();
      } else {
        term.options.disableStdin = true;
        term.blur();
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
      const wrapNow = wrapRef.current;
      if (wrapNow) observedScrollTopRef.current = wrapNow.scrollTop;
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
      try { term.resize(targetCols, targetRows); } catch { /* renderer not ready */ }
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
          try { term.resize(fixed.cols, fixed.rows); } catch { /* renderer not ready */ }
          scheduleScrollToCursor();
        } else {
          fitNow();
        }
      }).catch(() => { /* ignore font loading rejection */ });
    }
    return () => {
      disposed = true;
      cancelAnimationFrame(initialRaf);
      cancelAnimationFrame(sizeRaf);
      wrap?.removeEventListener("wheel", handleWheel, { capture: true });
      window.removeEventListener("resize", fitNow);
      observer?.disconnect();
      host.removeEventListener("mouseup", syncSelection);
      selectionDisposable.dispose();
      dataDisposable.dispose();
      binaryDisposable.dispose();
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

  return { copySelection, handleWrapScroll };
}
