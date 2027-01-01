import type { AssetScope } from "./asset-scope.js";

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
  assetScope: AssetScope;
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

export type ArtifactKind = "html" | "images" | "markdown" | "file" | "url";
export type ArtifactSourceType = "local" | "url";

export interface BoardArtifactMetadata {
  id: string;
  name: string | null;
  title: string;
  scope: string | null;
  assetScope: AssetScope;
  kind: ArtifactKind;
  sourceType: ArtifactSourceType;
  source: string;
  entry: string | null;
  home: string;
  createdAt: string;
  updatedAt: string;
}

export interface BoardArtifactView extends BoardArtifactMetadata {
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
