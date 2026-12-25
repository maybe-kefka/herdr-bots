import { closeSync, existsSync, openSync, readSync, readdirSync, realpathSync, statSync } from "node:fs";
import { basename, isAbsolute, join, relative, resolve } from "node:path";

export const TRANSCRIPT_DEFAULT_LIMIT = 60;
export const TRANSCRIPT_MAX_LIMIT = 200;
export const TRANSCRIPT_MAX_TEXT_CHARS = 24_000;
export const TRANSCRIPT_MAX_THINKING_CHARS = 12_000;
export const TRANSCRIPT_MAX_TOOL_OUTPUT_CHARS = 16_000;
export const TRANSCRIPT_MAX_TOOL_ARGS_CHARS = 8_000;
export const TRANSCRIPT_MAX_FILE_BYTES = 8 * 1024 * 1024;
const TRANSCRIPT_HEAD_BYTES = 128 * 1024;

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

export interface PiInvocation {
  isPi: boolean;
  sessionDir: string | null;
}

function commandBase(token: string): string {
  return basename(token.replace(/\\/g, "/")).toLowerCase();
}

function isPiExecutable(token: string): boolean {
  const base = commandBase(token);
  return base === "pi" || base === "pi.exe" || base === "pi.cmd" || base === "pi.js" || base === "pi.mjs" || base === "pi.ts";
}

export function parsePiInvocation(argv: unknown): PiInvocation {
  if (!Array.isArray(argv)) return { isPi: false, sessionDir: null };
  const tokens = argv.filter((entry): entry is string => typeof entry === "string");
  let index = 0;
  while (index < tokens.length) {
    const token = tokens[index];
    if (token === "--") break;
    if (token === "env" || commandBase(token) === "env") {
      index += 1;
      while (index < tokens.length) {
        const next = tokens[index];
        if (next === "--") { index += 1; break; }
        if (next.startsWith("-")) { index += 1; continue; }
        if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(next)) { index += 1; continue; }
        break;
      }
      continue;
    }
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(token)) {
      index += 1;
      continue;
    }
    break;
  }
  const nodeLike = (token: string): boolean => {
    const base = commandBase(token).replace(/\.exe$/, "");
    return base === "node" || base === "npx" || base === "bun";
  };
  const isPiScript = (token: string): boolean => isPiExecutable(token) ||
    /(?:^|[\\/])pi(?:[\\/]|[-_.])/i.test(token);
  let isPi = false;
  let commandIndex = -1;
  for (let guard = 0; guard < 8 && index < tokens.length; guard += 1) {
    const token = tokens[index];
    if (!token) break;
    if (isPiExecutable(token)) {
      isPi = true;
      commandIndex = index;
      break;
    }
    if (!nodeLike(token)) break;
    let probe = index + 1;
    while (probe < tokens.length) {
      const arg = tokens[probe];
      if (arg === "--") { probe += 1; break; }
      if (arg === "-e" || arg === "--eval" || arg === "-p" || arg === "--print") { probe += 2; continue; }
      if (arg.startsWith("-")) { probe += 1; continue; }
      break;
    }
    if (probe >= tokens.length) break;
    const script = tokens[probe];
    if (isPiScript(script)) {
      isPi = true;
      commandIndex = probe;
      break;
    }
    // Wrapper process (bots launch-env shim or inline -e env shim): skip its payload and keep unwrapping.
    probe += 1;
    while (probe < tokens.length) {
      const arg = tokens[probe];
      if (arg === "--internal-launch-env") { probe += 2; continue; }
      if (arg === "--") {
        probe += 1;
        if (probe < tokens.length && tokens[probe].startsWith("{")) probe += 1;
        continue;
      }
      if (arg.startsWith("-") || arg.startsWith("{")) { probe += 1; continue; }
      break;
    }
    index = probe;
  }
  if (!isPi || commandIndex < 0) return { isPi: false, sessionDir: null };
  let sessionDir: string | null = null;
  for (let probe = commandIndex + 1; probe < tokens.length; probe += 1) {
    const token = tokens[probe];
    if (token === "--") break;
    if (token === "--session-dir") {
      const value = tokens[probe + 1];
      if (value && !value.startsWith("-")) sessionDir = value;
      probe += 1;
      continue;
    }
    if (token.startsWith("--session-dir=")) {
      const value = token.slice("--session-dir=".length);
      if (value) sessionDir = value;
    }
  }
  return { isPi: true, sessionDir };
}

export function isPathInside(root: string, candidate: string): boolean {
  const rel = relative(root, candidate);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

export function workspaceSessionsDir(workspace: string): string {
  return join(resolve(workspace), ".herdr-bots", "runtime", "sessions");
}

export function resolveRegisteredSessionDir(rawDir: string, workspaces: string[]): { dir: string; workspace: string } | null {
  let realDir: string;
  try {
    realDir = realpathSync(resolve(rawDir));
    if (!statSync(realDir).isDirectory()) return null;
  } catch {
    return null;
  }
  for (const workspace of workspaces) {
    if (typeof workspace !== "string" || !workspace.trim()) continue;
    let realWorkspace: string;
    try {
      realWorkspace = realpathSync(resolve(workspace));
    } catch {
      continue;
    }
    const root = workspaceSessionsDir(realWorkspace);
    let realRoot: string;
    try {
      if (!existsSync(root)) continue;
      realRoot = realpathSync(root);
    } catch {
      continue;
    }
    // Reject a sessions root that escapes its registered workspace (for example via symlink).
    if (!isPathInside(realWorkspace, realRoot)) continue;
    if (isPathInside(realRoot, realDir)) return { dir: realDir, workspace: realWorkspace };
  }
  return null;
}

export function findLatestSessionFile(sessionDir: string): string | null {
  let entries: Array<{ name: string; isFile: () => boolean }>;
  try {
    entries = readdirSync(sessionDir, { withFileTypes: true });
  } catch {
    return null;
  }
  let best: { path: string; mtimeMs: number; name: string } | null = null;
  let realDir: string;
  try { realDir = realpathSync(sessionDir); } catch { return null; }
  for (const entry of entries) {
    if (!entry.name.endsWith(".jsonl")) continue;
    const candidate = join(sessionDir, entry.name);
    let realFile: string;
    let stat;
    try {
      realFile = realpathSync(candidate);
      stat = statSync(realFile);
    } catch {
      continue;
    }
    if (!stat.isFile()) continue;
    if (!isPathInside(realDir, realFile)) continue;
    if (!best || stat.mtimeMs > best.mtimeMs || (stat.mtimeMs === best.mtimeMs && entry.name > best.name)) {
      best = { path: candidate, mtimeMs: stat.mtimeMs, name: entry.name };
    }
  }
  return best?.path ?? null;
}

export function readTerminalTranscript(argv: unknown, workspaces: string[], options: TranscriptLimits = {}): BoardTranscript {
  const invocation = parsePiInvocation(argv);
  if (!invocation.isPi) return emptyTranscript();
  if (!invocation.sessionDir) return emptyTranscript({ cli: "pi" });
  const resolved = resolveRegisteredSessionDir(invocation.sessionDir, workspaces);
  if (!resolved) return emptyTranscript({ cli: "pi" });
  const file = findLatestSessionFile(resolved.dir);
  if (!file) return emptyTranscript({ cli: "pi" });
  const transcript = readPiTranscriptFile(file, options);
  transcript.cli = "pi";
  return transcript;
}
