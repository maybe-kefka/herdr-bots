import { timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { isRecord, readBoardAsset } from "../store/index.js";

export function nowIso(): string {
  return new Date().toISOString();
}

export function parseCookies(header: string | undefined): Map<string, string> {
  const cookies = new Map<string, string>();
  for (const part of (header ?? "").split(";")) {
    const index = part.indexOf("=");
    if (index <= 0) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    try { cookies.set(key, decodeURIComponent(value)); } catch { cookies.set(key, value); }
  }
  return cookies;
}

export function tokenEquals(candidate: string, expected: string): boolean {
  const a = Buffer.from(candidate);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}


export function readBody(req: IncomingMessage, limit = 1_000_000): Promise<string> {
  return new Promise((resolvePromise, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error("Request body too large"), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolvePromise(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

export async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const text = await readBody(req);
  if (!text.trim()) return {};
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch {
    throw Object.assign(new Error("Invalid JSON body"), { statusCode: 400 });
  }
  if (!isRecord(parsed)) throw Object.assign(new Error("Expected a JSON object body"), { statusCode: 400 });
  return parsed;
}

export function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  if (res.writableEnded) return;
  const body = `${JSON.stringify(payload)}\n`;
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Content-Length": Buffer.byteLength(body).toString(),
  });
  res.end(body);
}

export function sendText(res: ServerResponse, status: number, text: string): void {
  if (res.writableEnded) return;
  res.writeHead(status, {
    "Content-Type": "text/plain; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(text);
}

export function serveAsset(res: ServerResponse, name: "index.html" | "app.js" | "styles.css"): void {
  const files: Record<string, string> = {
    "index.html": "text/html; charset=utf-8",
    "app.js": "text/javascript; charset=utf-8",
    "styles.css": "text/css; charset=utf-8",
  };
  const content = readBoardAsset(name);
  if (content === null) {
    sendText(res, 404, "Board asset missing. Run npm run build.\n");
    return;
  }
  res.writeHead(200, {
    "Content-Type": files[name],
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'",
    "Content-Length": Buffer.byteLength(content).toString(),
  });
  res.end(content);
}

interface ParsedHcCliResult {
  result: unknown;
  error: string | null;
  errorKind: string | null;
}


interface ParsedHcCliResult {
  result: unknown;
  error: string | null;
  errorKind: string | null;
}

export function parseHcCliResult(stdout: string): ParsedHcCliResult {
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

export { SSE_HEADERS };
const SSE_HEADERS = {
  "Content-Type": "text/event-stream; charset=utf-8",
  "Cache-Control": "no-cache, no-transform",
  Connection: "keep-alive",
  "X-Accel-Buffering": "no",
};
