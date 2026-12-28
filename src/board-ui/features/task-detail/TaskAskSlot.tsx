import type { TaskTimelineEvent } from "../../entities/task/types.js";

// 内联 Ask 卡片由后续票据接续；这里保留稳定插槽与数据属性，避免 Timeline 结构返工。
export function TaskAskSlot({ event }: { event: Extract<TaskTimelineEvent, { kind: "ask" }> }) {
  return (
    <div
      class="relative flex items-center gap-2.5 text-[12.5px] text-ink-secondary"
      data-task-event="ask"
      data-task-ask-slot={event.itemId}
    >
      <span class="flex w-[18px] shrink-0 justify-center">
        <span class="inline-block h-2 w-2 rounded-full border-2 border-accent bg-surface" />
      </span>
      <span class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
        <span class="font-medium text-ink-secondary">发起征询</span>
        <span class="font-mono text-[11px] text-muted">
          {event.status ? `征询 ${event.itemId} · ${event.status}` : `征询 ${event.itemId}`}
        </span>
      </span>
    </div>
  );
}
