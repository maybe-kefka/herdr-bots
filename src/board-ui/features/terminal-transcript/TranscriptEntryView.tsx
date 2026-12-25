import { useState } from "preact/hooks";
import { Icon } from "../../shared/ui/Icon.js";
import { SafeMarkdown } from "../../shared/ui/MarkdownView.js";
import { compactionLabel, toolArgumentsSummary, toolDurationLabel } from "./model.js";
import type { TranscriptEntry, TranscriptToolEntry } from "./types.js";

export function TranscriptEntryView({ entry }: { entry: TranscriptEntry }) {
  if (entry.kind === "user") {
    return (
      <article class="transcript-user-card">
        <div class="transcript-entry-label">
          <Icon name="send" size={12} /><span>用户输入</span>
        </div>
        <pre class="transcript-user-text">{entry.text}</pre>
      </article>
    );
  }
  if (entry.kind === "assistant") {
    return (
      <article class="transcript-assistant">
        {entry.thinking ? (
          <details class="transcript-thinking">
            <summary>思考过程</summary>
            <pre class="transcript-thinking-text">{entry.thinking}</pre>
          </details>
        ) : null}
        {entry.text ? (
          <div class="transcript-markdown">
            <SafeMarkdown source={entry.text} />
          </div>
        ) : null}
      </article>
    );
  }
  if (entry.kind === "compaction") {
    return (
      <div class="transcript-compaction" role="separator">
        <span>{compactionLabel(entry.tokensBefore)}</span>
      </div>
    );
  }
  return <ToolCallRow entry={entry} />;
}

function ToolCallRow({ entry }: { entry: TranscriptToolEntry }) {
  const [expanded, setExpanded] = useState(false);
  const duration = toolDurationLabel(entry);
  return (
    <article class={`transcript-tool${entry.isError ? " is-error" : ""}`}>
      <button
        type="button"
        class="transcript-tool-head flex items-center gap-2"
        aria-expanded={expanded}
        onClick={() => setExpanded(value => !value)}
      >
        <span class={`term-tree-chevron${expanded ? " open" : ""}`} aria-hidden="true">
          <Icon name="chevronDown" size={12} />
        </span>
        <span class="transcript-tool-name mono">{entry.toolName}</span>
        <span class="transcript-tool-summary mono">{toolArgumentsSummary(entry)}</span>
        {entry.isError ? <span class="transcript-tool-error">isError</span> : null}
        {duration ? <span class="transcript-tool-duration mono">{duration}</span> : null}
      </button>
      {expanded ? (
        <div class="transcript-tool-body">
          <div class="transcript-tool-section">
            <span class="transcript-tool-label">入参</span>
            <pre class="transcript-tool-pre">{entry.arguments || "{}"}</pre>
          </div>
          <div class="transcript-tool-section">
            <span class="transcript-tool-label">输出</span>
            <pre class="transcript-tool-pre">{entry.output || (entry.pending ? "（等待输出）" : "（无输出）")}</pre>
          </div>
        </div>
      ) : null}
    </article>
  );
}
