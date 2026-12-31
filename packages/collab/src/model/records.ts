import type { BoardArtifactMetadata } from "@herdr-bots/protocol/types";

export interface BoardArtifact extends BoardArtifactMetadata {
  readToken: string | null;
}

type Selection = { state: "active" | "stale"; taskId: string; ownerEpoch: number };
export type TaskContext = Selection | { state: "none" };
export interface TerminalState {
  selection: TaskContext;
  read: Record<string, string[]>;
  announced?: Record<string, string[]>;
  sending?: string;
}
