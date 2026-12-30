import type { CanonicalTranscript, CanonicalTranscriptEntry, CanonicalTranscriptToolEntry, SessionParseInput } from "../../types.js";
import {
  clampTranscriptLimit, emptyTranscript, TRANSCRIPT_MAX_TEXT_CHARS, TRANSCRIPT_MAX_THINKING_CHARS, truncateTranscriptText,
} from "../../types/transcript.js";
import { decode, fields, type Fields } from "./jsonl.js";
import { finishTool, toolCall } from "./tools.js";

type MessageRole = "user" | "system" | "assistant" | "reasoning" | "unknown";

function content(value: unknown): string {
  if (typeof value === "string") return value;
  if (!Array.isArray(value)) return "";
  const parts: string[] = [];
  for (const block of value) {
    if (typeof block === "string") parts.push(block);
    else if (fields(block) && typeof block.text === "string" && typeof block.type === "string"
      && ["text", "Text", "input_text", "output_text", "summary_text", "reasoning_text"].includes(block.type)) {
      parts.push(block.text);
    } else return "";
  }
  return parts.join("\n");
}

function count(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function usage(transcript: CanonicalTranscript, value: unknown) {
  if (!fields(value)) return;
  // Both token_count and token_usage_record report a running total.
  const totals = transcript.totals;
  totals.inputTokens = count(value.input_tokens) ?? totals.inputTokens;
  totals.outputTokens = count(value.output_tokens) ?? totals.outputTokens;
  totals.cacheReadTokens = count(value.cached_input_tokens) ?? totals.cacheReadTokens;
  totals.totalTokens = count(value.total_tokens) ?? (totals.inputTokens + totals.outputTokens);
}

function settings(transcript: CanonicalTranscript, value: Fields) {
  if (typeof value.model === "string") transcript.model = value.model;
  if (typeof value.model_provider_id === "string") transcript.provider = value.model_provider_id;
  if (typeof value.effort === "string") transcript.thinkingLevel = value.effort;
}

export function parseRollout({ file, limit }: SessionParseInput, transcript: CanonicalTranscript): CanonicalTranscript {
  const window = clampTranscriptLimit(limit);
  const { entries } = transcript;
  transcript.truncated = file.truncated;
  let previous: { role: MessageRole; text: string; stream: string } | undefined;
  const calls = new Map<string, { entry: CanonicalTranscriptToolEntry; outputType: string | null }>();
  const seenCalls = new Set<string>();
  let seenMeta = file.truncated;
  let userCount = 0;
  let started = 0;
  let turnId: string | undefined;
  let timestamp: string | undefined;
  let stream = "";
  let needsInbound = false;

  function closeTurn() {
    calls.clear();
    previous = undefined;
    needsInbound = entries.length > 0;
  }

  function compact(payload: Fields) {
    closeTurn();
    const clipped = truncateTranscriptText(content(payload.message), TRANSCRIPT_MAX_TEXT_CHARS);
    append({ kind: "compaction", summary: clipped.text, tokensBefore: count(payload.tokens_before), timestamp, truncated: clipped.truncated });
  }

  function append(entry: CanonicalTranscriptEntry) {
    if (needsInbound) {
      needsInbound = false;
      // An answer with no preceding prompt cannot inherit an earlier task.
      if (entry.kind === "assistant" || entry.kind === "tool") append({ kind: "user", source: "unknown", text: "" });
    }
    if (entry.truncated) transcript.truncated = true;
    entries.push(entry);
    if (entries.length > window) {
      const removed = entries.shift();
      if (removed?.kind === "tool" && calls.get(removed.toolCallId)?.entry === removed) calls.delete(removed.toolCallId);
      transcript.truncated = true;
    }
  }

  function message(role: MessageRole, text: string) {
    // Newer rollouts mirror messages as item_completed, older ones as *_message.
    if (previous && previous.stream !== stream && previous.role === role && previous.text === text) {
      previous = undefined;
      return;
    }
    previous = { role, text, stream };
    const thinking = role === "reasoning";
    const clipped = truncateTranscriptText(text, thinking ? TRANSCRIPT_MAX_THINKING_CHARS : TRANSCRIPT_MAX_TEXT_CHARS);
    if (role === "assistant" || thinking) {
      if (text) append({
        kind: "assistant", text: thinking ? "" : clipped.text, thinking: thinking ? clipped.text : "",
        timestamp, model: transcript.model, provider: transcript.provider, truncated: clipped.truncated,
      });
      return;
    }
    calls.clear();
    if (role === "user" && text) userCount++;
    append({ kind: "user", source: text ? role : "unknown", timestamp, ...clipped });
  }

  function completed(item: unknown) {
    if (!fields(item)) return message("unknown", "");
    switch (item.type) {
      case "UserMessage": return message("user", content(item.content));
      case "AgentMessage": return message("assistant", content(item.content));
      case "Reasoning": return message("reasoning", content(item.summary_text));
      case "ContextCompaction": return compact(item);
      default: closeTurn();
    }
  }

  function event(payload: Fields) {
    switch (payload.type) {
      case "task_started":
        started++;
        turnId = typeof payload.turn_id === "string" ? payload.turn_id : undefined;
        closeTurn();
        return;
      case "thread_settings_applied":
        if (fields(payload.thread_settings)) settings(transcript, payload.thread_settings);
        return;
      case "token_count":
        if (fields(payload.info)) usage(transcript, payload.info.total_token_usage);
        return;
      case "item_completed": return completed(payload.item);
      case "user_message": return message("user", content(payload.message));
      case "system_message": return message("system", content(payload.message));
      case "agent_message": return message("assistant", content(payload.message));
      case "agent_reasoning": return message("reasoning", content(payload.text));
      case "context_compacted": return compact(payload);
      case "task_complete": {
        closeTurn();
        const last = entries.at(-1);
        if (last?.kind === "assistant") last.durationMs = count(payload.duration_ms);
        return;
      }
      case "exec_command_begin":
      case "exec_command_end":
      case "patch_apply_begin":
      case "patch_apply_end":
      case "mcp_tool_call_begin":
      case "mcp_tool_call_end":
      case "agent_reasoning_section_break":
        return;
      default: closeTurn();
    }
  }

  function response(payload: Fields) {
    if (payload.type === "reasoning") return message("reasoning", content(payload.summary) || content(payload.content));
    if (payload.type === "function_call" || payload.type === "custom_tool_call") {
      previous = undefined;
      const entry = toolCall(payload, timestamp);
      if (!entry) return;
      const outputType = seenCalls.has(entry.toolCallId) ? null : `${payload.type}_output`;
      seenCalls.add(entry.toolCallId);
      calls.set(entry.toolCallId, { entry, outputType });
      append(entry);
      return;
    }
    if (payload.type === "function_call_output" || payload.type === "custom_tool_call_output") {
      previous = undefined;
      const call = typeof payload.call_id === "string" && calls.get(payload.call_id);
      if (!call || !call.entry.pending || call.outputType !== payload.type) {
        const last = entries.at(-1);
        if (last && last.kind !== "compaction" && !(last.kind === "user" && last.source === "unknown")) closeTurn();
        return;
      }
      finishTool(call.entry, payload, timestamp);
      transcript.truncated ||= call.entry.truncated;
      return;
    }
    if (payload.type !== "message") return closeTurn();
    const { role } = payload;
    if (role === "developer" && !entries.length) return;
    if (role === "user" || role === "system" || role === "assistant") return message(role, content(payload.content));
    message("unknown", "");
  }

  for (const line of file.body.split(/\r?\n/)) {
    if (!line) continue;
    const record = decode(line);
    timestamp = record?.timestamp;
    if (!record) {
      message("unknown", "");
      continue;
    }
    const { type, payload } = record;
    stream = type;
    switch (type) {
      case "session_meta":
        if (seenMeta || payload.id !== transcript.sessionId || payload.cwd !== transcript.cwd) {
          return emptyTranscript({ cli: "codex" });
        }
        seenMeta = true;
        break;
      case "world_state": break;
      case "compacted": compact(payload); break;
      case "turn_context":
        if (payload.turn_id !== turnId || !turnId) closeTurn();
        turnId = typeof payload.turn_id === "string" ? payload.turn_id : undefined;
        settings(transcript, payload);
        break;
      case "token_usage_record":
        settings(transcript, payload);
        usage(transcript, payload.thread_token_usage);
        break;
      case "event_msg": event(payload); break;
      case "response_item": response(payload); break;
      default: closeTurn();
    }
  }
  transcript.totals.turns = started || userCount;
  return transcript;
}
