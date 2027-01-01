// 任务记录的运行时校验（判别联合、assertNever 与状态不变量）。
import { isRecord } from "./types.js";
import {
  inferTaskAttachmentMime, isStoredTaskAttachmentName, MAX_TASK_ATTACHMENTS, validateTaskAttachmentMeta,
} from "./task-attachments.js";
import {
  assertTaskEventNever, isTaskId, isTaskStatus, TaskValidationError,
  type TaskDeliveryState, type TaskEventKind, type TaskMessageEvent, type TaskOwnerEventAction,
  type TaskOwnerRole, type TaskRecord, type TaskRole, type TaskTimelineEvent, type TaskWorkerRole,
  type TaskTraceNode, type TaskWorkerStatus,
} from "./tasks.js";

const TASK_EVENT_KINDS: readonly TaskEventKind[] = [
  "created", "owner", "message", "reply", "status", "done",
  "worker", "subtask", "ask", "launch_failed",
];
const OWNER_EVENT_ACTIONS: readonly TaskOwnerEventAction[] = ["assigned", "handoff", "resumed", "detached"];
const MESSAGE_CHANNELS: readonly TaskMessageEvent["channel"][] = ["user", "owner", "worker"];
const DELIVERY_STATES: readonly TaskDeliveryState[] = ["delivered", "resumed", "queued", "failed", "unknown"];
const WORKER_STATUSES: readonly TaskWorkerStatus[] = ["running", "completed", "blocked", "archived"];
const WORKER_EVENT_ACTIONS: readonly ("assigned" | "updated" | "archived")[] = ["assigned", "updated", "archived"];

function isOneOf<T extends string>(value: unknown, allowed: readonly T[]): value is T {
  return typeof value === "string" && allowed.some(item => item === value);
}

function isNonEmptyStringList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(item => typeof item === "string" && item.length > 0);
}

function requireString(record: Record<string, unknown>, key: string, label: string): string {
  const value = record[key];
  if (typeof value !== "string" || !value.trim() || value.includes("\0")) {
    throw new TaskValidationError(`${label}.${key}: expected a non-empty string`);
  }
  return value;
}

function acknowledgement(raw: Record<string, unknown>, label: string) {
  return raw.ackEventIds === undefined ? {} : { ackEventIds: stringArray(raw, "ackEventIds", label) };
}

function deliveryFields(raw: Record<string, unknown>, label: string) {
  const delivery = raw.delivery;
  if (delivery !== undefined && !isOneOf(delivery, DELIVERY_STATES)) {
    throw new TaskValidationError(`${label}.delivery: unsupported delivery state`);
  }
  const deliveryId = optionalString(raw, "deliveryId", label);
  const deliveredAt = optionalString(raw, "deliveredAt", label);
  const deliveredTurn = raw.deliveredTurn;
  if (deliveredTurn !== undefined && (typeof deliveredTurn !== "number" || !Number.isSafeInteger(deliveredTurn) || deliveredTurn < 0)) {
    throw new TaskValidationError(`${label}.deliveredTurn: expected a non-negative integer`);
  }
  return {
    ...(delivery !== undefined ? { delivery } : {}),
    ...(deliveryId !== undefined ? { deliveryId } : {}),
    ...(deliveredAt !== undefined ? { deliveredAt } : {}),
    ...(deliveredTurn !== undefined ? { deliveredTurn } : {}),
  };
}

function optionalString(record: Record<string, unknown>, key: string, label: string): string | undefined {
  const value = record[key];
  if (value === undefined) return undefined;
  if (typeof value !== "string") throw new TaskValidationError(`${label}.${key}: expected a string`);
  return value;
}

function nullableString(record: Record<string, unknown>, key: string, label: string): string | null {
  const value = record[key];
  if (value === null) return null;
  if (typeof value !== "string" || !value.trim()) throw new TaskValidationError(`${label}.${key}: expected a string or null`);
  return value;
}

function optionalNullableString(record: Record<string, unknown>, key: string, label: string): string | null | undefined {
  if (record[key] === undefined) return undefined;
  const value = record[key];
  if (value !== null && typeof value !== "string") {
    throw new TaskValidationError(`${label}.${key}: expected a string or null`);
  }
  return value;
}

function optionalPositiveInteger(record: Record<string, unknown>, key: string, label: string): number | undefined {
  const value = record[key];
  if (value === undefined) return undefined;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    throw new TaskValidationError(`${label}.${key}: expected a positive integer`);
  }
  return value;
}

function optionalText(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key];
  return typeof value === "string" ? value : undefined;
}

function stringArray(record: Record<string, unknown>, key: string, label: string): string[] {
  const value = record[key];
  if (!isNonEmptyStringList(value)) {
    throw new TaskValidationError(`${label}.${key}: expected an array of non-empty strings`);
  }
  return [...value];
}

function positiveInteger(record: Record<string, unknown>, key: string, label: string): number {
  const value = record[key];
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    throw new TaskValidationError(`${label}.${key}: expected a positive integer`);
  }
  return value;
}

function validateTrace(value: unknown, label: string): TaskTraceNode[] {
  if (!Array.isArray(value)) throw new TaskValidationError(`${label}.trace: expected an array`);
  const seen = new Set<string>();
  return value.map((raw, index) => {
    const path = `${label}.trace[${index}]`;
    if (!isRecord(raw) || (raw.kind !== "agent" && raw.kind !== "job")) throw new TaskValidationError(`${path}: invalid node`);
    const terminalId = requireString(raw, "terminalId", path);
    if (seen.has(terminalId)) throw new TaskValidationError(`${path}: duplicate terminal`);
    seen.add(terminalId);
    const optional = (key: string) => nullableString(raw, key, path);
    return {
      terminalId, kind: raw.kind, name: requireString(raw, "name", path), status: requireString(raw, "status", path),
      parent: optional("parent"), role: optional("role"), scope: optional("scope"), team: optional("team"),
      runId: optional("runId"), parentRun: optional("parentRun"), taskId: optional("taskId"),
      cwd: optional("cwd"), home: optional("home"), endedAt: optional("endedAt"),
      createdMs: raw.createdMs === null ? null : positiveInteger(raw, "createdMs", path),
      cli: optional("cli"), launchId: optional("launchId"), sessionDir: optional("sessionDir"),
    };
  });
}

function validateRole(raw: unknown, index: number): TaskRole {
  if (!isRecord(raw)) throw new TaskValidationError(`roles[${index}]: expected an object`);
  const label = `roles[${index}]`;
  const role = raw.role;
  if (role !== "owner" && role !== "worker") throw new TaskValidationError(`${label}.role: unsupported role`);
  const endedAt = optionalString(raw, "endedAt", label);
  const base = {
    id: requireString(raw, "id", label),
    name: requireString(raw, "name", label),
    workspace: requireString(raw, "workspace", label),
    terminalId: nullableString(raw, "terminalId", label),
    assignedAt: requireString(raw, "assignedAt", label),
    ...(raw.trace !== undefined ? { trace: validateTrace(raw.trace, label) } : {}),
    ...(endedAt !== undefined ? { endedAt } : {}),
  };
  if (role === "owner") {
    const session = raw.session;
    if (session !== "resident" && session !== "per-task") {
      throw new TaskValidationError(`${label}.session: expected resident or per-task`);
    }
    const active = raw.active;
    if (typeof active !== "boolean") throw new TaskValidationError(`${label}.active: expected a boolean`);
    return {
      ...base,
      role: "owner",
      session,
      epoch: positiveInteger(raw, "epoch", label),
      active,
      ...(raw.reused === true ? { reused: true } : {}),
    };
  }
  const kind = raw.kind;
  if (kind !== "bot" && kind !== "team") {
    throw new TaskValidationError(`${label}.kind: expected bot or team`);
  }
  const status = raw.status;
  if (!isOneOf(status, WORKER_STATUSES)) {
    throw new TaskValidationError(`${label}.status: unsupported worker status`);
  }
  const reportToTerminalId = optionalNullableString(raw, "reportToTerminalId", label);
  return {
    ...base,
    role: "worker",
    kind,
    ownerEpoch: positiveInteger(raw, "ownerEpoch", label),
    status,
    ...(reportToTerminalId !== undefined ? { reportToTerminalId } : {}),
  };
}

function messageAttachments(raw: unknown, label: string) {
  if (!Array.isArray(raw) || raw.length > MAX_TASK_ATTACHMENTS) {
    throw new TaskValidationError(`${label}.attachments: invalid attachment list`);
  }
  return raw.map(item => {
    if (!isRecord(item)) throw new TaskValidationError(`${label}.attachments: expected an object`);
    const storageName = requireString(item, "storageName", label);
    const meta = validateTaskAttachmentMeta(item.name, inferTaskAttachmentMime(storageName));
    if (!isStoredTaskAttachmentName(storageName) || !meta.ok) {
      throw new TaskValidationError(`${label}.attachments: invalid attachment`);
    }
    return { name: meta.name, storageName };
  });
}

function validateEvent(raw: unknown, taskId: string, index: number): TaskTimelineEvent {
  if (!isRecord(raw)) throw new TaskValidationError(`timeline[${index}]: expected an object`);
  const label = `timeline[${index}]`;
  if (raw.taskId !== taskId) throw new TaskValidationError(`${label}.taskId: must equal task id`);
  const id = requireString(raw, "id", label);
  const at = requireString(raw, "at", label);
  const kind = raw.kind;
  if (!isOneOf(kind, TASK_EVENT_KINDS)) {
    throw new TaskValidationError(`${label}.kind: unsupported event kind`);
  }
  const base = { id, taskId, at };
  switch (kind) {
    case "created": {
      const prompt = raw.prompt;
      return {
        ...base, kind, title: requireString(raw, "title", label),
        prompt: typeof prompt === "string" ? prompt : "",
      };
    }
    case "owner": {
      const action = raw.action;
      if (!isOneOf(action, OWNER_EVENT_ACTIONS)) {
        throw new TaskValidationError(`${label}.action: unsupported owner action`);
      }
      const session = raw.session;
      if (session !== "resident" && session !== "per-task") throw new TaskValidationError(`${label}.session: expected resident or per-task`);
      const terminalId = optionalNullableString(raw, "terminalId", label);
      const previousEpoch = raw.previousEpoch;
      if (previousEpoch !== undefined && typeof previousEpoch !== "number") {
        throw new TaskValidationError(`${label}.previousEpoch: expected a number`);
      }
      const previousName = optionalString(raw, "previousName", label);
      const error = optionalText(raw, "error");
      return {
        ...base, ...deliveryFields(raw, label), kind, action, epoch: positiveInteger(raw, "epoch", label), name: requireString(raw, "name", label),
        workspace: requireString(raw, "workspace", label), session,
        ...(terminalId !== undefined ? { terminalId } : {}),
        ...(previousEpoch !== undefined ? { previousEpoch } : {}),
        ...(previousName !== undefined ? { previousName } : {}),
        ...(raw.reused === true ? { reused: true } : {}),
        ...(raw.offline === true ? { offline: true } : {}),
        ...(raw.detached === true ? { detached: true } : {}),
        ...(error !== undefined ? { error } : {}),
      };
    }
    case "message": {
      const channel = raw.channel;
      if (!isOneOf(channel, MESSAGE_CHANNELS)) throw new TaskValidationError(`${label}.channel: unsupported channel`);
      const text = raw.text;
      if (typeof text !== "string") throw new TaskValidationError(`${label}.text: expected a string`);
      const name = optionalString(raw, "name", label);
      const terminalId = optionalString(raw, "terminalId", label);
      const epoch = optionalPositiveInteger(raw, "epoch", label);
      const workerId = optionalText(raw, "workerId");
      const error = optionalText(raw, "error");
      return {
        ...base, ...acknowledgement(raw, label), kind, channel, text,
        ...(channel === "user" && raw.attachments !== undefined
          ? { attachments: messageAttachments(raw.attachments, label) } : {}),
        ...(name !== undefined ? { name } : {}),
        ...deliveryFields(raw, label),
        ...(terminalId !== undefined ? { terminalId } : {}),
        ...(epoch !== undefined ? { epoch } : {}),
        ...(workerId !== undefined ? { workerId } : {}),
        ...(error !== undefined ? { error } : {}),
      };
    }
    case "reply": {
      const outcome = raw.outcome;
      if (outcome !== "result" && outcome !== "blocked") throw new TaskValidationError(`${label}.outcome: expected result or blocked`);
      const text = raw.text;
      if (typeof text !== "string") throw new TaskValidationError(`${label}.text: expected a string`);
      const workerId = optionalText(raw, "workerId");
      return {
        ...base, ...acknowledgement(raw, label), ...deliveryFields(raw, label), kind, outcome, text,
        ...(raw.terminalId !== undefined ? { terminalId: requireString(raw, "terminalId", label) } : {}),
        epoch: positiveInteger(raw, "epoch", label), name: requireString(raw, "name", label),
        ...(workerId !== undefined ? { workerId } : {}),
      };
    }
    case "status": {
      const status = raw.status;
      const previous = raw.previous;
      if (!isTaskStatus(status) || !isTaskStatus(previous)) throw new TaskValidationError(`${label}.status: invalid transition`);
      return { ...base, kind, status, previous };
    }
    case "done": {
      const text = optionalText(raw, "text");
      return {
        ...base, kind, epoch: positiveInteger(raw, "epoch", label), name: requireString(raw, "name", label),
        ...(text !== undefined ? { text } : {}),
      };
    }
    case "worker": {
      const action = raw.action;
      if (!isOneOf(action, WORKER_EVENT_ACTIONS)) throw new TaskValidationError(`${label}.action: unsupported worker action`);
      const status = raw.status;
      if (!isOneOf(status, WORKER_STATUSES)) {
        throw new TaskValidationError(`${label}.status: unsupported worker status`);
      }
      return {
        ...base, kind, action, workerId: requireString(raw, "workerId", label),
        ownerEpoch: positiveInteger(raw, "ownerEpoch", label), name: requireString(raw, "name", label),
        workspace: requireString(raw, "workspace", label), status,
      };
    }
    case "subtask": {
      return {
        ...base, kind, childTaskId: requireString(raw, "childTaskId", label),
        title: requireString(raw, "title", label), workspace: requireString(raw, "workspace", label),
      };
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
      const home = optionalText(raw, "home");
      const askerId = optionalString(raw, "askerId", label);
      return {
        ...base, ...acknowledgement(raw, label), kind, itemId: requireString(raw, "itemId", label),
        ...(home !== undefined ? { home } : {}),
        ...(askerId !== undefined ? { askerId } : {}),
        ...(status !== undefined ? { status } : {}),
        ...(previousStatus !== undefined ? { previousStatus } : {}),
      };
    }
    case "launch_failed": {
      const epoch = optionalPositiveInteger(raw, "epoch", label);
      const targetName = optionalText(raw, "targetName");
      const terminalId = optionalNullableString(raw, "terminalId", label);
      const rawExitCode = raw.exitCode;
      if (rawExitCode !== undefined && rawExitCode !== null && (typeof rawExitCode !== "number" || !Number.isInteger(rawExitCode))) {
        throw new TaskValidationError(`${label}.exitCode: expected an integer or null`);
      }
      return {
        ...base, kind, message: requireString(raw, "message", label),
        ...(targetName !== undefined ? { targetName } : {}),
        ...(epoch !== undefined ? { epoch } : {}),
        ...(terminalId !== undefined ? { terminalId } : {}),
        ...(rawExitCode !== undefined ? { exitCode: rawExitCode } : {}),
      };
    }
    default:
      return assertTaskEventNever(kind);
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
  const prompt = raw.prompt;
  const summary = raw.summary;
  const scope = raw.scope;
  const parentTaskId = raw.parentTaskId;
  const source = raw.source;
  if (source !== "cli" && source !== "board") {
    throw new TaskValidationError("task.source: expected cli or board");
  }
  const doneAt = optionalText(raw, "doneAt");
  const revision = raw.revision === undefined ? 1 : positiveInteger(raw, "revision", label);
  return {
    id,
    title: requireString(raw, "title", label),
    prompt: typeof prompt === "string" ? prompt : "",
    summary: typeof summary === "string" ? summary : "",
    scope: scope === null || scope === undefined ? null : requireString(raw, "scope", label),
    workspace: requireString(raw, "workspace", label),
    cwd: requireString(raw, "cwd", label),
    status,
    ownerEpoch,
    revision,
    roles,
    timeline,
    files: stringArray(raw, "files", label),
    artifacts: stringArray(raw, "artifacts", label),
    subtasks: stringArray(raw, "subtasks", label),
    parentTaskId: parentTaskId === null || parentTaskId === undefined
      ? null
      : requireString(raw, "parentTaskId", label),
    source,
    createdAt: requireString(raw, "createdAt", label),
    updatedAt: requireString(raw, "updatedAt", label),
    ...(doneAt !== undefined ? { doneAt } : {}),
  };
}
