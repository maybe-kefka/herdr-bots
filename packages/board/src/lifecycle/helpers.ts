// 看板生命周期通用选项解析与健康快照辅助。
import { isRecord } from "@herdr-bots/protocol";
import { postBoardJson, postBoardJsonSync } from "../client/discovery.js";
import { assertBoardProtocol, boardWebEnabled } from "../client/health.js";
import type { BoardDiscoveryOptions } from "../client/discovery.js";
import type { BoardServerInfo } from "../client/types.js";
import { readBoardOrigin } from "../config/board-address.js";
import { resolveBoardSettings } from "../config/board-config.js";
import type { BoardStartOptions } from "./types.js";

export function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

export function sleep(ms: number): Promise<void> {
  return new Promise(resolvePromise => setTimeout(resolvePromise, ms));
}

export interface ResolvedBoardOptions extends Pick<BoardStartOptions, "apiOnly" | "allowOrigin"> {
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
    apiOnly: options.apiOnly,
    allowOrigin: options.allowOrigin === undefined ? undefined : readBoardOrigin(options.allowOrigin),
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

export function lifecycleFromHealth(data: unknown): { webEnabled?: boolean; activeSessions: number; staleBuild?: boolean } {
  const staleBuild = isRecord(data) && typeof data.staleBuild === "boolean" ? data.staleBuild : undefined;
  return {
    webEnabled: boardWebEnabled(data),
    activeSessions: isRecord(data) && typeof data.activeSessions === "number" ? data.activeSessions : 0,
    ...(staleBuild !== undefined ? { staleBuild } : {}),
  };
}

export function assertBoardHealthSync(info: BoardServerInfo): void {
  const response = postBoardJsonSync(info, "GET", "/api/health");
  if (!response.ok || !isRecord(response.data)) {
    const detail = response.error || `HTTP ${response.status}`;
    throw new Error(`Board health check failed (${detail}). Restart the Board and retry.`);
  }
  assertBoardProtocol(response.data);
}

export async function assertBoardHealth(info: BoardServerInfo): Promise<void> {
  const response = await postBoardJson(info, "GET", "/api/health");
  if (!response.ok || !isRecord(response.data)) {
    const detail = response.error || `HTTP ${response.status}`;
    throw new Error(`Board health check failed (${detail}). Restart the Board and retry.`);
  }
  assertBoardProtocol(response.data);
}

export function lifecycleSnapshotSync(info: BoardServerInfo): { webEnabled?: boolean; activeSessions: number; staleBuild?: boolean } {
  const response = postBoardJsonSync(info, "GET", "/api/health");
  if (!response.ok) return { activeSessions: 0 };
  assertBoardProtocol(response.data);
  return lifecycleFromHealth(response.data);
}

export { resolveBoardTarget } from "../client/board-client.js";
