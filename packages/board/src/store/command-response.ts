import {
  isRecord, isTaskId, validateTaskRecord,
  type BoardArtifactView, type TaskHandlerCatalogPayload,
} from "@herdr-bots/protocol";
import type { TaskInput } from "@herdr-bots/collab";
import type { TaskContext } from "@herdr-bots/collab/records";

function nullableString(value: unknown): boolean {
  return value === null || typeof value === "string";
}

export function isArtifactView(value: unknown): value is BoardArtifactView {
  return isRecord(value) && typeof value.id === "string" && value.id.length > 0 &&
    nullableString(value.name) && typeof value.title === "string" && nullableString(value.scope) &&
    (value.kind === "html" || value.kind === "images" || value.kind === "markdown" || value.kind === "file" || value.kind === "url") &&
    (value.sourceType === "local" || value.sourceType === "url") && typeof value.source === "string" &&
    nullableString(value.entry) && typeof value.home === "string" && typeof value.createdAt === "string" &&
    typeof value.updatedAt === "string" && typeof value.workspace === "string" && nullableString(value.sandboxPath) &&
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

function validInput(value: unknown): value is TaskInput {
  if (!isRecord(value)) return false;
  const { kind, eventId, at, text } = value;
  return (kind === "TASK" || kind === "TASK_FOLLOWUP" || kind === "RESULT" || kind === "BLOCKED" || kind === "BOARD_REPLY") &&
    typeof eventId === "string" && eventId.length > 0 && typeof at === "string" && typeof text === "string";
}

export function isTaskContextResponse(value: unknown, requested?: string | null): value is TaskContext & { unread: TaskInput[] } {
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
