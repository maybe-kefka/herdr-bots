import { execFile, spawnSync } from "node:child_process";
import { isRecordValue } from "./client-parse.js";
import { parseHcCliResult, type HcOutput } from "./hc-cli-result.js";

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

interface AsyncHcOptions extends HcExecOptions {
  signal?: AbortSignal;
}

export function hcRunAsync(
  args: string[], { env, timeout = 10000, signal }: AsyncHcOptions = {},
): Promise<HcOutput> {
  return new Promise(resolve => {
    const child = execFile("hc", args, { env, timeout, killSignal: "SIGKILL" }, (error, stdout, stderr) => {
      signal?.removeEventListener("abort", cancel);
      const status = !error ? 0 : typeof error.code === "number" ? error.code : null;
      resolve({ status, stdout, stderr, ...(error && status === null ? { error } : {}) });
    });
    // Let execFile observe the child's exit before resolving a cancelled operation.
    const cancel = () => child.kill("SIGKILL");
    if (signal?.aborted) cancel();
    else signal?.addEventListener("abort", cancel, { once: true });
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
  return parsed.terminals.filter(isRecordValue);
}

export async function hcLocalTerminals(options: AsyncHcOptions) {
  const res = await hcRunAsync(["ls", "--all", "--json"], { ...options, timeout: 5000 });
  if (res.error || res.status !== 0) return null;
  const terminals = parseTerminalList(res.stdout);
  if (!terminals) return null;
  const entries = [];
  for (const raw of terminals) {
    if (options.signal?.aborted) return null;
    const address = raw.address;
    if (typeof address !== "string" || !address || address.includes("/")) continue;
    const detail = await hcGetTerminalAsync(address, { ...options, timeout: 2000 });
    entries.push({ raw, detail });
  }
  return entries;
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

const TERMINAL_ADDRESS = /^[A-Za-z0-9][A-Za-z0-9._/-]*$/;

export async function hcGetTerminalAsync(id: string, options: AsyncHcOptions) {
  if (!TERMINAL_ADDRESS.test(id)) return null;
  const { result } = parseHcCliResult(await hcRunAsync(["get", id, "--json"], options));
  return isRecordValue(result) ? result : null;
}

export function hcProbeTerminal(id: string, options: HcProbeOptions = {}) {
  if (!TERMINAL_ADDRESS.test(id)) {
    return { result: null, error: "Invalid terminal address", errorKind: "invalid_params" };
  }
  const args = ["get", id, "--json"];
  return parseHcCliResult(options.execute ? options.execute(args) : hcRun(args, options));
}

export function hcGetTerminal(id: string, options: HcExecOptions = {}): Record<string, unknown> | null {
  const { result } = hcProbeTerminal(id, options);
  return isRecordValue(result) ? result : null;
}

