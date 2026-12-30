import { formatCostUsd, formatDurationMs, formatTokenCount } from "../../shared/lib/text.js";
import type { TerminalTranscript, TranscriptToolEntry } from "../../entities/terminal/transcript.js";

export function transcriptMetaParts(transcript: TerminalTranscript): string[] {
  const parts: string[] = [];
  if (transcript.cli) parts.push(`CLI ${transcript.cli}`);
  if (transcript.model) parts.push(transcript.provider ? `${transcript.provider}/${transcript.model}` : transcript.model);
  if (transcript.thinkingLevel) parts.push(`思考 ${transcript.thinkingLevel}`);
  parts.push(`轮次 ${transcript.totals.turns}`);
  parts.push(`Token ${formatTokenCount(transcript.totals.totalTokens)}`);
  parts.push(`费用 ${formatCostUsd(transcript.totals.costUsd)}`);
  return parts;
}

export function toolDurationLabel(tool: TranscriptToolEntry): string {
  if (typeof tool.durationMs === "number") return formatDurationMs(tool.durationMs);
  return tool.pending ? "进行中" : "";
}

export function toolArgumentsSummary(tool: TranscriptToolEntry): string {
  return tool.argsSummary || tool.toolName;
}

export function compactionLabel(tokensBefore: number | null): string {
  return tokensBefore !== null ? `上下文压缩分界 · 压缩前 ${formatTokenCount(tokensBefore)} tokens` : "上下文压缩分界";
}
