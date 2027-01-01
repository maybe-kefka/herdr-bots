import type { AssetScope } from "@herdr-bots/protocol/asset-scope";

export type BoardFieldType = "text" | "textarea" | "select" | "multiselect" | "boolean";

export interface BoardField {
  name: string;
  type: BoardFieldType;
  label: string;
  required?: boolean;
  options?: string[];
  defaultValue?: string | boolean | string[];
}

export interface BoardDelivery {
  status: "pending" | "delivering" | "delivered" | "delivery_failed";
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

export interface SplitFile {
  key: string;
  path: string;
  name: string;
  kind: "text" | "image";
  content: string;
  loading: boolean;
  size?: number;
  mime?: string;
  rawUrl?: string;
  error?: string;
}

export type InboxView = "inbox" | "failed" | "archived" | "all";
export type BoardView = InboxView | "tasks" | "artifacts" | "terminals" | "workspace";
export type WorkspaceTab = "assets" | "files" | "runs";

export function isInboxView(view: BoardView): view is InboxView {
  return view === "inbox" || view === "failed" || view === "archived" || view === "all";
}
