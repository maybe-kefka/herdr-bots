import { isAssetScope, type AssetScope } from "@herdr-bots/protocol/asset-scope";
import { isTaskId } from "@herdr-bots/protocol/tasks";
import { isRecord, type BoardItem } from "@herdr-bots/protocol/types";
import { validateAnswers, validateFields } from "@herdr-bots/protocol/fields";
import type { BoardArtifact, TerminalState } from "../model/records.js";
import { workspaceIdFor } from "./workspace-identity.js";

function workspaceScopeFor(home: string): AssetScope {
  return { kind: "workspace", workspaceId: workspaceIdFor(home) };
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
  const rawScope = raw.assetScope;
  if (rawScope !== undefined && !isAssetScope(rawScope)) return null;
  const homeValue = typeof raw.home === "string" ? raw.home : home;
  const assetScope: AssetScope = rawScope ?? workspaceScopeFor(homeValue);
  return {
    id: raw.id,
    name: typeof raw.name === "string" ? raw.name : null,
    title: raw.title,
    scope: typeof raw.scope === "string" ? raw.scope : null,
    assetScope,
    kind, sourceType, source: raw.source,
    entry: typeof raw.entry === "string" ? raw.entry : null,
    readToken: sourceType === "local" && typeof readToken === "string" ? readToken : null,
    home: homeValue,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
  };
}

function nullableString(value: unknown): boolean {
  return value === null || typeof value === "string";
}

function stringList(value: unknown): boolean {
  return Array.isArray(value) && value.every(item => typeof item === "string");
}

function optionalStrings(record: Record<string, unknown>, keys: string[]): boolean {
  return keys.every(key => record[key] === undefined || typeof record[key] === "string");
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

function itemBaseValid(value: Record<string, unknown>): boolean {
  return typeof value.id === "string" && value.id.length > 0 &&
    typeof value.home === "string" && typeof value.title === "string" && typeof value.summary === "string" &&
    nullableString(value.scope) && nullableString(value.replyTo) && nullableString(value.bot) &&
    nullableString(value.team) && nullableString(value.role) && nullableString(value.runId) &&
    (value.taskId === undefined || isTaskId(value.taskId)) && (value.status === "open" || value.status === "answered") &&
    typeof value.createdAt === "string" && optionalStrings(value, ["updatedAt", "answeredAt"]) &&
    stringList(value.files) && (value.artifacts === undefined || stringList(value.artifacts)) &&
    validDelivery(value.delivery) && validForm(value.fields, value.answers);
}

export function isCommandItem(value: unknown): value is BoardItem {
  if (!isRecord(value) || !itemBaseValid(value) || !isAssetScope(value.assetScope)) return false;
  if (value.assetScope.kind === "task") return value.taskId === value.assetScope.taskId;
  return value.taskId === undefined;
}

// Legacy v0/v1/v2 JSON may lack assetScope; derive it from taskId or the item's home workspace.
export function normalizeBoardItem(value: unknown, fallbackHome?: string): BoardItem | null {
  if (!isRecord(value) || !itemBaseValid(value)) return null;
  let assetScope: AssetScope;
  if (value.assetScope !== undefined) {
    if (!isAssetScope(value.assetScope)) return null;
    assetScope = value.assetScope;
  } else if (value.taskId !== undefined) {
    if (typeof value.taskId !== "string" || !isTaskId(value.taskId)) return null;
    assetScope = { kind: "task", taskId: value.taskId };
  } else {
    const rawHome: unknown = value.home;
    const home = typeof rawHome === "string" && rawHome.trim().length > 0 ? rawHome : fallbackHome;
    if (!home) return null;
    assetScope = workspaceScopeFor(home);
  }
  if (assetScope.kind === "task") {
    const next: Record<string, unknown> = { ...value, assetScope, taskId: assetScope.taskId };
    return isCommandItem(next) ? next : null;
  }
  const { taskId: _dropped, ...rest } = value;
  const next: Record<string, unknown> = { ...rest, assetScope };
  return isCommandItem(next) ? next : null;
}

export function validItem(value: unknown): value is BoardItem {
  return isCommandItem(value) && /^[A-Za-z0-9_-]{1,80}$/.test(value.id)
    && (value.status !== "answered" || value.answers !== undefined);
}
