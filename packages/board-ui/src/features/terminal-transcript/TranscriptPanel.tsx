import { BTN_BASE, BTN_DEFAULT, BTN_SM, EMPTY_STATE } from "../../shared/ui/classes.js";
import { Icon } from "../../shared/ui/Icon.js";
import { transcriptMetaParts } from "./model.js";
import { TranscriptEntryView } from "./TranscriptEntryView.js";
import type { TerminalTranscript } from "../../entities/terminal/transcript.js";

const META_CHIP = "inline-flex items-center rounded-[5px] border border-hairline bg-surface px-[7px] py-[2px]";

export function TranscriptPanel({
  transcript,
  loading,
  error,
  onRefresh,
}: {
  transcript: TerminalTranscript | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
}) {
  if (!transcript) {
    return (
      <div class="flex min-h-0 flex-1 flex-col bg-surface">
        <div class={EMPTY_STATE}>{loading ? "加载会话摘要…" : error ? error : "暂无结构化会话摘要"}</div>
      </div>
    );
  }
  const metaParts = transcriptMetaParts(transcript);
  return (
    <div class="flex min-h-0 flex-1 flex-col bg-surface">
      <div class="flex flex-wrap items-center justify-between gap-2.5 border-b border-hairline bg-subtle px-4 py-[9px]">
        <div class="flex flex-wrap items-center gap-1.5 font-mono text-[11.5px] tabular-nums">
          {metaParts.map(part => <span class={`${META_CHIP} text-ink-secondary`} key={part}>{part}</span>)}
          {transcript.truncated ? <span class={`${META_CHIP} text-muted`}>已截断</span> : null}
        </div>
        <button type="button" class={`${BTN_BASE} ${BTN_SM} ${BTN_DEFAULT}`} onClick={onRefresh} disabled={loading}>
          <Icon name="refresh" size={13} /><span>{loading ? "刷新中…" : "刷新"}</span>
        </button>
      </div>
      {error ? <div class="mx-4 mt-2.5 rounded-[7px] border border-danger-border bg-danger-soft px-2.5 py-2 text-[12.5px] text-danger">{error}</div> : null}
      <div class="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-[18px] pt-4 pb-12 [&>*]:shrink-0">
        {transcript.entries.length
          ? transcript.entries.map((entry, index) => <TranscriptEntryView entry={entry} key={`${entry.kind}-${index}`} />)
          : <div class={EMPTY_STATE}>会话尚未产生可展示条目。</div>}
      </div>
    </div>
  );
}
