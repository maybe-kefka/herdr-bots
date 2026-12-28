// 任务记录的运行时校验（判别联合、assertNever 与状态不变量）。
import {
  assertTaskEventNever, assertTaskRoleNever, isTaskId, isTaskStatus, TaskValidationError,
  type TaskMessageEvent, type TaskOwnerRole, type TaskRecord, type TaskRole,
  type TaskTimelineEvent, type TaskWorkerRole,
} from "./tasks.js";

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function requireString(record: Record<string, unknown>, key: string, label: string): string {
  const value = record[key];
  if (typeof value !== "string" || !value.trim() || value.includes("\0")) {
    throw new TaskValidationError(`${label}.${key}: expected a non-empty string`);
  }
  return value;
}

function optionalString(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key];
  if (value === undefined) return undefined;
  if (typeof value !== "string") throw new TaskValidationError(`${key}: expected a string`);
  return value;
}

function nullableString(record: Record<string, unknown>, key: string, label: string): string | null {
  const value = record[key];
  if (value === null) return null;
  if (typeof value !== "string" || !value.trim()) throw new TaskValidationError(`${label}.${key}: expected a string or null`);
  return value;
}

function stringArray(record: Record<string, unknown>, key: string, label: string): string[] {
  const value = record[key];
  if (!Array.isArray(value) || value.some(item => typeof item !== "string" || !item)) {
    throw new TaskValidationError(`${label}.${key}: expected an array of non-empty strings`);
  }
  return [...value] as string[];
}

function positiveInteger(record: Record<string, unknown>, key: string, label: string): number {
  const value = record[key];
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    throw new TaskValidationError(`${label}.${key}: expected a positive integer`);
  }
  return value;
}

function validateRole(raw: unknown, index: number): TaskRole {
  if (!isRecord(raw)) throw new TaskValidationError(`roles[${index}]: expected an object`);
  const label = `roles[${index}]`;
  const role = raw.role;
  if (role !== "owner" && role !== "worker") assertTaskRoleNever(role as never);
  const base = {
    id: requireString(raw, "id", label),
    name: requireString(raw, "name", label),
    workspace: requireString(raw, "workspace", label),
    terminalId: nullableString(raw, "terminalId", label),
    assignedAt: requireString(raw, "assignedAt", label),
    ...(optionalString(raw, "endedAt") !== undefined ? { endedAt: raw.endedAt as string } : {}),
  };
  if (role === "owner") {
    const session = raw.session;
    if (session !== "resident" && session !== "per-task") {
      throw new TaskValidationError(`${label}.session: expected resident or per-task`);
    }
    if (typeof raw.active !== "boolean") throw new TaskValidationError(`${label}.active: expected a boolean`);
    return {
      ...base,
      role: "owner",
      session,
      epoch: positiveInteger(raw, "epoch", label),
      active: raw.active,
      ...(raw.reused === true ? { reused: true } : {}),
    };
  }
  if (raw.kind !== "bot" && raw.kind !== "team") {
    throw new TaskValidationError(`${label}.kind: expected bot or team`);
  }
  const status = raw.status;
  if (status !== "running" && status !== "completed" && status !== "blocked" && status !== "archived") {
    throw new TaskValidationError(`${label}.status: unsupported worker status`);
  }
  const reportTo = raw.reportToTerminalId;
  if (reportTo !== undefined && reportTo !== null && typeof reportTo !== "string") {
    throw new TaskValidationError(`${label}.reportToTerminalId: expected a string or null`);
  }
  return {
    ...base,
    role: "worker",
    kind: raw.kind,
    ownerEpoch: positiveInteger(raw, "ownerEpoch", label),
    status,
    ...(reportTo !== undefined ? { reportToTerminalId: reportTo as string | null } : {}),
  };
}

function validateEvent(raw: unknown, taskId: string, index: number): TaskTimelineEvent {
  if (!isRecord(raw)) throw new TaskValidationError(`timeline[${index}]: expected an object`);
  const label = `timeline[${index}]`;
  if (raw.taskId !== taskId) throw new TaskValidationError(`${label}.taskId: must equal task id`);
  const id = requireString(raw, "id", label);
  const at = requireString(raw, "at", label);
  const kind = raw.kind;
  const base = { id, taskId, at };
  switch (kind) {
    case "created": {
      if (raw.route !== "router" && raw.route !== "direct") throw new TaskValidationError(`${label}.route: expected router or direct`);
      return { ...base, kind, route: raw.route, title: requireString(raw, "title", label), prompt: typeof raw.prompt === "string" ? raw.prompt : "" };
    }
    case "owner": {
      const action = raw.action;
      if (action !== "assigned" && action !== "handoff" && action !== "resumed" && action !== "detached") {
        throw new TaskValidationError(`${label}.action: unsupported owner action`);
      }
      const session = raw.session;
      if (session !== "resident" && session !== "per-task") throw new TaskValidationError(`${label}.session: expected resident or per-task`);
      const terminalId = raw.terminalId;
      if (terminalId !== undefined && terminalId !== null && typeof terminalId !== "string") {
        throw new TaskValidationError(`${label}.terminalId: expected a string or null`);
      }
      return {
        ...base, kind, action, epoch: positiveInteger(raw, "epoch", label), name: requireString(raw, "name", label),
        workspace: requireString(raw, "workspace", label), session,
        ...(terminalId !== undefined ? { terminalId: terminalId as string | null } : {}),
        ...(typeof raw.previousEpoch === "number" ? { previousEpoch: raw.previousEpoch } : {}),
        ...(typeof raw.previousName === "string" ? { previousName: raw.previousName } : {}),
        ...(raw.reused === true ? { reused: true } : {}),
        ...(raw.offline === true ? { offline: true } : {}),
        ...(raw.detached === true ? { detached: true } : {}),
        ...(typeof raw.error === "string" ? { error: raw.error } : {}),
      };
    }
    case "message": {
      const channel = raw.channel;
      if (channel !== "user" && channel !== "owner" && channel !== "worker") throw new TaskValidationError(`${label}.channel: unsupported channel`);
      if (typeof raw.text !== "string") throw new TaskValidationError(`${label}.text: expected a string`);
      const delivery = raw.delivery;
      if (delivery !== undefined && !["delivered", "resumed", "queued", "failed"].includes(String(delivery))) {
        throw new TaskValidationError(`${label}.delivery: unsupported delivery state`);
      }
      const epoch = raw.epoch;
      if (epoch !== undefined && (typeof epoch !== "number" || !Number.isInteger(epoch) || epoch < 1)) {
        throw new TaskValidationError(`${label}.epoch: expected a positive integer`);
      }
      return {
        ...base, kind, channel, text: raw.text,
        ...(delivery !== undefined ? { delivery: delivery as TaskMessageEvent["delivery"] } : {}),
        ...(epoch !== undefined ? { epoch } : {}),
        ...(typeof raw.workerId === "string" ? { workerId: raw.workerId } : {}),
        ...(typeof raw.error === "string" ? { error: raw.error } : {}),
      };
    }
    case "reply": {
      if (raw.outcome !== "result" && raw.outcome !== "blocked") throw new TaskValidationError(`${label}.outcome: expected result or blocked`);
      if (typeof raw.text !== "string") throw new TaskValidationError(`${label}.text: expected a string`);
      return { ...base, kind, outcome: raw.outcome, text: raw.text,
        epoch: positiveInteger(raw, "epoch", label), name: requireString(raw, "name", label),
        ...(typeof raw.workerId === "string" ? { workerId: raw.workerId } : {}) };
    }
    case "status": {
      if (!isTaskStatus(raw.status) || !isTaskStatus(raw.previous)) throw new TaskValidationError(`${label}.status: invalid transition`);
      return { ...base, kind, status: raw.status, previous: raw.previous };
    }
    case "done": {
      return { ...base, kind, epoch: positiveInteger(raw, "epoch", label), name: requireString(raw, "name", label),
        ...(typeof raw.text === "string" ? { text: raw.text } : {}) };
    }
    case "worker": {
      const action = raw.action;
      if (action !== "assigned" && action !== "updated" && action !== "archived") throw new TaskValidationError(`${label}.action: unsupported worker action`);
      const status = raw.status;
      if (status !== "running" && status !== "completed" && status !== "blocked" && status !== "archived") {
        throw new TaskValidationError(`${label}.status: unsupported worker status`);
      }
      return { ...base, kind, action, workerId: requireString(raw, "workerId", label),
        ownerEpoch: positiveInteger(raw, "ownerEpoch", label), name: requireString(raw, "name", label),
        workspace: requireString(raw, "workspace", label), status };
    }
    case "subtask": {
      return { ...base, kind, childTaskId: requireString(raw, "childTaskId", label),
        title: requireString(raw, "title", label), workspace: requireString(raw, "workspace", label) };
    }
    case "ask": {
      const status = raw.status;
      if (status !== undefined && status !== "open" && status !== "answered") {
        throw new TaskValidationError(`${label}.status: expected open or answered`);
      }
      const previousStatus = raw.previousStatus;
      if (previousStatus !== undefined && !isTaskStatus(previousStatus)) {
        throw new TaskValidationError(`${label}.previousStatus: expected a task status`);
      }
      return { ...base, kind, itemId: requireString(raw, "itemId", label),
        ...(typeof raw.home === "string" ? { home: raw.home } : {}),
        ...(status !== undefined ? { status } : {}),
        ...(previousStatus !== undefined ? { previousStatus } : {}) };
    }
    case "launch_failed": {
      const epoch = raw.epoch;
      if (epoch !== undefined && (typeof epoch !== "number" || !Number.isInteger(epoch) || epoch < 1)) {
        throw new TaskValidationError(`${label}.epoch: expected a positive integer`);
      }
      return { ...base, kind, message: requireString(raw, "message", label),
        ...(typeof raw.targetName === "string" ? { targetName: raw.targetName } : {}),
        ...(epoch !== undefined ? { epoch } : {}) };
    }
    default:
      return assertTaskEventNever(kind as never);
  }
}

export function validateTaskRecord(raw: unknown): TaskRecord {
  if (!isRecord(raw)) throw new TaskValidationError("task: expected an object");
  const label = "task";
  const id = requireString(raw, "id", label);
  if (!isTaskId(id)) throw new TaskValidationError("task.id: invalid task id");
  const status = raw.status;
  if (!isTaskStatus(status)) throw new TaskValidationError("task.status: unsupported status");
  const ownerEpoch = positiveInteger(raw, "ownerEpoch", label);
  if (!Array.isArray(raw.roles)) throw new TaskValidationError("task.roles: expected an array");
  const roles = raw.roles.map((role, index) => validateRole(role, index));
  const roleIds = new Set<string>();
  for (const role of roles) {
    if (roleIds.has(role.id)) throw new TaskValidationError(`task.roles: duplicate role id "${role.id}"`);
    roleIds.add(role.id);
  }
  const owners = roles.filter((role): role is TaskOwnerRole => role.role === "owner");
  const activeOwners = owners.filter(owner => owner.active);
  if (activeOwners.length !== 1) throw new TaskValidationError("task.roles: exactly one active owner is required");
  const currentOwner = activeOwners[0];
  if ((currentOwner.epoch ?? 0) !== ownerEpoch) {
    throw new TaskValidationError("task.ownerEpoch: must match the active owner epoch");
  }
  const epochs = new Set<number>();
  for (const owner of owners) {
    if (epochs.has(owner.epoch)) throw new TaskValidationError(`task.roles: duplicate owner epoch ${owner.epoch}`);
    epochs.add(owner.epoch);
    if (owner.epoch > ownerEpoch) throw new TaskValidationError("task.roles: owner epoch exceeds task.ownerEpoch");
    if (!owner.active && !owner.endedAt) throw new TaskValidationError("task.roles: inactive owner must record endedAt");
    if (owner.active && owner.endedAt) throw new TaskValidationError("task.roles: active owner must not record endedAt");
  }
  for (const worker of roles.filter((role): role is TaskWorkerRole => role.role === "worker")) {
    if (worker.ownerEpoch > ownerEpoch) {
      throw new TaskValidationError("task.roles: worker ownerEpoch exceeds task.ownerEpoch");
    }
  }
  if (!Array.isArray(raw.timeline)) throw new TaskValidationError("task.timeline: expected an array");
  const timeline = raw.timeline.map((event, index) => validateEvent(event, id, index));
  if (status === "done" && !timeline.some(event => event.kind === "done")) {
    throw new TaskValidationError("task.timeline: done task requires a done event");
  }
  return {
    id,
    title: requireString(raw, "title", label),
    prompt: typeof raw.prompt === "string" ? raw.prompt : "",
    summary: typeof raw.summary === "string" ? raw.summary : "",
    scope: raw.scope === null || raw.scope === undefined ? null : requireString(raw, "scope", label),
    workspace: requireString(raw, "workspace", label),
    cwd: requireString(raw, "cwd", label),
    status,
    ownerEpoch,
    roles,
    timeline,
    files: stringArray(raw, "files", label),
    artifacts: stringArray(raw, "artifacts", label),
    subtasks: stringArray(raw, "subtasks", label),
    parentTaskId: raw.parentTaskId === null || raw.parentTaskId === undefined
      ? null
      : requireString(raw, "parentTaskId", label),
    source: raw.source === "board" ? "board" : raw.source === "cli" ? "cli" : (() => {
      throw new TaskValidationError("task.source: expected cli or board");
    })(),
    createdAt: requireString(raw, "createdAt", label),
    updatedAt: requireString(raw, "updatedAt", label),
    ...(typeof raw.doneAt === "string" ? { doneAt: raw.doneAt } : {}),
  };
}

