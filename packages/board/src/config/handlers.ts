import { listBotsWithErrors, loadConfig, resolveBoardConfig } from "./local-config.js";

export function scanTaskHandlerBots(workspace: string) {
  return listBotsWithErrors({ homeDir: workspace });
}

export function configuredDefaultWorkspace(home: string): string | null {
  try {
    return resolveBoardConfig(loadConfig(home)).defaultWorkspace ?? null;
  } catch {
    return null;
  }
}
