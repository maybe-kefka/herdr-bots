import type { Terminal } from "@xterm/xterm";
import { useEffect, useRef, useState } from "preact/hooks";
import { EMPTY_MOUSE_TRACKING_STATE } from "../../shared/lib/terminal-stream.js";
import { resolveTerminalModeView } from "./terminal-mode.js";
import type { StreamPhase, TerminalMode } from "./stream-types.js";
import type { TerminalView } from "../../entities/terminal/types.js";
import type { TerminalSessionRefs } from "./session-refs.js";
import { useTerminalEngine } from "./useTerminalEngine.js";
import { useTerminalStream } from "./useTerminalStream.js";

export function useTerminalSession({
  terminal,
  modePref,
  reloadNonce,
  visible,
  onToast,
}: {
  terminal: TerminalView;
  modePref: TerminalMode;
  reloadNonce: number;
  visible: boolean;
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
  const mouseFilterRef = useRef(EMPTY_MOUSE_TRACKING_STATE);
  const [phase, setPhase] = useState<StreamPhase>(terminal.state === "live" ? "connecting" : "snapshot");
  const [dims, setDims] = useState<{ cols: number; rows: number } | null>(null);
  const [lineCount, setLineCount] = useState(0);
  const [interactiveActive, setInteractiveActive] = useState(false);
  const [fallbackReason, setFallbackReason] = useState<string | null>(null);
  const [hasSelection, setHasSelection] = useState(false);
  const refs: TerminalSessionRefs = {
    hostRef, wrapRef, termRef, fitNowRef, applyFixedSizeRef, clearFixedSizeRef, fixedSizeRef, stickToBottomRef,
    observedScrollTopRef, interactiveActiveRef, streamIdRef, inputGenerationRef, pendingInputRef,
    inputFlushScheduledRef, inputQueueRef, resizeTimerRef, lastSentSizeRef, requestResizeRef,
    setInteractiveLayoutRef, mouseFilterRef,
  };
  const { copySelection, handleWrapScroll } = useTerminalEngine({ refs, terminal, setHasSelection, setDims, onToast });
  useTerminalStream({
    refs, terminal, modePref, reloadNonce, setPhase, setDims, setLineCount, setInteractiveActive, setFallbackReason,
  });
  useEffect(() => {
    if (!visible) return;
    const raf = requestAnimationFrame(() => fitNowRef.current?.());
    return () => cancelAnimationFrame(raf);
  }, [visible]);

  const modeView = resolveTerminalModeView({
    phase,
    terminalLive: terminal.state === "live",
    modePref,
    interactiveActive,
    fallbackReason,
  });
  const statusLabel = phase === "live"
    ? interactiveActive
      ? (dims ? `INTERACTIVE · ${dims.cols}×${dims.rows}` : "INTERACTIVE")
      : (dims ? `LIVE · ${dims.cols}×${dims.rows}` : "LIVE")
    : phase === "reconnecting"
      ? "RECONNECTING"
      : phase === "connecting"
        ? "CONNECTING"
        : "SNAPSHOT";
  return {
    refs, phase, dims, lineCount, interactiveActive, fallbackReason, hasSelection,
    copySelection, handleWrapScroll, modeView, statusLabel,
  };
}
