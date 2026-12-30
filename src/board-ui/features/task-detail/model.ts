import { assertTaskEventNever } from "../../../board/shared/tasks.js";
import { TASK_DELIVERY_LABELS, taskOwner, taskStatusMeta } from "../../entities/task/model.js";
import type { TaskRecord, TaskTimelineEvent } from "../../entities/task/types.js";

export type TimelineTone = "event" | "message" | "owner-message" | "reply" | "done" | "error";

export interface TimelineView {
  readonly kind: TaskTimelineEvent["kind"];
  readonly title: string;
  readonly text?: string;
  readonly meta?: string;
  readonly tone: TimelineTone;
  readonly terminalId: string | null;
}

function roleTerminal(task: TaskRecord, name: string | undefined): string | null {
  if (!name) return null;
  const owner = taskOwner(task);
  if (owner && owner.name === name) return owner.terminalId;
  const match = task.roles.find(role => role.name === name && role.terminalId);
  return match?.terminalId ?? null;
}

function joinMeta(parts: Array<string | undefined | null>): string | undefined {
  const clean = parts.filter((part): part is string => Boolean(part && part.trim()));
  return clean.length > 0 ? clean.join(" · ") : undefined;
}

// 把任务时间线事件映射成可读行；专属执行进度与内联 Ask 交互由后续票据接续。
export function describeTimelineEvent(event: TaskTimelineEvent, task: TaskRecord): TimelineView | null {
  switch (event.kind) {
    case "created":
      return null;
    case "owner": {
      const terminalId = event.terminalId ?? roleTerminal(task, event.name);
      const epoch = `owner #${event.epoch}`;
      const delivery = event.delivery && TASK_DELIVERY_LABELS[event.delivery];
      if (event.action === "assigned") {
        return {
          kind: "owner",
          title: `${event.name} 成为 Owner`,
          meta: joinMeta([epoch, event.reused ? "常驻复用" : undefined, delivery, event.error]),
          tone: "event",
          terminalId,
        };
      }
      if (event.action === "handoff") {
        return {
          kind: "owner",
          title: `Owner 移交给 ${event.name}`,
          meta: joinMeta([
            epoch, event.previousName ? `原 ${event.previousName}` : undefined,
            event.detached ? "已脱钩" : undefined, delivery, event.error,
          ]),
          tone: "event",
          terminalId,
        };
      }
      if (event.action === "detached") {
        return {
          kind: "owner",
          title: `${event.name} 已移交并脱钩`,
          meta: joinMeta([epoch]),
          tone: "event",
          terminalId,
        };
      }
      return {
        kind: "owner",
        title: `${event.name} 自动重拉续接`,
        meta: joinMeta([
          epoch, event.offline ? "原终端离线" : undefined, event.reused ? "常驻复用" : undefined,
          delivery, event.error,
        ]),
        tone: "event",
        terminalId,
      };
    }
    case "message": {
      if (event.channel === "owner") {
        const owner = task.roles.find(role => role.role === "owner" && role.epoch === event.epoch);
        return {
          kind: "message",
          title: event.name ?? owner?.name ?? "Owner",
          text: event.text,
          tone: "owner-message",
          terminalId: event.terminalId ?? owner?.terminalId ?? null,
        };
      }
      const title = event.channel === "user" ? "用户跟进" : "Worker 回复";
      const delivery = event.delivery && TASK_DELIVERY_LABELS[event.delivery];
      const worker = event.workerId ? task.roles.find(role => role.id === event.workerId) : undefined;
      const terminalId = worker?.terminalId ?? null;
      return {
        kind: "message",
        title,
        text: event.text,
        meta: joinMeta([delivery, event.error]),
        tone: "message",
        terminalId,
      };
    }
    case "reply":
      return {
        kind: "reply",
        title: `${event.name} 回报${event.outcome === "blocked" ? "（阻塞）" : "结果"}`,
        text: event.text,
        meta: `owner #${event.epoch}`,
        tone: "reply",
        terminalId: roleTerminal(task, event.name),
      };
    case "status": {
      const previous = event.previous ? taskStatusMeta(event.previous).label : "";
      const next = taskStatusMeta(event.status).label;
      return {
        kind: "status",
        title: `状态：${previous || "-"} → ${next}`,
        tone: "event",
        terminalId: null,
      };
    }
    case "done":
      return {
        kind: "done",
        title: `${event.name} 结单`,
        text: event.text ?? "任务已完成",
        meta: `owner #${event.epoch}`,
        tone: "done",
        terminalId: roleTerminal(task, event.name),
      };
    case "worker": {
      const label = event.action === "assigned" ? "加入为 Worker"
        : event.action === "updated" ? "状态更新" : "已归档";
      return {
        kind: "worker",
        title: `${event.name} ${label}`,
        meta: joinMeta([event.workspace, `owner #${event.ownerEpoch}`, event.status]),
        tone: "event",
        terminalId: roleTerminal(task, event.name),
      };
    }
    case "subtask":
      return {
        kind: "subtask",
        title: `拆分子任务：${event.title}`,
        meta: joinMeta([event.workspace, event.childTaskId]),
        tone: "event",
        terminalId: null,
      };
    case "ask":
      return {
        kind: "ask",
        title: "发起征询",
        text: "已在收件箱等待处理",
        meta: event.status ? `征询 ${event.itemId} · ${event.status}` : `征询 ${event.itemId}`,
        tone: "event",
        terminalId: null,
      };
    case "launch_failed":
      return {
        kind: "launch_failed",
        title: event.targetName ? `启动 ${event.targetName} 失败` : "启动 Owner 失败",
        text: event.message,
        meta: joinMeta([
          event.epoch ? `owner #${event.epoch}` : undefined,
          event.terminalId ?? undefined,
          event.exitCode !== undefined && event.exitCode !== null ? `exit ${event.exitCode}` : undefined,
        ]),
        tone: "error",
        terminalId: event.terminalId ?? null,
      };
    default:
      return assertTaskEventNever(event);
  }
}
