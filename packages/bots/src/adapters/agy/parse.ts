import type { CanonicalTranscript, CanonicalTranscriptEntry, CanonicalTranscriptToolEntry, SessionParseInput } from "../../types.js";
import {
  clampTranscriptLimit, emptyTranscript, TRANSCRIPT_MAX_TEXT_CHARS, TRANSCRIPT_MAX_THINKING_CHARS,
  TRANSCRIPT_MAX_TOOL_ARGS_CHARS, TRANSCRIPT_MAX_TOOL_OUTPUT_CHARS, truncateTranscriptText,
} from "../../types/transcript.js";

type Step = Record<string, unknown>;

function record(value: unknown): value is Step {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stepFrom(line: string): Step | null {
  try {
    const value: unknown = JSON.parse(line);
    return record(value) && Number.isSafeInteger(value.step_index) && Number(value.step_index) >= 0 ? value : null;
  } catch {
    return null;
  }
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function timestamp(step: Step) {
  const value = text(step.created_at);
  return Number.isFinite(Date.parse(value)) ? { timestamp: value } : {};
}

function cut(step: Step): boolean {
  return step.truncated_fields !== undefined && (!Array.isArray(step.truncated_fields) || step.truncated_fields.length > 0);
}

function tokens(value: unknown) {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : 0;
}

function planner(step: Step, transcript: CanonicalTranscript) {
  const { totals } = transcript;
  const input = tokens(step.input_tokens);
  const output = tokens(step.output_tokens);
  const cached = tokens(step.cache_read_tokens);
  totals.inputTokens += input;
  totals.outputTokens += output;
  totals.cacheReadTokens += cached;
  totals.totalTokens += input + output + cached;
  transcript.model = text(step.model) || transcript.model;
  const content = truncateTranscriptText(text(step.content) || text(step.text), TRANSCRIPT_MAX_TEXT_CHARS);
  const thinking = truncateTranscriptText(text(step.thinking), TRANSCRIPT_MAX_THINKING_CHARS);
  if (content.text || thinking.text) {
    transcript.entries.push({
      kind: "assistant", text: content.text, thinking: thinking.text, ...timestamp(step), model: text(step.model) || null,
      ...(content.truncated || thinking.truncated || cut(step) ? { truncated: true } : {}),
    });
  }
}

function toolCalls(step: Step, transcript: CanonicalTranscript, limit: number) {
  // AGY emits one GENERIC step per call in order, without a call ID. Keep the original offsets.
  const pending = new Map<number, CanonicalTranscriptToolEntry>();
  if (!Array.isArray(step.tool_calls)) return pending;
  const calls = step.tool_calls;
  if (calls.length > limit) transcript.truncated = true;
  for (let index = Math.max(0, calls.length - limit); index < calls.length; index++) {
    const call = calls[index];
    if (!record(call) || !text(call.name)) continue;
    const args = record(call.args) ? call.args : {};
    const serialized = truncateTranscriptText(JSON.stringify(args), TRANSCRIPT_MAX_TOOL_ARGS_CHARS);
    const summary = text(args.CommandLine) || text(args.AbsolutePath) || serialized.text;
    const tool: CanonicalTranscriptToolEntry = {
      kind: "tool", toolCallId: `agy-${step.step_index}-${index}`, toolName: text(call.name).slice(0, 256),
      arguments: serialized.text, argsSummary: truncateTranscriptText(summary, 240).text,
      output: "", pending: true, isError: false, durationMs: null, ...timestamp(step),
      truncated: serialized.truncated || cut(step),
    };
    pending.set(Number(step.step_index) + index + 1, tool);
    transcript.entries.push(tool);
  }
  return pending;
}

function completeTool(step: Step, tool: CanonicalTranscriptToolEntry) {
  const exit = Number.isSafeInteger(step.exit_code) ? step.exit_code : null;
  const status = text(step.status);
  tool.pending = status === "RUNNING" || status === "PENDING";
  tool.isError = !!step.error || (exit !== null && exit !== 0) || (!tool.pending && status !== "DONE");
  const elapsed = Date.parse(text(step.created_at)) - Date.parse(tool.timestamp ?? "");
  if (!tool.pending && elapsed >= 0) tool.durationMs = elapsed;
  const output = [status, exit === null ? "" : `exit_code=${exit}`, text(step.error), text(step.content)].filter(Boolean);
  const result = truncateTranscriptText(output.join("\n"), TRANSCRIPT_MAX_TOOL_OUTPUT_CHARS);
  tool.output = result.text;
  tool.truncated ||= result.truncated || cut(step);
}

function boundary(step: Step): CanonicalTranscriptEntry {
  let content = text(step.content);
  if (step.type === "CHECKPOINT") {
    const summary = truncateTranscriptText(content, TRANSCRIPT_MAX_TEXT_CHARS);
    return { kind: "compaction", summary: summary.text, tokensBefore: null, ...timestamp(step),
      ...(summary.truncated || cut(step) ? { truncated: true } : {}) };
  }
  const user = step.type === "USER_INPUT";
  if (user && content.startsWith("<USER_REQUEST>")) {
    // Only the request is inbound. The native metadata suffix can include unrelated workspace context.
    const parts = content.slice("<USER_REQUEST>".length).split("</USER_REQUEST>");
    content = parts.length === 2 && (!parts[1].trim() || parts[1].trim().startsWith("<ADDITIONAL_METADATA>"))
      ? parts[0].trim() : "";
  }
  const validSource = user ? step.source === "USER_EXPLICIT"
    : step.type === "SYSTEM_MESSAGE" && (step.source === "SYSTEM" || step.source === "SYSTEM_SDK");
  if (!content || !validSource || step.status !== "DONE") return { kind: "user", source: "unknown", text: "" };
  const request = truncateTranscriptText(content, TRANSCRIPT_MAX_TEXT_CHARS);
  return { kind: "user", source: user ? "user" : "system", text: request.text, ...timestamp(step),
    ...(request.truncated || cut(step) ? { truncated: true } : {}) };
}

export function parseAgySteps({ file, terminal, limit }: SessionParseInput, sessionId: string) {
  const transcript = emptyTranscript({ cli: "agy", available: true, sessionId, cwd: terminal.cwd, truncated: file.truncated });
  const { entries } = transcript;
  const maximum = clampTranscriptLimit(limit);
  let expected: number | null = null;
  let pending = new Map<number, CanonicalTranscriptToolEntry>();
  for (const line of file.body.trimEnd().split("\n")) {
    const step = stepFrom(line);
    if (!step || (expected !== null && step.step_index !== expected)) {
      pending.clear();
      entries.push({ kind: "user", source: "unknown", text: "" });
    }
    expected = step ? Number(step.step_index) + 1 : null;
    if (step?.type === "PLANNER_RESPONSE" && step.source === "MODEL") {
      planner(step, transcript);
      pending = toolCalls(step, transcript, maximum);
    } else if (step?.type === "GENERIC" && step.source === "MODEL") {
      const tool = pending.get(Number(step.step_index));
      if (tool) completeTool(step, tool);
      else entries.push({ kind: "user", source: "unknown", text: "" });
    } else if (step) {
      pending.clear();
      if (step.type === "USER_INPUT") transcript.totals.turns++;
      entries.push(boundary(step));
    }
    if (entries.length > maximum) {
      transcript.truncated = true;
      entries.splice(0, entries.length - maximum);
    }
  }
  transcript.truncated ||= entries.some(entry => entry.truncated);
  return transcript;
}
