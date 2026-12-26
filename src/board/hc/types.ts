// hc framed 协议与客户端公共类型。
export interface HcFramedSessionOptions {
  env?: NodeJS.ProcessEnv;
  command?: string;
  handshakeTimeoutMs?: number;
  requestTimeoutMs?: number;
}

export interface HcAttachRequest {
  terminal: string;
  cols: number;
  rows: number;
  history: number;
  observe?: boolean;
  resizeNotifications?: boolean;
}

export interface HcAttachResult {
  channel: number;
  cols: number;
  rows: number;
  resizeNotifications: boolean;
  automaticInput: boolean;
  terminal: Record<string, unknown> | null;
}

export type QueuedEvent = { type: string; payload?: unknown };

export interface HcFramedClientOptions {
  env?: NodeJS.ProcessEnv;
  command?: string;
  handshakeTimeoutMs?: number;
  requestTimeoutMs?: number;
  reconnectMinMs?: number;
  reconnectMaxMs?: number;
  detachWaitMs?: number;
  killGraceMs?: number;
  killWaitMs?: number;
}

export interface HcEventSnapshot {
  seq: number;
  terminals: Array<Record<string, unknown>>;
}

export interface HcEventNotification {
  type: string;
  terminal: string | null;
  data: Record<string, unknown>;
  seq: number | null;
}

export interface HcClientAttachOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface HcAttachClient {
  writeFrame(channel: number, kind: number, payload: Buffer): boolean;
  forgetAttachChannel(channel: number): void;
}

export interface PendingRpc {
  method: string;
  resolve: (result: unknown) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
  onResult?: (result: unknown) => void;
  cleanup?: () => void;
}

export interface ConnectWaiter {
  resolve: () => void;
  reject: (error: Error) => void;
}

export interface ParsedHcCliResult {
  result: unknown;
  error: string | null;
  errorKind: string | null;
}
