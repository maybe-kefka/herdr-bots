// 看板卡片、投递与服务发现的数据类型。
export const BOARD_TERMINAL_NAME = "bots-board";
export const BOARD_PREVIEW_LIMIT = 2 * 1024 * 1024;
export const BOARD_IMAGE_PREVIEW_LIMIT = 32 * 1024 * 1024;

export function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export type BoardFieldType = "text" | "textarea" | "select" | "multiselect" | "boolean";

export interface BoardField {
  name: string;
  type: BoardFieldType;
  label: string;
  required?: boolean;
  options?: string[];
  defaultValue?: string | boolean | string[];
}

export type BoardDeliveryStatus = "pending" | "delivering" | "delivered" | "delivery_failed";

export interface BoardDelivery {
  id?: string;
  outcome?: "delivered" | "fatal" | "retryable" | "unknown";
  status: BoardDeliveryStatus;
  target: string | null;
  attempts: number;
  lastAttemptAt?: string;
  deliveredAt?: string;
  error?: string;
}

export interface BoardItem {
  id: string;
  home: string;
  title: string;
  summary: string;
  scope: string | null;
  replyTo: string | null;
  taskId?: string;
  bot: string | null;
  team: string | null;
  role: string | null;
  runId: string | null;
  status: "open" | "answered";
  fields: BoardField[];
  files: string[];
  artifacts?: string[];
  answers?: Record<string, unknown>;
  answeredAt?: string;
  createdAt: string;
  updatedAt?: string;
  delivery: BoardDelivery;
}

export interface BoardServerInfo {
  token: string;
  pid: number;
  host: string;
  port: number;
  home: string;
  publicUrl: string | null;
  startedAt: string;
  url: string;
}

export interface BoardSessionLeasePayload {
  sessionId: string;
  pid?: number;
  hcTerminal?: string | null;
  home: string;
  bot?: string | null;
}

export interface BoardDiscovery {
  running: boolean;
  info?: BoardServerInfo;
  source?: "workspace" | "hc" | "port";
  hcTerminal?: string | null;
  staleServerFile?: string | null;
}

export type ArtifactKind = "html" | "images" | "markdown" | "file" | "url";
export type ArtifactSourceType = "local" | "url";

export interface BoardArtifact {
  id: string;
  name: string | null;
  title: string;
  scope: string | null;
  kind: ArtifactKind;
  sourceType: ArtifactSourceType;
  source: string;
  entry: string | null;
  readToken: string | null;
  home: string;
  createdAt: string;
  updatedAt: string;
}

export interface BoardArtifactView extends Omit<BoardArtifact, "readToken"> {
  workspace: string;
  sandboxPath: string | null;
  isDirectory: boolean;
  exists: boolean;
}

export interface ArtifactEntry {
  path: string;
  size: number;
  image: boolean;
}
