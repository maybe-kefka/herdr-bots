import { TASK_ID_PATTERN } from "./tasks.js";

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export const BOARD_PROTOCOL_MAJOR = 2;
export const BOARD_CAPABILITY_SCOPED_ASSETS = "scoped-assets";

export type AssetScope =
  | { kind: "workspace"; workspaceId: string }
  | { kind: "task"; taskId: string };

const SCOPE_ID_PATTERN = TASK_ID_PATTERN;

export function isAssetScope(value: unknown): value is AssetScope {
  if (!isRecord(value)) return false;
  const keys = Object.keys(value);
  if (keys.length !== 2) return false;
  if (value.kind === "workspace") {
    return keys.includes("workspaceId") && typeof value.workspaceId === "string"
      && SCOPE_ID_PATTERN.test(value.workspaceId);
  }
  if (value.kind === "task") {
    return keys.includes("taskId") && typeof value.taskId === "string"
      && SCOPE_ID_PATTERN.test(value.taskId);
  }
  return false;
}
