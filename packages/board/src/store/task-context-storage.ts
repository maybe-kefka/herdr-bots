import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { currentTaskOwner, isTaskId, type TaskRecord } from "@herdr-bots/protocol/tasks";
import { acquireFileLock } from "./file-lock.js";
import { atomicWriteJson, boardPaths, isRecord, readJsonFile } from "./paths.js";
import { TaskStoreError } from "./task-store-error.js";

type Selection = { state: "active" | "stale"; taskId: string; ownerEpoch: number };
export type TaskContext = Selection | { state: "none" };
export interface TerminalState {
  selection: TaskContext;
  read: Record<string, string[]>;
  announced?: Record<string, string[]>;
  sending?: string;
}

export function contextPath(home: string, terminalId: string): string {
  const key = createHash("sha256").update(terminalId).digest("hex");
  return join(boardPaths(home).dir, "task-contexts", `${key}.json`);
}

export function validState(raw: unknown): raw is TerminalState {
  if (!isRecord(raw) || !isRecord(raw.selection) || !isRecord(raw.read)) return false;
  const { state, taskId, ownerEpoch } = raw.selection;
  if (state !== "none" && !((state === "active" || state === "stale") && isTaskId(taskId)
    && Number.isSafeInteger(ownerEpoch))) return false;
  const validIds = (map: unknown) => isRecord(map)
    && Object.values(map).every(ids => Array.isArray(ids) && ids.every(id => typeof id === "string"));
  return validIds(raw.read) && (raw.announced === undefined || validIds(raw.announced))
    && (raw.sending === undefined || typeof raw.sending === "string");
}

export function loadState(file: string, clear = false): TerminalState {
  if (existsSync(file)) {
    const raw = readJsonFile<unknown>(file);
    if (validState(raw)) return raw;
    if (!clear) throw new TaskStoreError("Invalid task context. Run board task use --clear.", 409);
  }
  return { selection: { state: "none" }, read: {} };
}

// The Task lock (when needed) precedes this short, synchronous terminal lock.
export function withContextLock<T>(file: string, update: () => T): T {
  const deadline = Date.now() + 5000;
  const sleeper = new Int32Array(new SharedArrayBuffer(4));
  for (;;) {
    const release = acquireFileLock(`${file}.lock`);
    if (release) {
      try { return update(); }
      finally { release(); }
    }
    if (Date.now() >= deadline) throw new TaskStoreError("Task context update in progress", 409);
    Atomics.wait(sleeper, 0, 0, 5);
  }
}

// Claim both locks before writing. A failed Task write keeps the selection, and a follow-up
// cannot reopen the Task in the same epoch until the old selection has been released.
export function commitWithContextDetach(home: string, previous: TaskRecord, persist: () => void): void {
  const owner = currentTaskOwner(previous);
  if (owner.session !== "resident" || !owner.terminalId) return persist();
  const file = contextPath(home, owner.terminalId);
  if (!existsSync(file)) return persist();
  withContextLock(file, () => {
    persist();
    const state = readJsonFile<unknown>(file);
    if (!validState(state)) return;
    const { selection } = state;
    if (selection.state === "none" || selection.taskId !== previous.id || selection.ownerEpoch !== previous.ownerEpoch) return;
    state.selection = { state: "none" };
    atomicWriteJson(file, state);
  });
}
