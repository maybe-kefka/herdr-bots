import { useEffect, useRef, useState } from "preact/hooks";
import { taskOwner } from "../../entities/task/model.js";
import type { TaskActivity, TaskRecord } from "../../entities/task/types.js";
import type { TerminalView } from "../../entities/terminal/types.js";
import { fetchTaskActivity } from "../../shared/api/endpoints.js";

const REFRESH_MS = 2500;
type Activity = Record<string, TaskActivity>;

function activityKey(tasks: TaskRecord[] | null, terminals: TerminalView[]): string | null {
  const open = tasks?.filter(task => task.status !== "done");
  if (!open?.length) return null;
  const byId = new Map(terminals.map(terminal => [terminal.address, terminal]));
  return JSON.stringify(open.map(task => {
    const id = taskOwner(task)?.terminalId;
    const terminal = id ? byId.get(id) : undefined;
    return [task.id, task.ownerEpoch, task.updatedAt, id, terminal?.state, terminal?.status, terminal?.turn];
  }));
}

export function useTaskActivity(tasks: TaskRecord[] | null, terminals: TerminalView[]) {
  const key = activityKey(tasks, terminals);
  const [snapshot, setSnapshot] = useState<{ key: string; activity: Activity }>();
  const inFlight = useRef<Promise<Activity | undefined> | null>(null);
  useEffect(() => {
    if (!key) {
      setSnapshot(undefined);
      return;
    }
    let disposed = false;
    let timer: number | undefined;
    let loading = false;
    const active = () => !disposed && document.defaultView !== null;
    const refresh = async () => {
      if (loading || !active() || document.hidden) return;
      loading = true;
      // Let the previous snapshot finish. Only the latest effect can start a follow-up.
      if (inFlight.current) await inFlight.current;
      if (!active() || document.hidden) {
        loading = false;
        return;
      }
      inFlight.current = fetchTaskActivity().catch(() => undefined);
      const activity = await inFlight.current;
      inFlight.current = null;
      loading = false;
      if (!active()) return;
      setSnapshot(activity && { key, activity });
      // Task selection and session writes need not change the Task or hc snapshot.
      if (!activity || Object.values(activity).some(value => value === "shared" || value === "other"
        || value === "working" || value === "unknown")) timer = window.setTimeout(refresh, REFRESH_MS);
    };
    const onVisibilityChange = () => {
      window.clearTimeout(timer);
      void refresh();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    void refresh();
    return () => {
      disposed = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [key]);
  return snapshot?.key === key ? snapshot.activity : {};
}
