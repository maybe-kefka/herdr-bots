// 看板启停、状态与计划类型。
import type { ResolvedBoardSettings } from "../../config/board-config.js";
import type { BoardServerController } from "../server/index.js";
import type { BoardServerInfo } from "../store/types.js";

export interface BoardStartOptions {
  home: string;
  host?: string;
  port?: number;
  publicUrl?: string | null;
  env?: NodeJS.ProcessEnv;
  stopTimeoutMs?: number;
  settings?: ResolvedBoardSettings;
  autoManaged?: boolean;
  idleGraceMs?: number;
}

export interface BoardSessionLeasePayload {
  sessionId: string;
  pid?: number;
  hcTerminal?: string | null;
  home: string;
  bot?: string | null;
}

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
  source: string | null;
  autoShutdown: boolean;
  activeSessions: number;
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

