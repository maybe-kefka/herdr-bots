// Pi 会话记录摘要类型与常量。

export const TRANSCRIPT_DEFAULT_LIMIT = 60;
export const TRANSCRIPT_MAX_LIMIT = 200;
export const TRANSCRIPT_MAX_TEXT_CHARS = 24_000;
export const TRANSCRIPT_MAX_THINKING_CHARS = 12_000;
export const TRANSCRIPT_MAX_TOOL_OUTPUT_CHARS = 16_000;
export const TRANSCRIPT_MAX_TOOL_ARGS_CHARS = 8_000;
export const TRANSCRIPT_MAX_FILE_BYTES = 8 * 1024 * 1024;
export const TRANSCRIPT_HEAD_BYTES = 128 * 1024;

export interface BoardTranscriptTotals {
  turns: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  totalTokens: number;
  costUsd: number;
}

export interface BoardTranscriptToolEntry {
  kind: "tool";
  toolCallId: string;
  toolName: string;
  arguments: string;
  argsSummary: string;
  output: string;
  isError: boolean;
  durationMs: number | null;
  timestamp?: string;
  pending: boolean;
  truncated: boolean;
}

export interface BoardTranscriptUserEntry {
  kind: "user";
  text: string;
  timestamp?: string;
  truncated?: boolean;
}

export interface BoardTranscriptAssistantEntry {
  kind: "assistant";
  text: string;
  thinking: string;
  timestamp?: string;
  model?: string | null;
  provider?: string | null;
  durationMs?: number | null;
  truncated?: boolean;
}

export interface BoardTranscriptCompactionEntry {
  kind: "compaction";
  summary: string;
  tokensBefore: number | null;
  timestamp?: string;
  truncated?: boolean;
}

export type BoardTranscriptEntry =
  | BoardTranscriptUserEntry
  | BoardTranscriptAssistantEntry
  | BoardTranscriptToolEntry
  | BoardTranscriptCompactionEntry;

export interface BoardTranscript {
  available: boolean;
  cli: "pi" | null;
  sessionId: string | null;
  model: string | null;
  provider: string | null;
  thinkingLevel: string | null;
  cwd: string | null;
  totals: BoardTranscriptTotals;
  truncated: boolean;
  entries: BoardTranscriptEntry[];
}

export interface TranscriptLimits {
  limit?: number;
}

export function emptyTranscript(overrides: Partial<BoardTranscript> = {}): BoardTranscript {
  return {
    available: false,
    cli: null,
    sessionId: null,
    model: null,
    provider: null,
    thinkingLevel: null,
    cwd: null,
    totals: {
      turns: 0,
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      totalTokens: 0,
      costUsd: 0,
    },
    truncated: false,
    entries: [],
    ...overrides,
  };
}

export function clampTranscriptLimit(raw: unknown): number {
  const numeric = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() ? Number(raw) : NaN;
  if (!Number.isFinite(numeric)) return TRANSCRIPT_DEFAULT_LIMIT;
  return Math.max(1, Math.min(TRANSCRIPT_MAX_LIMIT, Math.floor(numeric)));
}

export function truncateTranscriptText(value: unknown, max: number): { text: string; truncated: boolean } {
  const text = typeof value === "string" ? value : value === undefined || value === null ? "" : String(value);
  if (text.length <= max) return { text, truncated: false };
  const marker = "\n…（已截断）";
  const keep = Math.max(0, max - marker.length);
  return { text: `${text.slice(0, keep)}${marker}`, truncated: true };
}

