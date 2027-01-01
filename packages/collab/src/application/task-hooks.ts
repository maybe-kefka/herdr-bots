import { currentTaskOwner, type TaskActor, type TaskRecord } from "@herdr-bots/protocol/tasks";
import type { BoardItem } from "@herdr-bots/protocol/types";
import { commitTask } from "../adapters/storage.js";
import type { AskProjection, TaskCapabilityHooks } from "../capabilities/scoped/types.js";
import { TaskStoreError } from "../model/errors.js";
import { checkTaskPermission } from "../task/permissions.js";
import { answerTaskAsk, openTaskAsk } from "../task/records.js";

export function taskCapabilityHooks(home: string): TaskCapabilityHooks {
  return {
    authorizeAsk(task: TaskRecord, actor: TaskActor): AskProjection {
      const decision = checkTaskPermission(task, actor, "ask");
      if (!decision.ok) {
        throw new TaskStoreError(decision.error ?? "Task ask permission denied", decision.code === "done" ? 409 : 403, decision.code);
      }
      const asker = decision.worker ?? currentTaskOwner(task);
      return {
        askerRoleId: asker.id, askedEpoch: task.ownerEpoch,
        askerName: asker.name, defaultReplyTo: asker.terminalId ?? null,
      };
    },
    authorizeArtifacts(task: TaskRecord, actor: TaskActor): void {
      const decision = checkTaskPermission(task, actor, "dispatch");
      if (!decision.ok) {
        throw new TaskStoreError(decision.error ?? "Task artifact permission denied", decision.code === "done" ? 409 : 403, decision.code);
      }
    },
    onAskOpened(task: TaskRecord, item: BoardItem, projection: AskProjection): TaskRecord {
      return commitTask(home, task.id, current =>
        openTaskAsk(current, item.id, { home, askerId: projection.askerRoleId }));
    },
    onAskAnswered(taskId: string, item: BoardItem): TaskRecord {
      return commitTask(home, taskId, current => answerTaskAsk(current, item.id));
    },
    onTaskArtifactsChanged(taskId: string, artifactIds: readonly string[]): TaskRecord {
      return commitTask(home, taskId, current => ({ ...current, artifacts: [...artifactIds] }));
    },
  };
}
