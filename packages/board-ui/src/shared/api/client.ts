import { FetchEvents } from "./events.js";
export { boardHealthIssue, boardProtocolCompatible, boardProtocolIssue, boardWebEnabled } from "./protocol.js";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string | null;
  readonly details: Record<string, unknown> | null;

  constructor(message: string, status: number, code: string | null = null, details: Record<string, unknown> | null = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function apiErrorStatus(error: unknown): number | null {
  if (error instanceof ApiError) return error.status;
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === "number" ? status : null;
}

export interface BoardClientConfig {
  /** Board origin and optional proxy prefix, before /api or /a. */
  apiBase?: string;
  token?: string;
}

declare global {
  interface Window {
    /** The host page can inject this before loading app.js. */
    __HERDR_BOARD__?: BoardClientConfig;
  }
}

function boardConfig() {
  const config = typeof window === "undefined" ? undefined : window.__HERDR_BOARD__;
  return { base: config?.apiBase?.trim().replace(/\/+$/, "") ?? "", token: config?.token };
}

function boardApi(path: string) {
  if (!path.startsWith("/api/")) throw new Error("Expected a Board API path");
  const { base, token } = boardConfig();
  return { url: base + path, token };
}

export function boardResourceUrl(path: string): string {
  if (path.startsWith("/a/")) return boardConfig().base + path;
  return boardApi(path).url;
}

export function isProtectedResource(url: string): boolean {
  const { base, token } = boardConfig();
  return Boolean(token) && url.startsWith(base + "/api/");
}

async function resourceBlob(url: string, signal: AbortSignal) {
  if (!isProtectedResource(url)) throw new Error("Expected a protected Board resource");
  const response = await boardRequest(url.slice(boardConfig().base.length), { signal });
  if (!response.ok) throw new ApiError(`HTTP ${response.status}`, response.status);
  return response.blob();
}

export async function boardImageUrl(url: string, signal: AbortSignal): Promise<string> {
  if (!isProtectedResource(url)) return url;
  const blob = await resourceBlob(url, signal);
  signal.throwIfAborted();
  const type = blob.type.split(";")[0].trim();
  // SVG remains an opaque data URL used only as an image, never a scriptable Board-origin blob.
  if (type === "image/svg+xml") return `data:image/svg+xml,${encodeURIComponent(await blob.text())}`;
  if (!/^image\/(png|jpeg|gif|webp|avif|bmp|x-icon)$/.test(type)) throw new Error("Unsupported image type");
  const preview = URL.createObjectURL(blob);
  signal.addEventListener("abort", () => URL.revokeObjectURL(preview), { once: true });
  return preview;
}

export async function downloadBoardFile(url: string, name: string, signal: AbortSignal) {
  const blob = await resourceBlob(url, signal);
  signal.throwIfAborted();
  const link = document.createElement("a");
  link.download = name;
  const download = URL.createObjectURL(blob.slice(0, blob.size, "application/octet-stream"));
  try {
    link.href = download;
    link.click();
  } finally {
    // Let the browser consume the click before releasing the local download.
    setTimeout(() => URL.revokeObjectURL(download), 1000);
  }
}

export function supportsBoardEvents() {
  return Boolean(boardConfig().token) || typeof EventSource !== "undefined";
}

export function boardEvents(path: string) {
  const { url, token } = boardApi(path);
  if (!token) return new EventSource(url);
  return new FetchEvents(url, signal => boardRequest(path, { signal, headers: { Accept: "text/event-stream" } }));
}

export interface ApiOptions {
  method?: string;
  body?: unknown;
  signal?: AbortSignal;
  headers?: Record<string, string>;
}

export async function boardRequest(path: string, options: ApiOptions = {}): Promise<Response> {
  const { url, token } = boardApi(path);
  const headers = { ...options.headers };
  if (token) headers.Authorization = `Bearer ${token}`;
  const init: RequestInit = {
    method: options.method ?? "GET",
    credentials: "same-origin",
    headers,
    signal: options.signal,
    ...(token ? { redirect: "error" } : {}),
  };
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(options.body);
  }
  try {
    return await fetch(url, init);
  } catch (error) {
    throw new Error(`请求失败: ${error instanceof Error ? error.message : String(error)}`);
  }
}

export async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const response = await boardRequest(path, options);
  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  if (!response.ok) {
    const record = data && typeof data === "object" && !Array.isArray(data) ? data as Record<string, unknown> : null;
    const message = typeof record?.error === "string" && record.error ? record.error : `HTTP ${response.status}`;
    throw new ApiError(
      message,
      response.status,
      typeof record?.code === "string" ? record.code : null,
      record,
    );
  }
  return data as T;
}
