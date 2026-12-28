// 看板生命周期通用选项解析与健康快照辅助。
import { isRecord, postBoardJsonSync, readBoardServerInfo, type BoardServerInfo } from "../store/index.js";
import type { BoardDiscoveryOptions } from "../hc/cli.js";
import { resolveBoardSettings } from "../../config/board-config.js";
import type { BoardStartOptions } from "./types.js";

export function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

export function sleep(ms: number): Promise<void> {
  return new Promise(resolvePromise => setTimeout(resolvePromise, ms));
}

export interface ResolvedBoardOptions {
  home: string;
  host: string;
  port: number;
  publicUrl: string | null;
  defaultWorkspace?: string | null;
  env: NodeJS.ProcessEnv;
}

export function resolveBoardOptions(options: BoardStartOptions): ResolvedBoardOptions {
  const env = options.env ?? process.env;
  const settings = options.settings ?? resolveBoardSettings({
    home: options.home,
    env,
    host: options.host,
    port: options.port,
    publicUrl: options.publicUrl,
    publicUrlSpecified: options.publicUrl !== undefined,
  });
  return {
    home: options.home,
    host: settings.host,
    port: settings.port,
    publicUrl: settings.publicUrl,
    ...(settings.defaultWorkspace !== undefined ? { defaultWorkspace: settings.defaultWorkspace } : {}),
    env,
  };
}

export function discoveryOptions(resolved: ResolvedBoardOptions): BoardDiscoveryOptions {
  return { env: resolved.env, host: resolved.host, port: resolved.port, publicUrl: resolved.publicUrl };
}

export function lifecycleFromHealth(data: unknown): { autoShutdown: boolean; activeSessions: number; staleBuild?: boolean } {
  const staleBuild = isRecord(data) && typeof data.staleBuild === "boolean" ? data.staleBuild : undefined;
  return {
    autoShutdown: isRecord(data) && typeof data.autoShutdown === "boolean" ? data.autoShutdown : false,
    activeSessions: isRecord(data) && typeof data.activeSessions === "number" ? data.activeSessions : 0,
    ...(staleBuild !== undefined ? { staleBuild } : {}),
  };
}

export function lifecycleSnapshotSync(info: BoardServerInfo): { autoShutdown: boolean; activeSessions: number; staleBuild?: boolean } {
  const response = postBoardJsonSync(info, "GET", "/api/health");
  return response.ok ? lifecycleFromHealth(response.data) : { autoShutdown: false, activeSessions: 0 };
}

export function resolveBoardTarget(target: BoardServerInfo | string): BoardServerInfo | null {
  if (typeof target !== "string") return target;
  return readBoardServerInfo(target);
}
