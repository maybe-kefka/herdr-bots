import { useEffect, useState } from "preact/hooks";
import type { TranscriptAssistantEntry, TranscriptToolEntry } from "../../entities/terminal/transcript.js";
import { fetchTaskTranscript } from "../../shared/api/endpoints.js";
import type { TaskFloor } from "./floors.js";

export type TaskStep = TranscriptToolEntry | {
  kind: "thinking" | "description";
  text: string;
  durationMs?: number | null;
};

const ACTIVE_DELAY_MS = 2500;
const MAX_DELAY_MS = 10000;

type Snapshot = {
  available: boolean;
  entries: (TranscriptAssistantEntry | TranscriptToolEntry)[];
  revision?: string;
  keep?: number;
  truncated?: boolean;
  finished: boolean;
};

function stepsFor(entries: Snapshot["entries"]): TaskStep[] {
  const steps: TaskStep[] = [];
  for (const entry of entries) {
    if (entry.kind === "tool") {
      steps.push(entry);
      continue;
    }
    if (entry.kind !== "assistant") continue;
    if (entry.thinking.trim()) steps.push({ kind: "thinking", text: entry.thinking, durationMs: entry.durationMs });
    if (entry.text.trim()) steps.push({ kind: "description", text: entry.text, durationMs: entry.thinking ? null : entry.durationMs });
  }
  return steps;
}

export function useTaskSteps({ taskId, roleId, terminalId, live }: TaskFloor) {
  const [state, setState] = useState<{ steps: TaskStep[]; truncated: boolean; finished: boolean }>({
    steps: [], truncated: false, finished: false,
  });

  useEffect(() => {
    if (!terminalId) return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer: number | undefined;
    let revision: string | undefined;
    let entries: Snapshot["entries"] = [];
    let delay = ACTIVE_DELAY_MS;
    let loading = false;
    let stopped = false;

    const refresh = async () => {
      if (loading || signal.aborted || stopped || document.hidden) return;
      loading = true;
      try {
        const snapshot = await fetchTaskTranscript<Snapshot | { unchanged: true; finished: boolean }>({
          taskId, roleId, terminalId, revision, signal,
        });
        if (signal.aborted) return;
        stopped = snapshot.finished || !live;
        if ("unchanged" in snapshot || (snapshot.finished && !snapshot.available)) {
          if (snapshot.finished) setState(previous => ({ ...previous, finished: true }));
          delay = Math.min(delay * 2, MAX_DELAY_MS);
        } else {
          revision = snapshot.revision;
          delay = snapshot.available ? ACTIVE_DELAY_MS : Math.min(delay * 2, MAX_DELAY_MS);
          entries = snapshot.available ? entries.slice(0, snapshot.keep ?? 0).concat(snapshot.entries) : [];
          const steps = stepsFor(entries);
          if (live || steps.length) setState({ steps, truncated: Boolean(snapshot.truncated), finished: snapshot.finished });
        }
      } catch {
        if (signal.aborted) return;
        revision = undefined;
        delay = Math.min(delay * 2, MAX_DELAY_MS);
        if (live) setState({ steps: [], truncated: false, finished: false });
      } finally {
        loading = false;
        if (live && !stopped && !signal.aborted && !document.hidden) timer = window.setTimeout(refresh, delay);
      }
    };
    const visibilityChanged = () => {
      window.clearTimeout(timer);
      if (!document.hidden) void refresh();
    };
    document.addEventListener("visibilitychange", visibilityChanged);
    void refresh();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", visibilityChanged);
    };
  }, [taskId, roleId, terminalId, live]);

  return state;
}
