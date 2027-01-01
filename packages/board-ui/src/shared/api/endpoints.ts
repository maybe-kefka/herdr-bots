import { api, ApiError, boardRequest, boardResourceUrl } from "./client.js";
import { isArtifactView } from "@herdr-bots/protocol/responses";
import { isAssetScope } from "@herdr-bots/protocol/asset-scope";
import type {
  FsFilePreviewResponse, FsTreeResponse, FsWatchResponse,
} from "@herdr-bots/protocol/fs-tree";
import type {
  BoardWorkspacesPayload, WorkspaceBrowsePayload, WorkspaceCatalogPayload,
} from "@herdr-bots/protocol/catalog";
import type { QuickLaunchPreviewResult, QuickLaunchReceipt } from "@herdr-bots/protocol/launch";
import type { TaskActivity, TaskRecord } from "@herdr-bots/protocol/tasks";
import type { TaskHandlerCatalogPayload, TaskHandlerSelection } from "@herdr-bots/protocol/task-handlers";

export type {
  BoardWorkspaceEntry, BoardWorkspacesPayload, WorkspaceBrowseEntry, WorkspaceBrowsePayload,
  WorkspaceBrowseRoot, WorkspaceCatalogBot, WorkspaceCatalogIssue, WorkspaceCatalogPayload,
  WorkspaceCatalogTeam, WorkspaceCatalogTeamRole,
} from "@herdr-bots/protocol/catalog";
export type { TaskRecord } from "@herdr-bots/protocol/tasks";
export type { TaskHandlerCatalogPayload, TaskHandlerEntry } from "@herdr-bots/protocol/task-handlers";

export interface TaskAttachmentUploadPayload {
  name: string;
  mime: string;
  data: string;
}

export interface CreateBoardTaskRequest extends TaskHandlerSelection {
  title: string;
  prompt?: string;
  summary?: string;
  scope?: string | null;
  handler: string;
  workspace?: string;
  originWorkspace?: string;
  cwd?: string;
  parentTaskId?: string | null;
  attachments?: TaskAttachmentUploadPayload[];
}

export function fetchTaskHandlerCatalog(): Promise<TaskHandlerCatalogPayload> {
  return api<TaskHandlerCatalogPayload>("/api/task-handlers");
}

export function fetchTaskActivity() {
  return api<Record<string, TaskActivity>>("/api/task-activity");
}

export function fetchTasks(): Promise<{ tasks: TaskRecord[] }> {
  return api<{ tasks: TaskRecord[] }>("/api/tasks");
}

export function createBoardTask(body: CreateBoardTaskRequest): Promise<TaskRecord> {
  return api<TaskRecord>("/api/tasks", { method: "POST", body });
}

export function requestTaskFollowup(
  taskId: string, message: string, attachments?: TaskAttachmentUploadPayload[],
): Promise<TaskRecord & { followupEventId?: string }> {
  return api<TaskRecord & { followupEventId?: string }>(`/api/tasks/${encodeURIComponent(taskId)}/followup`, { method: "POST", body: { message, attachments } });
}

export function requestTaskHandoff(
  taskId: string,
  handler: string,
  options: TaskHandlerSelection & { workspace?: string; cwd?: string; force?: boolean } = {},
): Promise<TaskRecord> {
  return api<TaskRecord>(`/api/tasks/${encodeURIComponent(taskId)}/handoff`, {
    method: "POST",
    body: {
      handler,
      ...(options.workspace ? { workspace: options.workspace } : {}),
      ...(options.cwd ? { cwd: options.cwd } : {}),
      ...(options.targetTerminalId ? { targetTerminalId: options.targetTerminalId } : {}),
      ...(options.startNew ? { startNew: true } : {}),
      ...(options.force ? { force: true } : {}),
    },
  });
}

export function requestTaskDone(taskId: string, result?: string): Promise<TaskRecord> {
  return api<TaskRecord>(`/api/tasks/${encodeURIComponent(taskId)}/done`, {
    method: "POST", body: result?.trim() ? { result: result.trim() } : {},
  });
}

export function requestTaskRetry(taskId: string): Promise<TaskRecord> {
  return api<TaskRecord>(`/api/tasks/${encodeURIComponent(taskId)}/retry`, {
    method: "POST", body: {},
  });
}

export interface BoardWorkspaceMutationPayload extends BoardWorkspacesPayload {
  added?: boolean;
  workspace?: string;
  removed?: string;
  defaultReset?: boolean;
}

export interface BoardSessionPayload {
  sessionId: string;
  hcTerminal: string | null;
  bot: string | null;
  home: string;
  acquiredAt: string;
}

export interface BoardLifecyclePayload {
  activeSessions: number;
  sessions?: BoardSessionPayload[];
  staleBuild?: boolean;
  activeWork?: { deliveringAsks?: number; activeTasks?: number };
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

export interface ArtifactSnapshot<T> {
  hostHome: string;
  workspaces: string[];
  artifacts: T[];
  reason?: "reset" | "update";
}

export function fetchBoardHealth(): Promise<unknown> {
  return api<unknown>("/api/health");
}

export function fetchArtifactsSnapshot<T = unknown>(): Promise<ArtifactSnapshot<T>> {
  return api<ArtifactSnapshot<unknown>>("/api/artifacts").then(data => {
    if (!data || !Array.isArray(data.artifacts) || !data.artifacts.every(isArtifactView)) {
      throw new Error("Invalid Board artifacts response: expected v3 artifact views with assetScope");
    }
    return data as ArtifactSnapshot<T>;
  });
}

export function fetchArtifactEntries<T = unknown>(home: string, id: string): Promise<{ id: string; home: string; entries: T[] }> {
  return api(`/api/artifacts/${encodeURIComponent(id)}/entries?home=${encodeURIComponent(home)}`);
}

export function fetchArtifactText(home: string, id: string): Promise<{
  id: string; home: string; path: string; content: string; size: number; truncated: boolean;
}> {
  return api(`/api/artifacts/${encodeURIComponent(id)}/text?home=${encodeURIComponent(home)}`);
}

export function requestRemoveArtifact(home: string, id: string): Promise<{ ok: boolean; id: string; home: string }> {
  return api("/api/artifacts/remove", { method: "POST", body: { home, id } });
}

export function fetchWorkspaces(): Promise<BoardWorkspacesPayload> {
  return api<BoardWorkspacesPayload>("/api/workspaces");
}

export function fetchWorkspaceBrowse(
  path?: string | null,
  options: { includeHidden?: boolean; signal?: AbortSignal } = {},
): Promise<WorkspaceBrowsePayload> {
  const params = new URLSearchParams();
  if (path && path.trim()) params.set("path", path.trim());
  if (options.includeHidden) params.set("hidden", "1");
  const query = params.toString();
  return api<WorkspaceBrowsePayload>(
    query ? `/api/workspaces/browse?${query}` : "/api/workspaces/browse",
    options.signal ? { signal: options.signal } : {},
  );
}

export function registerBoardWorkspace(home: string): Promise<BoardWorkspaceMutationPayload> {
  return api<BoardWorkspaceMutationPayload>("/api/workspaces/register", { method: "POST", body: { home } });
}

export function removeBoardWorkspace(home: string): Promise<BoardWorkspaceMutationPayload> {
  return api<BoardWorkspaceMutationPayload>("/api/workspaces/remove", { method: "POST", body: { home } });
}

export function setDefaultBoardWorkspace(home: string): Promise<BoardWorkspaceMutationPayload> {
  return api<BoardWorkspaceMutationPayload>("/api/workspaces/default", { method: "POST", body: { home } });
}

export function fetchWorkspaceCatalog(home: string, signal?: AbortSignal): Promise<WorkspaceCatalogPayload> {
  return api<WorkspaceCatalogPayload>(`/api/workspace/catalog?home=${encodeURIComponent(home)}`, signal ? { signal } : {});
}

export type QuickLaunchRequestBody =
  | {
    kind: "bot"; home: string; cwd: string; bot: string;
    mode?: "ro" | "rw"; launch?: string; task?: string; taskId?: string; scope?: string; name?: string;
  }
  | {
    kind: "team"; home: string; cwd: string; team: string;
    mode?: "ro" | "rw"; launch?: string; task?: string; taskId?: string; scope?: string; name?: string;
  };

export type LaunchPreviewResponse = QuickLaunchPreviewResult;
export type QuickLaunchResponse = QuickLaunchReceipt;

export function requestLaunchPreview(body: QuickLaunchRequestBody, signal?: AbortSignal): Promise<LaunchPreviewResponse> {
  return api<LaunchPreviewResponse>("/api/launch/preview", {
    method: "POST",
    body,
    ...(signal ? { signal } : {}),
  });
}

export function requestQuickLaunch(body: QuickLaunchRequestBody): Promise<QuickLaunchResponse> {
  return api<QuickLaunchResponse>("/api/launch", { method: "POST", body });
}

export function fetchItemsSnapshot<T extends BoardItemLike>(): Promise<{
  hostHome: string;
  workspaces: string[];
  items: T[];
  lifecycle?: unknown;
  reason?: "reset" | "update";
}> {
  return api<{
    hostHome: string; workspaces: string[]; items: T[]; lifecycle?: unknown; reason?: "reset" | "update";
  }>("/api/items").then(data => {
    const items = Array.isArray(data?.items) ? data.items : null;
    if (!items || !items.every(item => isAssetScope((item as { assetScope?: unknown }).assetScope))) {
      throw new Error("Invalid Board items response: expected v3 items with assetScope");
    }
    return data;
  });
}

export function fetchTerminalsSnapshot<T extends BoardTerminalLike>(scope = "all"): Promise<{
  available: boolean;
  terminals: T[];
  reason?: "reset" | "update";
}> {
  return api(`/api/terminals?scope=${encodeURIComponent(scope)}`);
}

export function submitBoardItem<T extends BoardItemLike>(home: string, id: string, answers: Record<string, unknown>): Promise<{ item?: T; task?: TaskRecord }> {
  return api("/api/items/submit", { method: "POST", body: { home, id, answers } });
}

export function deliverBoardItem<T extends BoardItemLike>(home: string, id: string, replyTo: string | null): Promise<{ item?: T }> {
  const body: Record<string, unknown> = { home, id };
  if (replyTo) body.replyTo = replyTo;
  return api("/api/items/deliver", { method: "POST", body });
}

export interface BoardFilePreviewResponse {
  kind?: "text" | "image";
  path?: string;
  content?: string;
  size?: number;
  mime?: string;
  rawUrl?: string;
}

async function fetchPreview<T extends { rawUrl?: string }>(path: string): Promise<T> {
  const data = await api<T>(path);
  return data.rawUrl ? { ...data, rawUrl: boardResourceUrl(data.rawUrl) } : data;
}

export function fetchBoardFile(home: string, id: string, path: string): Promise<BoardFilePreviewResponse> {
  return fetchPreview<BoardFilePreviewResponse>(`/api/items/file?home=${encodeURIComponent(home)}&id=${encodeURIComponent(id)}&path=${encodeURIComponent(path)}`);
}

export interface FsTreeFetchResult {
  status: 200 | 304;
  etag: string | null;
  data?: FsTreeResponse;
}

export async function fetchFsTree(
  home: string, path: string, options: { ifNoneMatch?: string | null } = {},
): Promise<FsTreeFetchResult> {
  const url = `/api/fs/tree?home=${encodeURIComponent(home)}&path=${encodeURIComponent(path)}`;
  const headers: Record<string, string> = {};
  if (options.ifNoneMatch) headers["If-None-Match"] = options.ifNoneMatch;
  const response = await boardRequest(url, { headers });
  if (response.status === 304) {
    return { status: 304, etag: response.headers.get("etag") ?? options.ifNoneMatch ?? null };
  }
  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  if (!response.ok) {
    const record = data as { error?: string } | null;
    throw new ApiError(record?.error || `HTTP ${response.status}`, response.status);
  }
  return { status: 200, etag: response.headers.get("etag"), data: data as FsTreeResponse };
}

export function fetchFsFile(home: string, path: string): Promise<FsFilePreviewResponse> {
  return fetchPreview<FsFilePreviewResponse>(`/api/fs/file?home=${encodeURIComponent(home)}&path=${encodeURIComponent(path)}`);
}

export function requestFsWatch(
  clientId: string, home: string, paths: readonly string[],
): Promise<FsWatchResponse> {
  return api<FsWatchResponse>("/api/fs/watch", {
    method: "POST",
    body: { clientId, home, paths },
  });
}

export function requestKillTerminal(address: string): Promise<unknown> {
  return api("/api/terminals/kill", { method: "POST", body: { id: address } });
}

export function requestRmTerminal(address: string): Promise<unknown> {
  return api("/api/terminals/rm", { method: "POST", body: { id: address } });
}

export interface BatchCleanTerminalItemResult {
  id: string;
  address: string;
  name: string | null;
  initialState: "live" | "finished" | "unknown";
  operation: "kill+rm" | "rm" | "none";
  ok: boolean;
  stage?: "resolve" | "guard" | "kill" | "rm";
  error?: string;
}

export interface BatchCleanTerminalsResponse {
  ok: boolean;
  total: number;
  succeeded: number;
  failed: number;
  live: number;
  finished: number;
  results: BatchCleanTerminalItemResult[];
}

export function requestBatchCleanTerminals(ids: string[]): Promise<BatchCleanTerminalsResponse> {
  return api<BatchCleanTerminalsResponse>("/api/terminals/batch-clean", { method: "POST", body: { ids } });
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

export function fetchTaskTranscript<T>(options: {
  taskId: string; roleId: string; terminalId: string; revision?: string; signal: AbortSignal;
}): Promise<T> {
  const query = new URLSearchParams({ id: options.terminalId, taskId: options.taskId, roleId: options.roleId, limit: "200" });
  if (options.revision) query.set("revision", options.revision);
  return api<T>(`/api/terminals/transcript?${query}`, { signal: options.signal });
}

export function fetchTerminalTranscript<T = unknown>(address: string, limit = 60, signal?: AbortSignal): Promise<T> {
  const query = `id=${encodeURIComponent(address)}&limit=${encodeURIComponent(String(limit))}`;
  return api<T>(`/api/terminals/transcript?${query}`, signal ? { signal } : {});
}
