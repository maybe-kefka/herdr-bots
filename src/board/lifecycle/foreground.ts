// 看板前台服务启动、锁与终端标签管理。
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { boardIdleGraceMs } from "../../config/board-config.js";
import { boardPaths, discoverBoard, isPidAlive, isRecord, probeBoardHealth, probeBoardHealthSync, readBoardServerInfo, type BoardServerInfo } from "../store/index.js";
import { hcAvailable, hcGetTerminal, hcRun } from "../hc/cli.js";
import type { SessionObservabilityProvider } from "../store/transcript.js";
import type { BoardServerController } from "../server/index.js";
import { describeBoardInstance, persistBoardInstance, registerBoardWorkspace } from "./status.js";
import { discoveryOptions, resolveBoardOptions, sleep } from "./helpers.js";
import type { BoardStartOptions, BoardStatusReport } from "./types.js";

export interface ForegroundStartResult {
  mode: "serve" | "reuse";
  info?: BoardServerInfo;
  controller?: BoardServerController;
  report?: BoardStatusReport;
  registered?: boolean;
  hcTerminal?: string | null;
  autoShutdown?: boolean;
  activeSessions?: number;
}

function acquireStartLock(home: string, host: string, port: number): (() => void) | null {
  const paths = boardPaths(home);
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const payload = { pid: process.pid, host, port, startedAt: new Date().toISOString() };
      mkdirSync(paths.dir, { recursive: true, mode: 0o700 });
      writeFileSync(paths.lockFile, JSON.stringify(payload), { encoding: "utf8", flag: "wx", mode: 0o600 });
      return () => {
        try {
          const current = JSON.parse(readFileSync(paths.lockFile, "utf8")) as { pid?: number; startedAt?: string };
          if (current.pid === process.pid && current.startedAt === payload.startedAt) {
            rmSync(paths.lockFile, { force: true });
          }
        } catch { /* already released */ }
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      let holder: { pid?: number; startedAt?: string } | null = null;
      try {
        holder = JSON.parse(readFileSync(paths.lockFile, "utf8")) as { pid?: number; startedAt?: string };
      } catch { holder = null; }
      const started = holder?.startedAt ? Date.parse(holder.startedAt) : 0;
      const stale = !holder || typeof holder.pid !== "number" || !isPidAlive(holder.pid) ||
        (Number.isFinite(started) && Date.now() - started > 60_000);
      if (stale) {
        rmSync(paths.lockFile, { force: true });
        continue;
      }
      return null;
    }
  }
  return null;
}

function restoreForegroundLabels(
  terminalId: string,
  written: Record<string, string>,
  priorLabels: Record<string, unknown>,
  env: NodeJS.ProcessEnv | undefined,
): void {
  const current = hcGetTerminal(terminalId, { env, timeout: 2000 });
  const currentLabels = current && isRecord(current.labels) ? current.labels : {};
  const restore: string[] = [];
  for (const [key, value] of Object.entries(written)) {
    // 只恢复仍保留本次写入值的临时标签，避免覆盖其他进程或用户之后写入的内容。
    if (String(currentLabels[key] ?? "") !== value) continue;
    const previous = priorLabels[key];
    restore.push(typeof previous === "string" && previous !== "" ? `${key}=${previous}` : `${key}=`);
  }
  if (restore.length) hcRun(["label", terminalId, ...restore], { env, timeout: 3000 });
}

// 前台实例在交互终端内运行时只写临时发现标签，不改写宿主 kind；宿主继续保持非 board 身份，
// 子代理可正常回报。正常退出、SIGINT/SIGTERM/SIGHUP 时只清理或还原自身写入的临时标签。
function labelForegroundTerminal(
  controller: BoardServerController,
  info: BoardServerInfo,
  env: NodeJS.ProcessEnv | undefined,
): string | null {
  const terminalId = (env ?? process.env).HC_TERMINAL_ID;
  if (!terminalId || terminalId.includes("/") || !hcAvailable({ env })) return null;
  const prior = hcGetTerminal(terminalId, { env, timeout: 2000 });
  const priorLabels = prior && isRecord(prior.labels) ? prior.labels : {};
  const written: Record<string, string> = {
    board_home: info.home,
    board_port: String(info.port),
    board_host: info.host,
    board_mode: "foreground",
  };
  const labels = [
    "label", terminalId,
    ...Object.entries(written).map(([key, value]) => `${key}=${value}`),
  ];
  const result = hcRun(labels, { env, timeout: 3000 });
  if (result.error || result.status !== 0) return null;
  controller.addStopHook(() => restoreForegroundLabels(terminalId, written, priorLabels, env));
  return terminalId;
}

async function reuseForeground(
  home: string,
  info: BoardServerInfo,
  discovery: { hcTerminal?: string | null; source?: string | null },
  env: NodeJS.ProcessEnv | undefined,
  persist: boolean,
): Promise<ForegroundStartResult> {
  if (persist) await persistBoardInstance(info);
  const registered = await registerBoardWorkspace(info, home);
  return {
    mode: "reuse",
    info,
    registered,
    report: await describeBoardInstance(info, {
      requestedHome: home,
      hcTerminal: discovery.hcTerminal ?? null,
      source: discovery.source ?? null,
      env,
    }),
  };
}

export async function startBoardForeground(options: BoardStartOptions & {
  internalServe?: boolean; internalAuto?: boolean; sessionProvider?: SessionObservabilityProvider;
}): Promise<ForegroundStartResult> {
  const resolved = resolveBoardOptions(options);
  const { home, host, port, publicUrl, env } = resolved;
  const idleGraceMs = options.idleGraceMs ?? boardIdleGraceMs(env);
  if (!Number.isInteger(idleGraceMs) || idleGraceMs < 0) {
    throw new Error(`Invalid board idle grace "${String(options.idleGraceMs)}": expected a non-negative integer.`);
  }
  const internalAuto = Boolean(options.internalAuto);
  const persistOnReuse = !internalAuto;

  if (!options.internalServe) {
    const discovery = await discoverBoard(home, discoveryOptions(resolved));
    if (discovery.running && discovery.info) {
      return reuseForeground(home, discovery.info, discovery, env, persistOnReuse);
    }
  } else {
    const local = readBoardServerInfo(home);
    if (local && probeBoardHealthSync(local)) {
      return reuseForeground(home, local, { hcTerminal: null, source: "workspace" }, env, persistOnReuse);
    }
  }

  const release = acquireStartLock(home, host, port);
  if (!release) {
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      const local = readBoardServerInfo(home);
      if (local && probeBoardHealthSync(local)) {
        return reuseForeground(home, local, { hcTerminal: null, source: "workspace" }, env, persistOnReuse);
      }
      await sleep(200);
    }
    throw new Error("Another board process holds the start lock and did not become healthy. Inspect .herdr-bots/runtime/board/start.lock.");
  }

  const { createBoardServer } = await import("../server/index.js");
  const controller = createBoardServer({
    home, host, port, publicUrl, env: options.env,
    sessionProvider: options.sessionProvider,
    ...(resolved.defaultWorkspace !== undefined ? { defaultWorkspace: resolved.defaultWorkspace } : {}),
    autoShutdown: internalAuto,
    idleGraceMs,
  });
  try {
    const info = await controller.start();
    const hcTerminal = options.internalServe ? null : labelForegroundTerminal(controller, info, options.env);
    return {
      mode: "serve", info, controller, hcTerminal,
      autoShutdown: internalAuto, activeSessions: 0,
    };
  } catch (error) {
    release();
    if ((error as NodeJS.ErrnoException).code === "EADDRINUSE") {
      const deadline = Date.now() + 4000;
      while (Date.now() < deadline) {
        const discovery = await discoverBoard(home, discoveryOptions(resolved));
        if (discovery.running && discovery.info) {
          return reuseForeground(home, discovery.info, discovery, env, persistOnReuse);
        }
        const local = readBoardServerInfo(home);
        if (local && await probeBoardHealth(local)) {
          return reuseForeground(home, local, { hcTerminal: null, source: "workspace" }, env, persistOnReuse);
        }
        await sleep(150);
      }
      throw new Error(`Board port ${host}:${port} is already in use and no healthy board instance was discovered.`);
    }
    throw error;
  }
}
