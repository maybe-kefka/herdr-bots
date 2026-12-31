import { readTaskOrNull, withTaskPreview } from "../adapters/storage.js";
import { TaskStoreError } from "../model/errors.js";
import { readTaskContext } from "../task/digest.js";
import { resolveTaskActor } from "../task/permissions.js";
import {
  activeTaskWorkers, currentTaskOwner, taskOwners, type TaskActor, type TaskRecord,
} from "@herdr-bots/protocol/tasks";

interface TaskActorCredentials {
  readonly hcTerminalId: string | null;
  readonly agent: boolean;
  readonly human: boolean;
}

export function inheritedTaskId(
  home: string, env: NodeJS.ProcessEnv, credentials: TaskActorCredentials,
  mode: "command" | "launch" | "standalone" = "command",
): string | undefined {
  return resolveTaskBinding(home, { taskId: env.BOTS_TASK_ID?.trim(), terminalId: credentials.agent ? credentials.hcTerminalId : null }, mode);
}

export function resolveTaskBinding(
  home: string, { taskId, terminalId }: { taskId?: string; terminalId: string | null },
  mode: "command" | "launch" | "standalone",
): string | undefined {
  // Only a resident selection opts a launch into Worker binding.
  const fallback = mode === "launch" ? undefined : taskId;
  if (!terminalId) return fallback;
  const bind = (preview?: Parameters<typeof readTaskOrNull>[2]) => {
    const task = taskId && readTaskOrNull(home, taskId, preview);
    if (task) {
      const owner = currentTaskOwner(task);
      if (owner.terminalId === terminalId && owner.session === "per-task") return fallback;
      if (activeTaskWorkers(task).some(worker => worker.terminalId === terminalId)) return fallback;
    }
    if (mode !== "standalone") {
      const context = readTaskContext(home, terminalId, preview ?? "implicit");
      if (context.state === "stale") throw new TaskStoreError("Stale task context. Run board task use <id> or pass --task-id <id>.", 409);
      if (context.state === "active") return context.taskId;
    }
    // A resident can still carry the first task's environment after handoff or recovery.
    const resident = task && (taskOwners(task).some(role => role.session === "resident" && role.terminalId === terminalId)
      || task.timeline.some(event => event.kind === "owner" && event.session === "resident" && event.terminalId === terminalId));
    return resident ? undefined : fallback;
  };
  return mode === "launch" ? withTaskPreview(home, bind) : bind();
}

export function taskActorFromEnv(
  task: TaskRecord, credentials: TaskActorCredentials, options: { readonly human?: boolean } = {},
): TaskActor {
  return resolveTaskActor(task, { ...credentials, human: options.human ?? credentials.human });
}
