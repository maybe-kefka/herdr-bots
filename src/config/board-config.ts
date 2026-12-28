import {
  DEFAULT_BOARD_HOST, DEFAULT_BOARD_IDLE_GRACE_MS, DEFAULT_BOARD_PORT,
  boardIdleGraceMs, normalizeBoardPort, readBoardHost, readBoardPort, readBoardPublicUrl, resolveBoardHost,
} from "./board-address.js";
import { loadConfig, resolveBoardConfig, type LoadedConfig } from "./local-config.js";
import type { HomeInput } from "../types.js";

export {
  DEFAULT_BOARD_HOST, DEFAULT_BOARD_IDLE_GRACE_MS, DEFAULT_BOARD_PORT,
  boardIdleGraceMs, resolveBoardHost,
};

export interface ResolveBoardSettingsOptions {
  home?: HomeInput;
  config?: LoadedConfig;
  env?: NodeJS.ProcessEnv;
  host?: string;
  port?: number;
  publicUrl?: string | null;
  publicUrlSpecified?: boolean;
  resolveHost?: boolean;
}

export interface ResolvedBoardSettings {
  host: string;
  port: number;
  publicUrl: string | null;
  defaultWorkspace?: string | null;
}

function parseEnvPort(raw: string | undefined): number | undefined {
  if (raw === undefined) return undefined;
  const value = raw.trim();
  if (!value || !/^\d+$/.test(value)) return undefined;
  try { return normalizeBoardPort(Number(value)); } catch { return undefined; }
}

export function resolveBoardSettings(options: ResolveBoardSettingsOptions = {}): ResolvedBoardSettings {
  const env = options.env ?? process.env;
  const config = options.config ?? (options.home !== undefined ? loadConfig(options.home) : undefined);
  const workspace = config ? resolveBoardConfig(config) : {};
  let host = workspace.host ?? DEFAULT_BOARD_HOST;
  let port = workspace.port ?? DEFAULT_BOARD_PORT;
  let publicUrl = workspace.publicUrl ?? null;

  const envHost = env.BOTS_BOARD_HOST;
  if (envHost !== undefined && envHost !== "") {
    host = readBoardHost(envHost, "BOTS_BOARD_HOST");
  }
  const envPort = parseEnvPort(env.BOTS_BOARD_PORT);
  if (envPort !== undefined) port = envPort;
  const envPublicUrl = env.BOTS_BOARD_PUBLIC_URL;
  if (envPublicUrl !== undefined && envPublicUrl !== "") {
    publicUrl = readBoardPublicUrl(envPublicUrl, "BOTS_BOARD_PUBLIC_URL");
  }

  if (options.host !== undefined) host = readBoardHost(options.host, "--host");
  if (options.port !== undefined) port = readBoardPort(options.port, "--port");
  if (options.publicUrlSpecified || options.publicUrl !== undefined) {
    publicUrl = options.publicUrl === null || options.publicUrl === undefined
      ? null
      : readBoardPublicUrl(options.publicUrl, "--public-url");
  }

  const resolved: ResolvedBoardSettings = { host: options.resolveHost === false ? host : resolveBoardHost(host), port, publicUrl };
  if (Object.hasOwn(workspace, "defaultWorkspace")) resolved.defaultWorkspace = workspace.defaultWorkspace;
  return resolved;
}
