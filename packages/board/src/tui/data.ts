import { answerBoardItemEntry } from "@herdr-bots/collab/asks";
import { tryDeliverBoardItem } from "@herdr-bots/collab/delivery";
import {
  listOfflineWorkspaceItems, requireOfflineWorkspaceItem,
} from "./offline-workspace.js";
import { isRecord, type BoardItem } from "@herdr-bots/protocol";
import { isCommandItem } from "@herdr-bots/collab/assets";
import { baseUrlFor, discoverBoard, postBoardJson, tokenUrlFor } from "../client/discovery.js";
import {
  assertBoardProtocol, boardProtocolCompatible, boardProtocolError, boardWebEnabled,
} from "../client/health.js";
import type { BoardServerInfo } from "../client/types.js";
import { runtimeEntries } from "../config/runtime-entries.js";
import type { BoardTerminalView } from "@herdr-bots/protocol/terminal-types";
import { resolveBoardSettings } from "../config/board-config.js";
export type TuiConnectionState = "live" | "reconnecting" | "offline";
export interface TuiDataSourceEventHandlers {
  onEvent(event: string, data: unknown): void;
  onState(state: TuiConnectionState): void;
  onError?(message: string): void;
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
  submitAnswers(item: BoardItem, answers: Record<string, unknown>): Promise<BoardItem>;
  deliverItem(item: BoardItem, replyTo?: string | null): Promise<BoardItem>;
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
function apiBase(info: BoardServerInfo): string {
  return baseUrlFor(info.host, info.port).replace(/\/+$/, "");
}
function validateReadyEvent(data: unknown, onError: (message: string) => void): string | null {
  if (boardProtocolCompatible(data)) return null;
  const message = boardProtocolError(data);
  onError(message);
  return message;
}

function displayBase(info: BoardServerInfo): string {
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
    response = await fetch(`${apiBase(info)}${path}`, init);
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
  options: { home: string } = { home: "" },
): BoardTuiDataSource {
  const home = options.home || info.home;
  let webEnabled = true;
  let closed = false;
  let activeAbort: AbortController | null = null;
  let retryTimer: NodeJS.Timeout | null = null;
  let protocolChecked = false;
  let protocolError: string | null = null;
  async function assertProtocol(): Promise<void> {
    if (protocolError) throw new BoardTuiHttpError(protocolError, 426);
    if (protocolChecked) return;
    let response: Response;
    try {
      response = await fetch(`${apiBase(info)}/api/health`, { signal: AbortSignal.timeout(8000) });
    } catch (error) {
      throw new BoardTuiHttpError(error instanceof Error ? error.message : String(error), 0);
    }
    let payload: unknown = null;
    try { payload = await response.json(); } catch { payload = null; }
    if (!response.ok) throw new BoardTuiHttpError(`HTTP ${response.status}`, response.status);
    if (!boardProtocolCompatible(payload)) {
      protocolError = boardProtocolError(payload);
      throw new BoardTuiHttpError(protocolError, 426);
    }
    protocolChecked = true;
  }
  async function request<T>(path: string, options: Parameters<typeof jsonRequest>[2] = {}): Promise<T> {
    await assertProtocol();
    return jsonRequest<T>(info, path, options);
  }
  return {
    kind: "online",
    home,
    boardInfo: info,
    boardBaseUrl: displayBase(info),
    get openUrl() { return webEnabled ? tokenUrlFor(info) : null; },
    itemUrl(itemId?: string) {
      return webEnabled ? tokenUrlFor(info, itemId) : null;
    },
    async fetchItems() {
      const data = await request<{ items?: BoardItem[] }>("/api/items");
      if (!Array.isArray(data.items) || !data.items.every(isCommandItem)) {
        throw new BoardTuiHttpError("看板返回了无效的卡片数据", 502);
      }
      return data.items;
    },
    async fetchTerminals() {
      const data = await request<{ available?: boolean; terminals?: BoardTerminalView[] }>("/api/terminals?scope=all");
      return { available: Boolean(data.available), terminals: Array.isArray(data.terminals) ? data.terminals : [] };
    },
    async submitAnswers(item, answers) {
      const data = await request<{ item?: BoardItem }>("/api/items/submit", {
        method: "POST", body: { home: item.home, id: item.id, answers },
      });
      if (!data.item || !isCommandItem(data.item)) throw new BoardTuiHttpError("看板未返回更新后的卡片", 502);
      return data.item;
    },
    async deliverItem(item, replyTo) {
      const body: Record<string, unknown> = { home: item.home, id: item.id };
      if (replyTo) body.replyTo = replyTo;
      const data = await request<{ item?: BoardItem }>("/api/items/deliver", { method: "POST", body });
      if (!data.item || !isCommandItem(data.item)) throw new BoardTuiHttpError("看板未返回更新后的卡片", 502);
      return data.item;
    },
    subscribe(handlers) {
      let protocolFailed = false;
      const run = async (): Promise<void> => {
        if (closed) return;
        try { await assertProtocol(); } catch (error) {
          handlers.onError?.(error instanceof Error ? error.message : String(error));
          handlers.onState("offline");
          return;
        }
        const controller = new AbortController();
        activeAbort = controller;
        try {
          const response = await fetch(`${apiBase(info)}/api/events`, {
            headers: { Authorization: `Bearer ${info.token}` },
            signal: controller.signal,
          });
          if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
          handlers.onState("live");
          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let buffer = "";
          const processFrame = (frame: string): boolean => {
            let event = "message";
            const dataLines: string[] = [];
            for (const line of frame.split(/\r?\n/)) {
              if (line.startsWith("event:")) event = line.slice(6).trim();
              else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
            }
            if (dataLines.length === 0) return true;
            try {
              const data: unknown = JSON.parse(dataLines.join("\n"));
              if (event === "ready") {
                const readyError = validateReadyEvent(data, message => handlers.onError?.(message));
                if (readyError) {
                  protocolFailed = true;
                  protocolError = readyError;
                  controller.abort();
                  return false;
                }
                webEnabled = boardWebEnabled(data);
              }
              handlers.onEvent(event, data);
            } catch {
              /* ignore malformed frame */
            }
            return true;
          };
          while (!closed && !controller.signal.aborted) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            let separator = buffer.indexOf("\n\n");
            while (separator >= 0) {
              const frame = buffer.slice(0, separator);
              buffer = buffer.slice(separator + 2);
              separator = buffer.indexOf("\n\n");
              if (!processFrame(frame)) return;
            }
          }
        } catch {
          /* connection failed or aborted */
        } finally {
          if (activeAbort === controller) activeAbort = null;
        }
        if (closed || protocolFailed) return;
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
}
export function createOfflineBoardTuiSource(
  storeHome: string,
  env: NodeJS.ProcessEnv = process.env,
  options: { workspaceHome?: string } = {},
): BoardTuiDataSource {
  let closed = false;
  const workspaceHome = options.workspaceHome ?? storeHome;
  const boundTaskId = env.BOTS_TASK_ID?.trim();
  return {
    kind: "offline",
    home: storeHome,
    boardInfo: null,
    boardBaseUrl: null,
    openUrl: null,
    itemUrl() { return null; },
    async fetchItems() {
      return listOfflineWorkspaceItems(storeHome, workspaceHome, boundTaskId);
    },
    async fetchTerminals() {
      return { available: false, terminals: [] };
    },
    async submitAnswers(item, answers) {
      requireOfflineWorkspaceItem(storeHome, workspaceHome, item.id, { requireRegistered: true, boundTaskId });
      answerBoardItemEntry(storeHome, item.id, answers);
      return tryDeliverBoardItem(storeHome, item.id, { env, entry: runtimeEntries().boardEntry });
    },
    async deliverItem(item, replyTo) {
      const current = requireOfflineWorkspaceItem(storeHome, workspaceHome, item.id, { requireRegistered: true, boundTaskId });
      if (current.status !== "answered") throw new BoardTuiHttpError("item has not been answered yet", 409);
      return tryDeliverBoardItem(storeHome, item.id, {
        env, target: replyTo, retry: true, entry: runtimeEntries().boardEntry,
      });
    },
    subscribe(handlers) {
      handlers.onState("offline");
      const timer = setInterval(() => {
        if (closed) return;
        try {
          handlers.onEvent("items", {
            hostHome: storeHome, workspaces: [workspaceHome],
            items: listOfflineWorkspaceItems(storeHome, workspaceHome, boundTaskId),
          });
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
  storeHome?: string;
  env?: NodeJS.ProcessEnv;
  registerWorkspace?: boolean;
}): Promise<BoardTuiDataSource> {
  const env = options.env ?? process.env;
  const storeHome = options.storeHome ?? options.home;
  let discovery: Awaited<ReturnType<typeof discoverBoard>>;
  try {
    const settings = resolveBoardSettings({ home: storeHome, env });
    discovery = await discoverBoard(storeHome, {
      env, host: settings.host, port: settings.port, publicUrl: settings.publicUrl,
    });
  } catch {
    return createOfflineBoardTuiSource(storeHome, env, { workspaceHome: options.home });
  }
  if (discovery.running && discovery.info) {
    const health = await postBoardJson(discovery.info, "GET", "/api/health");
    if (!health.ok || !isRecord(health.data)) {
      throw new Error(`Board health check failed (${health.error || `HTTP ${health.status}`}). Restart the Board and retry.`);
    }
    assertBoardProtocol(health.data);
    if (options.registerWorkspace) {
      try {
        await postBoardJson(discovery.info, "POST", "/api/workspaces/register", { home: options.home }, 2000);
      } catch { /* keep direct connection */ }
    }
    return createOnlineBoardTuiSource(discovery.info, { home: options.home });
  }
  return createOfflineBoardTuiSource(storeHome, env, { workspaceHome: options.home });
}
