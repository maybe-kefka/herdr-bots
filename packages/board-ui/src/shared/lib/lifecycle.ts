export interface BoardSession {
  sessionId: string;
  hcTerminal: string | null;
  bot: string | null;
  home: string;
  acquiredAt: string;
}

export interface BoardActiveWork {
  deliveringAsks: number;
  activeTasks: number;
}

export interface BoardLifecycle {
  activeSessions: number;
  sessions: BoardSession[];
  staleBuild: boolean;
  activeWork: BoardActiveWork;
}

export type ConnectionBadgeTone = "active" | "muted";

export const DEFAULT_LIFECYCLE: BoardLifecycle = {
  activeSessions: 0,
  sessions: [],
  staleBuild: false,
  activeWork: { deliveringAsks: 0, activeTasks: 0 },
};

function parseSessions(value: unknown): BoardSession[] | null {
  if (!Array.isArray(value)) return null;
  const sessions: BoardSession[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as Record<string, unknown>;
    if (typeof record.sessionId !== "string" || typeof record.home !== "string" ||
        typeof record.acquiredAt !== "string") continue;
    const hcTerminal = typeof record.hcTerminal === "string" ? record.hcTerminal : null;
    const bot = typeof record.bot === "string" ? record.bot : null;
    sessions.push({
      sessionId: record.sessionId,
      hcTerminal,
      bot,
      home: record.home,
      acquiredAt: record.acquiredAt,
    });
  }
  return sessions;
}

export interface StaleBuildNotice {
  text: string;
  title: string;
  command: string;
}

export const STALE_BUILD_RESTART_COMMAND = "board stop && board --bg";

export function staleBuildNotice(lifecycle: Pick<BoardLifecycle, "staleBuild">): StaleBuildNotice | null {
  if (!lifecycle.staleBuild) return null;
  return {
    text: "看板已更新，需重启",
    title: `重启看板：${STALE_BUILD_RESTART_COMMAND}`,
    command: STALE_BUILD_RESTART_COMMAND,
  };
}

export function mergeLifecycle(prev: BoardLifecycle, data: unknown): BoardLifecycle {
  if (!data || typeof data !== "object") return prev;
  const record = data as Record<string, unknown>;
  const nested = record.lifecycle && typeof record.lifecycle === "object"
    ? record.lifecycle as Record<string, unknown>
    : record;
  const rawWork = nested.activeWork && typeof nested.activeWork === "object"
    ? nested.activeWork as Record<string, unknown>
    : null;
  const previousWork = prev.activeWork ?? DEFAULT_LIFECYCLE.activeWork;
  return {
    activeSessions: typeof nested.activeSessions === "number" ? nested.activeSessions : prev.activeSessions,
    sessions: parseSessions(nested.sessions) ?? prev.sessions,
    staleBuild: typeof nested.staleBuild === "boolean" ? nested.staleBuild : prev.staleBuild,
    activeWork: {
      deliveringAsks: typeof rawWork?.deliveringAsks === "number" ? rawWork.deliveringAsks : previousWork.deliveringAsks,
      activeTasks: typeof rawWork?.activeTasks === "number" ? rawWork.activeTasks : previousWork.activeTasks,
    },
  };
}

function activeWorkSummary(work: BoardActiveWork): string {
  return work.deliveringAsks + work.activeTasks > 0
    ? `${work.deliveringAsks} 个投递中 Ask 与 ${work.activeTasks} 个进行中 Task`
    : "";
}

export function connectionBadgeInfo(lifecycle: BoardLifecycle): { tone: ConnectionBadgeTone; text: string; title: string } {
  const count = lifecycle.activeSessions;
  const work = activeWorkSummary(lifecycle.activeWork);
  return {
    tone: count > 0 ? "active" : "muted",
    text: String(count),
    title: `${count} 个活跃连接${work ? "，" + work : ""}（常驻模式）`,
  };
}

export function sessionEmptyText(lifecycle: BoardLifecycle): string {
  const work = activeWorkSummary(lifecycle.activeWork);
  return work ? `仍有 ${work}，看板保持运行` : "当前没有活跃连接（常驻模式）";
}
