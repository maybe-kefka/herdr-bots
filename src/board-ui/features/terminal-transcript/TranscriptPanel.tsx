import { Icon } from "../../shared/ui/Icon.js";
import { transcriptMetaParts } from "./model.js";
import { TranscriptEntryView } from "./TranscriptEntryView.js";
import type { TerminalTranscript } from "./types.js";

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
      <div class="terminal-transcript-panel">
        <div class="empty-state">{loading ? "加载会话摘要…" : error ? error : "暂无结构化会话摘要"}</div>
      </div>
    );
  }
  const metaParts = transcriptMetaParts(transcript);
  return (
    <div class="terminal-transcript-panel">
      <div class="transcript-meta-bar">
        <div class="transcript-meta-parts mono flex flex-wrap items-center gap-2">
          {metaParts.map(part => <span class="transcript-meta-chip" key={part}>{part}</span>)}
          {transcript.truncated ? <span class="transcript-meta-chip is-muted">已截断</span> : null}
        </div>
        <button type="button" class="btn btn-sm" onClick={onRefresh} disabled={loading}>
          <Icon name="refresh" size={13} /><span>{loading ? "刷新中…" : "刷新"}</span>
        </button>
      </div>
      {error ? <div class="transcript-error">{error}</div> : null}
      <div class="transcript-scroll flex flex-col gap-3">
        {transcript.entries.length
          ? transcript.entries.map((entry, index) => <TranscriptEntryView entry={entry} key={`${entry.kind}-${index}`} />)
          : <div class="empty-state">会话尚未产生可展示条目。</div>}
      </div>
    </div>
  );
}
