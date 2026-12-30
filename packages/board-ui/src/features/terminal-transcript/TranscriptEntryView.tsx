import { useState } from "preact/hooks";
import { Icon } from "../../shared/ui/Icon.js";
import { SafeMarkdown } from "../../shared/ui/MarkdownView.js";
import { compactionLabel, toolArgumentsSummary, toolDurationLabel } from "./model.js";
import type { TranscriptEntry, TranscriptToolEntry } from "../../entities/terminal/transcript.js";

export function TranscriptEntryView({ entry }: { entry: TranscriptEntry }) {
  if (entry.kind === "user") {
    return (
      <article class="rounded-md border border-hairline bg-subtle px-3 py-2.5">
        <div class="mb-1.5 inline-flex items-center gap-[5px] text-[11.5px] font-semibold text-muted">
          <Icon name="send" size={12} /><span>用户输入</span>
        </div>
        <pre class="m-0 font-mono text-[12.5px] leading-[1.6] break-words whitespace-pre-wrap text-ink">{entry.text}</pre>
      </article>
    );
  }
  if (entry.kind === "assistant") {
    return (
      <article class="flex flex-col gap-2">
        {entry.thinking ? (
          <details class="rounded-sm border border-hairline bg-subtle px-2.5 py-1.5">
            <summary class="cursor-pointer text-[12px] text-muted">思考过程</summary>
            <pre class="m-0 mt-2 font-mono text-[12px] leading-[1.55] break-words whitespace-pre-wrap text-ink-secondary">{entry.thinking}</pre>
          </details>
        ) : null}
        {entry.text ? (
          <div class="[&_.md-doc]:max-w-[72ch]">
            <SafeMarkdown source={entry.text} />
          </div>
        ) : null}
      </article>
    );
  }
  if (entry.kind === "compaction") {
    return (
      <div class="flex items-center gap-2.5 text-[11.5px] text-muted before:flex-1 before:border-t before:border-dashed before:border-line-strong before:content-[''] after:flex-1 after:border-t after:border-dashed after:border-line-strong after:content-['']" role="separator">
        <span>{compactionLabel(entry.tokensBefore)}</span>
      </div>
    );
  }
  return <ToolCallRow entry={entry} />;
}

function ToolCallRow({ entry }: { entry: TranscriptToolEntry }) {
  const [expanded, setExpanded] = useState(false);
  const duration = toolDurationLabel(entry);
  const toolTone = entry.isError ? "border-danger-border bg-danger-soft" : "border-hairline bg-surface";
  return (
    <article class={`overflow-hidden rounded-md border ${toolTone}`}>
      <button
        type="button"
        class="flex w-full cursor-pointer items-center gap-[7px] border-0 bg-transparent px-2.5 py-[7px] text-left text-ink-secondary"
        aria-expanded={expanded}
        onClick={() => setExpanded(value => !value)}
      >
        <span class="inline-flex h-5 w-5 shrink-0 items-center justify-center text-muted" aria-hidden="true">
          <Icon name="chevronDown" size={12} class={`transition-transform duration-[140ms] ease-out ${expanded ? "rotate-0" : "-rotate-90"}`} />
        </span>
        <span class="shrink-0 font-mono text-[12px] font-semibold tabular-nums text-ink">{entry.toolName}</span>
        <span class="min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap font-mono text-[11.5px] tabular-nums text-muted">{toolArgumentsSummary(entry)}</span>
        {entry.isError ? <span class="shrink-0 rounded-[4px] bg-danger px-1.5 py-px text-[10.5px] font-bold tracking-[0.01em] text-white">isError</span> : null}
        {duration ? <span class="shrink-0 font-mono text-[11px] tabular-nums text-muted">{duration}</span> : null}
      </button>
      {expanded ? (
        <div class="flex flex-col gap-[9px] border-t border-hairline px-[11px] pt-[9px] pb-[11px]">
          <div class="flex min-w-0 flex-col gap-1">
            <span class="text-[11px] font-semibold text-muted">入参</span>
            <pre class="m-0 max-h-80 overflow-x-auto rounded-sm border border-term-line bg-[#0e131b] px-2.5 py-2 font-mono text-[11.5px] leading-[1.55] break-words whitespace-pre-wrap text-[#dbe4ee]">{entry.arguments || "{}"}</pre>
          </div>
          <div class="flex min-w-0 flex-col gap-1">
            <span class="text-[11px] font-semibold text-muted">输出</span>
            <pre class="m-0 max-h-80 overflow-x-auto rounded-sm border border-term-line bg-[#0e131b] px-2.5 py-2 font-mono text-[11.5px] leading-[1.55] break-words whitespace-pre-wrap text-[#dbe4ee]">{entry.output || (entry.pending ? "（等待输出）" : "（无输出）")}</pre>
          </div>
        </div>
      ) : null}
    </article>
  );
}
