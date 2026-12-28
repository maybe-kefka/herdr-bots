import { listBoardItems, listTasks } from "../store/index.js";

export interface BoardActiveWork {
  deliveringAsks: number;
  activeTasks: number;
}

const EMPTY_ACTIVE_WORK: BoardActiveWork = { deliveringAsks: 0, activeTasks: 0 };

export function hasActiveWork(work: BoardActiveWork): boolean {
  return work.deliveringAsks > 0 || work.activeTasks > 0;
}

export function activeWorkCount(work: BoardActiveWork | null | undefined): number {
  if (!work) return 0;
  return work.deliveringAsks + work.activeTasks;
}

export function collectBoardActiveWork(workspaces: readonly string[]): BoardActiveWork {
  const work: BoardActiveWork = { ...EMPTY_ACTIVE_WORK };
  for (const workspace of workspaces) {
    let items: ReturnType<typeof listBoardItems>;
    try { items = listBoardItems(workspace); } catch { items = []; }
    for (const item of items) {
      if (item.delivery?.status === "delivering") work.deliveringAsks += 1;
    }
    let tasks: ReturnType<typeof listTasks>;
    try { tasks = listTasks(workspace); } catch { tasks = []; }
    for (const task of tasks) {
      if (task.status === "routing" || task.status === "working") work.activeTasks += 1;
    }
  }
  return work;
}
