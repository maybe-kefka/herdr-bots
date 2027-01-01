import { sameBoardHome } from "@herdr-bots/collab/paths";
import { WorkspaceRegistry } from "@herdr-bots/collab/registry";
import { createCollaboration } from "@herdr-bots/collab/scoped";
import { isTaskId } from "@herdr-bots/protocol";
import type { BoardBridge } from "../client/board-client.js";
import { commandTaskId, connectCommandBoard } from "../client/command-board.js";
import type { BoardServerInfo } from "../client/types.js";
import { taskActorInputFromEnv } from "../workspace/agent-env.js";
import { offlineTaskId } from "./task-binding.js";
import { requireExistingStoreHome, resolveCliHomes, type StoreHomeFlags } from "./store-home.js";

export interface CliTaskScopeOptions extends StoreHomeFlags {
  board?: boolean;
  write?: boolean;
  taskId?: unknown;
  task?: unknown;
}

export interface ResolvedCliTaskScope {
  readonly enabled: boolean;
  readonly info: BoardServerInfo | null;
  readonly taskId: string | undefined;
  readonly callerHome: string;
  readonly storeHome: string;
  readonly workspaceId: string;
  readonly standalone: boolean;
}

// Shared task resolution for Ask and Artifact commands: explicit id, resident
// selection, workspace task context, or bound terminal, with --no-task guarding.
export async function resolveCliTaskScope(options: {
  opts: CliTaskScopeOptions;
  bridge: BoardBridge;
  boardEnabled?: boolean;
  write?: boolean;
}): Promise<ResolvedCliTaskScope> {
  const { opts, bridge } = options;
  const homes = resolveCliHomes(opts);
  if (options.write) requireExistingStoreHome(homes);
  const explicit = typeof opts.taskId === "string" ? opts.taskId.trim() : undefined;
  const standalone = opts.task === false;
  if (standalone && explicit !== undefined) throw new Error("Choose either --no-task or --task-id.");
  const { enabled, info } = await connectCommandBoard({
    home: homes.callerHome,
    storeHome: homes.storeHome,
    boardEnabled: options.boardEnabled ?? opts.board,
    bridge,
  });
  const mode = standalone ? "standalone" : "command";
  const taskId = explicit ?? (info
    ? await commandTaskId(bridge, info, {
      actor: taskActorInputFromEnv(process.env),
      binding: process.env.BOTS_TASK_ID?.trim(),
      mode,
    })
    : offlineTaskId(homes.storeHome, process.env, mode));
  if (standalone && taskId) throw new Error("--no-task cannot override a per-task Owner or Worker binding.");
  if (taskId !== undefined && !isTaskId(taskId)) throw new Error(`Invalid task id "${taskId}"`);
  const workspaceId = createCollaboration({ home: homes.callerHome }).workspace().scope.workspaceId;
  return {
    enabled, info, taskId, standalone,
    callerHome: homes.callerHome, storeHome: homes.storeHome, workspaceId,
  };
}

// Workspace-scope writes require the caller workspace to be registered in the selected store.
export function requireRegisteredScopeWorkspace(scope: ResolvedCliTaskScope): void {
  if (scope.taskId || sameBoardHome(scope.callerHome, scope.storeHome)) return;
  const registry = new WorkspaceRegistry(scope.storeHome);
  registry.load();
  if (!registry.findRegistered(scope.callerHome)) {
    throw new Error(`Workspace is not registered in store ${scope.storeHome}: ${scope.callerHome}`);
  }
}
