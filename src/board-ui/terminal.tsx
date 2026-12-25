import { useEffect, useRef, useState } from "preact/hooks";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { Icon } from "./icons.js";
import { cursorScrollTop, resolveFollowAfterScroll, resolveWheelRoute } from "../core/terminal-scroll.js";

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

interface StreamMetaPayload {
  id?: string;
  mode?: string;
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

function scrollTerminalToCursor(term: Terminal, wrap: HTMLDivElement | null, onScrollTop?: (top: number) => void): void {
  if (!wrap) return;
  const buffer = term.buffer.active;
  const nextTop = cursorScrollTop({
    screenHeight: screenHeightFor(term),
    rows: term.rows,
    cursorY: buffer.cursorY,
    scrollTop: wrap.scrollTop,
    clientHeight: wrap.clientHeight,
    scrollHeight: wrap.scrollHeight,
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
  const [phase, setPhase] = useState<StreamPhase>(terminal.state === "live" ? "connecting" : "snapshot");
  const [dims, setDims] = useState<{ cols: number; rows: number } | null>(null);
  const [lineCount, setLineCount] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);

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

    const fitNow = () => {
      if (disposed) return;
      if (fixedSizeRef.current) return;
      fitToContainer();
    };
    fitNowRef.current = fitNow;

    const syncHostToScreen = () => {
      if (disposed) return;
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
        scrollTerminalToCursor(term, wrapRef.current, top => { observedScrollTopRef.current = top; });
      });
    };

    const applyFixedSize = (cols: number, rows: number, mode: "live" | "snapshot" = "live") => {
      if (disposed) return;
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
      fitNowRef.current = null;
      applyFixedSizeRef.current = null;
      clearFixedSizeRef.current = null;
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
      scrollTerminalToCursor(term, wrapRef.current, top => { observedScrollTopRef.current = top; });
    };

    const loadSnapshot = async () => {
      setPhase("snapshot");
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
        clearFixedSizeRef.current?.();
        if (cols !== null && rows !== null) {
          setDims({ cols, rows });
          applyFixedSizeRef.current?.(cols, rows, "snapshot");
        } else {
          setDims(null);
        }
        setLineCount(output.split(/\r?\n/).length);
        term.write(normalizeSnapshotText(output), () => {
          if (disposed || termRef.current !== term) return;
          stickToBottomRef.current = true;
          scrollToCursor();
        });
      } catch (error) {
        if (disposed || (error as { name?: string } | null)?.name === "AbortError") return;
        setLineCount(0);
        term.reset();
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
      observedScrollTopRef.current = 0;
    }
    setDims(null);
    setLineCount(0);

    if (terminal.state !== "live") {
      requestSnapshot();
    } else {
      setPhase("connecting");
      term.reset();
      fitNowRef.current?.();
      if (typeof EventSource === "undefined") {
        requestSnapshot();
      } else {
        source = new EventSource(`/api/terminals/stream?id=${encodeURIComponent(address)}&history=200`);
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
          if (meta.mode !== "live") return;
          const reconnected = gotMeta;
          gotMeta = true;
          if (reconnected) {
            term.reset();
            stickToBottomRef.current = true;
            const wrap = wrapRef.current;
            if (wrap) {
              wrap.scrollTop = 0;
              observedScrollTopRef.current = 0;
            }
          }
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
          let bytes: Uint8Array;
          try {
            bytes = decodeBase64Chunk(payload.data);
          } catch {
            return;
          }
          term.write(bytes, () => {
            if (disposed || termRef.current !== term) return;
            if (stickToBottomRef.current) scrollToCursor();
          });
        });
        source.addEventListener("size", event => {
          if (disposed) return;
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
    };
  }, [terminal.address, terminal.state, reloadNonce]);

  const handleWrapScroll = () => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const top = wrap.scrollTop;
    const previous = observedScrollTopRef.current;
    const term = termRef.current;
    let targetTop = top;
    if (term) {
      const buffer = term.buffer.active;
      targetTop = cursorScrollTop({
        screenHeight: screenHeightFor(term),
        rows: term.rows,
        cursorY: buffer.cursorY,
        scrollTop: top,
        clientHeight: wrap.clientHeight,
        scrollHeight: wrap.scrollHeight,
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

  const statusLabel = phase === "live"
    ? (dims ? `LIVE · ${dims.cols}×${dims.rows}` : "LIVE")
    : phase === "reconnecting"
      ? "RECONNECTING"
      : phase === "connecting"
        ? "CONNECTING"
        : "SNAPSHOT";

  const labels = Object.entries(terminal.labels ?? {});
  const meta = [terminal.agent, terminal.cwd].filter(Boolean).join(" · ");

  const copyCommand = async () => {
    const command = `hc attach ${terminal.address}`;
    try {
      await navigator.clipboard.writeText(command);
      onToast(`已复制命令: ${command}`);
    } catch {
      onToast(command);
    }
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
            <button type="button" class="btn btn-sm" onClick={() => setReloadNonce(value => value + 1)}>
              <Icon name="refresh" size={13} /><span>刷新</span>
            </button>
            {linkedAskId ? (
              <button type="button" class="btn btn-sm btn-primary" onClick={() => onJumpItem(linkedAskId)}>
                <Icon name="inbox" size={13} /><span>关联问题</span>
              </button>
            ) : null}
            <span class="inspector-divider" aria-hidden="true" />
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
              {phase === "snapshot" ? `hc read ${terminal.address} · ${lineCount} lines` : `hc attach --observe ${terminal.address}`}
            </span>
            <div class="terminal-vp-meta mono">
              <span class={`terminal-vp-state ${phase}`}>{statusLabel}</span>
            </div>
          </div>
          <div class="terminal-surface-wrap" ref={wrapRef} onScroll={handleWrapScroll}>
            <div class="terminal-surface" ref={hostRef} role="log" aria-label="终端输出日志" />
          </div>
        </div>
      </div>
    </>
  );
}
