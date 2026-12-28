import type { TaskRecord, TaskTimelineEvent } from "../../entities/task/types.js";
import { describeTimelineEvent } from "./model.js";

const ROW_BASE = "relative flex gap-2.5 text-[13px]";
const EVENT_ROW = "items-center text-[12.5px] text-ink-secondary";
const BUBBLE_BASE = "flex min-w-0 flex-1 flex-col gap-1 rounded-md border px-3 py-2";
const BUBBLE_TONES: Record<string, string> = {
  message: "border-hairline bg-subtle text-ink",
  reply: "border-hairline bg-surface text-ink",
  done: "border-ok/40 bg-ok-soft text-ink",
  error: "border-danger-border bg-danger-soft text-danger",
};
const DOT_TONES: Record<string, string> = {
  event: "border-accent",
  message: "border-ink-soft",
  reply: "border-accent",
  done: "border-ok",
  error: "border-danger",
};
const AUTHOR_BTN = "cursor-pointer border-0 bg-transparent p-0 text-left font-semibold text-ink hover:text-accent hover:underline disabled:cursor-default disabled:no-underline";

export function TimelineRow({
  event,
  task,
  onOpenTerminal,
}: {
  event: TaskTimelineEvent;
  task: TaskRecord;
  onOpenTerminal: (idOrName: string | null) => void;
}) {
  const view = describeTimelineEvent(event, task);
  if (!view) return null;
  if (view.tone === "event") {
    return (
      <div class={`${ROW_BASE} ${EVENT_ROW}`} data-task-event={view.kind}>
        <span class="flex w-[18px] shrink-0 justify-center">
          <span class={`inline-block h-2 w-2 rounded-full border-2 bg-surface ${DOT_TONES[view.tone]}`} />
        </span>
        <span class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
          {view.terminalId ? (
            <button
              type="button"
              class={AUTHOR_BTN}
              title={`打开终端 ${view.terminalId}`}
              onClick={() => onOpenTerminal(view.terminalId)}
            >
              {view.title}
            </button>
          ) : <span class="font-medium text-ink-secondary">{view.title}</span>}
          {view.meta ? <span class="font-mono text-[11px] text-muted">{view.meta}</span> : null}
        </span>
      </div>
    );
  }
  return (
    <div class={ROW_BASE} data-task-event={view.kind}>
      <span class="flex w-[18px] shrink-0 justify-center pt-2">
        <span class={`inline-block h-2 w-2 rounded-full border-2 bg-surface ${DOT_TONES[view.tone]}`} />
      </span>
      <div class={`${BUBBLE_BASE} ${BUBBLE_TONES[view.tone] ?? BUBBLE_TONES.message}`}>
        <div class="flex flex-wrap items-center gap-2 text-[12px] text-muted">
          {view.terminalId ? (
            <button
              type="button"
              class={AUTHOR_BTN}
              title={`打开终端 ${view.terminalId}`}
              onClick={() => onOpenTerminal(view.terminalId)}
            >
              {view.title}
            </button>
          ) : <span class="font-semibold text-ink">{view.title}</span>}
          {view.meta ? <span class="font-mono text-[11px]">{view.meta}</span> : null}
        </div>
        {view.text ? <p class="m-0 whitespace-pre-wrap break-words text-[13px] leading-[1.55]">{view.text}</p> : null}
      </div>
    </div>
  );
}
