import {
  activeTaskLaunchFailure, activeTaskWorkers, currentTaskOwner, type TaskActivity, type TaskRecord,
} from "@herdr-bots/protocol/tasks";
import type { BoardTerminalSnapshot } from "@herdr-bots/protocol/terminal-types";
import { readTaskContext } from "@herdr-bots/collab/task-context";
import { isIdleStatus } from "./liveness-state.js";

function hasOpenAsk(task: TaskRecord): boolean {
  for (let index = task.timeline.length - 1; index >= 0; index--) {
    const event = task.timeline[index];
    if (event.kind === "owner" && event.action === "handoff") break;
    if (event.kind === "ask" && event.status !== "answered") return true;
  }
  return false;
}

function selectedTask(home: string, terminalId: string, tasks: TaskRecord[]): string | null {
  try {
    const context = readTaskContext(home, terminalId);
    if (context.state === "active" && tasks.some(task =>
      task.id === context.taskId && task.ownerEpoch === context.ownerEpoch)) return context.taskId;
  } catch { /* A damaged selection cannot establish ownership. */ }
  return null;
}

export async function taskActivity({ home, tasks, snapshot, latestInbound }: {
  home: string;
  tasks: TaskRecord[];
  snapshot: BoardTerminalSnapshot;
  latestInbound: (terminalId: string, tasks: TaskRecord[]) => Promise<string | null>;
}): Promise<Record<string, TaskActivity>> {
  const residents = new Map<string, TaskRecord[]>();
  const terminals = new Map(snapshot.terminals.map(view => [view.address, view]));
  const activity: Record<string, TaskActivity> = Object.create(null);
  for (const task of tasks) {
    if (task.status === "done") continue;
    const { terminalId, session } = currentTaskOwner(task);
    const terminal = terminalId ? terminals.get(terminalId) : undefined;
    if (terminalId && session === "resident" && terminal?.status === "working") {
      const group = residents.get(terminalId) ?? [];
      group.push(task);
      residents.set(terminalId, group);
    }
    if (activeTaskLaunchFailure(task)) activity[task.id] = "failed";
    else if (!terminalId || (snapshot.available && (!terminal || terminal.state !== "live"))) activity[task.id] = "offline";
    else if (hasOpenAsk(task)) activity[task.id] = "ask";
    else if (activeTaskWorkers(task).length) activity[task.id] = "worker";
    else if (terminal && isIdleStatus(terminal.status)) activity[task.id] = "idle";
    else activity[task.id] = terminal?.status === "working" ? "working" : "unknown";
  }
  for (const [terminalId, group] of residents) {
    if (group.length < 2 || !group.some(task => activity[task.id] === "working")) continue;
    // A deliberate task switch supersedes the envelope that started this turn.
    const selected = selectedTask(home, terminalId, group) ?? await latestInbound(terminalId, group).catch(() => null);
    for (const task of group) {
      if (activity[task.id] !== "working") continue;
      if (!selected) activity[task.id] = "shared";
      else if (selected !== task.id) activity[task.id] = "other";
    }
  }
  return activity;
}
