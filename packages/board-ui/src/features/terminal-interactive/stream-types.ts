export type StreamPhase = "connecting" | "live" | "reconnecting" | "snapshot";
export type TerminalMode = "interactive" | "observe";

export interface StreamMetaPayload {
  id?: string;
  mode?: string;
  streamId?: string | null;
  fallbackReason?: string;
  cols?: number | null;
  rows?: number | null;
  state?: string;
}

export interface StreamSizePayload {
  id?: string;
  cols?: number | null;
  rows?: number | null;
}

export interface SnapshotPayload {
  output?: string;
  cols?: number | null;
  rows?: number | null;
}
