import type { BoardTranscript, BoardTranscriptEntry } from "./transcript-types.js";
import {
  TRANSCRIPT_MAX_TEXT_CHARS, TRANSCRIPT_MAX_THINKING_CHARS, TRANSCRIPT_MAX_TOOL_ARGS_CHARS,
  TRANSCRIPT_MAX_TOOL_OUTPUT_CHARS, truncateTranscriptText,
} from "@herdr-bots/bots/types";

// Workspace adapters are JavaScript. Project the public shape explicitly so a spread of a
// SessionFile or extra parser state cannot make it into either HTTP response or a delta.
function metadata(value: string | undefined | null) {
  return typeof value === "string" ? truncateTranscriptText(value, 1024).text : null;
}

function numeric(value: number | undefined | null) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function publicEntry(entry: BoardTranscriptEntry): BoardTranscriptEntry {
  const timestamp = metadata(entry.timestamp) ?? undefined;
  let truncated = entry.truncated === true;
  function text(value: string, max = TRANSCRIPT_MAX_TEXT_CHARS) {
    if (typeof value !== "string") throw new Error("Invalid transcript field");
    const result = truncateTranscriptText(value, max);
    truncated ||= result.truncated;
    return result.text;
  }
  switch (entry.kind) {
    case "user": {
      const source = entry.source ?? "user";
      if (source !== "user" && source !== "system") return { kind: "user", source: "unknown", text: "" };
      return { kind: "user", source, timestamp, text: text(entry.text), truncated };
    }
    case "assistant":
      return {
        kind: "assistant", timestamp, text: text(entry.text), thinking: text(entry.thinking, TRANSCRIPT_MAX_THINKING_CHARS),
        model: metadata(entry.model) ?? undefined, provider: metadata(entry.provider) ?? undefined,
        durationMs: numeric(entry.durationMs) ?? undefined, truncated: truncated || undefined,
      };
    case "tool":
      return {
        kind: "tool", timestamp, toolCallId: text(entry.toolCallId, 1024), toolName: text(entry.toolName, 256),
        arguments: text(entry.arguments, TRANSCRIPT_MAX_TOOL_ARGS_CHARS), argsSummary: text(entry.argsSummary, 256),
        output: text(entry.output, TRANSCRIPT_MAX_TOOL_OUTPUT_CHARS), durationMs: numeric(entry.durationMs),
        isError: entry.isError === true, pending: entry.pending === true, orphan: entry.orphan === true, truncated,
      };
    case "compaction":
      return { kind: "compaction", timestamp, summary: text(entry.summary), tokensBefore: numeric(entry.tokensBefore), truncated };
    default: throw new Error("Unknown transcript entry");
  }
}

export function publicTranscript(source: BoardTranscript, limit: number): BoardTranscript {
  const entries = source.entries.slice(-limit).map(publicEntry);
  const { totals } = source;
  return {
    available: true, cli: source.cli, sessionId: metadata(source.sessionId), model: metadata(source.model),
    provider: metadata(source.provider), thinkingLevel: metadata(source.thinkingLevel), cwd: metadata(source.cwd),
    totals: {
      turns: numeric(totals.turns) ?? 0, inputTokens: numeric(totals.inputTokens) ?? 0,
      outputTokens: numeric(totals.outputTokens) ?? 0, cacheReadTokens: numeric(totals.cacheReadTokens) ?? 0,
      totalTokens: numeric(totals.totalTokens) ?? 0, costUsd: numeric(totals.costUsd) ?? 0,
    },
    truncated: source.truncated === true || source.entries.length > limit || entries.some(entry => entry.truncated), entries,
  };
}
