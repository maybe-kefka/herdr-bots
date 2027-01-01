import { createHash } from "node:crypto";
import type { TaskRecord } from "@herdr-bots/protocol/tasks";
import { listTasks } from "../adapters/storage.js";
import { withReadableDatabase } from "../adapters/sqlite/connection.js";
import { traceSql } from "../adapters/sqlite/trace.js";

interface ActiveWork {
  deliveringAsks: number;
  activeTasks: number;
}

function countDeliveringAsks(home: string): number {
  const sql = "SELECT count(*) AS n FROM asks WHERE json_extract(delivery, '$.status') = 'delivering'";
  return withReadableDatabase<number>(home, () => 0, db => {
    traceSql("active-work:delivering-asks", sql);
    const row = db.prepare(sql).get();
    const raw = row && typeof row === "object" && "n" in row ? row.n : 0;
    return typeof raw === "number" ? raw : Number(raw ?? 0);
  });
}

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

// Active work is a single-store projection: every workspace in the store shares one database.
export function collectActiveWork(storeHome: string): { work: ActiveWork; hostTasks: TaskRecord[] } {
  const hostTasks = listTasks(storeHome);
  const work: ActiveWork = {
    deliveringAsks: countDeliveringAsks(storeHome),
    activeTasks: hostTasks.filter(task => task.status === "working").length,
  };
  return { work, hostTasks };
}
