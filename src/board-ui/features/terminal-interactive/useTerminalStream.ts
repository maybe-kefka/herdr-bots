import { useEffect } from "preact/hooks";
import {
  EMPTY_MOUSE_TRACKING_STATE, filterMouseTrackingBytes, filterMouseTrackingText,
} from "../../../board/shared/terminal-stream.js";
import {
  decodeBase64Chunk, normalizeSnapshotText, parseEventPayload, positiveInt, scrollTerminalToCursor,
} from "./xterm-helpers.js";
import type { SnapshotPayload, StreamMetaPayload, StreamPhase, StreamSizePayload, TerminalMode } from "./stream-types.js";
import type { TerminalView } from "../../entities/terminal/types.js";
import type { TerminalSessionRefs } from "./session-refs.js";

export function useTerminalStream({
  refs,
  terminal,
  modePref,
  reloadNonce,
  setPhase,
  setDims,
  setLineCount,
  setInteractiveActive,
  setFallbackReason,
}: {
  refs: TerminalSessionRefs;
  terminal: TerminalView;
  modePref: TerminalMode;
  reloadNonce: number;
  setPhase: (value: StreamPhase) => void;
  setDims: (value: { cols: number; rows: number } | null) => void;
  setLineCount: (value: number) => void;
  setInteractiveActive: (value: boolean) => void;
  setFallbackReason: (value: string | null) => void;
}) {
  const {
    wrapRef, termRef, fitNowRef, applyFixedSizeRef, clearFixedSizeRef, stickToBottomRef, observedScrollTopRef,
    interactiveActiveRef, streamIdRef, inputGenerationRef, pendingInputRef, resizeTimerRef, lastSentSizeRef,
    requestResizeRef, setInteractiveLayoutRef, mouseFilterRef,
  } = refs;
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
      try { source.close(); } catch { /* already closed */ }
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
          resetInteractiveState();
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
          let bytes: Uint8Array;
          try {
            bytes = decodeBase64Chunk(payload.data);
          } catch {
            return;
          }
          // An interactive request can fall back to observation. Trust the negotiated stream.
          if (!interactiveActiveRef.current) {
            const filtered = filterMouseTrackingBytes(mouseFilterRef.current, bytes);
            mouseFilterRef.current = filtered.state;
            bytes = filtered.bytes;
          }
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

}
