import type { AssetScope } from "@herdr-bots/protocol/asset-scope";
import { isAssetScope } from "@herdr-bots/protocol/asset-scope";
import { isRecord, type BoardArtifactMetadata, type BoardItem } from "@herdr-bots/protocol/types";
import type { BoardArtifact } from "../../model/records.js";
import { normalizeBoardItem } from "../codecs.js";

interface AskRow {
  id: string;
  scope_kind: "workspace" | "task";
  scope_id: string;
  status: "open" | "answered";
  asker_role_id: string | null;
  asked_epoch: number | null;
  reply_to: string | null;
  created_at: string;
  answered_at: string | null;
  updated_at: string | null;
  fields: string;
  answers: string | null;
  delivery: string;
  data: string;
}

export interface AskMeta {
  askerRoleId?: string | null;
  askedEpoch?: number | null;
}

function parseJson(value: string, label: string): unknown {
  try { return JSON.parse(value); }
  catch { throw new Error(`Invalid Board ${label} record`); }
}

function scopeOf(kind: string, id: string): AssetScope {
  return kind === "task" ? { kind: "task", taskId: id } : { kind: "workspace", workspaceId: id };
}

export function itemToAskRow(item: BoardItem, meta: AskMeta = {}): AskRow {
  if (!isAssetScope(item.assetScope)) throw new Error("Board item requires a valid assetScope");
  const scope = item.assetScope;
  const scopeId = scope.kind === "task" ? scope.taskId : scope.workspaceId;
  const { fields, answers, delivery, assetScope: _scope, taskId: _taskId, ...rest } = item;
  return {
    id: item.id,
    scope_kind: scope.kind,
    scope_id: scopeId,
    status: item.status,
    asker_role_id: scope.kind === "task" ? meta.askerRoleId ?? null : null,
    asked_epoch: scope.kind === "task" ? meta.askedEpoch ?? null : null,
    reply_to: item.replyTo,
    created_at: item.createdAt,
    answered_at: item.answeredAt ?? null,
    updated_at: item.updatedAt ?? null,
    fields: JSON.stringify(fields),
    answers: answers === undefined ? null : JSON.stringify(answers),
    delivery: JSON.stringify(delivery),
    data: JSON.stringify(rest),
  };
}

export function askRowToItem(raw: Record<string, unknown>, resolvedHome?: string | null): BoardItem | null {
  try {
    const kind = raw.scope_kind;
    const scopeId = raw.scope_id;
    if ((kind !== "workspace" && kind !== "task") || typeof scopeId !== "string") return null;
    const data = parseJson(String(raw.data), "ask");
    if (!isRecord(data)) return null;
    const answers = raw.answers === null || raw.answers === undefined ? undefined : parseJson(String(raw.answers), "ask answers");
    const item = {
      ...data,
      ...(resolvedHome && resolvedHome.trim() ? { home: resolvedHome } : {}),
      id: String(raw.id),
      assetScope: scopeOf(kind, scopeId),
      ...(kind === "task" ? { taskId: scopeId } : {}),
      status: String(raw.status),
      replyTo: raw.reply_to === null ? null : String(raw.reply_to),
      createdAt: String(raw.created_at),
      ...(raw.answered_at !== null && raw.answered_at !== undefined ? { answeredAt: String(raw.answered_at) } : {}),
      ...(raw.updated_at !== null && raw.updated_at !== undefined ? { updatedAt: String(raw.updated_at) } : {}),
      fields: parseJson(String(raw.fields), "ask fields"),
      ...(answers !== undefined ? { answers } : {}),
      delivery: parseJson(String(raw.delivery), "ask delivery"),
    };
    return normalizeBoardItem(item);
  } catch {
    return null;
  }
}

interface ArtifactRow {
  id: string;
  scope_kind: "workspace" | "task";
  scope_id: string;
  name: string | null;
  title: string;
  scope: string | null;
  kind: BoardArtifactMetadata["kind"];
  source_type: BoardArtifactMetadata["sourceType"];
  source: string;
  entry: string | null;
  read_token: string | null;
  home: string;
  created_at: string;
  updated_at: string;
}

export function artifactToRow(artifact: BoardArtifact): ArtifactRow {
  const scope = artifact.assetScope;
  if (!isAssetScope(scope)) throw new Error("Artifact requires a valid assetScope");
  return {
    id: artifact.id,
    scope_kind: scope.kind,
    scope_id: scope.kind === "task" ? scope.taskId : scope.workspaceId,
    name: artifact.name,
    title: artifact.title,
    scope: artifact.scope,
    kind: artifact.kind,
    source_type: artifact.sourceType,
    source: artifact.source,
    entry: artifact.entry,
    read_token: artifact.readToken,
    home: artifact.home,
    created_at: artifact.createdAt,
    updated_at: artifact.updatedAt,
  };
}

function artifactKindOf(value: unknown): BoardArtifactMetadata["kind"] | null {
  if (value === "html" || value === "images" || value === "markdown" || value === "file" || value === "url") return value;
  return null;
}

function artifactSourceTypeOf(value: unknown): BoardArtifactMetadata["sourceType"] | null {
  if (value === "local" || value === "url") return value;
  return null;
}

export function artifactRowToArtifact(raw: Record<string, unknown>, resolvedHome?: string | null): BoardArtifact | null {
  const kind = raw.scope_kind;
  const scopeId = raw.scope_id;
  if ((kind !== "workspace" && kind !== "task") || typeof scopeId !== "string") return null;
  const artifactKind = artifactKindOf(raw.kind);
  const sourceType = artifactSourceTypeOf(raw.source_type);
  if (!artifactKind || !sourceType) return null;
  return {
    id: String(raw.id),
    name: raw.name === null || raw.name === undefined ? null : String(raw.name),
    title: String(raw.title),
    scope: raw.scope === null || raw.scope === undefined ? null : String(raw.scope),
    assetScope: scopeOf(kind, scopeId),
    kind: artifactKind,
    sourceType,
    source: String(raw.source),
    entry: raw.entry === null || raw.entry === undefined ? null : String(raw.entry),
    readToken: raw.read_token === null || raw.read_token === undefined ? null : String(raw.read_token),
    home: resolvedHome && resolvedHome.trim() ? resolvedHome : String(raw.home),
    createdAt: String(raw.created_at),
    updatedAt: String(raw.updated_at),
  };
}
