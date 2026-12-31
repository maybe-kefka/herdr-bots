import { boardPaths, canonicalPath, isDirectory } from "@herdr-bots/collab/paths";
import { loadConfig, resolveBoardConfig, listBotsWithErrors } from "../config/local-config.js";
import type {
  TaskHandlerCatalogInput, TaskHandlerCatalogPayload, TaskHandlerEntry, TaskHandlerIssue, TaskHandlerSelection, TaskHandlerWorkspaceGroup,
} from "@herdr-bots/protocol/task-handlers";
import { TaskStoreError } from "@herdr-bots/collab/errors";
import { WorkspaceRegistry } from "./workspaces.js";

export type { TaskHandlerCatalogPayload, TaskHandlerEntry } from "@herdr-bots/protocol/task-handlers";

export function handlerSelection({ targetTerminalId, startNew }: Record<string, unknown>): TaskHandlerSelection {
  if (targetTerminalId !== undefined && (typeof targetTerminalId !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(targetTerminalId))) {
    throw new TaskStoreError("Invalid targetTerminalId", 400);
  }
  if (startNew !== undefined && typeof startNew !== "boolean") throw new TaskStoreError("Invalid startNew", 400);
  if (startNew && targetTerminalId) throw new TaskStoreError("Choose either startNew or targetTerminalId", 400);
  return { ...(targetTerminalId ? { targetTerminalId } : {}), ...(startNew ? { startNew } : {}) };
}

function issueMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  const text = raw.replace(/\s+/g, " ").trim().slice(0, 240);
  return text || "unavailable";
}

function orderedWorkspaces(input: TaskHandlerCatalogInput): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  const add = (workspace: string) => {
    const key = canonicalPath(workspace);
    if (seen.has(key)) return;
    seen.add(key);
    result.push(workspace);
  };
  add(input.defaultWorkspace);
  for (const workspace of input.workspaces) add(workspace);
  return result;
}

// 实时扫描已注册工作区中的 taskHandler 声明；默认工作区排前，handler 按名称稳定排序。
export function scanTaskHandlers(input: TaskHandlerCatalogInput): TaskHandlerCatalogPayload {
  const workspaces: TaskHandlerWorkspaceGroup[] = [];
  const issues: TaskHandlerIssue[] = [];
  for (const workspace of orderedWorkspaces(input)) {
    const isDefault = workspace === input.defaultWorkspace;
    const ownHandlers: TaskHandlerEntry[] = [];
    workspaces.push({
      path: workspace, isDefault, ownHandlers,
      defaultFallbackHandlers: isDefault ? [] : workspaces[0].ownHandlers,
    });
    if (!isDirectory(workspace)) {
      issues.push({ workspace, message: "workspace directory not found" });
      continue;
    }
    const { bots, failures } = listBotsWithErrors({ homeDir: workspace });
    for (const failure of failures) {
      issues.push({ workspace, message: `${failure.name}: ${issueMessage(failure.error)}` });
    }
    for (const bot of bots) {
      if (!bot.taskHandler) continue;
      ownHandlers.push({
        name: bot.name,
        ...(bot.role !== bot.name ? { role: bot.role } : {}),
        workspace,
        origin: isDefault ? "default" : "workspace",
        session: bot.taskHandler.session,
        capabilities: [...bot.taskHandler.capabilities],
        mode: bot.mode,
        description: bot.description,
      });
    }
  }
  return {
    defaultWorkspace: input.defaultWorkspace,
    workspaces,
    ...(issues.length > 0 ? { issues } : {}),
  };
}

export function createHomeWorkspaceRegistry(home: string): WorkspaceRegistry {
  let configuredDefault: string | null = null;
  try {
    configuredDefault = resolveBoardConfig(loadConfig(home)).defaultWorkspace ?? null;
  } catch {
    configuredDefault = null;
  }
  const registry = new WorkspaceRegistry(home, boardPaths(home).workspacesFile, { configuredDefault });
  registry.load();
  return registry;
}

export function collectTaskHandlerCatalog(home: string): TaskHandlerCatalogPayload {
  const snapshot = createHomeWorkspaceRegistry(home).snapshot();
  return scanTaskHandlers({
    defaultWorkspace: snapshot.defaultWorkspace,
    workspaces: snapshot.workspaces,
  });
}
