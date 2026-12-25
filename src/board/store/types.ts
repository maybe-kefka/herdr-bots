// 看板卡片、投递与服务发现的数据类型。
export type { BoardLinkPlanState, BoardMountMode, BoardPlanReason, BoardPlanState } from "../../types.js";

export const BOARD_TERMINAL_NAME = "bots-board";
export const BOARD_PREVIEW_LIMIT = 256 * 1024;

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
  bot: string | null;
  team: string | null;
  role: string | null;
  runId: string | null;
  status: "open" | "answered";
  fields: BoardField[];
  files: string[];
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

export interface BoardDiscovery {
  running: boolean;
  info?: BoardServerInfo;
  source?: "workspace" | "hc" | "port";
  hcTerminal?: string | null;
  staleServerFile?: string | null;
}
