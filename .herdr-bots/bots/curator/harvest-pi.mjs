import { createHash } from "node:crypto";
import { closeSync, openSync, readSync } from "node:fs";

const ARG_SUMMARY_CHARS = 120;
const RETRY_THRESHOLD = 3;
const MIN_USER_TURNS = 3;
const USER_DIRECTIVE_CHARS = 500;
const FINAL_TURNS = 2;
const ASSISTANT_CHARS = 800;
const ERROR_CHARS = 400;
const READ_CHUNK_BYTES = 64 * 1024;
const ARG_KEYS = ["command", "cmd", "path", "file_path", "filePath", "file", "pattern", "query", "url", "target", "title", "message", "prompt"];

function argsSummary(call) {
  const args = call.arguments ?? call.input ?? call.args ?? {};
  const key = ARG_KEYS.find(key => args[key]);
  const arg = typeof args === "string" ? args : args[key] ?? Object.values(args)[0];
  return String(Array.isArray(arg) ? arg.join(" ") : arg ?? "").trim().replace(/\s+/g, " ").slice(0, ARG_SUMMARY_CHARS);
}

function text(content) {
  if (typeof content === "string") return content.trim();
  if (!Array.isArray(content)) return "";
  return content.map(block => typeof block === "string" ? block : block?.type === "text" ? block.text : "")
    .filter(Boolean).join("\n").trim();
}

function cost(usage) {
  const value = usage?.cost ?? usage?.costUsd;
  if (typeof value === "number") return value;
  if (typeof value?.total === "number") return value.total;
  return Object.values(value ?? {}).reduce((sum, n) => typeof n === "number" ? sum + n : sum, 0);
}

function toolCall(call, state, page) {
  const description = `${call.name ?? call.toolName ?? "tool"} ${argsSummary(call)}`;
  page.pending.set(call.id ?? call.toolCallId, { description, offset: page.offset });
  const key = createHash("sha256").update(description.replace(/\b\d+\b/g, "#")).digest("hex");
  state.attempt = state.lastCall === key ? state.attempt + 1 : 1;
  state.lastCall = key;
  if (state.attempt === RETRY_THRESHOLD) page.events.push(`retry ×${RETRY_THRESHOLD} ${description}`);
}

function userTurn(content, state, page) {
  if (++state.turns >= MIN_USER_TURNS) state.active = true;
  const directive = text(content);
  if (!directive || /^(diff --git |@@ |--- a\/|FAIL |Traceback \(|npm (?:err!|error) )/i.test(directive)) return;
  const excerpt = directive.slice(0, USER_DIRECTIVE_CHARS);
  const correction = /不对|纠正|错误|应该|wrong|instead|correction/i.test(excerpt);
  if (directive.length <= USER_DIRECTIVE_CHARS || correction) page.events.push(`user ${excerpt}`);
}

function assistantTurn(message, state, page) {
  state.model = message.model ?? state.model;
  state.costUsd += cost(message.usage ?? message);
  const conclusion = text(message.content);
  if (conclusion) page.finals = [...page.finals, `assistant ${conclusion.slice(0, ASSISTANT_CHARS)}`].slice(-FINAL_TURNS);
  for (const block of Array.isArray(message.content) ? message.content : []) {
    if (["toolCall", "tool_call", "tool_use"].includes(block?.type)) toolCall(block, state, page);
  }
}

function record(entry, state, page) {
  if (entry?.type === "session") {
    state.sessionId = entry.id;
    state.cwd = entry.cwd;
  }
  if (entry?.type === "model_change" || entry?.type === "session") {
    state.model = entry.modelId ?? entry.model;
    return;
  }
  if (entry?.type === "compaction") {
    state.active = true;
    page.events.push(`compaction ${entry.summary ?? ""}`);
    return;
  }
  if (entry?.type !== "message" || !entry.message) return;
  const message = entry.message;
  const { role, content } = message;
  if (role === "user") return userTurn(content, state, page);
  if (role === "assistant") return assistantTurn(message, state, page);
  if (["toolResult", "tool_result", "tool"].includes(role)) {
    const id = message.toolCallId ?? message.tool_call_id;
    const pending = page.pending.get(id);
    page.pending.delete(id);
    if (message.isError === true || message.is_error === true) {
      state.active = true;
      const call = pending?.description ?? previousCall(page, pending?.offset, id) ?? message.toolName ?? message.tool_name ?? "tool";
      page.events.push(`error ${call} ${text(content).slice(0, ERROR_CHARS)}`);
    }
  }
}

// Only a newline commits a Pi entry. Keep the cursor before a partial UTF-8 sequence.
function* completeLines(fd, offset, end) {
  const chunks = [];
  while (offset < end) {
    const buffer = Buffer.allocUnsafe(Math.min(READ_CHUNK_BYTES, end - offset));
    const count = readSync(fd, buffer, 0, buffer.length, offset);
    if (!count) break;
    const chunk = buffer.subarray(0, count);
    let start = 0;
    for (let i = chunk.indexOf(10); i >= 0; i = chunk.indexOf(10, start)) {
      chunks.push(chunk.subarray(start, i));
      yield { text: Buffer.concat(chunks).toString("utf8"), next: offset + i + 1 };
      chunks.length = 0;
      start = i + 1;
    }
    chunks.push(chunk.subarray(start));
    offset += count;
  }
}

// Keep pending call positions in the watermark so command arguments stay in the source log.
function previousCall(page, offset, id) {
  if (!Number.isSafeInteger(offset) || offset < 0 || offset >= page.offset) return;
  const line = completeLines(page.fd, offset, page.offset).next().value;
  if (!line) return;
  const content = JSON.parse(line.text).message?.content;
  const call = Array.isArray(content) && content.find(block => (block?.id ?? block?.toolCallId) === id);
  if (call) return `${call.name ?? call.toolName ?? "tool"} ${argsSummary(call)}`;
}

export function harvestPi(file, marks, output) {
  const previous = marks[file.key];
  const resume = Number.isSafeInteger(previous?.byteOffset) && previous.byteOffset >= 0 &&
    file.stamp.size >= previous.byteOffset && (file.stamp.size > previous.size ||
      (previous.partial && file.stamp.size === previous.size && file.stamp.mtimeMs === previous.mtimeMs));
  // Freeze an overflowing excerpt while the resident session can still be growing.
  const partial = resume ? previous.partial : undefined;
  const end = partial?.end ?? file.stamp.size;
  const state = { turns: 0, costUsd: 0, ...(resume && previous.state) };
  const pending = new Map(resume ? previous.pending : []);
  const page = { events: [], finals: [], pending, offset: resume ? previous.byteOffset : 0, fd: openSync(file.path, "r") };
  try {
    for (const line of completeLines(page.fd, page.offset, end)) {
      let entry;
      try { entry = JSON.parse(line.text); } catch { entry = null; }
      record(entry, state, page);
      page.offset = line.next;
    }
  } finally {
    closeSync(page.fd);
  }
  if (state.active && (page.events.length || page.finals.length)) {
    const bot = file.key.split("/").at(-2)?.split("--").at(-1);
    const header = { sessionId: state.sessionId, bot, cwd: state.cwd, model: state.model, turns: state.turns, costUsd: state.costUsd };
    const body = [JSON.stringify(header), ...page.events, ...page.finals].join("\n");
    const offset = output.excerpt(file.source, body, partial?.offset);
    if (offset !== null) {
      marks[file.key] = { ...(resume && previous), ...file.stamp, byteOffset: resume ? previous.byteOffset : 0,
        partial: { offset, end } };
      return;
    }
  }
  if (end < file.stamp.size) output.overflow.push(file.source);
  marks[file.key] = { ...file.stamp, size: end, byteOffset: page.offset, state,
    pending: [...pending].map(([id, { offset }]) => [id, { offset }]) };
}
