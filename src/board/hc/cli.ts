import { spawnSync } from "node:child_process";
import { parseHcCliResult, type HcOutput } from "./hc-cli-result.js";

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
  const merged = new Map<string, Record<string, unknown>>();
  let available = false;
  for (const filter of ["kind=board", "board_mode=foreground"]) {
    const res = hcRun(["ls", "--label", filter, "--json"], options);
    if (res.error || res.status !== 0) continue;
    const terminals = parseTerminalList(res.stdout);
    if (!terminals) continue;
    available = true;
    for (const terminal of terminals) {
      const address = typeof terminal.address === "string" ? terminal.address : "";
      if (address && !merged.has(address)) merged.set(address, terminal);
    }
  }
  return available ? [...merged.values()] : null;
}

export interface HcProbeOptions extends HcExecOptions {
  execute?: (args: string[]) => HcOutput;
}

export function hcProbeTerminal(id: string, options: HcProbeOptions = {}) {
  if (!/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(id)) {
    return { result: null, error: "Invalid terminal address", errorKind: "invalid_params" };
  }
  const args = ["get", id, "--json"];
  return parseHcCliResult(options.execute ? options.execute(args) : hcRun(args, options));
}

export function hcGetTerminal(id: string, options: HcExecOptions = {}): Record<string, unknown> | null {
  const { result } = hcProbeTerminal(id, options);
  return isRecord(result) ? result : null;
}

