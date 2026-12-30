// 看板服务端接口与运行时类型。
import type { BoardTerminalSnapshot } from "../shared/terminal-types.js";
import type { SessionObservabilityProvider } from "../store/transcript.js";
import type { BoardServerInfo } from "../store/types.js";
import type { HcAttachResult, HcClientAttachSession, HcFramedAttachSession } from "../hc/index.js";
import type { BoardCatalogExecutor } from "../store/catalog.js";
import type { BoardWorkspacesPayload } from "../shared/catalog.js";
import type { BoardLaunchExecutor } from "./launch-service.js";
import type { FsWatchStats } from "./fs-watch.js";
import type { BoardActiveWork } from "./active-work.js";

export type { BoardTerminalGroup, BoardTerminalSnapshot, BoardTerminalView } from "../shared/terminal-types.js";
export type { BoardActiveWork } from "./active-work.js";

export interface CreateBoardServerOptions {
  home: string;
  host?: string;
  port?: number;
  publicUrl?: string | null;
  hcEnabled?: boolean;
  env?: NodeJS.ProcessEnv;
  pollIntervalMs?: number;
  deliveryIntervalMs?: number;
  terminalStreamHeartbeatMs?: number;
  terminalObserverKillGraceMs?: number;
  terminalBatchCleanTimeoutMs?: number;
  interactiveDetachGraceMs?: number;
  autoShutdown?: boolean;
  idleGraceMs?: number;
  sessionSweepIntervalMs?: number;
  buildAssetsDir?: string;
  buildWatchFiles?: string[];
  buildCheckTtlMs?: number;
  buildMonitorIntervalMs?: number;
  catalogExecutor?: BoardCatalogExecutor;
  sessionProvider?: SessionObservabilityProvider;
  defaultWorkspace?: string | null;
  launchExecutor?: BoardLaunchExecutor;
  livenessEnabled?: boolean;
  livenessIdleDebounceMs?: number;
  livenessCheckIntervalMs?: number;
  fsTreeLimit?: number;
  fsWatchLimit?: number;
  fsWatchSupported?: boolean;
  fsWatchOverflowThreshold?: number;
}

export interface BoardSessionLease {
  sessionId: string;
  pid?: number;
  hcTerminal: string | null;
  targetTerminal?: string | null;
  home: string;
  bot: string | null;
  acquiredAt: string;
}

export interface BoardLifecycleSession {
  sessionId: string;
  hcTerminal: string | null;
  bot: string | null;
  home: string;
  acquiredAt: string;
}

export interface BoardLifecycleSnapshot {
  activeSessions: number;
  sessions: BoardLifecycleSession[];
  autoShutdown: boolean;
  idleGraceMs: number;
  shutdownAt: string | null;
  staleBuild: boolean;
  activeWork: BoardActiveWork;
}

export interface TerminalStreamSession {
  readonly terminalId: string;
  notifySize(cols: number, rows: number): void;
  close(): Promise<void>;
}

export interface InteractiveTerminalSession {
  readonly streamId: string;
  readonly terminalId: string;
  sendInput(dataBase64: string): boolean;
  resize(cols: number, rows: number): boolean;
  close(): Promise<void>;
}

export interface BoardServerController {
  readonly home: string;
  readonly info: BoardServerInfo;
  start(): Promise<BoardServerInfo>;
  stop(): Promise<void>;
  refreshTerminals(reason?: string): BoardTerminalSnapshot;
  processDeliveries(): void;
  addStopHook(hook: () => void): void;
  workspaceSnapshot(): BoardWorkspacesPayload;
  clientCount(): number;
  fsWatchStats(): FsWatchStats;
}

export const MAX_TERMINAL_INPUT_BYTES = 64 * 1024;
export const MAX_TERMINAL_INPUT_BASE64 = Math.ceil(MAX_TERMINAL_INPUT_BYTES / 3) * 4;
export const MAX_TERMINAL_SEND_TEXT = 8192;

export interface TerminalStreamAttachOutcome {
  fallbackReason: string | null;
  framed: HcFramedAttachSession | null;
  attached: HcAttachResult | null;
  unifiedAttach: HcClientAttachSession | null;
  unifiedAttachRole: "interactive" | "observe" | null;
  streamAborted: boolean;
}
