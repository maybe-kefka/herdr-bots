import { taskActiveWorkers } from "./model.js";
import type { TaskActivity, TaskRecord } from "./types.js";

const LABELS = {
  offline: "离线",
  ask: "待你确认",
  worker: "Worker 执行中",
  idle: "Owner 待命",
  working: "Owner 处理中",
  other: "Owner 正处理其他任务",
  shared: "Owner 忙碌（共享终端）",
  unknown: "Owner 状态未知",
};

export function TaskActivityLabel({ task, activity }: { task: TaskRecord; activity?: TaskActivity }) {
  if (task.status === "done" || !activity || activity === "failed") return null;
  const workers = activity === "worker" ? taskActiveWorkers(task).map(worker => worker.name).join("、") : "";
  const label = workers ? `${LABELS.worker} · ${workers}` : LABELS[activity];
  const tone = activity === "offline" ? "text-danger" : activity === "ask" ? "text-attention"
    : activity === "working" || activity === "worker" ? "text-accent" : "text-muted";
  return (
    <span data-task-activity={activity} title={label} class={`min-w-0 truncate text-[12px] font-medium ${tone}`}>
      {label}
    </span>
  );
}
