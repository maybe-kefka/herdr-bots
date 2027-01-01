import { createHash, timingSafeEqual } from "node:crypto";
import type { BoardItem } from "@herdr-bots/protocol/types";
import { isRecord } from "@herdr-bots/protocol/types";
import type { BoardArtifact } from "../../model/records.js";
import { ArtifactError, TaskStoreError } from "../../model/errors.js";
import { parseArtifact, validItem } from "../codecs.js";
import { withReadableDatabase } from "./connection.js";
import { askRowToItem, artifactRowToArtifact } from "./asset-rows.js";
import { traceSql } from "./trace.js";

const MAX_PAGE_LIMIT = 200;

export type AskStatusFilter = "open" | "answered" | "all";

export interface BoardItemQuery {
  readonly status?: AskStatusFilter;
  readonly workspaceId?: string;
  readonly id?: string;
  readonly limit?: number;
  readonly cursor?: string;
}

export interface BoardItemPage {
  readonly items: BoardItem[];
  readonly nextCursor: string | null;
  readonly hasMore: boolean;
}

export interface ArtifactQuery {
  readonly workspaceId?: string;
  readonly taskId?: string;
  readonly limit?: number;
  readonly cursor?: string;
}

export interface ArtifactPage {
  readonly artifacts: BoardArtifact[];
  readonly nextCursor: string | null;
  readonly hasMore: boolean;
}

type InvalidError = (message: string, code: string) => Error;

const askInvalid: InvalidError = (message, code) => new TaskStoreError(message, 400, code);
const artifactInvalid: InvalidError = (message, code) => new ArtifactError(message, 400, code);

interface QueryPlan {
  readonly sql: string;
  readonly params: (string | number)[];
}

function rowRecords(rows: unknown): Record<string, unknown>[] {
  if (!Array.isArray(rows)) throw new Error("Invalid Board query result");
  const result: Record<string, unknown>[] = [];
  for (const row of rows) {
    if (!isRecord(row)) throw new Error("Invalid Board query row");
    result.push(row);
  }
  return result;
}

function validateStatus(status: AskStatusFilter | undefined, invalid: InvalidError): AskStatusFilter {
  if (status === undefined) return "all";
  if (status !== "open" && status !== "answered" && status !== "all") {
    throw invalid("status must be one of open, answered, all", "invalid_status");
  }
  return status;
}

function optionalText(value: string | undefined, label: string, invalid: InvalidError, allowEmpty = false): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || (!allowEmpty && !value.trim()) || value.includes("\0")) {
    throw invalid(`${label} must be a ${allowEmpty ? "" : "non-empty "}string`, `invalid_${label}`);
  }
  return value;
}

function validateLimit(limit: number | undefined, invalid: InvalidError): number | undefined {
  if (limit === undefined) return undefined;
  if (typeof limit !== "number" || !Number.isInteger(limit) || limit < 1 || limit > MAX_PAGE_LIMIT) {
    throw invalid(`limit must be an integer between 1 and ${MAX_PAGE_LIMIT}`, "invalid_limit");
  }
  return limit;
}

function queryFingerprint(parts: readonly string[]): string {
  return createHash("sha256").update(parts.join("\u0000")).digest("hex");
}

function encodeCursor(at: string, id: string, fingerprint: string): string {
  return Buffer.from(JSON.stringify({ v: 1, at, id, f: fingerprint }), "utf8").toString("base64url");
}

function decodeCursor(
  cursor: string | undefined, expectedFingerprint: string, invalid: InvalidError,
): { readonly at: string; readonly id: string } | null {
  if (cursor === undefined) return null;
  if (typeof cursor !== "string" || !/^[A-Za-z0-9_-]+$/.test(cursor)) {
    throw invalid("Invalid pagination cursor", "invalid_cursor");
  }
  let parsed: unknown;
  try { parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")); }
  catch { throw invalid("Invalid pagination cursor", "invalid_cursor"); }
  if (!isRecord(parsed) || parsed.v !== 1 || typeof parsed.at !== "string" || typeof parsed.id !== "string"
    || typeof parsed.f !== "string" || !parsed.at || !parsed.id) {
    throw invalid("Invalid pagination cursor", "invalid_cursor");
  }
  if (parsed.f !== expectedFingerprint) {
    throw invalid("Pagination cursor does not match the current query", "cursor_filter_mismatch");
  }
  return { at: parsed.at, id: parsed.id };
}

function statusClause(status: AskStatusFilter): { sql: string; params: string[] } {
  if (status === "all") return { sql: "(a.status IN ('open','answered'))", params: [] };
  return { sql: "a.status = ?", params: [status] };
}

function askCursorClause(cursor: { readonly at: string; readonly id: string } | null): { sql: string; params: string[] } {
  if (!cursor) return { sql: "", params: [] };
  return {
    sql: " AND (a.created_at < ? OR (a.created_at = ? AND a.id > ?))",
    params: [cursor.at, cursor.at, cursor.id],
  };
}

function artifactCursorClause(cursor: { readonly at: string; readonly id: string } | null): { sql: string; params: string[] } {
  if (!cursor) return { sql: "", params: [] };
  return {
    sql: " AND (a.updated_at < ? OR (a.updated_at = ? AND a.id > ?))",
    params: [cursor.at, cursor.at, cursor.id],
  };
}

function limitClause(limit: number | undefined): { sql: string; params: number[] } {
  return limit === undefined ? { sql: "", params: [] } : { sql: " LIMIT ?", params: [limit + 1] };
}

const ASK_GLOBAL_FROM = `FROM asks a
  LEFT JOIN tasks t ON a.scope_kind='task' AND t.id=a.scope_id
  LEFT JOIN workspaces w ON w.id = CASE WHEN a.scope_kind='workspace' THEN a.scope_id ELSE t.workspace_id END`;

const ARTIFACT_GLOBAL_FROM = `FROM artifacts a
  LEFT JOIN tasks t ON a.scope_kind='task' AND t.id=a.scope_id
  LEFT JOIN workspaces w ON w.id = CASE WHEN a.scope_kind='workspace' THEN a.scope_id ELSE t.workspace_id END`;

function buildAskQuery(input: {
  readonly status: AskStatusFilter;
  readonly workspaceId?: string;
  readonly id?: string;
  readonly cursor: { readonly at: string; readonly id: string } | null;
  readonly limit?: number;
}): QueryPlan {
  const status = statusClause(input.status);
  const cursor = askCursorClause(input.cursor);
  const limit = limitClause(input.limit);
  const id = input.id === undefined ? { sql: "", params: [] as string[] } : { sql: " AND a.id = ?", params: [input.id] };
  if (input.workspaceId === undefined) {
    const sql = `SELECT a.*, w.canonical_path AS resolved_home ${ASK_GLOBAL_FROM}
      WHERE ${status.sql}${id.sql}${cursor.sql}
      ORDER BY a.created_at DESC, a.id ASC${limit.sql}`;
    return { sql, params: [...status.params, ...id.params, ...cursor.params, ...limit.params] };
  }
  const workspaceId = input.workspaceId;
  const branchA = `SELECT a.*, w.canonical_path AS resolved_home
    FROM asks a JOIN workspaces w ON w.id=a.scope_id
    WHERE a.scope_kind='workspace' AND a.scope_id=? AND ${status.sql}${id.sql}${cursor.sql}`;
  const branchB = `SELECT a.*, w.canonical_path AS resolved_home
    FROM asks a JOIN workspaces w ON w.id=(SELECT workspace_id FROM tasks WHERE id=a.scope_id)
    WHERE a.scope_kind='task' AND a.scope_id IN (SELECT id FROM tasks WHERE workspace_id=?)
      AND ${status.sql}${id.sql}${cursor.sql}`;
  const sql = `SELECT * FROM (${branchA} UNION ALL ${branchB})
    ORDER BY created_at DESC, id ASC${limit.sql}`;
  const params = [
    workspaceId, ...status.params, ...id.params, ...cursor.params,
    workspaceId, ...status.params, ...id.params, ...cursor.params,
    ...limit.params,
  ];
  return { sql, params };
}

function buildArtifactQuery(input: {
  readonly workspaceId?: string;
  readonly taskId?: string;
  readonly cursor: { readonly at: string; readonly id: string } | null;
  readonly limit?: number;
}): QueryPlan {
  const cursor = artifactCursorClause(input.cursor);
  const limit = limitClause(input.limit);
  if (input.taskId !== undefined) {
    const workspace = input.workspaceId === undefined ? { sql: "", params: [] as string[] } : { sql: " AND t.workspace_id = ?", params: [input.workspaceId] };
    const sql = `SELECT a.*, w.canonical_path AS resolved_home
      FROM artifacts a JOIN tasks t ON a.scope_kind='task' AND t.id=a.scope_id
      JOIN workspaces w ON w.id=t.workspace_id
      WHERE a.scope_kind='task' AND a.scope_id=?${workspace.sql}${cursor.sql}
      ORDER BY a.updated_at DESC, a.id ASC${limit.sql}`;
    return { sql, params: [input.taskId, ...workspace.params, ...cursor.params, ...limit.params] };
  }
  if (input.workspaceId === undefined) {
    const sql = `SELECT a.*, w.canonical_path AS resolved_home ${ARTIFACT_GLOBAL_FROM}
      WHERE 1=1${cursor.sql}
      ORDER BY a.updated_at DESC, a.id ASC${limit.sql}`;
    return { sql, params: [...cursor.params, ...limit.params] };
  }
  const workspaceId = input.workspaceId;
  const branchA = `SELECT a.*, w.canonical_path AS resolved_home
    FROM artifacts a JOIN workspaces w ON w.id=a.scope_id
    WHERE a.scope_kind='workspace' AND a.scope_id=?${cursor.sql}`;
  const branchB = `SELECT a.*, w.canonical_path AS resolved_home
    FROM artifacts a JOIN tasks t ON t.id=a.scope_id JOIN workspaces w ON w.id=t.workspace_id
    WHERE a.scope_kind='task' AND a.scope_id IN (SELECT id FROM tasks WHERE workspace_id=?)${cursor.sql}`;
  const sql = `SELECT * FROM (${branchA} UNION ALL ${branchB})
    ORDER BY updated_at DESC, id ASC${limit.sql}`;
  const params = [workspaceId, ...cursor.params, workspaceId, ...cursor.params, ...limit.params];
  return { sql, params };
}

export function queryBoardItems(home: string, options: BoardItemQuery = {}): BoardItemPage {
  const status = validateStatus(options.status, askInvalid);
  const workspaceId = optionalText(options.workspaceId, "workspaceId", askInvalid);
  const id = optionalText(options.id, "id", askInvalid, true);
  const limit = validateLimit(options.limit, askInvalid);
  if (options.cursor !== undefined && limit === undefined) {
    throw askInvalid("cursor requires limit", "invalid_cursor");
  }
  const fingerprint = queryFingerprint(["asks", status, workspaceId ?? "", id ?? ""]);
  const cursor = decodeCursor(options.cursor, fingerprint, askInvalid);
  const plan = buildAskQuery({ status, ...(workspaceId === undefined ? {} : { workspaceId }), ...(id === undefined ? {} : { id }), cursor, ...(limit === undefined ? {} : { limit }) });
  return withReadableDatabase<BoardItemPage>(home, () => ({ items: [], nextCursor: null, hasMore: false }), db => {
    traceSql("asks:page", plan.sql);
    const rows = rowRecords(db.prepare(plan.sql).all(...plan.params));
    const hasMore = limit !== undefined && rows.length > limit;
    const pageRows = hasMore && limit !== undefined ? rows.slice(0, limit) : rows;
    const items: BoardItem[] = [];
    for (const row of pageRows) {
      const resolvedHome = typeof row.resolved_home === "string" ? row.resolved_home : null;
      const item = askRowToItem(row, resolvedHome);
      if (item && validItem(item)) items.push(item);
    }
    const last = items.at(-1);
    return {
      items,
      nextCursor: hasMore && last ? encodeCursor(last.createdAt, last.id, fingerprint) : null,
      hasMore,
    };
  });
}

export function queryArtifacts(home: string, options: ArtifactQuery = {}): ArtifactPage {
  const workspaceId = optionalText(options.workspaceId, "workspaceId", artifactInvalid);
  const taskId = optionalText(options.taskId, "taskId", artifactInvalid);
  const limit = validateLimit(options.limit, artifactInvalid);
  if (options.cursor !== undefined && limit === undefined) {
    throw artifactInvalid("cursor requires limit", "invalid_cursor");
  }
  const fingerprint = queryFingerprint(["artifacts", workspaceId ?? "", taskId ?? ""]);
  const cursor = decodeCursor(options.cursor, fingerprint, artifactInvalid);
  const plan = buildArtifactQuery({ ...(workspaceId === undefined ? {} : { workspaceId }), ...(taskId === undefined ? {} : { taskId }), cursor, ...(limit === undefined ? {} : { limit }) });
  return withReadableDatabase<ArtifactPage>(home, () => ({ artifacts: [], nextCursor: null, hasMore: false }), db => {
    traceSql("artifacts:page", plan.sql);
    const rows = rowRecords(db.prepare(plan.sql).all(...plan.params));
    const hasMore = limit !== undefined && rows.length > limit;
    const pageRows = hasMore && limit !== undefined ? rows.slice(0, limit) : rows;
    const artifacts: BoardArtifact[] = [];
    for (const row of pageRows) {
      const resolvedHome = typeof row.resolved_home === "string" ? row.resolved_home : null;
      const parsed = parseArtifactRow(row, resolvedHome);
      if (parsed) artifacts.push(parsed);
    }
    const last = artifacts.at(-1);
    return {
      artifacts,
      nextCursor: hasMore && last ? encodeCursor(last.updatedAt, last.id, fingerprint) : null,
      hasMore,
    };
  });
}

function parseArtifactRow(row: Record<string, unknown>, resolvedHome: string | null): BoardArtifact | null {
  const artifact = artifactRowToArtifact(row, resolvedHome);
  return artifact ? parseArtifact(artifact.home, artifact) : null;
}

export function findArtifactByToken(home: string, token: string): BoardArtifact | null {
  if (!token) return null;
  const tokenDigest = createHash("sha256").update(token).digest();
  const sql = `SELECT a.*, w.canonical_path AS resolved_home ${ARTIFACT_GLOBAL_FROM}
    WHERE a.source_type='local' AND a.read_token IS NOT NULL`;
  return withReadableDatabase<BoardArtifact | null>(home, () => null, db => {
    traceSql("artifacts:token", sql);
    const rows = rowRecords(db.prepare(sql).all());
    let matched: BoardArtifact | null = null;
    for (const row of rows) {
      const resolvedHome = typeof row.resolved_home === "string" ? row.resolved_home : null;
      const artifact = parseArtifactRow(row, resolvedHome);
      if (!artifact || artifact.sourceType !== "local" || !artifact.readToken) continue;
      const candidateDigest = createHash("sha256").update(artifact.readToken).digest();
      if (timingSafeEqual(tokenDigest, candidateDigest) && matched === null) matched = artifact;
    }
    return matched;
  });
}
