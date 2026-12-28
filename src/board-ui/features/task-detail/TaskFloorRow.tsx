import { useEffect, useState } from "preact/hooks";
import type { TaskFloor } from "./floors.js";
import { appendProcessOutput, decodeTerminalChunk } from "./process-stream.js";

const AUTHOR_BTN = "cursor-pointer border-0 bg-transparent p-0 text-left font-semibold text-ink hover:text-accent hover:underline disabled:cursor-default disabled:no-underline";
const TOGGLE_BTN = "inline-flex cursor-pointer items-center gap-1 self-start border-0 bg-transparent p-0 text-[12.5px] text-muted hover:text-ink";
const TAG_BASE = "inline-flex items-center rounded-pill border border-hairline bg-subtle px-2 py-0.5 text-[11px] text-ink-secondary";
const PROCESS_PANEL = "flex flex-col gap-1 border-l-2 border-hairline pt-1 pb-1 pl-3";
const PROCESS_OUTPUT = "m-0 max-h-[220px] overflow-auto rounded-md bg-slate-950 px-2.5 py-2 font-mono text-[11px] leading-[1.5] whitespace-pre-wrap break-words text-slate-200";
const CONCLUSION = "m-0 whitespace-pre-wrap break-words text-[13px] leading-[1.55] text-ink";

function avatarTone(floor: TaskFloor): string {
  if (floor.role === "owner") return "bg-accent-soft text-accent";
  if (floor.role === "team-leader") return "bg-attention-soft text-attention";
  return "bg-subtle text-ink-secondary";
}

function avatarLetter(floor: TaskFloor): string {
  if (floor.role === "owner") return "R";
  if (floor.role === "team-leader") return "L";
  return "W";
}

// 独占执行楼层：实时 SSE 进度在运行中展开，结束后默认折叠并保留结论。
export function TaskFloorRow({
  floor,
  onOpenTerminal,
}: {
  floor: TaskFloor;
  onOpenTerminal: (idOrName: string | null) => void;
}) {
  const [output, setOutput] = useState("");
  const [expanded, setExpanded] = useState(floor.live);

  useEffect(() => {
    setExpanded(floor.live);
  }, [floor.live]);

  useEffect(() => {
    if (!floor.stream || !floor.live || !floor.terminalId) return;
    if (typeof EventSource === "undefined") return;
    const url = `/api/terminals/stream?id=${encodeURIComponent(floor.terminalId)}&history=40&mode=observe`;
    const source = new EventSource(url);
    const onChunk = (event: Event) => {
      try {
        const payload = JSON.parse((event as MessageEvent).data) as { data?: unknown };
        if (typeof payload.data !== "string" || !payload.data) return;
        const text = decodeTerminalChunk(payload.data);
        if (!text) return;
        setOutput(previous => appendProcessOutput(previous, text));
      } catch {
        // Malformed terminal chunks are ignored; the floor keeps its conclusion.
      }
    };
    const onEnd = () => {
      try { source.close(); } catch { /* already closed */ }
    };
    source.addEventListener("chunk", onChunk);
    source.addEventListener("end", onEnd);
    return () => {
      source.removeEventListener("chunk", onChunk);
      source.removeEventListener("end", onEnd);
      try { source.close(); } catch { /* already closed */ }
    };
  }, [floor.key, floor.stream, floor.live, floor.terminalId]);

  return (
    <div
      class="relative flex gap-2.5 text-[13px]"
      data-task-floor="true"
      data-task-floor-key={floor.key}
      data-task-floor-role={floor.role}
      data-task-floor-terminal={floor.terminalId ?? ""}
      data-task-floor-live={floor.live ? "true" : "false"}
      data-task-floor-stream={floor.live ? "live" : "ended"}
    >
      <span
        class={`mt-0.5 flex h-[27px] w-[27px] shrink-0 items-center justify-center rounded-full border-2 border-surface text-[11px] font-bold ${avatarTone(floor)}`}
        data-task-floor-avatar={avatarLetter(floor)}
        aria-hidden="true"
      >
        {avatarLetter(floor)}
      </span>
      <div class="flex min-w-0 flex-1 flex-col gap-1.5">
        <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-muted">
          {floor.terminalId ? (
            <button
              type="button"
              class={AUTHOR_BTN}
              title={`打开终端 ${floor.terminalId}`}
              data-task-participant="true"
              data-task-participant-terminal={floor.terminalId}
              onClick={() => onOpenTerminal(floor.terminalId)}
            >
              {floor.label}
            </button>
          ) : <span class="font-semibold text-ink">{floor.label}</span>}
          <span class={`${TAG_BASE} font-mono`} data-task-floor-tag="true">{floor.tag}</span>
          <span class="text-[11.5px]" data-task-floor-status="true">{floor.toggleLabel}</span>
        </div>
        <button
          type="button"
          class={TOGGLE_BTN}
          data-task-floor-toggle="true"
          aria-expanded={expanded ? "true" : "false"}
          onClick={() => setExpanded(value => !value)}
        >
          <span>{floor.toggleLabel}</span>
          <span aria-hidden="true">{expanded ? "▾" : "▸"}</span>
        </button>
        {expanded ? (
          <div class={PROCESS_PANEL} data-task-floor-process="true">
            {output ? (
              <pre class={PROCESS_OUTPUT} data-task-floor-output="true">{output}</pre>
            ) : (
              <span class="text-[12px] text-muted" data-task-floor-empty="true">
                {floor.live ? "等待实时输出…" : "无过程输出"}
              </span>
            )}
          </div>
        ) : null}
        {floor.conclusion ? (
          <p class={CONCLUSION} data-task-floor-conclusion="true">{floor.conclusion}</p>
        ) : null}
      </div>
    </div>
  );
}
