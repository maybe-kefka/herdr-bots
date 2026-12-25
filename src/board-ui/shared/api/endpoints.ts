import { api } from "./client.js";

export interface BoardWorkspacesPayload {
  hostHome: string;
  workspaces: string[];
}

export interface BoardLifecyclePayload {
  activeSessions: number;
  autoShutdown: boolean;
  idleGraceMs: number;
  shutdownAt: string | null;
  reason?: "reset" | "update";
}

export interface BoardItemLike {
  id: string;
  home: string;
}

export interface BoardTerminalLike {
  address: string;
  state?: string;
  status?: string | null;
  turn?: number | null;
}

export function fetchWorkspaces(): Promise<BoardWorkspacesPayload> {
  return api<BoardWorkspacesPayload>("/api/workspaces");
}

export function fetchItemsSnapshot<T extends BoardItemLike>(): Promise<{
  hostHome: string;
  workspaces: string[];
  items: T[];
  lifecycle?: unknown;
  reason?: "reset" | "update";
}> {
  return api("/api/items");
}

export function fetchTerminalsSnapshot<T extends BoardTerminalLike>(scope = "all"): Promise<{
  available: boolean;
  terminals: T[];
  reason?: "reset" | "update";
}> {
  return api(`/api/terminals?scope=${encodeURIComponent(scope)}`);
}

export function submitBoardItem<T extends BoardItemLike>(home: string, id: string, answers: Record<string, unknown>): Promise<{ item?: T }> {
  return api("/api/items/submit", { method: "POST", body: { home, id, answers } });
}

export function deliverBoardItem<T extends BoardItemLike>(home: string, id: string, replyTo: string | null): Promise<{ item?: T }> {
  const body: Record<string, unknown> = { home, id };
  if (replyTo) body.replyTo = replyTo;
  return api("/api/items/deliver", { method: "POST", body });
}

export function fetchBoardFile(home: string, id: string, path: string): Promise<{ content?: string }> {
  return api(`/api/items/file?home=${encodeURIComponent(home)}&id=${encodeURIComponent(id)}&path=${encodeURIComponent(path)}`);
}

export function requestKillTerminal(address: string): Promise<unknown> {
  return api("/api/terminals/kill", { method: "POST", body: { id: address } });
}

export function requestRmTerminal(address: string): Promise<unknown> {
  return api("/api/terminals/rm", { method: "POST", body: { id: address } });
}

export function requestInterruptTerminal(address: string): Promise<unknown> {
  return api("/api/terminals/interrupt", { method: "POST", body: { id: address } });
}

export function requestTerminalInput(streamId: string, data: string): Promise<unknown> {
  return api("/api/terminals/input", { method: "POST", body: { streamId, data } });
}

export function requestTerminalResize(streamId: string, cols: number, rows: number): Promise<unknown> {
  return api("/api/terminals/resize", { method: "POST", body: { streamId, cols, rows } });
}

export interface TranscriptEntryPayload {
  kind: "user" | "assistant" | "tool" | "compaction";
  [key: string]: unknown;
}

export interface TerminalTranscriptPayload {
  available: boolean;
  cli: "pi" | null;
  sessionId: string | null;
  model: string | null;
  provider: string | null;
  thinkingLevel: string | null;
  cwd: string | null;
  totals: {
    turns: number;
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens: number;
    totalTokens: number;
    costUsd: number;
  };
  truncated: boolean;
  entries: TranscriptEntryPayload[];
}

export function fetchTerminalTranscript(address: string, limit = 60, signal?: AbortSignal): Promise<TerminalTranscriptPayload> {
  const query = `id=${encodeURIComponent(address)}&limit=${encodeURIComponent(String(limit))}`;
  return api(`/api/terminals/transcript?${query}`, signal ? { signal } : {});
}
