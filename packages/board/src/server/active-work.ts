import { createHash } from "node:crypto";
import type { TaskRecord } from "@herdr-bots/protocol/tasks";
import { listTasks } from "@herdr-bots/collab/storage";
import { listBoardItems } from "@herdr-bots/collab/asks";

export interface BoardActiveWork {
  deliveringAsks: number;
  activeTasks: number;
}

const EMPTY_ACTIVE_WORK: BoardActiveWork = { deliveringAsks: 0, activeTasks: 0 };

export class HostTaskFeed {
  private signature = "";

  update(tasks: TaskRecord[] | undefined, changed?: TaskRecord) {
    if (!tasks) return null;
    // A receipt can replace a queued event in place within the same timestamp.
    const signature = createHash("sha256").update(JSON.stringify(tasks)).digest("hex");
    if (signature === this.signature && !changed) return null;
    this.signature = signature;
    const task = changed && (tasks.find(entry => entry.id === changed.id) ?? changed);
    return { tasks, ...(task ? { task, taskId: task.id } : {}) };
  }
}

export function collectBoardActiveWork(workspaces: readonly string[], host: string) {
  let hostTasks: TaskRecord[] | undefined;
  const work: BoardActiveWork = { ...EMPTY_ACTIVE_WORK };
  for (const workspace of workspaces) {
    let items: ReturnType<typeof listBoardItems>;
    try { items = listBoardItems(workspace); } catch { items = []; }
    for (const item of items) {
      if (item.delivery?.status === "delivering") work.deliveringAsks += 1;
    }
    let tasks: ReturnType<typeof listTasks>;
    try { tasks = listTasks(workspace); } catch { continue; }
    if (workspace === host) hostTasks = tasks;
    for (const task of tasks) {
      if (task.status === "working") work.activeTasks += 1;
    }
  }
  return { work, hostTasks };
}
