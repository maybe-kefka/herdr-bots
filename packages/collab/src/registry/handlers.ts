import { canonicalPath, isDirectory, sameBoardHome } from "../adapters/paths.js";
import { TaskStoreError } from "../model/errors.js";
import type { TaskHandlerScanPort } from "../model/ports.js";
import type {
  TaskHandlerCatalogInput, TaskHandlerCatalogPayload, TaskHandlerEntry, TaskHandlerIssue, TaskHandlerSelection,
  TaskHandlerWorkspaceGroup,
} from "@herdr-bots/protocol/task-handlers";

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
export function scanTaskHandlers(
  input: TaskHandlerCatalogInput,
  scanBots: TaskHandlerScanPort,
): TaskHandlerCatalogPayload {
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
    const { bots, failures } = scanBots(workspace);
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

export function resolveTaskHandler(
  catalog: TaskHandlerCatalogInput,
  name: string,
  workspace: string | null | undefined,
  scanBots: TaskHandlerScanPort,
): TaskHandlerEntry {
  const handlerName = name.trim();
  if (!handlerName) throw new TaskStoreError("Expected a task handler name", 400);
  const result = scanTaskHandlers(catalog, scanBots);
  const matches = result.workspaces.flatMap(group => group.ownHandlers).filter(entry => entry.name === handlerName);
  if (workspace && workspace.trim()) {
    const target = matches.find(entry => sameBoardHome(entry.workspace, workspace.trim()));
    if (!target) throw new TaskStoreError(`Task handler "${handlerName}" not declared in workspace: ${workspace}`, 404);
    return target;
  }
  if (matches.length === 0) throw new TaskStoreError(`Task handler not found: ${handlerName}`, 404);
  if (matches.length > 1) {
    throw new TaskStoreError(
      `Handler "${handlerName}" exists in multiple workspaces (${matches.map(entry => entry.workspace).join(", ")}); pass --workspace`,
      400,
    );
  }
  return matches[0];
}
