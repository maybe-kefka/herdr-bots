export interface BoardLifecycle {
  activeSessions: number;
  autoShutdown: boolean;
  idleGraceMs: number;
  shutdownAt: string | null;
}

export type ConnectionBadgeTone = "active" | "countdown" | "muted";

export const DEFAULT_LIFECYCLE: BoardLifecycle = {
  activeSessions: 0,
  autoShutdown: false,
  idleGraceMs: 0,
  shutdownAt: null,
};

export function connectionBadgeInfo(lifecycle: BoardLifecycle, now: number): { tone: ConnectionBadgeTone; text: string; title: string } {
  const count = lifecycle.activeSessions;
  const graceSec = Math.max(0, Math.ceil(lifecycle.idleGraceMs / 1000));
  const shutdownAtMs = lifecycle.shutdownAt ? Date.parse(lifecycle.shutdownAt) : NaN;
  const countingDown = lifecycle.autoShutdown && count === 0 && Number.isFinite(shutdownAtMs);
  const remainingSec = countingDown ? Math.max(0, Math.ceil((shutdownAtMs - now) / 1000)) : 0;
  let tone: ConnectionBadgeTone = "muted";
  if (count > 0) tone = "active";
  else if (countingDown) tone = "countdown";
  const title = lifecycle.autoShutdown
    ? count > 0
      ? `${count} 个活跃连接维持看板运行（归零后 ${graceSec}s 自动关闭）`
      : countingDown
        ? `0 个活跃连接（看板将在 ${remainingSec}s 内自动关闭）`
        : "0 个活跃连接（自动托管模式）"
    : `${count} 个活跃连接（常驻模式，不会自动关闭）`;
  return { tone, text: String(count), title };
}
