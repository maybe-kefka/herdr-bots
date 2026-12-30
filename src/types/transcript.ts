// Shared by standalone adapters and the Board.

export const TRANSCRIPT_DEFAULT_LIMIT = 60;
export const TRANSCRIPT_MAX_LIMIT = 200;
export const TRANSCRIPT_MAX_TEXT_CHARS = 24_000;
export const TRANSCRIPT_MAX_THINKING_CHARS = 12_000;
export const TRANSCRIPT_MAX_TOOL_OUTPUT_CHARS = 16_000;
export const TRANSCRIPT_MAX_TOOL_ARGS_CHARS = 8_000;
export const TRANSCRIPT_MAX_FILE_BYTES = 8 * 1024 * 1024;
export const TRANSCRIPT_HEAD_BYTES = 128 * 1024;

export interface CanonicalTranscriptTotals {
  turns: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  totalTokens: number;
  costUsd: number;
}

export interface CanonicalTranscriptToolEntry {
  kind: "tool";
  /** A result without a matching call in the same inbound turn. */
  orphan?: boolean;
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

export interface CanonicalTranscriptUserEntry {
  kind: "user";
  /** A malformed or incomplete inbound record closes the current task boundary. */
  source?: "user" | "system" | "unknown";
  text: string;
  timestamp?: string;
  truncated?: boolean;
}

export interface CanonicalTranscriptAssistantEntry {
  kind: "assistant";
  text: string;
  thinking: string;
  timestamp?: string;
  model?: string | null;
  provider?: string | null;
  durationMs?: number | null;
  truncated?: boolean;
}

export interface CanonicalTranscriptCompactionEntry {
  kind: "compaction";
  summary: string;
  tokensBefore: number | null;
  timestamp?: string;
  truncated?: boolean;
}

export type CanonicalTranscriptEntry =
  | CanonicalTranscriptUserEntry
  | CanonicalTranscriptAssistantEntry
  | CanonicalTranscriptToolEntry
  | CanonicalTranscriptCompactionEntry;

export interface CanonicalTranscript {
  available: boolean;
  cli: string | null;
  sessionId: string | null;
  model: string | null;
  provider: string | null;
  thinkingLevel: string | null;
  cwd: string | null;
  totals: CanonicalTranscriptTotals;
  truncated: boolean;
  entries: CanonicalTranscriptEntry[];
}

export interface TranscriptLimits {
  limit?: number;
}

export function emptyTranscript(overrides: Partial<CanonicalTranscript> = {}): CanonicalTranscript {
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
