import {
  activeTaskWorkers, currentTaskOwner, type TaskAction, type TaskActor, type TaskActorResolution,
  type TaskPermissionDecision, type TaskRecord, type TaskWorkerRole,
} from "@herdr-bots/protocol/tasks";

export function resolveTaskActor(task: TaskRecord, context: TaskActorResolution): TaskActor {
  if (context.human === true) return { kind: "human" };
  const terminalId = context.hcTerminalId?.trim() || null;
  const owner = currentTaskOwner(task);
  if (!terminalId) return { kind: "unauthorized", terminalId };
  if (owner.terminalId === terminalId) {
    return { kind: "owner", epoch: owner.epoch, name: owner.name, workspace: owner.workspace, terminalId };
  }
  const role = activeTaskWorkers(task).find(worker => worker.terminalId === terminalId)
    ?? task.roles.find(entry => entry.terminalId === terminalId);
  if (role?.role === "worker") {
    return { kind: "worker", workerId: role.id, name: role.name, terminalId };
  }
  if (role?.role === "owner") {
    return { kind: "stale-owner", epoch: role.epoch, name: role.name, terminalId };
  }
  return { kind: "unauthorized", terminalId };
}

export function checkTaskPermission(task: TaskRecord, actor: TaskActor, action: TaskAction): TaskPermissionDecision {
  if (action === "followup") {
    if (actor.kind !== "human") return { ok: false, code: "forbidden", error: "Only the user can send task follow-ups" };
    return { ok: true };
  }
  if (task.status === "done") return { ok: false, code: "done", error: "Task is already done" };
  if (action === "ask" && actor.kind === "human") {
    return { ok: false, code: "forbidden", error: "Only the current task owner or a running worker may create a task ask" };
  }
  if (actor.kind === "human") return { ok: true };
  if (actor.kind === "worker") {
    const worker = task.roles.find((role): role is TaskWorkerRole => role.role === "worker" && role.id === actor.workerId);
    if (worker && (worker.ownerEpoch !== task.ownerEpoch || worker.status === "archived")) {
      return { ok: false, code: "forbidden", error: `Worker binding for owner epoch ${worker.ownerEpoch} is no longer valid` };
    }
    if (action === "ask" && worker?.status === "running" && actor.terminalId && actor.terminalId === worker.terminalId) {
      return { ok: true, worker };
    }
    return { ok: false, code: "forbidden", error: "Worker cannot perform task owner actions; report [RESULT]/[BLOCKED] to your starter" };
  }
  if (actor.kind === "stale-owner") {
    return { ok: false, code: "forbidden", error: `Owner epoch ${actor.epoch} is no longer current` };
  }
  if (actor.kind === "unauthorized") {
    return { ok: false, code: "forbidden", error: "Terminal is not the current task owner" };
  }
  const owner = currentTaskOwner(task);
  if (actor.kind !== "owner" || actor.epoch !== task.ownerEpoch || owner.epoch !== actor.epoch) {
    return { ok: false, code: "forbidden", error: "Only the current owner may perform this action" };
  }
  if (owner.terminalId && actor.terminalId !== owner.terminalId) {
    return { ok: false, code: "forbidden", error: "HC_TERMINAL_ID does not match the current owner terminal" };
  }
  return { ok: true };
}
