import { createHash } from "node:crypto";
import { basename, dirname, join, resolve } from "node:path";
import { currentTaskOwner, type TaskRecord } from "@herdr-bots/protocol/tasks";
import { boardPaths } from "./paths.js";
import { validState, type TerminalState } from "./records.js";
import { boardTransaction, readRecord, writeRecord, type PreviewReader } from "./sqlite.js";
import { TaskStoreError } from "./task-store-error.js";

export { validState, type TaskContext, type TerminalState } from "./records.js";

export function contextPath(home: string, terminalId: string): string {
  const key = createHash("sha256").update(terminalId).digest("hex");
  return join(boardPaths(home).dir, "task-contexts", `${key}.json`);
}

// Keep the existing path-based interface and the legacy hash of each terminal.
function contextHome(file: string): string {
  return resolve(dirname(file), "../../../..");
}

export function loadState(file: string, clear = false, preview?: PreviewReader): TerminalState {
  const id = basename(file, ".json");
  const raw = preview ? preview("active_task_contexts", id, file) : readRecord(contextHome(file), "active_task_contexts", id);
  if (validState(raw)) return raw;
  if (raw !== null && !clear) throw new TaskStoreError("Invalid task context. Run board task use --clear.", 409);
  return { selection: { state: "none" }, read: {} };
}

export function saveState(file: string, state: TerminalState): void {
  writeRecord(contextHome(file), "active_task_contexts", basename(file, ".json"), state);
}

export function withContextLock<T>(file: string, update: () => T): T {
  return boardTransaction(contextHome(file), update);
}

export function commitWithContextDetach(home: string, previous: TaskRecord, persist: () => void): void {
  const owner = currentTaskOwner(previous);
  if (owner.session !== "resident" || !owner.terminalId) return persist();
  const file = contextPath(home, owner.terminalId);
  withContextLock(file, () => {
    persist();
    const state = loadState(file, true);
    const { selection } = state;
    if (selection.state === "none" || selection.taskId !== previous.id || selection.ownerEpoch !== previous.ownerEpoch) return;
    state.selection = { state: "none" };
    saveState(file, state);
  });
}
