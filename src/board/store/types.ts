import type { BoardArtifactMetadata } from "@herdr-bots/protocol/types";

export * from "@herdr-bots/protocol/types";

export const BOARD_TERMINAL_NAME = "bots-board";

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

export interface BoardArtifact extends BoardArtifactMetadata {
  readToken: string | null;
}
