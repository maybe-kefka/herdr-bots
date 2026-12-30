// hc connect JSON-RPC 结果解析。
import { positiveDimension } from "./errors.js";
import type { HcAttachRequest, HcAttachResult, HcEventSnapshot } from "./types.js";

export function isRecordValue(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function parseSubscribeSnapshot(result: unknown): { seq: number; channel: number | null; terminals: Array<Record<string, unknown>> } {
  if (!isRecordValue(result)) throw new Error("hc events.subscribe returned an invalid result");
  const seq = typeof result.seq === "number" && Number.isFinite(result.seq) ? Math.floor(result.seq) : 0;
  const channel = typeof result.channel === "number" && Number.isInteger(result.channel) && result.channel >= 0
    ? result.channel
    : null;
  const rawTerminals = Array.isArray(result.terminals) ? result.terminals : [];
  const terminals = rawTerminals.filter(isRecordValue).filter(entry => typeof entry.address === "string");
  return { seq, channel, terminals };
}

export function parseMissedSnapshot(params: unknown): HcEventSnapshot | null {
  if (!isRecordValue(params)) return null;
  let rawTerminals: unknown = params.terminals;
  if (!Array.isArray(rawTerminals) && isRecordValue(params.data) && Array.isArray(params.data.terminals)) {
    rawTerminals = params.data.terminals;
  }
  if (!Array.isArray(rawTerminals)) return null;
  const seq = typeof params.seq === "number" && Number.isFinite(params.seq)
    ? Math.floor(params.seq)
    : (isRecordValue(params.data) && typeof params.data.seq === "number" && Number.isFinite(params.data.seq)
      ? Math.floor(params.data.seq)
      : 0);
  return {
    seq,
    terminals: rawTerminals.filter(isRecordValue).filter(entry => typeof entry.address === "string"),
  };
}

export function parseAttachBroadcast(result: unknown, request: HcAttachRequest): HcAttachResult {
  if (!isRecordValue(result)) throw new Error("hc terminal.attach returned an invalid result");
  const channel = typeof result.channel === "number" && Number.isInteger(result.channel) && result.channel >= 1
    ? result.channel
    : null;
  if (channel === null) throw new Error("hc terminal.attach returned an invalid channel");
  const terminal = isRecordValue(result.terminal) ? result.terminal : null;
  return {
    channel,
    cols: positiveDimension(terminal?.cols, request.cols),
    rows: positiveDimension(terminal?.rows, request.rows),
    resizeNotifications: result.resize_notifications === true,
    automaticInput: result.automatic_input === true,
    terminal,
  };
}
