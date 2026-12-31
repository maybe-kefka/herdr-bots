import { statSync } from "node:fs";
import { resolve } from "node:path";
import { assertSafeAgentCwd, isInsidePath } from "@herdr-bots/bots/workspace";
import type { TaskHandlerCatalogInput } from "@herdr-bots/protocol/task-handlers";
import { currentTaskOwner, type TaskActor, type TaskRecord, type TaskTraceNode } from "@herdr-bots/protocol/tasks";
import { boardTaskDir, canonicalPath } from "../adapters/paths.js";
import { TaskStoreError } from "../model/errors.js";
import type { TaskLaunchExecutor, TaskServicePorts } from "../model/ports.js";
import { checkTaskPermission } from "../task/permissions.js";
import { attachOwnerTerminal } from "../task/records.js";
import { taskPromptText, type TaskLaunchResult } from "./launch.js";
import type { OwnerPlan } from "./owner-change.js";

export interface TaskServiceContext {
  readonly home: string;
  readonly catalog: TaskHandlerCatalogInput;
  readonly ports: TaskServicePorts;
  readonly env?: NodeJS.ProcessEnv;
  readonly executor?: TaskLaunchExecutor;
  readonly hcEnabled?: boolean;
  readonly boardUrl?: string | null;
  readonly source?: "cli" | "board";
}

export function assertPermission(task: TaskRecord, actor: TaskActor, action: "handoff" | "reply" | "done" | "followup"): void {
  const decision = checkTaskPermission(task, actor, action);
  if (!decision.ok) {
    const status = decision.code === "done" ? 409 : 403;
    throw new TaskStoreError(decision.error ?? "Task permission denied", status, decision.code);
  }
}

export function validateDirectory(raw: string, label: string): string {
  const value = raw.trim();
  if (!value || value.includes("\0")) throw new TaskStoreError(`Invalid ${label}`, 400);
  const resolved = resolve(value);
  try {
    if (!statSync(resolved).isDirectory()) throw new TaskStoreError(`${label} is not a directory: ${resolved}`, 400);
  } catch (error) {
    if (error instanceof TaskStoreError) throw error;
    throw new TaskStoreError(`${label} not found: ${resolved}`, 400);
  }
  return resolved;
}

export function assertTaskCwdSafe(cwd: string, roots: readonly string[]): void {
  try {
    assertSafeAgentCwd(cwd, roots);
  } catch (error) {
    throw new TaskStoreError(error instanceof Error ? error.message : String(error), 400);
  }
}

export function validateTaskCwd(raw: string, roots: readonly string[]): string {
  const cwd = validateDirectory(raw, "task cwd");
  assertTaskCwdSafe(cwd, roots);
  const real = canonicalPath(cwd);
  if (!roots.some(root => isInsidePath(real, root))) {
    throw new TaskStoreError("Task cwd escapes registered workspaces", 403);
  }
  return real;
}

export function observeOwner(task: TaskRecord, node: TaskTraceNode | null | undefined, ports: TaskServicePorts): TaskRecord {
  if (!node) return task;
  const owner = currentTaskOwner(task);
  const next = owner.reused && node.taskId === null && !node.launchId
    ? { ...owner, trace: [] }
    : ports.observeRole(task, owner, new Map([[node.terminalId, node]]));
  return next === owner ? task : { ...task, roles: task.roles.map(role => role === owner ? next : role) };
}

export function planAssignment(
  context: TaskServiceContext,
  task: TaskRecord,
  launch: Pick<TaskLaunchResult, "terminalId" | "reused" | "managed" | "watcher" | "node"> & { terminalId: string },
): OwnerPlan {
  const { terminalId, reused } = launch;
  const base = observeOwner(attachOwnerTerminal(task, terminalId, reused), launch.node, context.ports);
  const timeline = base.timeline.map(event => {
    if (event.kind !== "owner") return event;
    if (event.action !== "assigned" && event.action !== "handoff") return event;
    if (event.epoch !== base.ownerEpoch) return event;
    return { ...event, terminalId, deliveryId: launch.watcher ?? undefined, ...(reused ? { reused: true } : {}) };
  });
  const assigned = { ...base, timeline };
  if (!reused) return { task: assigned };
  const event = timeline.find(item => item.kind === "owner" && item.epoch === base.ownerEpoch
    && (item.action === "assigned" || item.action === "handoff"));
  if (!event) throw new TaskStoreError("Missing task assignment", 409);
  return {
    task: assigned,
    delivery: {
      eventId: event.id, target: terminalId, managed: launch.managed, env: context.env ?? process.env, source: context.source,
      message: taskPromptText({ task: assigned, taskDir: boardTaskDir(context.home, task.id), eventId: event.id }),
    },
  };
}
