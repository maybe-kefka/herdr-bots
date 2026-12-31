import { WorkspaceRegistry } from "@herdr-bots/collab/registry";
import { scanTaskHandlers } from "@herdr-bots/collab/task-handlers";
import type { TaskHandlerCatalogPayload } from "@herdr-bots/protocol/task-handlers";
import { configuredDefaultWorkspace, scanTaskHandlerBots } from "../config/handlers.js";

export function createHomeWorkspaceRegistry(home: string): WorkspaceRegistry {
  const registry = new WorkspaceRegistry(home, { configuredDefault: configuredDefaultWorkspace(home) });
  registry.load();
  return registry;
}

export function collectTaskHandlerCatalog(home: string): TaskHandlerCatalogPayload {
  const snapshot = createHomeWorkspaceRegistry(home).snapshot();
  return scanTaskHandlers({
    defaultWorkspace: snapshot.defaultWorkspace,
    workspaces: snapshot.workspaces,
  }, scanTaskHandlerBots);
}
