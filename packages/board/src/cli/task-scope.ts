import type { BoardBridge } from "../client/board-client.js";
import { commandTaskId, connectCommandBoard } from "../client/command-board.js";
import type { BoardServerInfo } from "../client/types.js";
import { taskStoreHomeFromEnv } from "@herdr-bots/collab/task-workers";
import { isTaskId } from "@herdr-bots/protocol";
import { resolveBotsPaths } from "@herdr-bots/bots/workspace";
import { taskActorInputFromEnv } from "../workspace/agent-env.js";
import { offlineTaskId } from "./task-binding.js";
import { workspaceHomeOpts } from "./workspace.js";

export interface CliTaskScopeOptions {
  home?: string;
  global?: boolean;
  board?: boolean;
  taskId?: unknown;
  task?: unknown;
}

export interface ResolvedCliTaskScope {
  readonly enabled: boolean;
  readonly info: BoardServerInfo | null;
  readonly taskId: string | undefined;
  readonly workspaceHome: string;
  readonly taskHome: string;
  readonly home: string;
  readonly standalone: boolean;
}

// Shared task resolution for Ask and Artifact commands: explicit id, resident
// selection, workspace task context, or bound terminal, with --no-task guarding.
export async function resolveCliTaskScope(options: {
  opts: CliTaskScopeOptions;
  bridge: BoardBridge;
  boardEnabled?: boolean;
}): Promise<ResolvedCliTaskScope> {
  const { opts, bridge } = options;
  const paths = resolveBotsPaths(workspaceHomeOpts(opts));
  const explicit = typeof opts.taskId === "string" ? opts.taskId.trim() : undefined;
  const taskHome = opts.home || opts.global ? paths.home : taskStoreHomeFromEnv(process.env) ?? paths.home;
  const { enabled, info } = await connectCommandBoard({
    home: paths.home,
    boardEnabled: options.boardEnabled ?? opts.board,
    bridge,
    storeHome: (explicit ?? process.env.BOTS_TASK_ID) ? taskHome : paths.home,
  });
  const standalone = opts.task === false;
  if (standalone && explicit !== undefined) throw new Error("Choose either --no-task or --task-id.");
  const mode = standalone ? "standalone" : "command";
  const taskId = explicit ?? (info
    ? await commandTaskId(bridge, info, {
      actor: taskActorInputFromEnv(process.env),
      binding: process.env.BOTS_TASK_ID?.trim(),
      mode,
    })
    : offlineTaskId(taskHome, process.env, mode));
  if (standalone && taskId) throw new Error("--no-task cannot override a per-task Owner or Worker binding.");
  if (taskId !== undefined && !isTaskId(taskId)) throw new Error(`Invalid task id "${taskId}"`);
  return {
    enabled, info, taskId,
    workspaceHome: paths.home,
    taskHome,
    home: taskId ? taskHome : paths.home,
    standalone,
  };
}
