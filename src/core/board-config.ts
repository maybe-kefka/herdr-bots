import { networkInterfaces } from "node:os";
import {
  loadConfig, resolveBoardConfig, type BoardConfigSource, type LoadedConfig, type WorkspaceBoardConfig,
} from "./local-config.js";
import type { HomeInput } from "../types.js";

export const DEFAULT_BOARD_HOST = "127.0.0.1";
export const DEFAULT_BOARD_PORT = 4317;
export const DEFAULT_BOARD_IDLE_GRACE_MS = 30_000;

export interface BoardNetworkInterface {
  address?: string;
  family?: string | number;
  internal?: boolean;
}

export type BoardNetworkInterfaceMap = Record<string, BoardNetworkInterface[] | undefined>;
export type BoardNetworkInterfacesSource = BoardNetworkInterfaceMap | (() => NodeJS.Dict<BoardNetworkInterface[]>);

const hostPattern = /^[^\s\x00-\x1f\x7f]+$/u;
const interfaceName = /^[^\s\x00-\x1f\x7f]+$/u;

export function isValidBoardHost(host: string): boolean {
  return hostPattern.test(host) && !(host.startsWith("iface:") && host.length === "iface:".length);
}

function validateHost(host: unknown, label: string): string {
  if (typeof host !== "string") throw new Error(`Invalid ${label}: expected a host or iface:<name>.`);
  const value = host.trim();
  if (!isValidBoardHost(value)) {
    throw new Error(`Invalid ${label} "${host}": expected a non-empty host or iface:<name>.`);
  }
  return value;
}

export function parseBoardPublicUrl(value: unknown, label = "board publicUrl"): string {
  if (typeof value !== "string") throw new Error(`Invalid ${label}: expected an http(s) URL.`);
  const raw = value.trim();
  if (!raw || /[\s\x00-\x1f\x7f]/.test(raw)) {
    throw new Error(`Invalid ${label} "${value}": expected an http(s) URL.`);
  }
  let parsed: URL;
  try { parsed = new URL(raw); } catch { throw new Error(`Invalid ${label} "${value}": expected an http(s) URL.`); }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`Invalid ${label} "${value}": expected an http(s) URL.`);
  }
  return raw.replace(/\/+$/, "");
}

function interfaceMap(source: BoardNetworkInterfacesSource): BoardNetworkInterfaceMap {
  return typeof source === "function" ? source() : source;
}

export function resolveBoardHost(host: string, interfaces: BoardNetworkInterfacesSource = networkInterfaces): string {
  const value = host.trim();
  if (!value.startsWith("iface:")) return value;
  const name = value.slice("iface:".length);
  const available = interfaceMap(interfaces);
  const names = Object.keys(available).sort();
  const entries = name && interfaceName.test(name) ? available[name] : undefined;
  if (!entries) {
    throw new Error(
      `Board host interface "${name}" was not found. Available interfaces: ${names.length ? names.join(", ") : "(none)"}.`
    );
  }
  const ipv4 = entries.filter(entry =>
    typeof entry.address === "string" && entry.address.length > 0 &&
    (entry.family === "IPv4" || entry.family === 4)
  );
  const chosen = ipv4.find(entry => !entry.internal) ?? ipv4[0];
  if (!chosen?.address) {
    throw new Error(
      `Board host interface "${name}" has no IPv4 address. Available interfaces: ${names.length ? names.join(", ") : "(none)"}.`
    );
  }
  return chosen.address;
}

export function boardIdleGraceMs(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.BOTS_BOARD_IDLE_GRACE_MS;
  if (raw === undefined || raw.trim() === "") return DEFAULT_BOARD_IDLE_GRACE_MS;
  const value = raw.trim();
  if (!/^\d+$/.test(value)) {
    throw new Error(`Invalid BOTS_BOARD_IDLE_GRACE_MS "${raw}": expected a non-negative integer.`);
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    throw new Error(`Invalid BOTS_BOARD_IDLE_GRACE_MS "${raw}": expected a non-negative integer.`);
  }
  return parsed;
}

export interface ResolveBoardSettingsOptions {
  home?: HomeInput;
  config?: LoadedConfig;
  env?: NodeJS.ProcessEnv;
  host?: string;
  port?: number;
  publicUrl?: string | null;
  publicUrlSpecified?: boolean;
}

export interface ResolvedBoardSettings extends WorkspaceBoardConfig {
  host: string;
  port: number;
  publicUrl: string | null;
}

function parseEnvPort(raw: string | undefined): number | undefined {
  if (raw === undefined) return undefined;
  const value = raw.trim();
  if (!value || !/^\d+$/.test(value)) return undefined;
  const port = Number(value);
  return Number.isInteger(port) && port >= 0 && port <= 65535 ? port : undefined;
}

export function resolveBoardSettings(options: ResolveBoardSettingsOptions = {}): ResolvedBoardSettings {
  const env = options.env ?? process.env;
  const config = options.config ?? (options.home !== undefined ? loadConfig(options.home) : undefined);
  const workspace = config ? resolveBoardConfig(config) : { sources: {} };
  const sources: ResolvedBoardSettings["sources"] = { ...workspace.sources };
  let host = workspace.host ?? DEFAULT_BOARD_HOST;
  let port = workspace.port ?? DEFAULT_BOARD_PORT;
  let publicUrl = workspace.publicUrl ?? null;

  const envHost = env.BOTS_BOARD_HOST;
  if (envHost !== undefined && envHost.trim() !== "") {
    host = validateHost(envHost, "BOTS_BOARD_HOST");
    sources.host = { file: "environment", key: "BOTS_BOARD_HOST" } satisfies BoardConfigSource;
  }
  const envPort = parseEnvPort(env.BOTS_BOARD_PORT);
  if (envPort !== undefined) {
    port = envPort;
    sources.port = { file: "environment", key: "BOTS_BOARD_PORT" };
  }
  const envPublicUrl = env.BOTS_BOARD_PUBLIC_URL;
  if (envPublicUrl !== undefined && envPublicUrl.trim() !== "") {
    publicUrl = parseBoardPublicUrl(envPublicUrl, "BOTS_BOARD_PUBLIC_URL");
    sources.publicUrl = { file: "environment", key: "BOTS_BOARD_PUBLIC_URL" };
  }

  if (options.host !== undefined) {
    host = validateHost(options.host, "--host");
    sources.host = { file: "cli", key: "--host" };
  }
  if (options.port !== undefined) {
    if (!Number.isInteger(options.port) || options.port < 0 || options.port > 65535) {
      throw new Error(`Invalid board port "${String(options.port)}": expected an integer from 0 to 65535.`);
    }
    port = options.port;
    sources.port = { file: "cli", key: "--port" };
  }
  if (options.publicUrlSpecified || options.publicUrl !== undefined) {
    if (options.publicUrl === null || options.publicUrl === undefined) {
      publicUrl = null;
    } else {
      publicUrl = parseBoardPublicUrl(options.publicUrl, "--public-url");
    }
    sources.publicUrl = { file: "cli", key: "--public-url" };
  }

  return { host: resolveBoardHost(host), port, publicUrl, sources };
}
