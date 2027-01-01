import { timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { isRecord } from "@herdr-bots/protocol";
import type { BoardAssetName } from "./build-snapshot.js";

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


const CORS_METHODS = ["GET", "POST", "DELETE"];
const CORS_HEADERS = ["authorization", "content-type", "if-none-match"];

export function handlePreflight(req: IncomingMessage, res: ServerResponse, allowOrigin?: string): void {
  const method = req.headers["access-control-request-method"];
  const headers = req.headers["access-control-request-headers"];
  res.setHeader("Vary", "Origin, Access-Control-Request-Method, Access-Control-Request-Headers");
  if (!allowOrigin || req.headers.origin !== allowOrigin ||
      typeof method !== "string" || !CORS_METHODS.includes(method) ||
      (headers !== undefined && (typeof headers !== "string" ||
        !headers.split(",").every(name => CORS_HEADERS.includes(name.trim().toLowerCase()))))) {
    sendJson(res, 403, { error: "forbidden" });
    return;
  }
  res.writeHead(204, {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": CORS_METHODS.join(", "),
    "Access-Control-Allow-Headers": CORS_HEADERS.join(", "),
  });
  res.end();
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

export async function readJsonBody(req: IncomingMessage, limit = 1_000_000): Promise<Record<string, unknown>> {
  const text = await readBody(req, limit);
  if (!text.trim()) return {};
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch {
    throw Object.assign(new Error("Invalid JSON body"), { statusCode: 400 });
  }
  if (!isRecord(parsed)) throw Object.assign(new Error("Expected a JSON object body"), { statusCode: 400 });
  return parsed;
}

export function sendJson(
  res: ServerResponse, status: number, payload: unknown, extraHeaders: Record<string, string> = {},
): void {
  if (res.writableEnded) return;
  const body = `${JSON.stringify(payload)}\n`;
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Content-Length": Buffer.byteLength(body).toString(),
    ...extraHeaders,
  });
  res.end(body);
}

export function sendRouteError(res: ServerResponse, error: unknown): void {
  const statusCode = (error as { statusCode?: number }).statusCode ?? 500;
  const message = error instanceof Error ? error.message : String(error);
  const code = (error as { code?: unknown }).code;
  const details = (error as { details?: unknown }).details;
  let payload: Record<string, unknown> = isRecord(details) ? { ...details } : {};
  if (code === "artifact_referenced" && isRecord(payload.references)) {
    payload = { references: payload.references };
  }
  sendJson(res, statusCode, {
    ...payload,
    error: message,
    ...(typeof code === "string" && code ? { code } : {}),
  });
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

export function serveAsset(res: ServerResponse, name: BoardAssetName, content: string | null): void {
  const files: Record<BoardAssetName, string> = {
    "index.html": "text/html; charset=utf-8",
    "app.js": "text/javascript; charset=utf-8",
    "styles.css": "text/css; charset=utf-8",
  };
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

export { SSE_HEADERS };
const SSE_HEADERS = {
  "Content-Type": "text/event-stream; charset=utf-8",
  "Cache-Control": "no-cache, no-transform",
  Connection: "keep-alive",
  "X-Accel-Buffering": "no",
};
