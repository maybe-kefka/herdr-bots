import { useEffect, useRef, useState } from "preact/hooks";
import { fetchTerminalTranscript } from "../../shared/api/endpoints.js";
import type { TerminalView } from "../../entities/terminal/types.js";
import type { TerminalTranscript } from "./types.js";

export function useTranscript({
  terminal,
  active,
}: {
  terminal: TerminalView;
  active: boolean;
}) {
  const [available, setAvailable] = useState(false);
  const [transcript, setTranscript] = useState<TerminalTranscript | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const stampRef = useRef(0);
  const appliedRequestedAtRef = useRef(0);
  const nextStamp = () => {
    const next = Math.max(Date.now(), stampRef.current + 1);
    stampRef.current = next;
    return next;
  };

  useEffect(() => {
    if (active) return;
    const controller = new AbortController();
    const requestedAt = nextStamp();
    let disposed = false;
    fetchTerminalTranscript(terminal.address, 1, controller.signal)
      .then(payload => {
        if (disposed || requestedAt < appliedRequestedAtRef.current) return;
        appliedRequestedAtRef.current = requestedAt;
        setAvailable(Boolean(payload.available));
        if (!payload.available) setTranscript(null);
      })
      .catch(() => { /* availability probe is best-effort */ });
    return () => {
      disposed = true;
      controller.abort();
    };
  }, [terminal.address, terminal.turn, terminal.status, terminal.state, active]);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const requestedAt = nextStamp();
    let disposed = false;
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError(null);
      fetchTerminalTranscript(terminal.address, 60, controller.signal)
        .then(payload => {
          if (disposed || requestedAt < appliedRequestedAtRef.current) return;
          appliedRequestedAtRef.current = requestedAt;
          const next = payload as unknown as TerminalTranscript;
          setAvailable(Boolean(next.available));
          setTranscript(next.available ? next : null);
          setLoading(false);
        })
        .catch(err => {
          if (disposed || (err as { name?: string } | null)?.name === "AbortError") return;
          setError(err instanceof Error ? err.message : String(err));
          setLoading(false);
        });
    }, 120);
    return () => {
      disposed = true;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [terminal.address, terminal.turn, terminal.status, terminal.state, active, refreshNonce]);

  return {
    available,
    transcript,
    loading,
    error,
    refresh: () => setRefreshNonce(value => value + 1),
  };
}
