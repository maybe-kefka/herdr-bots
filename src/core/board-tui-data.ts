import { readFileSync, realpathSync, statSync } from "node:fs";
import {
  BOARD_PREVIEW_LIMIT, baseUrlFor, discoverBoard, listBoardItems, postBoardJson, readBoardItem,
  saveBoardAnswers, spawnDetachedDelivery, tokenUrlFor, tryDeliverBoardItem, writeBoardItem,
  type BoardItem, type BoardServerInfo,
} from "./board.js";
import type { BoardTerminalView } from "./board-server.js";
import { resolveBoardSettings } from "./board-config.js";

export type TuiConnectionState = "live" | "reconnecting" | "offline";

export interface TuiDataSourceEventHandlers {
  onEvent(event: string, data: unknown): void;
  onState(state: TuiConnectionState): void;
}

export interface TerminalReadResult {
  output: string;
  complete?: unknown;
  cols?: number | null;
  rows?: number | null;
}

export interface BoardTuiDataSource {
  readonly kind: "online" | "offline";
  readonly home: string;
  readonly boardInfo: BoardServerInfo | null;
  readonly openUrl: string | null;
  readonly boardBaseUrl: string | null;
  itemUrl(itemId?: string): string | null;
  fetchItems(): Promise<BoardItem[]>;
  fetchTerminals(): Promise<{ available: boolean; terminals: BoardTerminalView[] }>;
  fetchWorkspaces(): Promise<{ hostHome: string; workspaces: string[] }>;
  fetchFile(item: Pick<BoardItem, "home" | "id">, path: string): Promise<{ content: string; size?: number }>;
  submitAnswers(item: BoardItem, answers: Record<string, unknown>): Promise<BoardItem>;
  deliverItem(item: BoardItem, replyTo?: string | null): Promise<BoardItem>;
  sendTerminal(id: string, text: string): Promise<unknown>;
  interruptTerminal(id: string): Promise<unknown>;
  rmTerminal(id: string): Promise<unknown>;
  readTerminal(id: string, lines?: number): Promise<TerminalReadResult>;
  subscribe(handlers: TuiDataSourceEventHandlers): () => void;
  close(): void;
}

export class BoardTuiHttpError extends Error {
  statusCode: number;
  constructor(message: string, statusCode: number) {
    super(message);
    this.name = "BoardTuiHttpError";
    this.statusCode = statusCode;
  }
}

function normalizeBase(info: BoardServerInfo): string {
  return baseUrlFor(info.host, info.port, info.publicUrl).replace(/\/+$/, "");
}

async function jsonRequest<T>(
  info: BoardServerInfo,
  path: string,
  options: { method?: string; body?: unknown; timeoutMs?: number } = {},
): Promise<T> {
  const init: RequestInit = {
    method: options.method ?? "GET",
    headers: { Authorization: `Bearer ${info.token}` },
    signal: AbortSignal.timeout(options.timeoutMs ?? 8000),
  };
  if (options.body !== undefined) {
    (init.headers as Record<string, string>)["Content-Type"] = "application/json";
    init.body = JSON.stringify(options.body);
  }
  let response: Response;
  try {
    response = await fetch(`${normalizeBase(info)}${path}`, init);
  } catch (error) {
    throw new BoardTuiHttpError(error instanceof Error ? error.message : String(error), 0);
  }
  let payload: unknown = null;
  try { payload = await response.json(); } catch { payload = null; }
  if (!response.ok) {
    const message = payload && typeof payload === "object" && typeof (payload as { error?: unknown }).error === "string"
      ? (payload as { error: string }).error
      : `HTTP ${response.status}`;
    throw new BoardTuiHttpError(message, response.status);
  }
  return payload as T;
}

export function createOnlineBoardTuiSource(
  info: BoardServerInfo,
  options: { home: string; registerWorkspace?: boolean; env?: NodeJS.ProcessEnv } = { home: "" },
): BoardTuiDataSource {
  const home = options.home || info.home;
  let closed = false;
  let activeAbort: AbortController | null = null;
  let retryTimer: NodeJS.Timeout | null = null;

  if (options.registerWorkspace) {
    void jsonRequest(info, "/api/workspaces/register", { method: "POST", body: { home } }).catch(() => undefined);
  }

  const source: BoardTuiDataSource = {
    kind: "online",
    home,
    boardInfo: info,
    boardBaseUrl: normalizeBase(info),
    openUrl: tokenUrlFor(info),
    itemUrl(itemId?: string) {
      return tokenUrlFor(info, itemId);
    },
    async fetchItems() {
      const data = await jsonRequest<{ items?: BoardItem[] }>(info, "/api/items");
      return Array.isArray(data.items) ? data.items : [];
    },
    async fetchTerminals() {
      const data = await jsonRequest<{ available?: boolean; terminals?: BoardTerminalView[] }>(info, "/api/terminals?scope=all");
      return { available: Boolean(data.available), terminals: Array.isArray(data.terminals) ? data.terminals : [] };
    },
    async fetchWorkspaces() {
      const data = await jsonRequest<{ hostHome?: string; workspaces?: string[] }>(info, "/api/workspaces");
      return {
        hostHome: typeof data.hostHome === "string" ? data.hostHome : info.home,
        workspaces: Array.isArray(data.workspaces) ? data.workspaces.filter((entry): entry is string => typeof entry === "string") : [],
      };
    },
    async fetchFile(item, path) {
      const query = new URLSearchParams({ home: item.home, id: item.id, path });
      const data = await jsonRequest<{ content?: string; size?: number }>(info, `/api/items/file?${query.toString()}`);
      return { content: typeof data.content === "string" ? data.content : "", size: data.size };
    },
    async submitAnswers(item, answers) {
      const data = await jsonRequest<{ item?: BoardItem }>(info, "/api/items/submit", {
        method: "POST", body: { home: item.home, id: item.id, answers },
      });
      if (!data.item) throw new BoardTuiHttpError("看板未返回更新后的卡片", 502);
      return data.item;
    },
    async deliverItem(item, replyTo) {
      const body: Record<string, unknown> = { home: item.home, id: item.id };
      if (replyTo) body.replyTo = replyTo;
      const data = await jsonRequest<{ item?: BoardItem }>(info, "/api/items/deliver", { method: "POST", body });
      if (!data.item) throw new BoardTuiHttpError("看板未返回更新后的卡片", 502);
      return data.item;
    },
    async sendTerminal(id, text) {
      const data = await jsonRequest<{ ok?: boolean; result?: unknown }>(info, "/api/terminals/send", {
        method: "POST", body: { id, text },
      });
      return data.result ?? data;
    },
    async interruptTerminal(id) {
      const data = await jsonRequest<{ ok?: boolean; result?: unknown }>(info, "/api/terminals/interrupt", {
        method: "POST", body: { id },
      });
      return data.result ?? data;
    },
    async rmTerminal(id) {
      return await jsonRequest(info, "/api/terminals/rm", { method: "POST", body: { id } });
    },
    async readTerminal(id, lines = 200) {
      const query = new URLSearchParams({ id, lines: String(lines) });
      const data = await jsonRequest<{ output?: string; complete?: unknown; cols?: number | null; rows?: number | null }>(
        info, `/api/terminals/read?${query.toString()}`, { timeoutMs: 10000 },
      );
      return {
        output: typeof data.output === "string" ? data.output : "",
        complete: data.complete,
        cols: data.cols,
        rows: data.rows,
      };
    },
    subscribe(handlers) {
      const run = async (): Promise<void> => {
        if (closed) return;
        const controller = new AbortController();
        activeAbort = controller;
        try {
          const response = await fetch(`${normalizeBase(info)}/api/events`, {
            headers: { Authorization: `Bearer ${info.token}` },
            signal: controller.signal,
          });
          if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
          handlers.onState("live");
          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let buffer = "";
          while (!closed && !controller.signal.aborted) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            let separator = buffer.indexOf("\n\n");
            while (separator >= 0) {
              const frame = buffer.slice(0, separator);
              buffer = buffer.slice(separator + 2);
              separator = buffer.indexOf("\n\n");
              let event = "message";
              const dataLines: string[] = [];
              for (const line of frame.split(/\r?\n/)) {
                if (line.startsWith("event:")) event = line.slice(6).trim();
                else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
              }
              if (dataLines.length === 0) continue;
              try {
                handlers.onEvent(event, JSON.parse(dataLines.join("\n")));
              } catch {
                /* ignore malformed frame */
              }
            }
          }
        } catch {
          /* connection failed or aborted */
        } finally {
          if (activeAbort === controller) activeAbort = null;
        }
        if (closed) return;
        handlers.onState("reconnecting");
        retryTimer = setTimeout(() => { retryTimer = null; void run(); }, 1000);
        retryTimer.unref?.();
      };
      void run();
      return () => {
        closed = true;
        activeAbort?.abort();
        if (retryTimer) clearTimeout(retryTimer);
        retryTimer = null;
      };
    },
    close() {
      closed = true;
      activeAbort?.abort();
      activeAbort = null;
      if (retryTimer) clearTimeout(retryTimer);
      retryTimer = null;
    },
  };
  return source;
}

function offlineFilePreview(item: Pick<BoardItem, "home" | "id">, path: string): { content: string; size: number } {
  const full = readBoardItem(item.home, item.id);
  if (!full.files.includes(path)) throw new BoardTuiHttpError("file is not in the item whitelist", 403);
  let canonical: string;
  try { canonical = realpathSync(path); } catch { throw new BoardTuiHttpError("file not found", 404); }
  if (canonical !== path || !full.files.includes(canonical)) {
    throw new BoardTuiHttpError("file path is no longer permitted", 403);
  }
  let info;
  try { info = statSync(canonical); } catch { throw new BoardTuiHttpError("file not found", 404); }
  if (!info.isFile()) throw new BoardTuiHttpError("not a regular file", 403);
  if (info.size > BOARD_PREVIEW_LIMIT) throw new BoardTuiHttpError("file too large", 413);
  return { content: readFileSync(canonical, "utf8"), size: info.size };
}

export function createOfflineBoardTuiSource(home: string, env: NodeJS.ProcessEnv = process.env): BoardTuiDataSource {
  let closed = false;
  return {
    kind: "offline",
    home,
    boardInfo: null,
    boardBaseUrl: null,
    openUrl: null,
    itemUrl() { return null; },
    async fetchItems() {
      return listBoardItems(home);
    },
    async fetchTerminals() {
      return { available: false, terminals: [] };
    },
    async fetchWorkspaces() {
      return { hostHome: home, workspaces: [home] };
    },
    async fetchFile(item, path) {
      return offlineFilePreview(item, path);
    },
    async submitAnswers(item, answers) {
      saveBoardAnswers(home, item.id, answers);
      const attempted = tryDeliverBoardItem(home, item.id, { env });
      if (attempted.delivery.status === "delivering") spawnDetachedDelivery(home, item.id);
      return attempted;
    },
    async deliverItem(item, replyTo) {
      let current = readBoardItem(home, item.id);
      if (current.status !== "answered") throw new BoardTuiHttpError("item has not been answered yet", 409);
      if (replyTo) {
        current = writeBoardItem(home, {
          ...current,
          delivery: {
            status: "delivering",
            target: replyTo,
            attempts: current.delivery?.attempts ?? 0,
          },
        });
      } else if (current.delivery?.status !== "delivering") {
        current = writeBoardItem(home, {
          ...current,
          delivery: {
            status: "delivering",
            target: current.delivery?.target ?? current.replyTo ?? null,
            attempts: current.delivery?.attempts ?? 0,
          },
        });
      }
      const delivered = tryDeliverBoardItem(home, item.id, { env, ...(replyTo ? { target: replyTo } : {}) });
      if (delivered.delivery.status === "delivering") spawnDetachedDelivery(home, item.id);
      return delivered;
    },
    async sendTerminal() {
      throw new BoardTuiHttpError("看板未运行，无法控制终端", 503);
    },
    async interruptTerminal() {
      throw new BoardTuiHttpError("看板未运行，无法控制终端", 503);
    },
    async rmTerminal() {
      throw new BoardTuiHttpError("看板未运行，无法控制终端", 503);
    },
    async readTerminal() {
      throw new BoardTuiHttpError("看板未运行，无法读取终端", 503);
    },
    subscribe(handlers) {
      handlers.onState("offline");
      const timer = setInterval(() => {
        if (closed) return;
        try {
          handlers.onEvent("items", { hostHome: home, workspaces: [home], items: listBoardItems(home) });
        } catch {
          /* ignore transient file errors */
        }
      }, 1000);
      timer.unref?.();
      return () => { closed = true; clearInterval(timer); };
    },
    close() {
      closed = true;
    },
  };
}

export async function resolveBoardTuiSource(options: {
  home: string;
  env?: NodeJS.ProcessEnv;
  registerWorkspace?: boolean;
}): Promise<BoardTuiDataSource> {
  const env = options.env ?? process.env;
  try {
    const settings = resolveBoardSettings({ home: options.home, env });
    const discovery = await discoverBoard(options.home, {
      env, host: settings.host, port: settings.port, publicUrl: settings.publicUrl,
    });
    if (discovery.running && discovery.info) {
      if (options.registerWorkspace) {
        try {
          await postBoardJson(discovery.info, "POST", "/api/workspaces/register", { home: options.home }, 2000);
        } catch { /* keep direct connection */ }
      }
      return createOnlineBoardTuiSource(discovery.info, {
        home: options.home,
        registerWorkspace: options.registerWorkspace,
        env,
      });
    }
  } catch {
    /* offline fallback */
  }
  return createOfflineBoardTuiSource(options.home, env);
}

