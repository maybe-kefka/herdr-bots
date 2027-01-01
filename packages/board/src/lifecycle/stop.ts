// 看板停止与清理。
import { existsSync, readFileSync, rmSync } from "node:fs";
import { boardServicePaths } from "../client/paths.js";
import { isPidAlive } from "@herdr-bots/collab/io";
import { BOARD_TERMINAL_NAME } from "../client/types.js";
import { discoverBoard, findBoardHcTerminal, postBoardJson, probeBoardHealth, readBoardServerInfo } from "../client/discovery.js";
import { hcAvailable, hcRun, type HcExecOptions } from "@herdr-bots/hc/cli";
import { assertBoardHealth, discoveryOptions, resolveBoardOptions, sleep } from "./helpers.js";
import { cleanupFinishedBoardTerminals } from "./background.js";
import type { BoardStartOptions, StopBoardResult } from "./types.js";

export async function stopBoard(options: BoardStartOptions): Promise<StopBoardResult> {
  const resolved = resolveBoardOptions(options);
  const { home, env } = resolved;
  const hcOptions: HcExecOptions = { env };
  const discovery = await discoverBoard(home, discoveryOptions(resolved));
  let removedServerFile: string | null = null;
  if (!discovery.running || !discovery.info) {
    const stale = discovery.staleServerFile;
    if (stale && existsSync(stale)) {
      rmSync(stale, { force: true });
      removedServerFile = stale;
    }
    cleanupStaleLock(home);
    cleanupFinishedBoardTerminals(hcOptions);
    return {
      stopped: false,
      running: false,
      cleaned: Boolean(removedServerFile),
      hostHome: null,
      pid: null,
      removedServerFile,
    };
  }
  const info = discovery.info;
  await assertBoardHealth(info);
  const hcTerminal = discovery.hcTerminal ?? (hcAvailable(hcOptions) ? findBoardHcTerminal(info, hcOptions) : null);
  const response = await postBoardJson(info, "POST", "/api/shutdown");
  if (!response.ok && isPidAlive(info.pid)) {
    // 健康探测成功但 API 拒绝/超时：退回到已核实的 PID 优雅终止。
    try { process.kill(info.pid, "SIGTERM"); } catch { /* ignore */ }
  }
  const deadline = Date.now() + (options.stopTimeoutMs ?? 6000);
  let alive = isPidAlive(info.pid);
  while (alive && Date.now() < deadline) {
    await sleep(100);
    alive = isPidAlive(info.pid);
  }
  const healthy = alive ? await probeBoardHealth(info, 800) : false;
  if (alive && healthy) {
    return {
      stopped: false,
      running: true,
      cleaned: false,
      hostHome: info.home,
      pid: info.pid,
      removedServerFile: null,
      error: `Board process ${info.pid} is still running after shutdown; inspect pid ${info.pid} and retry.`,
    };
  }
  const stopped = !alive;
  const local = readBoardServerInfo(info.home);
  if (local && local.pid === info.pid && local.token === info.token) {
    rmSync(boardServicePaths(info.home).serverFile, { force: true });
    removedServerFile = boardServicePaths(info.home).serverFile;
  }
  cleanupStaleLock(info.home);
  if (home !== info.home) {
    const stale = boardServicePaths(home).serverFile;
    if (existsSync(stale)) {
      rmSync(stale, { force: true });
      removedServerFile = stale;
    }
    cleanupStaleLock(home);
  }
  if (hcTerminal) {
    const after = hcRun(["get", hcTerminal, "--json"], hcOptions);
    if (after.status === 0) {
      let detail: Record<string, unknown> = {};
      try { detail = JSON.parse(after.stdout) as Record<string, unknown>; } catch { /* ignore */ }
      const labels = detail.labels && typeof detail.labels === "object" && !Array.isArray(detail.labels)
        ? detail.labels as Record<string, unknown>
        : {};
      const boardOwned = detail.name === BOARD_TERMINAL_NAME || labels.kind === "board";
      const finished = detail.state !== "live" ||
        (detail.name === BOARD_TERMINAL_NAME && typeof detail.pid === "number" && !isPidAlive(detail.pid));
      if (finished && boardOwned) hcRun(["rm", hcTerminal], hcOptions);
    }
  }
  cleanupFinishedBoardTerminals(hcOptions);
  return {
    stopped,
    running: false,
    cleaned: true,
    hostHome: info.home,
    pid: info.pid,
    removedServerFile,
    ...(alive ? { error: `Board process ${info.pid} is no longer healthy but still alive.` } : {}),
  };
}

function cleanupStaleLock(home: string): void {
  const lockFile = boardServicePaths(home).lockFile;
  try {
    const holder = JSON.parse(readFileSync(lockFile, "utf8")) as { pid?: number; startedAt?: string };
    const started = holder.startedAt ? Date.parse(holder.startedAt) : 0;
    const stale = typeof holder.pid !== "number" || !isPidAlive(holder.pid) ||
      (Number.isFinite(started) && Date.now() - started > 60_000);
    if (stale) rmSync(lockFile, { force: true });
  } catch {
    if (existsSync(lockFile)) {
      try { rmSync(lockFile, { force: true }); } catch { /* ignore */ }
    }
  }
}
