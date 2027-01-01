import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import { validateFields } from "@herdr-bots/protocol/fields";
import { isTaskId } from "@herdr-bots/protocol/tasks";
import type { AssetScope } from "@herdr-bots/protocol/asset-scope";
import type { BoardField, BoardItem } from "@herdr-bots/protocol/types";
import { boardItemFile, canonicalizeFiles } from "../../adapters/paths.js";
import {
  listStoredItems, readStoredItem, readTaskWorkspaceLocation, readWorkspaceLocation, storeItem,
} from "../../adapters/sqlite/assets.js";
import { canonicalWorkspacePath, workspaceIdFor } from "../../adapters/workspace-identity.js";
import { TaskStoreError } from "../../model/errors.js";
import { ARTIFACT_ID_PATTERN, readArtifactOrNull } from "../artifacts/artifacts.js";

export function createBoardItem(options: {
  home: string;
  title: string;
  summary?: string;
  scope?: string | null;
  replyTo?: string | null;
  taskId?: string | null;
  workspaceId?: string;
  fields?: BoardField[];
  files?: string[];
  artifacts?: string[];
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  askerRoleId?: string | null;
  askedEpoch?: number | null;
}): BoardItem {
  const home = resolve(options.home);
  const title = options.title?.trim();
  if (!title) throw new Error("Board item title is required");
  if (options.taskId !== undefined && options.taskId !== null && !isTaskId(options.taskId)) {
    throw new Error(`Invalid task id "${String(options.taskId)}"`);
  }
  const taskId = options.taskId ?? null;
  const defaultWorkspaceId = workspaceIdFor(home);
  let assetScope: AssetScope;
  let owningHome: string;
  let taskWorkspaceId: string | null = null;
  if (taskId) {
    const location = readTaskWorkspaceLocation(home, taskId);
    if (!location) throw new TaskStoreError(`Task not found: ${taskId}`, 404, "not_found");
    assetScope = { kind: "task", taskId };
    taskWorkspaceId = location.id;
    owningHome = location.canonicalPath;
  } else {
    const workspaceId = options.workspaceId ?? defaultWorkspaceId;
    if (workspaceId === defaultWorkspaceId) {
      owningHome = canonicalWorkspacePath(home);
    } else {
      const location = readWorkspaceLocation(home, workspaceId);
      if (!location) throw new TaskStoreError(`Workspace not found: ${workspaceId}`, 404, "not_found");
      if (!location.registered) {
        throw new TaskStoreError(`Workspace is not registered: ${workspaceId}`, 403, "workspace_not_registered");
      }
      owningHome = location.canonicalPath;
    }
    assetScope = { kind: "workspace", workspaceId };
  }
  const fields = validateFields(options.fields ?? []);
  const files = canonicalizeFiles(options.files ?? [], options.cwd ?? process.cwd());
  const artifacts = normalizeArtifactRefs(home, options.artifacts, assetScope, taskWorkspaceId);
  const env = options.env ?? process.env;
  const now = new Date().toISOString();
  const id = `q-${Date.now().toString(36)}-${randomBytes(4).toString("hex")}`;
  const replyTo = options.replyTo?.trim() || null;
  const item: BoardItem = {
    id,
    home: owningHome,
    title,
    summary: options.summary ?? "",
    scope: options.scope?.trim() || null,
    assetScope,
    replyTo,
    ...(taskId ? { taskId } : {}),
    bot: env.BOTS_CURRENT_BOT ?? null,
    team: env.BOTS_CURRENT_TEAM ?? null,
    role: env.BOTS_CURRENT_ROLE ?? null,
    runId: env.BOTS_TEAM_RUN_ID ?? null,
    status: "open",
    fields,
    files,
    ...(artifacts?.length ? { artifacts } : {}),
    createdAt: now,
    delivery: {
      status: "pending",
      target: replyTo,
      attempts: 0,
    },
  };
  storeItem(home, item, taskId
    ? { askerRoleId: options.askerRoleId ?? null, askedEpoch: options.askedEpoch ?? null }
    : undefined);
  return item;
}

function artifactVisibleIn(scope: AssetScope, taskWorkspaceId: string | null, artifactScope: AssetScope): boolean {
  if (scope.kind === "task") {
    if (artifactScope.kind === "task") return artifactScope.taskId === scope.taskId;
    return taskWorkspaceId !== null && artifactScope.workspaceId === taskWorkspaceId;
  }
  return artifactScope.kind === "workspace" && artifactScope.workspaceId === scope.workspaceId;
}

function normalizeArtifactRefs(
  home: string, raw: unknown, scope: AssetScope, taskWorkspaceId: string | null,
): string[] | undefined {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw)) throw new Error("artifacts must be a list of artifact ids");
  const ids: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string" || !ARTIFACT_ID_PATTERN.test(item)) {
      throw new Error(`Invalid artifact id "${String(item)}"`);
    }
    const artifact = readArtifactOrNull(home, item);
    if (!artifact) throw new Error(`Artifact not found in workspace: ${item}`);
    if (!artifactVisibleIn(scope, taskWorkspaceId, artifact.assetScope)) {
      throw new TaskStoreError(`Artifact ${item} is not visible in this scope`, 403, "forbidden");
    }
    if (!ids.includes(item)) ids.push(item);
  }
  return ids;
}

export function compareItemOrder(a: BoardItem, b: BoardItem): number {
  return b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id);
}

export function listBoardItems(home: string): BoardItem[] {
  return listStoredItems(home).sort(compareItemOrder);
}

export function readBoardItem(home: string, id: string): BoardItem {
  boardItemFile(home, id);
  const parsed = readStoredItem(home, id);
  if (!parsed) throw new Error(`Board item not found: ${id}`);
  return parsed;
}

export function writeBoardItem(home: string, item: BoardItem): BoardItem {
  const next = { ...item, updatedAt: new Date().toISOString() };
  storeItem(home, next);
  return next;
}
