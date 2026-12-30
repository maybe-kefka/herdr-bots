import { useState } from "preact/hooks";
import type { TranscriptToolEntry } from "../../entities/terminal/transcript.js";
import { formatDurationMs } from "../../shared/lib/text.js";
import { Icon } from "../../shared/ui/Icon.js";
import type { TaskStep } from "./useTaskSteps.js";

const RECENT_STEPS = 2;
const DOT = "inline-block size-1.5 shrink-0 rounded-full bg-accent motion-safe:animate-pulse";

function toolInfo(name: string) {
  switch (name.toLowerCase()) {
    case "read": return { icon: "file", verb: "读取" };
    case "write": case "edit": return { icon: "file", verb: "修改" };
    case "search": case "grep": case "find": return { icon: "zoomIn", verb: "搜索" };
    case "run": case "bash": return { icon: "terminal", verb: "运行" };
    default: return { icon: "layers", verb: "调用" };
  }
}

function summary(steps: TaskStep[], live: boolean, truncated: boolean) {
  const counts = new Map<string, number>();
  for (const step of steps) {
    if (step.kind !== "tool") continue;
    const { verb } = toolInfo(step.toolName);
    counts.set(verb, (counts.get(verb) ?? 0) + 1);
  }
  const parts = [`${live ? "已完成" : "已执行"} ${steps.length} 个步骤`];
  for (const [verb, count] of counts) parts.push(`${verb} ${count} 次`);
  if (truncated) parts.push("记录已截断");
  return parts.join(" · ");
}

function ToolStep({ tool, active }: { tool: TranscriptToolEntry; active: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button" data-task-tool={tool.toolName} aria-expanded={open ? "true" : "false"}
        class="flex w-full cursor-pointer items-center gap-1.5 rounded-sm border-0 bg-transparent px-1 py-0.5 text-left hover:bg-subtle"
        title={tool.argsSummary} onClick={() => setOpen(value => !value)}
      >
        <Icon name={toolInfo(tool.toolName).icon} size={13} />
        <span class="max-w-1/3 truncate">{tool.toolName}</span>
        <code class="min-w-0 flex-1 truncate text-[11.5px]">{tool.argsSummary}</code>
        {tool.isError ? <span class="shrink-0 text-danger">失败</span> : null}
        <span class="shrink-0 text-[11px] text-muted">{active ? "进行中" : formatDurationMs(tool.durationMs)}</span>
        <Icon name="chevronDown" size={11} class={open ? "rotate-180" : ""} />
      </button>
      {open ? (
        <pre class="my-1 rounded-md border border-hairline bg-subtle px-2.5 py-2 font-mono text-[11px] leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">
          {tool.arguments || tool.argsSummary}{active ? "\n等待结果…" : tool.output ? `\n${tool.output}` : ""}
        </pre>
      ) : null}
    </>
  );
}

function isActive(step: TaskStep) {
  return step.kind === "tool" && step.pending;
}

export function TaskEventFlow({ steps, live, truncated, initiallyExpanded = false }: {
  steps: TaskStep[]; live: boolean; truncated: boolean; initiallyExpanded?: boolean;
}) {
  const [expanded, setExpanded] = useState(initiallyExpanded);
  const completed = live ? steps.filter(step => !isActive(step)) : steps;
  const history = live ? completed.slice(0, -RECENT_STEPS) : completed;
  const visible = expanded ? steps : steps.filter(step => !history.includes(step));
  const pulse = live && !steps.some(isActive);
  return (
    <div class="min-w-0 text-[12px] leading-relaxed text-ink-secondary">
      {history.length ? (
        <button
          type="button" class="inline-flex cursor-pointer items-center gap-1 rounded-sm border-0 bg-transparent px-1 py-0.5 text-left whitespace-normal text-muted hover:bg-subtle hover:text-ink"
          data-task-floor-toggle="true" aria-expanded={expanded ? "true" : "false"}
          onClick={() => setExpanded(value => !value)}
        >
          <Icon name={expanded ? "chevronDown" : "chevronRight"} size={12} />
          {summary(history, live, truncated)}
        </button>
      ) : null}
      {visible.length ? (
        <div class="mt-1 ml-2 border-l border-control pl-3.5" data-task-floor-process="true">
          {visible.map((step, index) => {
            const active = live && Boolean(isActive(step));
            return (
              <div key={step.kind === "tool" ? step.toolCallId : index} class="relative min-w-0 py-0.5" data-task-step="true">
                <span aria-hidden="true" class={`absolute top-3 -left-[17.5px] ring-2 ring-surface ${active ? DOT : "size-1.5 rounded-full bg-control"}`} />
                {step.kind === "tool" ? <ToolStep tool={step} active={active} /> : (
                  <div class="px-1 py-0.5 whitespace-pre-wrap [overflow-wrap:anywhere]">
                    {step.kind === "thinking" ? <span class="mr-1.5 text-muted">思考</span> : null}
                    {step.text}
                    <span class="ml-2 text-[11px] text-muted">{formatDurationMs(step.durationMs)}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : null}
      {pulse ? (
        <span class="flex items-center gap-2 px-1 py-0.5 text-muted" data-task-floor-empty="true">
          <span aria-hidden="true" class={DOT} />工作中…
        </span>
      ) : null}
    </div>
  );
}
