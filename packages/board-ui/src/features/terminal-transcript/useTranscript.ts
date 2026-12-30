import { useEffect, useRef, useState } from "preact/hooks";
import { fetchTerminalTranscript } from "../../shared/api/endpoints.js";
import type { TerminalView } from "../../entities/terminal/types.js";
import type { TerminalTranscript } from "../../entities/terminal/transcript.js";

export function useTranscript({
  terminal,
  active,
}: {
  terminal: TerminalView;
  active: boolean;
}) {
  const [cli, setCli] = useState<string | null>(null);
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
    if (active || terminal.kind === "job") return;
    const controller = new AbortController();
    const requestedAt = nextStamp();
    let disposed = false;
    fetchTerminalTranscript<Pick<TerminalTranscript, "available" | "cli">>(terminal.address, 1, controller.signal)
      .then(payload => {
        if (disposed || requestedAt < appliedRequestedAtRef.current) return;
        appliedRequestedAtRef.current = requestedAt;
        setCli(payload.available ? payload.cli : null);
        if (!payload.available) setTranscript(null);
      })
      .catch(() => { /* availability probe is best-effort */ });
    return () => {
      disposed = true;
      controller.abort();
    };
  }, [terminal.address, terminal.kind, terminal.turn, terminal.status, terminal.state, active]);

  useEffect(() => {
    if (!active || terminal.kind === "job") return;
    const controller = new AbortController();
    const requestedAt = nextStamp();
    let disposed = false;
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError(null);
      fetchTerminalTranscript<TerminalTranscript>(terminal.address, 60, controller.signal)
        .then(payload => {
          if (disposed || requestedAt < appliedRequestedAtRef.current) return;
          appliedRequestedAtRef.current = requestedAt;
          setCli(payload.available ? payload.cli : null);
          setTranscript(payload.available ? payload : null);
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
  }, [terminal.address, terminal.kind, terminal.turn, terminal.status, terminal.state, active, refreshNonce]);

  return {
    available: Boolean(cli),
    cli,
    transcript,
    loading,
    error,
    refresh: () => setRefreshNonce(value => value + 1),
  };
}
