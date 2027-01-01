import type { TaskRecord } from "@herdr-bots/protocol/tasks";
import type { BoardItem } from "@herdr-bots/protocol/types";
import type { BoardArtifact } from "../../model/records.js";
import type { LegacyTable } from "../sqlite/schema.js";

export interface LegacyWorkspacesRegistry {
  workspaces: string[];
  defaultWorkspace?: string;
  configDefaultWorkspace?: string;
}

export type LegacyRecord =
  | { table: "tasks"; id: string; source: string; data: TaskRecord }
  | { table: "items"; id: string; source: string; data: BoardItem }
  | { table: "artifacts"; id: string; source: string; data: BoardArtifact }
  | { table: "workspaces"; id: string; source: string; data: LegacyWorkspacesRegistry }
  | { table: "active_task_contexts"; id: string; source: string; data: object }
  | { table: "delivery_queue"; id: string; source: string; data: object };

export type LegacyRowOf<T extends LegacyTable> = Extract<LegacyRecord, { table: T }>;
