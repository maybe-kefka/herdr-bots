import { recordTaskWorkerDispatch as record, type TaskWorkerDispatch, type TaskWorkerTraceObservation } from "@herdr-bots/collab/task-dispatch";
import { hcGetTerminal } from "@herdr-bots/hc/cli";
import type { TaskRecord } from "@herdr-bots/protocol/tasks";
import { boardTraceNode } from "./task-ports.js";

// Local hc probe and trusted launcher evidence stay with the Board.
export function recordTaskWorkerDispatch(dispatch: TaskWorkerDispatch, terminalId: string | null): TaskRecord {
  const raw = terminalId && hcGetTerminal(terminalId, { timeout: 2000 });
  const node = raw ? boardTraceNode(raw) : null;
  const observation: TaskWorkerTraceObservation = node ? { kind: "observed", node } : { kind: "unobserved" };
  return record(dispatch, terminalId, observation);
}
