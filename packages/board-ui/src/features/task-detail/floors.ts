import { activeTaskLaunchFailure, assertTaskEventNever, assertTaskRoleNever } from "@herdr-bots/protocol/tasks";
import type {
  TaskOwnerRole, TaskRecord, TaskTimelineEvent, TaskWorkerRole,
} from "../../entities/task/types.js";
import { baseName } from "../../shared/lib/path.js";

export type TaskFloorRole = "owner" | "worker" | "team-leader";
export type TaskFloorOutcome = "live" | "done" | "handoff" | "blocked" | "archived" | "pending" | "ended" | "waiting" | "failed";

export interface TaskFloor {
  readonly key: string;
  readonly roleId: string;
  readonly kind: "owner" | "worker";
  readonly role: TaskFloorRole;
  readonly name: string;
  readonly label: string;
  readonly workspace: string;
  readonly terminalId: string | null;
  readonly tag: string;
  readonly live: boolean;
  readonly taskId: string;
  readonly conclusion: string | null;
  readonly toggleLabel: string;
  readonly outcome: TaskFloorOutcome;
  readonly epoch: number | null;
  readonly workerId: string | null;
  readonly trace?: TaskWorkerRole["trace"];
}

export type TaskTimelineItem =
  | { readonly kind: "event"; readonly event: TaskTimelineEvent }
  | { readonly kind: "ask"; readonly event: Extract<TaskTimelineEvent, { kind: "ask" }> }
  | { readonly kind: "floor"; readonly floor: TaskFloor };

function lastOwnerReply(task: TaskRecord, epoch: number): string | null {
  for (let index = task.timeline.length - 1; index >= 0; index -= 1) {
    const event = task.timeline[index];
    if (event.kind === "reply" && !event.workerId && event.epoch === epoch) return event.text;
  }
  return null;
}

function lastOwnerHandoff(task: TaskRecord, epoch: number): Extract<TaskTimelineEvent, { kind: "owner" }> | null {
  for (let index = task.timeline.length - 1; index >= 0; index -= 1) {
    const event = task.timeline[index];
    if (event.kind === "owner" && event.action === "handoff" && event.previousEpoch === epoch) return event;
  }
  return null;
}

function ownerConclusion(task: TaskRecord, role: TaskOwnerRole): string | null {
  for (let index = task.timeline.length - 1; index >= 0; index -= 1) {
    const event = task.timeline[index];
    if (event.kind !== "done" || event.epoch !== role.epoch) continue;
    const text = event.text?.trim();
    if (text) return text;
    return lastOwnerReply(task, role.epoch) ?? "任务已完成";
  }
  if (!role.active) {
    const handoff = lastOwnerHandoff(task, role.epoch);
    if (handoff) return `已移交给 ${handoff.name}`;
  }
  return lastOwnerReply(task, role.epoch);
}

function ownerOutcome(task: TaskRecord, role: TaskOwnerRole) {
  if (!role.active) return lastOwnerHandoff(task, role.epoch) ? "handoff" : "ended";
  if (task.status === "done") return "done";
  if (activeTaskLaunchFailure(task)) return "failed";
  if (task.status === "waiting") return "waiting";
  return role.terminalId ? "live" : "pending";
}

function ownerFloor(task: TaskRecord, role: TaskOwnerRole): TaskFloor {
  const outcome = ownerOutcome(task, role);
  const toggleLabel = {
    live: "正在执行…", done: "已执行", handoff: "已移交", pending: "等待启动",
    ended: "已结束", waiting: "等待中", failed: "启动失败",
  }[outcome];
  return {
    key: `owner-${role.epoch}`,
    roleId: role.id,
    kind: "owner",
    role: "owner",
    name: role.name,
    label: `${baseName(role.workspace)} / ${role.name}`,
    workspace: role.workspace,
    terminalId: role.terminalId,
    tag: `owner #${role.epoch}`,
    live: outcome === "live",
    taskId: task.id,
    conclusion: ownerConclusion(task, role),
    toggleLabel,
    outcome,
    epoch: role.epoch,
    workerId: null,
  };
}

function workerReply(task: TaskRecord, workerId: string): string | null {
  for (let index = task.timeline.length - 1; index >= 0; index -= 1) {
    const event = task.timeline[index];
    if (event.kind === "reply" && event.workerId === workerId) return event.text;
  }
  return null;
}

function workerFloor(task: TaskRecord, role: TaskWorkerRole): TaskFloor {
  const live = role.status === "running" && task.status !== "done" && Boolean(role.terminalId);
  const outcome: TaskFloorOutcome = role.status === "running"
    ? (task.status === "done" ? "ended" : live ? "live" : "pending")
    : role.status === "completed" ? "done"
      : role.status === "blocked" ? "blocked" : "archived";
  const toggleLabel = outcome === "live" ? "正在执行…"
    : outcome === "done" ? "已完成"
      : outcome === "blocked" ? "已阻塞"
        : outcome === "archived" ? "已归档"
          : outcome === "pending" ? "等待终端" : "已结束";
  const fallback = outcome === "done" ? "已完成"
    : outcome === "blocked" ? "已阻塞"
      : outcome === "archived" ? "已归档" : null;
  const isTeam = role.kind === "team";
  return {
    key: `worker-${role.id}`,
    roleId: role.id,
    kind: "worker",
    role: isTeam ? "team-leader" : "worker",
    name: role.name,
    label: `${baseName(role.workspace)} / ${role.name}`,
    workspace: role.workspace,
    terminalId: role.terminalId,
    tag: isTeam ? `team leader · --task-id ${task.id}` : `worker · --task-id ${task.id}`,
    live,
    taskId: task.id,
    conclusion: workerReply(task, role.id) ?? fallback,
    toggleLabel,
    outcome,
    epoch: null,
    workerId: role.id,
    trace: isTeam ? role.trace : undefined,
  };
}

export function buildTaskFloors(task: TaskRecord): TaskFloor[] {
  const floors: TaskFloor[] = [];
  for (const role of task.roles) {
    if (role.role === "owner") {
      floors.push(ownerFloor(task, role));
      continue;
    }
    if (role.role === "worker") {
      // 只有顶层绑定的 Worker（含 Team 的顶层 leader）形成执行楼层，子代理不占楼。
      floors.push(workerFloor(task, role));
      continue;
    }
    assertTaskRoleNever(role);
  }
  return floors;
}

export function buildTimelineItems(task: TaskRecord): TaskTimelineItem[] {
  const floors = buildTaskFloors(task);
  const ownerFloors = new Map<string, TaskFloor>();
  const workerFloors = new Map<string, TaskFloor>();
  for (const floor of floors) {
    if (floor.kind === "owner" && floor.epoch !== null) ownerFloors.set(`owner-${floor.epoch}`, floor);
    if (floor.kind === "worker" && floor.workerId) workerFloors.set(floor.workerId, floor);
  }
  const items: TaskTimelineItem[] = [];
  const pushed = new Set<string>();
  const pushFloor = (floor: TaskFloor | undefined) => {
    if (!floor || pushed.has(floor.key)) return;
    pushed.add(floor.key);
    items.push({ kind: "floor", floor });
  };
  for (const event of task.timeline) {
    switch (event.kind) {
      case "created":
        break;
      case "ask":
        items.push({ kind: "ask", event });
        break;
      case "owner":
        items.push({ kind: "event", event });
        if (event.action !== "detached") pushFloor(ownerFloors.get(`owner-${event.epoch}`));
        break;
      case "worker": {
        const floor = workerFloors.get(event.workerId);
        if (!floor) items.push({ kind: "event", event });
        else if (event.action === "assigned") pushFloor(floor);
        break;
      }
      case "reply":
        if (event.workerId && workerFloors.has(event.workerId)) break;
        items.push({ kind: "event", event });
        break;
      case "message":
      case "status":
      case "done":
      case "subtask":
      case "launch_failed":
        items.push({ kind: "event", event });
        break;
      default:
        assertTaskEventNever(event);
    }
  }
  for (const floor of floors) pushFloor(floor);
  return items;
}
