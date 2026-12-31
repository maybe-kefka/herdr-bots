import { currentTaskOwner, type TaskRecord } from "@herdr-bots/protocol/tasks";
import { TaskStoreError } from "../../model/errors.js";
import type { TerminalState } from "../../model/records.js";
import { validState } from "../codecs.js";
import { contextKey } from "../paths.js";
import { boardTransaction } from "./connection.js";
import type { PreviewReader } from "./preview.js";
import { readRecord, writeRecord } from "./records.js";

export interface TerminalContext {
  home: string;
  terminalId: string;
}

export function loadTerminalState({ home, terminalId }: TerminalContext, clear = false, preview?: PreviewReader): TerminalState {
  const raw = preview ? preview.context(terminalId) : readRecord(home, "active_task_contexts", contextKey(terminalId));
  if (validState(raw)) return raw;
  if (raw !== null && !clear) throw new TaskStoreError("Invalid task context. Run board task use --clear.", 409);
  return { selection: { state: "none" }, read: {} };
}

export function saveTerminalState({ home, terminalId }: TerminalContext, state: TerminalState): void {
  writeRecord(home, "active_task_contexts", contextKey(terminalId), state);
}

export function withContextLock<T>(context: TerminalContext, update: (state: TerminalState) => T, clear = false): T {
  return boardTransaction(context.home, () => update(loadTerminalState(context, clear)));
}

export function commitWithContextDetach(home: string, previous: TaskRecord, persist: () => void): void {
  const owner = currentTaskOwner(previous);
  if (owner.session !== "resident" || !owner.terminalId) return persist();
  const context = { home, terminalId: owner.terminalId };
  boardTransaction(home, () => {
    persist();
    const state = loadTerminalState(context, true);
    const { selection } = state;
    if (selection.state === "none" || selection.taskId !== previous.id || selection.ownerEpoch !== previous.ownerEpoch) return;
    state.selection = { state: "none" };
    saveTerminalState(context, state);
  });
}
