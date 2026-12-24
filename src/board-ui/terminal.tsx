import { useEffect, useRef } from "preact/hooks";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { Icon } from "./icons.js";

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

export function baseName(path: string | null | undefined): string {
  const parts = String(path ?? "").split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] || path || "-";
}

export function TerminalDrawer({
  terminal,
  output,
  linkedAskId,
  onClose,
  onRefresh,
  onKill,
  onRm,
  onJumpItem,
  onToast,
}: {
  terminal: TerminalView;
  output: string;
  linkedAskId: string | null;
  onClose: () => void;
  onRefresh: () => void;
  onKill: () => void;
  onRm: () => void;
  onJumpItem: (id: string) => void;
  onToast: (message: string) => void;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitNowRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;
    const term = new Terminal({
      disableStdin: true,
      convertEol: false,
      cursorBlink: false,
      cursorStyle: "bar",
      fontFamily: '"JetBrains Mono", "SFMono-Regular", Menlo, Monaco, Consolas, "DejaVu Sans Mono", "Liberation Mono", "Noto Sans Mono CJK SC", "PingFang SC", "Microsoft YaHei", monospace',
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
    const fitNow = () => {
      if (disposed) return;
      try {
        const dims = fit.proposeDimensions();
        if (dims && Number.isFinite(dims.cols) && Number.isFinite(dims.rows) && dims.cols > 0 && dims.rows > 0) {
          fit.fit();
        }
      } catch {
        /* container not laid out yet */
      }
    };
    fitNowRef.current = fitNow;
    fitNow();
    const raf = requestAnimationFrame(fitNow);
    window.addEventListener("resize", fitNow);
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(fitNow);
      observer.observe(host);
    }
    const fontsReady = typeof document !== "undefined" ? document.fonts?.ready : undefined;
    if (fontsReady) {
      void fontsReady.then(() => {
        if (!disposed) fitNow();
      }).catch(() => {
        /* ignore font loading rejection */
      });
    }
    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", fitNow);
      observer?.disconnect();
      fitNowRef.current = null;
      term.dispose();
      termRef.current = null;
    };
  }, [terminal.address]);

  useEffect(() => {
    const term = termRef.current;
    if (!term) return;
    const normalized = String(output ?? "")
      .replace(/\r\n/g, "\n")
      .replace(/\r/g, "\n")
      .replace(/\n/g, "\r\n");
    fitNowRef.current?.();
    term.reset();
    if (normalized) {
      term.write(normalized, () => {
        if (termRef.current !== term) return;
        fitNowRef.current?.();
        term.scrollToBottom();
      });
    }
  }, [output, terminal.address]);

  const labels = Object.entries(terminal.labels ?? {});
  const lineCount = String(output ?? "").split(/\r?\n/).length;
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
      <div class="inspector" role="dialog" aria-modal="false" aria-label="终端检视器">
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
          <button type="button" class="btn btn-ghost btn-sm inspector-close" aria-label="关闭终端检视器" onClick={onClose}>
            <Icon name="close" size={15} />
          </button>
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
            <button type="button" class="btn btn-sm" onClick={onRefresh}>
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
            <span class="terminal-vp-title mono"><Icon name="terminal" size={12} /> hc read {terminal.address} · {lineCount} lines</span>
            <div class="terminal-vp-meta mono">
              <span class={`terminal-vp-state ${terminal.state === "live" ? "live" : "exited"}`}>
                {terminal.state === "live" ? "LIVE STREAM" : "EXITED"}
              </span>
            </div>
          </div>
          <div class="terminal-surface-wrap">
            <div class="terminal-surface" ref={hostRef} role="log" aria-label="终端输出日志" />
          </div>
        </div>
      </div>
    </>
  );
}
