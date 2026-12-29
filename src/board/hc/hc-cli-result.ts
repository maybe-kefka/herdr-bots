import type { ParsedHcCliResult } from "./types.js";

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

// hc CLI 的 JSON 错误有两种结构：error.kind 与 error.data.kind；文本输出按关键词兜底分类。
export interface HcOutput {
  status: number | null;
  stdout: string;
  stderr: string;
  error?: Error;
}

export function parseHcCliResult(output: string | HcOutput): ParsedHcCliResult {
  if (typeof output === "string") return parseJsonResult(output);
  const stdout = output.stdout?.trim() ?? "";
  const stderr = output.stderr?.trim() ?? "";
  const primary = parseJsonResult(stdout);
  for (const value of [stdout, stderr]) {
    const parsed = value === stdout ? primary : parseJsonResult(value);
    if (parsed.error !== null) return parsed;
    if (parsed.result || !value.includes("\n")) continue;
    for (const line of value.split(/\r?\n/).reverse()) {
      const nested = parseJsonResult(line);
      if (nested.error !== null) return nested;
    }
  }
  if (!output.error && output.status === 0) return primary;
  const error = output.error?.message || stderr || stdout || `hc exited with status ${output.status}`;
  return { result: null, error, errorKind: output.error ? "unavailable" : null };
}

function parseJsonResult(stdout: string): ParsedHcCliResult {
  let result: unknown = null;
  let error: string | null = null;
  let errorKind: string | null = null;
  try {
    const parsed = JSON.parse(stdout);
    if (isRecord(parsed)) {
      if (parsed.error !== undefined) {
        let detail = isRecord(parsed.error) && typeof parsed.error.message === "string"
          ? parsed.error.message
          : typeof parsed.error === "string" ? parsed.error : JSON.stringify(parsed.error);
        const kind = isRecord(parsed.error) && isRecord(parsed.error.data) && typeof parsed.error.data.kind === "string"
          ? parsed.error.data.kind
          : isRecord(parsed.error) && typeof parsed.error.kind === "string" ? parsed.error.kind : "";
        if (kind) errorKind = kind;
        if (kind && !detail.includes(kind)) detail = `${kind}: ${detail}`;
        error = detail;
      } else {
        result = parsed;
      }
    }
  } catch { /* plain text output */ }
  return { result, error, errorKind };
}

export function inferHcErrorKind(text: string | null | undefined): string | null {
  if (!text) return null;
  const lower = text.toLowerCase();
  if (/not_found|not found|no terminal/.test(lower)) return "not_found";
  if (/finished|not live|already ended/.test(lower)) return "finished";
  if (/still live|\blive\b/.test(lower)) return "live";
  if (/unavailable|enoent|not supported|unsupported/.test(lower)) return "unavailable";
  if (/invalid_params|\binvalid\b|\bexpected\b|\busage\b/.test(lower)) return "invalid_params";
  return null;
}
