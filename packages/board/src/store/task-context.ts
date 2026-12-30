import { randomUUID } from "node:crypto";
import { join, resolve } from "node:path";
import { currentTaskOwner, type TaskRecord } from "@herdr-bots/protocol/tasks";
import { acquireFileLock } from "./file-lock.js";
import { formatBoardReply, listBoardItems, readBoardItem, writeBoardItem } from "./items.js";
import { boardItemDeliveryLock, boardTaskFilesDir, sameBoardHome } from "./paths.js";
import { settleDelivery, type PreviewReader } from "./sqlite.js";
import { pendingEvents } from "./task-ack.js";
import { commitTask, listTasks, readTask, readTaskOrNull, TaskStoreError, withTaskLocks, type TaskLocks } from "./task-storage.js";
import { contextPath, loadState, saveState, withContextLock, type TaskContext, type TerminalState } from "./task-context-storage.js";
import type { BoardDelivery, BoardItem } from "./types.js";
import type { TaskInput } from "./records.js";
export type { TaskContext, TaskInput } from "./records.js";

function residentOwner(task: TaskRecord, terminalId: string): boolean {
  const owner = currentTaskOwner(task);
  return task.status !== "done" && owner.session === "resident" && owner.terminalId === terminalId;
}

// A newly launched resident can work on its sole task before choosing a context.
export function needsTaskDigest(home: string, task: TaskRecord, target: string): boolean {
  if (!residentOwner(task, target)) return false;
  const selection = readTaskContext(home, target, "implicit");
  if (selection.state === "active") return selection.taskId !== task.id || selection.ownerEpoch !== task.ownerEpoch;
  return selection.state === "stale" || listTasks(home).some(other => other.id !== task.id && residentOwner(other, target));
}

export function readTaskContext(home: string, terminalId: string, mode: "inspect" | "implicit" | PreviewReader = "inspect"): TaskContext {
  const preview = typeof mode === "function" ? mode : undefined;
  const { selection, sending } = loadState(contextPath(home, terminalId), false, preview);
  if (selection.state !== "active") return selection;
  // hc can have submitted the input before returning a receipt. Fence implicit writes during that window.
  if (sending && mode !== "inspect") return { ...selection, state: "stale" };
  const task = readTaskOrNull(home, selection.taskId, preview);
  return task && task.ownerEpoch === selection.ownerEpoch && residentOwner(task, terminalId)
    ? selection : { ...selection, state: "stale" };
}

// A digest has no single task and invalidates any current selection.
export function invalidateTaskContext(home: string, terminalId: string, deliveredTaskId: string | null): void {
  const file = contextPath(home, terminalId);
  withContextLock(file, () => {
    const state = loadState(file, true);
    if (state.selection.state !== "active" || state.selection.taskId === deliveredTaskId) return;
    state.selection.state = "stale";
    saveState(file, state);
  });
}

function taskInput(home: string, task: TaskRecord, event: TaskRecord["timeline"][number]): TaskInput | null {
  const base = { eventId: event.id, at: event.at };
  const dir = boardTaskFilesDir(home, task.id);
  switch (event.kind) {
    case "owner": {
      const files = task.files.map(file => resolve(dir, file));
      const text = [task.title, task.prompt, task.summary, ...files].filter(Boolean).join("\n");
      return { ...base, kind: "TASK", text };
    }
    case "message": {
      const files = event.attachments?.map(file => `${JSON.stringify(file.name)}: ${join(dir, file.storageName)}`) ?? [];
      return { ...base, kind: "TASK_FOLLOWUP", text: [event.text, ...files].filter(Boolean).join("\n") };
    }
    case "reply":
      return { ...base, kind: event.outcome === "result" ? "RESULT" : "BLOCKED", text: `${event.name}: ${event.text}` };
    case "worker":
      return { ...base, kind: event.status === "completed" ? "RESULT" : "BLOCKED", text: `${event.name}: ${event.status}` };
    case "ask": {
      if (event.status !== "answered" || (event.home && !sameBoardHome(event.home, home))) return null;
      let item: BoardItem;
      try { item = readBoardItem(home, event.itemId); }
      catch { return null; } // A missing legacy inbox item must not consume its event ID.
      const target = item.delivery.target ?? item.replyTo;
      if (!item.answeredAt || item.id !== event.itemId || item.taskId !== task.id || target !== currentTaskOwner(task).terminalId) return null;
      return { ...base, kind: "BOARD_REPLY", at: item.answeredAt, text: formatBoardReply(item) };
    }
    default: return null;
  }
}

function unread(home: string, task: TaskRecord, state: TerminalState): TaskInput[] {
  const seen = new Set(state.read[`${task.id}:${task.ownerEpoch}`]);
  const legacy = task.timeline.some(event => event.kind === "ask" && !event.askerId);
  const pending = pendingEvents(task, legacy ? listBoardItems(home) : []);
  const events: TaskInput[] = [];
  let current = task.ownerEpoch === 1;
  for (const event of task.timeline) {
    if (event.kind === "owner" && event.epoch === task.ownerEpoch) current = true;
    if (!current || seen.has(event.id) || (event.kind !== "ask" && !pending.has(event.id))) continue;
    const input = taskInput(home, task, event);
    if (input) events.push(input);
  }
  // An Ask is answered in place. Its timeline position dates the question, not the reply.
  return events.sort((a, b) => a.at.localeCompare(b.at) || Number(a.kind === "BOARD_REPLY") - Number(b.kind === "BOARD_REPLY"));
}

export function unreadTaskEvents(home: string, task: TaskRecord): TaskInput[] {
  const { terminalId } = currentTaskOwner(task);
  if (!terminalId || !residentOwner(task, terminalId)) return [];
  return unread(home, task, loadState(contextPath(home, terminalId)));
}

// Keep digest IDs distinct from terminal journals, which have their own senders and receipts.
const DIGEST_PREFIX = "digest-";

export function digestDeliveryId(id: string) {
  return DIGEST_PREFIX + id;
}

function queuedAnswer(delivery: BoardDelivery, target: string) {
  return delivery.status === "pending" && delivery.target === target && delivery.id?.startsWith(DIGEST_PREFIX);
}

function queuedInput(event: TaskRecord["timeline"][number], target: string) {
  return (event.kind === "owner" || event.kind === "message" || event.kind === "reply")
    && event.delivery === "queued" && event.terminalId === target && event.deliveryId?.startsWith(DIGEST_PREFIX);
}

export interface DigestNotice {
  home: string;
  target: string;
  rows: DigestRow[];
}

interface DigestRow {
  key: string;
  taskId: string;
  title: string;
  inputs: Pick<TaskInput, "eventId" | "kind">[];
  fresh: boolean;
}

export function taskDigestRow(
  home: string, task: TaskRecord,
  { items, pending = pendingEvents(task, items), state }: { items: BoardItem[]; pending?: Map<string, string>; state?: TerminalState },
): DigestRow | null {
  const owner = currentTaskOwner(task);
  const target = owner.terminalId;
  if (!target || !residentOwner(task, target)) return null;
  const key = `${task.id}:${task.ownerEpoch}`;
  const inputs: DigestRow["inputs"] = [];
  for (const event of task.timeline) {
    if (event.kind === "ask" && event.status === "answered" && event.askerId === owner.id) {
      const item = items.find(item => item.id === event.itemId && item.taskId === task.id && sameBoardHome(item.home, home));
      if (item?.delivery && queuedAnswer(item.delivery, target)) {
        inputs.push({ eventId: event.id, kind: "BOARD_REPLY" });
      }
    } else if (pending.has(event.id) && queuedInput(event, target)) {
      const kind = event.kind === "owner" ? "TASK" : event.kind === "message" ? "TASK_FOLLOWUP"
        : event.kind === "reply" && event.outcome === "result" ? "RESULT" : "BLOCKED";
      inputs.push({ eventId: event.id, kind });
    }
  }
  if (!inputs.length) return null;
  state ??= loadState(contextPath(home, target));
  const read = new Set(state.read[key]);
  const announced = new Set(state.announced?.[key]);
  const unseen = inputs.filter(input => !read.has(input.eventId));
  const fresh = unseen.some(input => !announced.has(input.eventId));
  return unseen.length ? { key, taskId: task.id, title: task.title, inputs: unseen, fresh } : null;
}

// Recheck ownership and unread IDs after the terminal probe, then claim before sending.
// An interrupted send can have reached the terminal. Only a definite refusal releases its claim.
export function claimTaskDigest({ home, target, rows }: DigestNotice, signal: AbortSignal) {
  const file = contextPath(home, target);
  return withTaskLocks(home, rows.map(row => row.taskId), () => withContextLock(file, () => {
    const state = loadState(file);
    const items = listBoardItems(home);
    const current: DigestRow[] = [];
    for (const row of rows) {
      const task = readTaskOrNull(home, row.taskId);
      if (!task || !residentOwner(task, target)) continue;
      const next = taskDigestRow(home, task, { items, state });
      if (next?.key === row.key) current.push(next);
    }
    if (!current.some(row => row.fresh)) return;
    return reserveDigest(file, state, current);
  }), signal);
}

export function reserveDigest(file: string, state: TerminalState, rows: DigestRow[], attempt?: string) {
  const claimed = new Map<string, Set<string>>();
  const announced = state.announced ??= {};
  for (const row of rows) {
    const previous = new Set(announced[row.key]);
    const ids = row.inputs.map(input => input.eventId).filter(id => !previous.has(id));
    claimed.set(row.key, new Set(ids));
    announced[row.key] = [...previous, ...ids];
  }
  state.sending = attempt ?? randomUUID();
  saveState(file, state);
  function finish(outcome: "delivered" | "refused" | "unknown") {
    withContextLock(file, () => {
      const latest = loadState(file);
      if (outcome === "refused") {
        for (const [key, ids] of claimed) {
          if (latest.announced?.[key]) latest.announced[key] = latest.announced[key].filter(id => !ids.has(id));
        }
      }
      // A selection made while hc was sending belongs to a newer decision.
      if (latest.sending === state.sending) {
        delete latest.sending;
        if (outcome === "delivered" && latest.selection.state === "active") latest.selection.state = "stale";
      }
      saveState(file, latest);
    });
  }
  return { rows, finish };
}

// Delivery can take the context lock while holding an item lock. Never wait in the
// opposite order, and claim the whole batch before changing any delivery records.
function receiveDigestAnswers(
  home: string, itemIds: Set<string>, { taskId, target, deliveredAt }: { taskId: string; target: string; deliveredAt: string },
) {
  const releases: (() => void)[] = [];
  const answers: BoardItem[] = [];
  try {
    for (const id of itemIds) {
      const release = acquireFileLock(boardItemDeliveryLock(home, id));
      if (!release) throw new TaskStoreError(`Answer delivery in progress. Retry board task use ${taskId}.`, 409);
      releases.push(release);
      const item = readBoardItem(home, id);
      if (item.id !== id || item.taskId !== taskId || (item.delivery.target ?? item.replyTo) !== target) {
        throw new TaskStoreError(`Answer recipient changed. Retry board task use ${taskId}.`, 409);
      }
      if (queuedAnswer(item.delivery, target)) answers.push(item);
    }
    for (const item of answers) {
      if (item.delivery.id) settleDelivery(home, item.delivery.id.replace(/^digest-/, ""), "consumed");
      writeBoardItem(home, { ...item, delivery: { ...item.delivery, status: "delivered", outcome: "delivered", deliveredAt } });
    }
  } finally {
    for (const release of releases) release();
  }
}

// The digest is only an index. Selection returns the bodies, which is the first actual
// delivery to this Owner. Leave the pending response IDs for the normal turn/ack rules.
function receiveDigestInputs(home: string, task: TaskRecord, { events, held }: { events: TaskInput[]; held: TaskLocks }) {
  const ids = new Set(events.map(event => event.eventId));
  const target = currentTaskOwner(task).terminalId;
  if (!target) return;
  const deliveredAt = new Date().toISOString();
  const itemIds = new Set<string>();
  let changed = false;
  const timeline = task.timeline.map(event => {
    if (!ids.has(event.id)) return event;
    if (event.kind === "ask") itemIds.add(event.itemId);
    if (queuedInput(event, target)) {
      if ("deliveryId" in event && event.deliveryId) settleDelivery(home, event.deliveryId, "consumed");
      changed = true;
      return { ...event, delivery: "delivered" as const, deliveredAt };
    }
    return event;
  });
  if (itemIds.size) receiveDigestAnswers(home, itemIds, { taskId: task.id, target, deliveredAt });
  if (changed) commitTask(home, task, current => ({ ...current, timeline, updatedAt: deliveredAt }), held);
}

export async function useTaskContext(home: string, terminalId: string, taskId: string | null) {
  const file = contextPath(home, terminalId);
  if (taskId === null) return withContextLock(file, () => {
    const state = loadState(file, true);
    delete state.sending;
    state.selection = { state: "none" };
    saveState(file, state);
    return { ...state.selection, unread: [] };
  });
  return withTaskLocks(home, taskId, held => {
    const task = readTask(home, taskId);
    if (!residentOwner(task, terminalId)) throw new TaskStoreError("Only the current resident Owner of an open task can select it.", 403);
    return withContextLock(file, () => {
      const state = loadState(file);
      const events = unread(home, task, state);
      if (events.length) receiveDigestInputs(home, task, { events, held });
      const key = `${task.id}:${task.ownerEpoch}`;
      (state.read[key] ??= []).push(...events.map(event => event.eventId));
      delete state.announced?.[key];
      delete state.sending;
      state.selection = { state: "active", taskId, ownerEpoch: task.ownerEpoch };
      saveState(file, state);
      return { ...state.selection, unread: events };
    });
  });
}
