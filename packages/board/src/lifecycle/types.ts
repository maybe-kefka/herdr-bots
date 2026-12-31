// 看板启停、状态与计划类型。
import type { ResolvedBoardSettings } from "../config/board-config.js";
export interface BoardStartOptions {
  home: string;
  host?: string;
  port?: number;
  publicUrl?: string | null;
  env?: NodeJS.ProcessEnv;
  stopTimeoutMs?: number;
  settings?: ResolvedBoardSettings;
  apiOnly?: boolean;
  allowOrigin?: string;
}

export type { BoardSessionLeasePayload } from "../client/types.js";

export interface BoardStatusReport {
  running: boolean;
  url: string | null;
  openUrl?: string | null;
  pid: number | null;
  hcTerminal: string | null;
  hostHome: string | null;
  home: string;
  host: string;
  port: number;
  publicUrl: string | null;
  workspaces: string[];
  defaultWorkspace?: string | null;
  defaultWorkspaceSource?: "host" | "config" | "board";
  defaultWorkspaceError?: string | null;
  source: string | null;
  activeSessions: number;
  staleBuild?: boolean;
  started?: boolean;
  reused?: boolean;
  registered?: boolean;
  staleServerFile?: string | null;
}

export interface StopBoardResult {
  stopped: boolean;
  running: boolean;
  cleaned: boolean;
  hostHome: string | null;
  pid: number | null;
  removedServerFile: string | null;
  error?: string;
}
