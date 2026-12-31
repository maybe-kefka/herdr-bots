import {
  isRecord, isTaskId, validateAnswers, validateFields, validateTaskRecord,
  type BoardArtifactView, type BoardItem, type TaskHandlerCatalogPayload,
} from "@herdr-bots/protocol";
import type { TaskInput } from "@herdr-bots/collab";
import type { TaskContext } from "./records.js";

function nullableString(value: unknown): boolean {
  return value === null || typeof value === "string";
}

function stringList(value: unknown): boolean {
  return Array.isArray(value) && value.every(item => typeof item === "string");
}

function optionalStrings(record: Record<string, unknown>, keys: string[]): boolean {
  return keys.every(key => record[key] === undefined || typeof record[key] === "string");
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

function validDelivery(value: unknown): boolean {
  if (!isRecord(value)) return false;
  const { status, target, attempts, outcome } = value;
  return (status === "pending" || status === "delivering" || status === "delivered" || status === "delivery_failed") &&
    nullableString(target) && typeof attempts === "number" && Number.isSafeInteger(attempts) && attempts >= 0 &&
    (outcome === undefined || outcome === "delivered" || outcome === "fatal" || outcome === "retryable" || outcome === "unknown") &&
    optionalStrings(value, ["id", "lastAttemptAt", "deliveredAt", "error"]);
}

function validForm(fields: unknown, answers: unknown): boolean {
  // The input parser can supply missing labels, but a stored field must already have one.
  if (!Array.isArray(fields) || !fields.every(field => isRecord(field) && typeof field.label === "string")) return false;
  try {
    const parsed = validateFields(fields);
    if (answers !== undefined) validateAnswers(parsed, answers);
    return true;
  } catch {
    return false;
  }
}

export function isCommandItem(value: unknown): value is BoardItem {
  return isRecord(value) && typeof value.id === "string" && value.id.length > 0 &&
    typeof value.home === "string" && typeof value.title === "string" && typeof value.summary === "string" &&
    nullableString(value.scope) && nullableString(value.replyTo) && nullableString(value.bot) &&
    nullableString(value.team) && nullableString(value.role) && nullableString(value.runId) &&
    (value.taskId === undefined || isTaskId(value.taskId)) && (value.status === "open" || value.status === "answered") &&
    typeof value.createdAt === "string" && optionalStrings(value, ["updatedAt", "answeredAt"]) &&
    stringList(value.files) && (value.artifacts === undefined || stringList(value.artifacts)) &&
    validDelivery(value.delivery) && validForm(value.fields, value.answers);
}

export function validItem(value: unknown): value is BoardItem {
  return isCommandItem(value) && /^[A-Za-z0-9_-]{1,80}$/.test(value.id)
    && (value.status !== "answered" || value.answers !== undefined);
}

function validHandler(value: unknown): boolean {
  return isRecord(value) && typeof value.name === "string" && typeof value.workspace === "string" &&
    (value.origin === "workspace" || value.origin === "default") && optionalStrings(value, ["role"]) &&
    (value.session === "resident" || value.session === "per-task") &&
    (value.mode === "ro" || value.mode === "rw") && typeof value.description === "string" &&
    stringList(value.capabilities);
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
