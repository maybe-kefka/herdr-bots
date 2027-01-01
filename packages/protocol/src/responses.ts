import { isTaskId } from "./tasks.js";
import { isAssetScope } from "./asset-scope.js";
import { validateTaskRecord } from "./task-validation.js";
import type { TaskHandlerCatalogPayload } from "./task-handlers.js";
import { isRecord, type BoardArtifactView } from "./types.js";

interface ResponseTaskInput {
  eventId: string;
  kind: "TASK" | "TASK_FOLLOWUP" | "RESULT" | "BLOCKED" | "BOARD_REPLY";
  at: string;
  text: string;
}

type ResponseTaskContext = { state: "none" } | { state: "active" | "stale"; taskId: string; ownerEpoch: number };

export function isArtifactView(value: unknown): value is BoardArtifactView {
  return isRecord(value) && typeof value.id === "string" && value.id.length > 0 &&
    (value.name === null || typeof value.name === "string") && typeof value.title === "string" &&
    (value.scope === null || typeof value.scope === "string") && isAssetScope(value.assetScope) &&
    (value.kind === "html" || value.kind === "images" || value.kind === "markdown" || value.kind === "file" || value.kind === "url") &&
    (value.sourceType === "local" || value.sourceType === "url") && typeof value.source === "string" &&
    (value.entry === null || typeof value.entry === "string") && typeof value.home === "string" &&
    typeof value.createdAt === "string" && typeof value.updatedAt === "string" && typeof value.workspace === "string" &&
    (value.sandboxPath === null || typeof value.sandboxPath === "string") &&
    typeof value.isDirectory === "boolean" && typeof value.exists === "boolean";
}

function validHandler(value: unknown): boolean {
  return isRecord(value) && typeof value.name === "string" && typeof value.workspace === "string" &&
    (value.origin === "workspace" || value.origin === "default") && (value.role === undefined || typeof value.role === "string") &&
    (value.session === "resident" || value.session === "per-task") &&
    (value.mode === "ro" || value.mode === "rw") && typeof value.description === "string" &&
    Array.isArray(value.capabilities) && value.capabilities.every(item => typeof item === "string");
}

export function isHandlerCatalog(value: unknown): value is TaskHandlerCatalogPayload {
  return isRecord(value) && typeof value.defaultWorkspace === "string" &&
    Array.isArray(value.workspaces) && value.workspaces.every(group =>
      isRecord(group) && typeof group.path === "string" && typeof group.isDefault === "boolean" &&
      Array.isArray(group.ownHandlers) && group.ownHandlers.every(validHandler) &&
      Array.isArray(group.defaultFallbackHandlers) && group.defaultFallbackHandlers.every(validHandler)) &&
    (value.instances === undefined || (Array.isArray(value.instances) && value.instances.every(instance =>
      isRecord(instance) && typeof instance.terminalId === "string" && typeof instance.name === "string" &&
      typeof instance.workspace === "string" && typeof instance.cwd === "string" && typeof instance.status === "string"))) &&
    (value.issues === undefined || (Array.isArray(value.issues) && value.issues.every(issue =>
      isRecord(issue) && typeof issue.workspace === "string" && typeof issue.message === "string")));
}

function validInput(value: unknown): value is ResponseTaskInput {
  if (!isRecord(value)) return false;
  const { kind, eventId, at, text } = value;
  return (kind === "TASK" || kind === "TASK_FOLLOWUP" || kind === "RESULT" || kind === "BLOCKED" || kind === "BOARD_REPLY") &&
    typeof eventId === "string" && eventId.length > 0 && typeof at === "string" && typeof text === "string";
}

export function isTaskContextResponse(value: unknown, requested?: string | null): value is ResponseTaskContext & { unread: ResponseTaskInput[] } {
  if (!isRecord(value) || !Array.isArray(value.unread) || !value.unread.every(validInput)) return false;
  const { state, taskId, ownerEpoch } = value;
  if (state === "none") return !requested && taskId === undefined && ownerEpoch === undefined && value.unread.length === 0;
  if (requested !== undefined && (requested !== taskId || state !== "active")) return false;
  return (state === "active" || state === "stale") && isTaskId(taskId) &&
    typeof ownerEpoch === "number" && Number.isSafeInteger(ownerEpoch) && ownerEpoch > 0;
}

export function taskResponse(value: unknown, taskId?: string) {
  try {
    const task = validateTaskRecord(value);
    if (taskId !== undefined && task.id !== taskId) throw new Error("Mismatched task id");
    return task;
  } catch (cause) {
    throw new Error("Invalid Board task response. Verify the task before retrying.", { cause });
  }
}
