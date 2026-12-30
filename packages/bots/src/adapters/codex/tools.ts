import type { CanonicalTranscriptToolEntry } from "../../types.js";
import { TRANSCRIPT_MAX_TOOL_ARGS_CHARS, TRANSCRIPT_MAX_TOOL_OUTPUT_CHARS, truncateTranscriptText } from "../../types/transcript.js";
import { fields, type Fields } from "./jsonl.js";

function structured(value: unknown): unknown {
  if (typeof value !== "string") return value;
  try { return JSON.parse(value); } catch { return value; }
}

function summary(raw: string, name: string): string {
  const args = structured(raw);
  const value = fields(args) ? args.cmd ?? args.command ?? args.path ?? args.query : null;
  const text = Array.isArray(value) ? value.join(" ") : typeof value === "string" ? value : raw;
  return truncateTranscriptText(text.trim().replace(/\s+/g, " ") || name, 120).text;
}

export function toolCall(payload: Fields, timestamp?: string): CanonicalTranscriptToolEntry | null {
  const { call_id, name } = payload;
  if (typeof call_id !== "string" || !call_id || typeof name !== "string" || !name) return null;
  const value = payload.type === "custom_tool_call" ? payload.input : payload.arguments;
  const raw = typeof value === "string" ? value : JSON.stringify(value ?? {});
  const args = truncateTranscriptText(raw, TRANSCRIPT_MAX_TOOL_ARGS_CHARS);
  return {
    kind: "tool", toolCallId: call_id, toolName: name, arguments: args.text, argsSummary: summary(raw, name),
    timestamp, output: "", isError: false, pending: true, durationMs: null, truncated: args.truncated,
  };
}

function outputText(value: unknown): string {
  if (typeof value === "string") return value;
  if (!Array.isArray(value)) return "";
  return value.flatMap(part => fields(part) && typeof part.text === "string" ? [part.text] : []).join("\n");
}

export function finishTool(entry: CanonicalTranscriptToolEntry, payload: Fields, timestamp?: string) {
  const result = structured(payload.output);
  const wrapped = fields(result) && fields(result.metadata);
  const meta = wrapped && fields(result.metadata) ? result.metadata : payload;
  const raw = outputText(wrapped ? result.output : payload.output);
  const code = meta.exit_code ?? /^Process exited with code (-?\d+)\b/m.exec(raw)?.[1];
  const output = truncateTranscriptText(raw, TRANSCRIPT_MAX_TOOL_OUTPUT_CHARS);
  const elapsed = Date.parse(timestamp ?? "") - Date.parse(entry.timestamp ?? "");
  const duration = typeof meta.duration_seconds === "number" ? Math.round(meta.duration_seconds * 1000) : elapsed;
  entry.durationMs = Number.isSafeInteger(duration) && duration >= 0 ? duration : null;
  entry.isError = payload.is_error === true || payload.status === "failed" ||
    (code !== null && code !== undefined && Number(code) !== 0);
  entry.output = output.text;
  entry.truncated ||= output.truncated;
  entry.pending = false;
}
