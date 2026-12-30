import type { TaskRecord, TaskTimelineEvent } from "../../entities/task/types.js";
import { relativeTime } from "../../shared/lib/text.js";
import { CollapsibleMarkdown } from "../../shared/ui/CollapsibleMarkdown.js";
import { BotAvatar } from "../../shared/ui/BotAvatar.js";
import { MessageAttachments } from "./TaskAttachments.js";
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
  if (view.tone === "owner-message") {
    const { terminalId } = view;
    const hint = terminalId ? `点击查看终端 ${terminalId}` : undefined;
    return (
      <div class="flex min-w-0 flex-col gap-1 text-[13px]" data-task-event={view.kind}>
        <div class="flex flex-wrap items-center gap-2 text-[12px] text-muted">
          <button
            type="button"
            class={`${AUTHOR_BTN} group inline-flex min-w-0 items-center gap-2 rounded-full`}
            title={hint}
            disabled={!terminalId}
            onClick={() => onOpenTerminal(terminalId)}
          >
            <BotAvatar name={view.title} size={28} label={hint} class="rounded-full group-enabled:group-hover:ring-2 group-hover:ring-accent/40" />
            <span class="truncate">{view.title}</span>
            {terminalId ? <code class="font-mono text-[11px] font-normal text-muted">{terminalId}</code> : null}
          </button>
          <span class="rounded-pill border border-hairline bg-subtle px-1.5 text-[11px]">Owner 回复</span>
          <time class="ml-auto text-[11px]" dateTime={event.at}>{relativeTime(event.at)}</time>
        </div>
        <div class="pl-9 text-ink"><CollapsibleMarkdown source={view.text ?? ""} /></div>
      </div>
    );
  }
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
              title={`点击查看终端 ${view.terminalId}`}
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
              title={`点击查看终端 ${view.terminalId}`}
              onClick={() => onOpenTerminal(view.terminalId)}
            >
              {view.title}
            </button>
          ) : <span class="font-semibold text-ink">{view.title}</span>}
          {view.meta ? <span class="font-mono text-[11px]">{view.meta}</span> : null}
        </div>
        {view.tone === "error" ? (
          <p class="m-0 whitespace-pre-wrap break-words text-[13px] leading-[1.55]">{view.text}</p>
        ) : view.text ? <CollapsibleMarkdown source={view.text} /> : null}
        {event.kind === "message" && event.channel === "user" && event.attachments?.length
          ? <MessageAttachments event={event} /> : null}
      </div>
    </div>
  );
}
