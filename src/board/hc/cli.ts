import { spawnSync } from "node:child_process";

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export interface HcExecOptions {
  env?: NodeJS.ProcessEnv;
  timeout?: number;
}

export interface BoardDiscoveryOptions extends HcExecOptions {
  host?: string;
  port?: number;
  publicUrl?: string | null;
}

export function hcRun(args: string[], options: HcExecOptions = {}) {
  return spawnSync("hc", args, {
    encoding: "utf8",
    env: options.env ?? process.env,
    timeout: options.timeout ?? 10000,
    stdio: ["ignore", "pipe", "pipe"],
  });
}

export function hcAvailable(options: HcExecOptions = {}): boolean {
  const res = hcRun(["--version"], { ...options, timeout: 2000 });
  return !res.error && res.status === 0;
}

export function parseHcJson<T>(stdout: string): T | null {
  try {
    return JSON.parse(stdout) as T;
  } catch {
    return null;
  }
}

function parseTerminalList(output: string): Array<Record<string, unknown>> | null {
  const parsed = parseHcJson<Record<string, unknown>>(output);
  if (!parsed || !Array.isArray(parsed.terminals)) return null;
  return parsed.terminals.filter(isRecord);
}

export function hcBoardTerminals(options: HcExecOptions = {}) {
  const res = hcRun(["ls", "--label", "kind=board", "--json"], options);
  if (res.error || res.status !== 0) return null;
  return parseTerminalList(res.stdout);
}

export function hcGetTerminal(id: string, options: HcExecOptions = {}): Record<string, unknown> | null {
  if (!/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(id)) return null;
  const res = hcRun(["get", id, "--json"], options);
  if (res.error || res.status !== 0) return null;
  const parsed = parseHcJson<Record<string, unknown>>(res.stdout);
  return isRecord(parsed) ? parsed : null;
}

