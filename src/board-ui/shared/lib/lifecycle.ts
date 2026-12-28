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
  autoShutdown: boolean;
  idleGraceMs: number;
  shutdownAt: string | null;
  staleBuild: boolean;
  activeWork: BoardActiveWork;
}

export type ConnectionBadgeTone = "active" | "countdown" | "muted";

export const DEFAULT_LIFECYCLE: BoardLifecycle = {
  activeSessions: 0,
  sessions: [],
  autoShutdown: false,
  idleGraceMs: 0,
  shutdownAt: null,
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

export const STALE_BUILD_RESTART_COMMAND = "bots board stop && bots board --bg";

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
    autoShutdown: typeof nested.autoShutdown === "boolean" ? nested.autoShutdown : prev.autoShutdown,
    idleGraceMs: typeof nested.idleGraceMs === "number" ? nested.idleGraceMs : prev.idleGraceMs,
    shutdownAt: typeof nested.shutdownAt === "string" ? nested.shutdownAt : null,
    staleBuild: typeof nested.staleBuild === "boolean" ? nested.staleBuild : prev.staleBuild,
    activeWork: {
      deliveringAsks: typeof rawWork?.deliveringAsks === "number" ? rawWork.deliveringAsks : previousWork.deliveringAsks,
      activeTasks: typeof rawWork?.activeTasks === "number" ? rawWork.activeTasks : previousWork.activeTasks,
    },
  };
}

export function activeWorkCount(work: BoardActiveWork | null | undefined): number {
  return work ? work.deliveringAsks + work.activeTasks : 0;
}

export function connectionBadgeInfo(lifecycle: BoardLifecycle, now: number): { tone: ConnectionBadgeTone; text: string; title: string } {
  const count = lifecycle.activeSessions;
  const graceSec = Math.max(0, Math.ceil(lifecycle.idleGraceMs / 1000));
  const shutdownAtMs = lifecycle.shutdownAt ? Date.parse(lifecycle.shutdownAt) : NaN;
  const countingDown = lifecycle.autoShutdown && count === 0 && Number.isFinite(shutdownAtMs);
  const remainingSec = countingDown ? Math.max(0, Math.ceil((shutdownAtMs - now) / 1000)) : 0;
  const active = activeWorkCount(lifecycle.activeWork);
  let tone: ConnectionBadgeTone = "muted";
  if (count > 0) tone = "active";
  else if (countingDown) tone = "countdown";
  const title = lifecycle.autoShutdown
    ? count > 0
      ? `${count} 个活跃连接维持看板运行（归零后 ${graceSec}s 自动关闭）`
      : countingDown
        ? `0 个活跃连接（看板将在 ${remainingSec}s 内自动关闭）`
        : active > 0
          ? `0 个活跃连接，${lifecycle.activeWork.deliveringAsks} 个投递中 Ask 与 ${lifecycle.activeWork.activeTasks} 个进行中 Task（看板保持运行）`
          : "0 个活跃连接（自动托管模式）"
    : `${count} 个活跃连接（常驻模式，不会自动关闭）`;
  return { tone, text: String(count), title };
}

export function shutdownEmptyState(
  lifecycle: Pick<BoardLifecycle, "autoShutdown" | "idleGraceMs" | "shutdownAt"> & { activeWork?: BoardActiveWork },
  now: number,
): { countingDown: boolean; remainingSec: number; text: string } {
  const graceSec = Math.max(0, Math.ceil(lifecycle.idleGraceMs / 1000));
  const shutdownAtMs = lifecycle.shutdownAt ? Date.parse(lifecycle.shutdownAt) : NaN;
  const countingDown = lifecycle.autoShutdown && Number.isFinite(shutdownAtMs);
  const work = lifecycle.activeWork;
  if (work && activeWorkCount(work) > 0) {
    return {
      countingDown: false,
      remainingSec: 0,
      text: `仍有 ${work.deliveringAsks} 个投递中 Ask 与 ${work.activeTasks} 个进行中 Task，看板保持运行`,
    };
  }
  if (countingDown) {
    const remainingSec = Math.max(0, Math.ceil((shutdownAtMs - now) / 1000));
    return {
      countingDown: true,
      remainingSec,
      text: `当前没有活跃连接，看板将在 ${remainingSec}s 内自动关闭`,
    };
  }
  if (lifecycle.autoShutdown) {
    return {
      countingDown: false,
      remainingSec: 0,
      text: `当前没有活跃连接（自动托管模式，空闲 ${graceSec}s 后关闭）`,
    };
  }
  return { countingDown: false, remainingSec: 0, text: "当前没有活跃连接（常驻模式）" };
}
