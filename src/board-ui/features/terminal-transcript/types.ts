export interface TranscriptTotals {
  turns: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  totalTokens: number;
  costUsd: number;
}

export interface TranscriptUserEntry {
  kind: "user";
  text: string;
  timestamp?: string;
  truncated?: boolean;
}

export interface TranscriptAssistantEntry {
  kind: "assistant";
  text: string;
  thinking: string;
  timestamp?: string;
  model?: string | null;
  provider?: string | null;
  durationMs?: number | null;
  truncated?: boolean;
}

export interface TranscriptToolEntry {
  kind: "tool";
  toolCallId: string;
  toolName: string;
  arguments: string;
  argsSummary: string;
  output: string;
  isError: boolean;
  durationMs: number | null;
  timestamp?: string;
  pending?: boolean;
  truncated?: boolean;
}

export interface TranscriptCompactionEntry {
  kind: "compaction";
  summary: string;
  tokensBefore: number | null;
  timestamp?: string;
  truncated?: boolean;
}

export type TranscriptEntry =
  | TranscriptUserEntry
  | TranscriptAssistantEntry
  | TranscriptToolEntry
  | TranscriptCompactionEntry;

export interface TerminalTranscript {
  available: boolean;
  cli: "pi" | null;
  sessionId: string | null;
  model: string | null;
  provider: string | null;
  thinkingLevel: string | null;
  cwd: string | null;
  totals: TranscriptTotals;
  truncated: boolean;
  entries: TranscriptEntry[];
}

export const EMPTY_TOTALS: TranscriptTotals = {
  turns: 0,
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  totalTokens: 0,
  costUsd: 0,
};
