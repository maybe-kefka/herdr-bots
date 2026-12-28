import { loadConfig, resolveBoardConfig } from "../../config/local-config.js";
import { listBotsWithErrors } from "../../workspace/registry.js";
import type {
  TaskHandlerCatalogInput, TaskHandlerCatalogPayload, TaskHandlerEntry, TaskHandlerIssue,
} from "../shared/task-handlers.js";
import { boardPaths, canonicalPath, isDirectory, sameBoardHome } from "./paths.js";
import { WorkspaceRegistry } from "./workspaces.js";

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
  for (const workspace of input.workspaces) {
    if (sameBoardHome(workspace, input.defaultWorkspace)) continue;
    add(workspace);
  }
  return result;
}

// 实时扫描已注册工作区中的 taskHandler 声明；默认工作区排前，handler 按名称稳定排序。
export function scanTaskHandlers(
  input: TaskHandlerCatalogInput,
  options: { strict?: boolean } = {},
): TaskHandlerCatalogPayload {
  const handlers: TaskHandlerEntry[] = [];
  const issues: TaskHandlerIssue[] = [];
  for (const workspace of orderedWorkspaces(input)) {
    if (!isDirectory(workspace)) {
      issues.push({ workspace, message: "workspace directory not found" });
      continue;
    }
    const { bots, failures } = listBotsWithErrors({ homeDir: workspace });
    if (failures.length > 0) {
      if (options.strict) throw failures[0].error;
      for (const failure of failures) {
        issues.push({ workspace, message: `${failure.name}: ${issueMessage(failure.error)}` });
      }
    }
    for (const bot of bots) {
      if (!bot.taskHandler) continue;
      handlers.push({
        name: bot.name,
        workspace,
        session: bot.taskHandler.session,
        capabilities: [...bot.taskHandler.capabilities],
        mode: bot.mode,
        description: bot.description,
      });
    }
  }
  return {
    defaultWorkspace: input.defaultWorkspace,
    handlers,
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

export function collectTaskHandlerCatalog(
  home: string,
  options: { strict?: boolean } = {},
): TaskHandlerCatalogPayload {
  const snapshot = createHomeWorkspaceRegistry(home).snapshot();
  return scanTaskHandlers({
    defaultWorkspace: snapshot.defaultWorkspace,
    workspaces: snapshot.workspaces,
  }, options);
}
