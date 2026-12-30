import { closeSync, openSync, readSync, statSync } from "node:fs";
import type {
  BoardTranscript, BoardTranscriptToolEntry,
  BoardTranscriptTotals, TranscriptLimits,
} from "./transcript-types.js";
import {
  TRANSCRIPT_MAX_FILE_BYTES, TRANSCRIPT_MAX_TEXT_CHARS,
  TRANSCRIPT_MAX_THINKING_CHARS, TRANSCRIPT_MAX_TOOL_ARGS_CHARS, TRANSCRIPT_MAX_TOOL_OUTPUT_CHARS,
  TRANSCRIPT_HEAD_BYTES, clampTranscriptLimit, emptyTranscript, truncateTranscriptText,
} from "./transcript-types.js";

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function finiteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function timestampString(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim()) return value;
  if (typeof value === "number" && Number.isFinite(value)) {
    try { return new Date(value).toISOString(); } catch { return undefined; }
  }
  return undefined;
}

function contentText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  const parts: string[] = [];
  for (const block of content) {
    if (typeof block === "string") {
      parts.push(block);
      continue;
    }
    if (!isRecord(block)) continue;
    if (block.type === "text" && typeof block.text === "string") parts.push(block.text);
    else if (block.type === "image") parts.push("[image]");
  }
  return parts.join("\n");
}

function contentThinking(content: unknown): string {
  if (!Array.isArray(content)) return "";
  const parts: string[] = [];
  for (const block of content) {
    if (!isRecord(block)) continue;
    if (block.type === "thinking" && typeof block.thinking === "string") parts.push(block.thinking);
    else if (block.type === "thinking" && typeof block.text === "string") parts.push(block.text);
  }
  return parts.join("\n");
}

function contentToolCalls(content: unknown): Array<{ id: string; name: string; args: unknown }> {
  if (!Array.isArray(content)) return [];
  const calls: Array<{ id: string; name: string; args: unknown }> = [];
  for (const block of content) {
    if (!isRecord(block)) continue;
    if (block.type !== "toolCall" && block.type !== "tool_call" && block.type !== "tool_use") continue;
    const id = typeof block.id === "string" && block.id ? block.id : typeof block.toolCallId === "string" && block.toolCallId ? block.toolCallId : "";
    const name = typeof block.name === "string" && block.name ? block.name : typeof block.toolName === "string" && block.toolName ? block.toolName : "tool";
    const args = block.arguments ?? block.input ?? block.args ?? {};
    calls.push({ id, name, args });
  }
  return calls;
}

export function summarizeToolArguments(toolName: string, args: unknown): string {
  const raw = typeof args === "string" ? args : isRecord(args) ? args : null;
  if (raw && typeof raw === "object") {
    const preferredKeys = [
      "command", "cmd", "path", "file_path", "filePath", "file", "pattern", "query", "url", "target", "title", "message", "prompt",
    ];
    for (const key of preferredKeys) {
      const value = raw[key];
      if (typeof value === "string" && value.trim()) return truncateTranscriptText(value.trim().replace(/\s+/g, " "), 120).text;
      if (Array.isArray(value) && value.length && value.every(entry => typeof entry === "string")) {
        return truncateTranscriptText(value.join(" ").replace(/\s+/g, " "), 120).text;
      }
    }
    for (const [key, value] of Object.entries(raw)) {
      if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
        return truncateTranscriptText(`${key}=${String(value)}`.replace(/\s+/g, " "), 120).text;
      }
    }
  }
  if (typeof raw === "string" && raw.trim()) return truncateTranscriptText(raw.trim().replace(/\s+/g, " "), 120).text;
  return toolName;
}

function argumentsText(args: unknown): { text: string; truncated: boolean } {
  let text: string;
  if (typeof args === "string") text = args;
  else {
    try { text = JSON.stringify(args ?? {}, null, 2); } catch { text = String(args ?? ""); }
  }
  return truncateTranscriptText(text, TRANSCRIPT_MAX_TOOL_ARGS_CHARS);
}

function addUsage(totals: BoardTranscriptTotals, usage: unknown): void {
  if (!isRecord(usage)) return;
  const input = finiteNumber(usage.input) ?? finiteNumber(usage.inputTokens) ?? finiteNumber(usage.input_tokens) ?? 0;
  const output = finiteNumber(usage.output) ?? finiteNumber(usage.outputTokens) ?? finiteNumber(usage.output_tokens) ?? 0;
  const cacheRead = finiteNumber(usage.cacheRead) ?? finiteNumber(usage.cacheReadTokens) ?? finiteNumber(usage.cache_read) ?? 0;
  const cacheWrite = finiteNumber(usage.cacheWrite) ?? finiteNumber(usage.cacheWriteTokens) ?? finiteNumber(usage.cache_write) ?? 0;
  const total = finiteNumber(usage.totalTokens) ?? finiteNumber(usage.total_tokens) ?? (input + output + cacheRead + cacheWrite);
  totals.inputTokens += input;
  totals.outputTokens += output;
  totals.cacheReadTokens += cacheRead;
  totals.totalTokens += total;
  let cost = 0;
  if (typeof usage.cost === "number" && Number.isFinite(usage.cost)) {
    cost = usage.cost;
  } else if (isRecord(usage.cost)) {
    const totalCost = finiteNumber(usage.cost.total);
    if (totalCost !== null) cost = totalCost;
    else {
      for (const value of Object.values(usage.cost)) {
        const numeric = finiteNumber(value);
        if (numeric !== null) cost += numeric;
      }
    }
  } else if (finiteNumber(usage.costUsd) !== null) {
    cost = finiteNumber(usage.costUsd) ?? 0;
  }
  totals.costUsd += cost;
}

function parseEntryLine(parsed: Record<string, unknown>, state: {
  transcript: BoardTranscript;
  toolIndex: Map<string, BoardTranscriptToolEntry>;
  toolCounter: number;
  sawAny: boolean;
}): void {
  const transcript = state.transcript;
  const type = typeof parsed.type === "string" ? parsed.type : "";
  if (type === "session") {
    state.sawAny = true;
    if (typeof parsed.id === "string") transcript.sessionId = parsed.id;
    if (typeof parsed.cwd === "string") transcript.cwd = parsed.cwd;
    if (typeof parsed.provider === "string") transcript.provider = parsed.provider;
    if (typeof parsed.modelId === "string") transcript.model = parsed.modelId;
    else if (typeof parsed.model === "string") transcript.model = parsed.model;
    if (typeof parsed.thinkingLevel === "string") transcript.thinkingLevel = parsed.thinkingLevel;
    return;
  }
  if (type === "model_change") {
    state.sawAny = true;
    if (typeof parsed.provider === "string" && parsed.provider) transcript.provider = parsed.provider;
    const model = typeof parsed.modelId === "string" ? parsed.modelId : typeof parsed.model === "string" ? parsed.model : null;
    if (model) transcript.model = model;
    return;
  }
  if (type === "thinking_level_change") {
    state.sawAny = true;
    const level = typeof parsed.thinkingLevel === "string"
      ? parsed.thinkingLevel
      : typeof parsed.level === "string" ? parsed.level : null;
    if (level) transcript.thinkingLevel = level;
    return;
  }
  if (type === "compaction") {
    state.sawAny = true;
    const summary = truncateTranscriptText(typeof parsed.summary === "string" ? parsed.summary : "", TRANSCRIPT_MAX_TEXT_CHARS);
    if (summary.truncated) transcript.truncated = true;
    const tokensBefore = finiteNumber(parsed.tokensBefore) ?? finiteNumber(parsed.tokens_before);
    transcript.entries.push({
      kind: "compaction",
      summary: summary.text,
      tokensBefore,
      ...(timestampString(parsed.timestamp) ? { timestamp: timestampString(parsed.timestamp) } : {}),
      ...(summary.truncated ? { truncated: true } : {}),
    });
    return;
  }
  if (type !== "message") return;
  const message = isRecord(parsed.message) ? parsed.message : null;
  if (!message) return;
  const role = typeof message.role === "string" ? message.role : "";
  if (role === "system") return;
  state.sawAny = true;
  const timestamp = timestampString(message.timestamp) ?? timestampString(parsed.timestamp);
  const content = message.content;
  if (role === "user") {
    const text = truncateTranscriptText(contentText(content), TRANSCRIPT_MAX_TEXT_CHARS);
    if (text.truncated) transcript.truncated = true;
    transcript.totals.turns += 1;
    transcript.entries.push({
      kind: "user",
      text: text.text,
      ...(timestamp ? { timestamp } : {}),
      ...(text.truncated ? { truncated: true } : {}),
    });
    return;
  }
  if (role === "assistant") {
    if (typeof message.provider === "string" && message.provider) transcript.provider = message.provider;
    if (typeof message.model === "string" && message.model) transcript.model = message.model;
    const text = truncateTranscriptText(contentText(content), TRANSCRIPT_MAX_TEXT_CHARS);
    const thinking = truncateTranscriptText(contentThinking(content), TRANSCRIPT_MAX_THINKING_CHARS);
    const truncated = text.truncated || thinking.truncated;
    if (truncated) transcript.truncated = true;
    const durationMs = finiteNumber(message.durationMs) ?? finiteNumber(parsed.durationMs);
    addUsage(transcript.totals, message.usage);
    if (isRecord(message.usage) && message.usage.cost === undefined && message.cost !== undefined) {
      addUsage(transcript.totals, { cost: message.cost });
    } else if (!isRecord(message.usage) && message.cost !== undefined) {
      addUsage(transcript.totals, { cost: message.cost });
    }
    if (text.text || thinking.text) {
      transcript.entries.push({
        kind: "assistant",
        text: text.text,
        thinking: thinking.text,
        ...(timestamp ? { timestamp } : {}),
        model: transcript.model,
        provider: transcript.provider,
        durationMs,
        ...(truncated ? { truncated: true } : {}),
      });
    }
    for (const call of contentToolCalls(content)) {
      state.toolCounter += 1;
      const id = call.id || `call-${state.toolCounter}`;
      const args = argumentsText(call.args);
      if (args.truncated) transcript.truncated = true;
      const entry: BoardTranscriptToolEntry = {
        kind: "tool",
        toolCallId: id,
        toolName: call.name,
        arguments: args.text,
        argsSummary: summarizeToolArguments(call.name, call.args),
        output: "",
        isError: false,
        durationMs: null,
        ...(timestamp ? { timestamp } : {}),
        pending: true,
        truncated: args.truncated,
      };
      transcript.entries.push(entry);
      state.toolIndex.set(id, entry);
    }
    return;
  }
  if (role === "toolResult" || role === "tool_result" || role === "tool") {
    const toolCallId = typeof message.toolCallId === "string"
      ? message.toolCallId
      : typeof message.tool_call_id === "string" ? message.tool_call_id : "";
    const toolName = typeof message.toolName === "string" && message.toolName
      ? message.toolName
      : typeof message.tool_name === "string" && message.tool_name ? message.tool_name : "tool";
    const isError = message.isError === true || message.is_error === true;
    const durationMs = finiteNumber(message.durationMs) ?? finiteNumber(message.duration_ms) ?? finiteNumber(parsed.durationMs);
    const output = truncateTranscriptText(contentText(content), TRANSCRIPT_MAX_TOOL_OUTPUT_CHARS);
    if (output.truncated) transcript.truncated = true;
    const existing = toolCallId ? state.toolIndex.get(toolCallId) : undefined;
    if (existing) {
      existing.toolName = toolName !== "tool" ? toolName : existing.toolName;
      existing.output = output.text;
      existing.isError = isError;
      existing.durationMs = durationMs;
      existing.pending = false;
      existing.truncated = existing.truncated || output.truncated;
    } else {
      const entry: BoardTranscriptToolEntry = {
        kind: "tool",
        toolCallId: toolCallId || `result-${state.toolCounter + 1}`,
        toolName,
        arguments: "",
        argsSummary: toolName,
        output: output.text,
        isError,
        durationMs,
        ...(timestamp ? { timestamp } : {}),
        pending: false,
        truncated: output.truncated,
      };
      transcript.entries.push(entry);
      if (entry.toolCallId) state.toolIndex.set(entry.toolCallId, entry);
    }
  }
}

export function parsePiTranscript(content: string, options: TranscriptLimits = {}): BoardTranscript {
  const limit = clampTranscriptLimit(options.limit);
  const transcript = emptyTranscript({ available: false, cli: "pi" });
  const state = {
    transcript,
    toolIndex: new Map<string, BoardTranscriptToolEntry>(),
    toolCounter: 0,
    sawAny: false,
  };
  for (const line of String(content ?? "").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    let parsed: unknown;
    try { parsed = JSON.parse(trimmed); } catch { continue; }
    if (!isRecord(parsed)) continue;
    try { parseEntryLine(parsed, state); } catch { /* tolerate malformed entries */ }
  }
  transcript.available = state.sawAny;
  transcript.totals.costUsd = Math.round(transcript.totals.costUsd * 1e6) / 1e6;
  if (transcript.entries.length > limit) {
    transcript.entries = transcript.entries.slice(-limit);
    transcript.truncated = true;
  }
  return transcript;
}

export function readPiTranscriptFile(filePath: string, options: TranscriptLimits = {}): BoardTranscript {
  const stat = statSync(filePath);
  if (!stat.isFile()) return emptyTranscript({ cli: "pi" });
  let content = "";
  let fileTruncated = false;
  if (stat.size <= TRANSCRIPT_MAX_FILE_BYTES) {
    content = readBounded(filePath, 0, stat.size);
  } else {
    const head = readBounded(filePath, 0, Math.min(TRANSCRIPT_HEAD_BYTES, stat.size));
    const tailOffset = Math.max(0, stat.size - TRANSCRIPT_MAX_FILE_BYTES);
    const tail = readBounded(filePath, tailOffset, Math.min(TRANSCRIPT_MAX_FILE_BYTES, stat.size - tailOffset));
    const newline = tail.indexOf("\n");
    const tailAligned = newline >= 0 ? tail.slice(newline + 1) : tail;
    content = `${head}\n${tailAligned}`;
    fileTruncated = true;
  }
  const transcript = parsePiTranscript(content, options);
  if (fileTruncated) transcript.truncated = true;
  return transcript;
}

export function piSessionTaskId(filePath: string): string | null {
  const head = readBounded(filePath, 0, Math.min(statSync(filePath).size, TRANSCRIPT_HEAD_BYTES));
  for (const line of head.split(/\r?\n/)) {
    let parsed: unknown;
    try { parsed = JSON.parse(line); } catch { continue; }
    if (!isRecord(parsed) || parsed.type !== "message" || !isRecord(parsed.message)) continue;
    if (parsed.message.role !== "user") continue;
    const first = contentText(parsed.message.content).trimStart();
    return /^\[TASK\]\s+(?:scope=[^|]+\|\s*)?task_id=([\w.-]+)(?=\s*\||$)/.exec(first)?.[1] ?? null;
  }
  return null;
}

function readBounded(filePath: string, offset: number, length: number): string {
  if (length <= 0) return "";
  const fd = openSync(filePath, "r");
  try {
    const buffer = Buffer.allocUnsafe(length);
    let total = 0;
    while (total < length) {
      const read = readSync(fd, buffer, total, length - total, offset + total);
      if (read <= 0) break;
      total += read;
    }
    return buffer.subarray(0, total).toString("utf8");
  } finally {
    closeSync(fd);
  }
}
