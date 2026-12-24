import { networkInterfaces } from "node:os";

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
const invalidHostReason = "expected a non-empty host or iface:<name>";
const invalidPortReason = "expected an integer from 0 to 65535";
const invalidPublicUrlReason = "expected an http(s) URL or null";

export function normalizeBoardHost(value: unknown): string {
  if (typeof value !== "string" || !hostPattern.test(value) ||
      (value.startsWith("iface:") && value.length === "iface:".length)) {
    throw new Error(invalidHostReason);
  }
  return value;
}

export function normalizeBoardPort(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 65535) {
    throw new Error(invalidPortReason);
  }
  return value;
}

export function normalizeBoardPublicUrl(value: unknown): string | null {
  if (value === null) return null;
  if (typeof value !== "string" || !/^[hH][tT][tT][pP][sS]?:\/\//.test(value) ||
      /[\s\x00-\x1f\x7f]/.test(value)) {
    throw new Error(invalidPublicUrlReason);
  }
  let parsed: URL;
  try { parsed = new URL(value); } catch { throw new Error(invalidPublicUrlReason); }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw new Error(invalidPublicUrlReason);
  return value.replace(/\/+$/, "");
}

export function readBoardHost(value: unknown, label: string): string {
  try {
    return normalizeBoardHost(value);
  } catch (error) {
    throw new Error(`Invalid ${label} "${String(value)}": ${error instanceof Error ? error.message : String(error)}`);
  }
}

export function readBoardPort(value: unknown, label: string, raw = String(value)): number {
  try {
    return normalizeBoardPort(value);
  } catch (error) {
    throw new Error(`Invalid ${label} "${raw}": ${error instanceof Error ? error.message : String(error)}`);
  }
}

export function readBoardPublicUrl(value: unknown, label: string): string {
  let normalized: string | null;
  try {
    normalized = normalizeBoardPublicUrl(value);
  } catch (error) {
    throw new Error(`Invalid ${label} "${String(value)}": ${error instanceof Error ? error.message : String(error)}`);
  }
  if (normalized === null) throw new Error(`Invalid ${label} "${String(value)}": ${invalidPublicUrlReason}`);
  return normalized;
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

function interfaceMap(source: BoardNetworkInterfacesSource): BoardNetworkInterfaceMap {
  return typeof source === "function" ? source() : source;
}

export function resolveBoardHost(host: string, interfaces: BoardNetworkInterfacesSource = networkInterfaces): string {
  const value = host.trim();
  if (!value.startsWith("iface:")) return value;
  const name = value.slice("iface:".length);
  const available = interfaceMap(interfaces);
  const names = Object.keys(available).sort();
  const entries = name && interfaceName.test(name) && Object.hasOwn(available, name)
    ? available[name]
    : undefined;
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
