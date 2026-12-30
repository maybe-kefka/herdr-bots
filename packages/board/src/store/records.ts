import { isTaskId } from "@herdr-bots/protocol/tasks";
import { isRecord, type BoardArtifact } from "./types.js";

export type Table = "tasks" | "items" | "artifacts" | "active_task_contexts" | "workspaces" | "delivery_queue";
export interface LegacyRecord { table: Table; id: string; data: object; source: string }

type Selection = { state: "active" | "stale"; taskId: string; ownerEpoch: number };
export type TaskContext = Selection | { state: "none" };
export interface TerminalState {
  selection: TaskContext;
  read: Record<string, string[]>;
  announced?: Record<string, string[]>;
  sending?: string;
}

export function validState(raw: unknown): raw is TerminalState {
  if (!isRecord(raw) || !isRecord(raw.selection) || !isRecord(raw.read)) return false;
  const { state, taskId, ownerEpoch } = raw.selection;
  if (state !== "none" && !((state === "active" || state === "stale") && isTaskId(taskId)
    && Number.isSafeInteger(ownerEpoch))) return false;
  const validIds = (map: unknown) => isRecord(map)
    && Object.values(map).every(ids => Array.isArray(ids) && ids.every(id => typeof id === "string"));
  return validIds(raw.read) && (raw.announced === undefined || validIds(raw.announced))
    && (raw.sending === undefined || typeof raw.sending === "string");
}

export function parseArtifact(home: string, raw: unknown): BoardArtifact | null {
  if (!isRecord(raw) || typeof raw.id !== "string" || !/^[A-Za-z0-9_-]{1,80}$/.test(raw.id)
    || typeof raw.title !== "string" || typeof raw.source !== "string" || !raw.source.trim()
    || typeof raw.createdAt !== "string" || typeof raw.updatedAt !== "string") return null;
  const { kind, sourceType, readToken } = raw;
  if (kind !== "url" && kind !== "html" && kind !== "images" && kind !== "markdown" && kind !== "file") return null;
  if (sourceType !== "url" && sourceType !== "local") return null;
  if ((kind === "url") !== (sourceType === "url")) return null;
  if (sourceType === "local" && (typeof readToken !== "string" || !readToken)) return null;
  return {
    id: raw.id,
    name: typeof raw.name === "string" ? raw.name : null,
    title: raw.title,
    scope: typeof raw.scope === "string" ? raw.scope : null,
    kind, sourceType, source: raw.source,
    entry: typeof raw.entry === "string" ? raw.entry : null,
    readToken: sourceType === "local" && typeof readToken === "string" ? readToken : null,
    home: typeof raw.home === "string" ? raw.home : home,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
  };
}

export interface TaskInput {
  eventId: string;
  kind: "TASK" | "TASK_FOLLOWUP" | "RESULT" | "BLOCKED" | "BOARD_REPLY";
  at: string;
  text: string;
}
