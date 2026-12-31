import { spawnSync } from "node:child_process";
import { boardServicePaths, defaultBoardPort } from "../client/paths.js";
import { readJsonFile } from "./io.js";
import { sameBoardHome } from "@herdr-bots/collab/paths";
import { DEFAULT_BOARD_HOST, resolveBoardHost, resolveBoardSettings } from "../config/board-config.js";
import { isRecord, type BoardDiscovery, type BoardServerInfo } from "./types.js";
import { hcTerminalsByAnyLabel, hcGetTerminal, type HcExecOptions } from "@herdr-bots/hc/cli";

export interface BoardDiscoveryOptions extends HcExecOptions {
  host?: string;
  port?: number;
  publicUrl?: string | null;
}

export function hcBoardTerminals(options: HcExecOptions = {}) {
  return hcTerminalsByAnyLabel(["kind=board", "board_mode=foreground"], options);
}

export function readBoardServerInfo(home: string): BoardServerInfo | null {
  const raw = readJsonFile(boardServicePaths(home).serverFile);
  if (!isRecord(raw) || typeof raw.token !== "string" || typeof raw.pid !== "number" ||
      typeof raw.host !== "string" || typeof raw.port !== "number" ||
      typeof raw.home !== "string" || typeof raw.startedAt !== "string") {
    return null;
  }
  return {
    token: raw.token,
    pid: raw.pid,
    host: raw.host,
    port: raw.port,
    home: raw.home,
    publicUrl: typeof raw.publicUrl === "string" && raw.publicUrl ? raw.publicUrl : null,
    startedAt: raw.startedAt,
    url: typeof raw.url === "string"
      ? raw.url
      : baseUrlFor(raw.host, raw.port, typeof raw.publicUrl === "string" && raw.publicUrl ? raw.publicUrl : null),
  };
}

export function baseUrlFor(host: string, port: number, publicUrl: string | null = null): string {
  if (publicUrl) return publicUrl.replace(/\/+$/, "");
  const displayHost = host === "0.0.0.0" || host === "::" ? "127.0.0.1" : host;
  const normalized = displayHost.includes(":") && !displayHost.startsWith("[") ? `[${displayHost}]` : displayHost;
  return `http://${normalized}:${port}`;
}

export function tokenUrlFor(info: BoardServerInfo, id?: string): string {
  const base = info.publicUrl ? info.publicUrl.replace(/\/+$/, "") : baseUrlFor(info.host, info.port);
  const frag = id ? `#item=${encodeURIComponent(id)}` : "";
  return `${base}/?token=${encodeURIComponent(info.token)}${frag}`;
}

export { isPidAlive } from "./io.js";

function healthMatches(data: unknown, info: BoardServerInfo): boolean {
  if (!isRecord(data)) return false;
  return data.ok === true && data.pid === info.pid && typeof data.home === "string" &&
    sameBoardHome(data.home, info.home) && data.port === info.port;
}

async function fetchBoardHealth(host: string, port: number, timeoutMs: number): Promise<unknown> {
  try {
    const response = await fetch(`http://${displayHost(host)}:${port}/api/health`, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}

function displayHost(host: string): string {
  const display = host === "0.0.0.0" || host === "::" ? "127.0.0.1" : host;
  return display.includes(":") && !display.startsWith("[") ? `[${display}]` : display;
}

function fetchBoardHealthSync(host: string, port: number, timeoutMs: number): unknown {
  const script = [
    "const url = process.argv[1];",
    "const controller = new AbortController();",
    "const timer = setTimeout(() => controller.abort(), Number(process.argv[2]));",
    "fetch(url, { signal: controller.signal }).then(async r => { clearTimeout(timer);",
    "  if (!r.ok) process.exit(1);",
    "  const data = await r.json(); process.stdout.write(JSON.stringify(data));",
    "}).catch(() => process.exit(1));",
  ].join("\n");
  const res = spawnSync(process.execPath, [
    "-e", script, `http://${displayHost(host)}:${port}/api/health`, String(timeoutMs),
  ], {
    encoding: "utf8", timeout: timeoutMs + 1000, stdio: ["ignore", "pipe", "ignore"],
  });
  if (res.status !== 0 || !res.stdout) return null;
  try {
    return JSON.parse(res.stdout);
  } catch {
    return null;
  }
}

export async function probeBoardHealth(info: BoardServerInfo, timeoutMs = 1500): Promise<boolean> {
  return healthMatches(await fetchBoardHealth(info.host, info.port, timeoutMs), info);
}

// resolve/run 的同步探测使用短命 Node 子进程执行 GET，避免引入任何外部工具。
export function probeBoardHealthSync(info: BoardServerInfo, timeoutMs = 2000): boolean {
  return healthMatches(fetchBoardHealthSync(info.host, info.port, timeoutMs), info);
}


function discoveryHosts(host: string): string[] {
  const literal = resolveBoardHost(host);
  const display = literal === "0.0.0.0" || literal === "::" ? "127.0.0.1" : literal;
  return display === "127.0.0.1" ? ["127.0.0.1"] : [display, "127.0.0.1"];
}

function discoveryPort(options: BoardDiscoveryOptions): number {
  return options.port ?? defaultBoardPort(options.env);
}

function discoveryHost(options: BoardDiscoveryOptions): string {
  return options.host ?? DEFAULT_BOARD_HOST;
}

function resolveDiscoveryOptions(home: string, options: BoardDiscoveryOptions): BoardDiscoveryOptions {
  if (options.host !== undefined && options.port !== undefined) return options;
  const env = options.env ?? process.env;
  const resolved = resolveBoardSettings({
    home,
    env,
    host: options.host,
    port: options.port,
    publicUrl: options.publicUrl,
    publicUrlSpecified: options.publicUrl !== undefined,
  });
  return { ...options, host: resolved.host, port: resolved.port, publicUrl: resolved.publicUrl };
}

function instanceAtPort(data: unknown, port: number): BoardServerInfo | null {
  if (!isRecord(data) || data.ok !== true || data.port !== port || typeof data.home !== "string") return null;
  const info = readBoardServerInfo(data.home);
  return info && healthMatches(data, info) ? info : null;
}

function discoverViaDefaultPortSync(options: BoardDiscoveryOptions = {}): BoardDiscovery | null {
  const port = discoveryPort(options);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) return null;
  for (const host of discoveryHosts(discoveryHost(options))) {
    const info = instanceAtPort(fetchBoardHealthSync(host, port, 800), port);
    if (!info || !probeBoardHealthSync(info, 1000)) continue;
    return { running: true, info, source: "port", hcTerminal: null };
  }
  return null;
}

function boardDiscoveryLabels(labels: Record<string, unknown>): labels is Record<string, unknown> & { board_home: string } {
  if (typeof labels.board_home !== "string") return false;
  return labels.kind === "board" || labels.board_mode === "foreground";
}

async function discoverViaDefaultPort(options: BoardDiscoveryOptions = {}): Promise<BoardDiscovery | null> {
  const port = discoveryPort(options);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) return null;
  for (const host of discoveryHosts(discoveryHost(options))) {
    const info = instanceAtPort(await fetchBoardHealth(host, port, 800), port);
    if (!info || !await probeBoardHealth(info, 1000)) continue;
    return { running: true, info, source: "port", hcTerminal: null };
  }
  return null;
}

export function discoverBoardSync(home: string, options: BoardDiscoveryOptions = {}): BoardDiscovery {
  options = resolveDiscoveryOptions(home, options);
  const paths = boardServicePaths(home);
  const local = readBoardServerInfo(home);
  if (local && probeBoardHealthSync(local)) {
    return { running: true, info: local, source: "workspace", hcTerminal: null };
  }
  const stale = local ? paths.serverFile : null;
  const terminals = hcBoardTerminals(options);
  if (terminals) {
    for (const terminal of terminals) {
      const address = String(terminal.address ?? "");
      if (!address || address.includes("/") || terminal.state === "finished") continue;
      const detail = hcGetTerminal(address, options);
      const labels = isRecord(detail?.labels) ? detail.labels : (isRecord(terminal.labels) ? terminal.labels : {});
      if (!boardDiscoveryLabels(labels)) continue;
      const info = readBoardServerInfo(labels.board_home);
      if (!info) continue;
      if (probeBoardHealthSync(info)) {
        return { running: true, info, source: "hc", hcTerminal: address, staleServerFile: stale };
      }
    }
  }
  const portDiscovery = discoverViaDefaultPortSync(options);
  if (portDiscovery) return { ...portDiscovery, staleServerFile: stale };
  return { running: false, staleServerFile: stale, hcTerminal: null };
}

export async function discoverBoard(home: string, options: BoardDiscoveryOptions = {}): Promise<BoardDiscovery> {
  options = resolveDiscoveryOptions(home, options);
  const paths = boardServicePaths(home);
  const local = readBoardServerInfo(home);
  if (local && await probeBoardHealth(local)) {
    return { running: true, info: local, source: "workspace", hcTerminal: null };
  }
  const stale = local ? paths.serverFile : null;
  const terminals = hcBoardTerminals(options);
  if (terminals) {
    for (const terminal of terminals) {
      const address = String(terminal.address ?? "");
      if (!address || address.includes("/") || terminal.state === "finished") continue;
      const detail = hcGetTerminal(address, options);
      const labels = isRecord(detail?.labels) ? detail.labels : (isRecord(terminal.labels) ? terminal.labels : {});
      if (!boardDiscoveryLabels(labels)) continue;
      const info = readBoardServerInfo(labels.board_home);
      if (!info) continue;
      if (await probeBoardHealth(info)) {
        return { running: true, info, source: "hc", hcTerminal: address, staleServerFile: stale };
      }
    }
  }
  const portDiscovery = await discoverViaDefaultPort(options);
  if (portDiscovery) return { ...portDiscovery, staleServerFile: stale };
  return { running: false, staleServerFile: stale, hcTerminal: null };
}

// herdr-app Tab 的调用终端带有非空 labels["herdr.tab"]；普通终端、SSH 与 tmux 没有该标签。
export function detectHerdrTabId(env: NodeJS.ProcessEnv = process.env): string | null {
  const terminalId = env.HC_TERMINAL_ID;
  if (!terminalId || terminalId.includes("/")) return null;
  const detail = hcGetTerminal(terminalId, { env, timeout: 2500 });
  const labels = isRecord(detail?.labels) ? detail.labels : {};
  const tab = labels["herdr.tab"];
  return typeof tab === "string" && tab.trim() !== "" ? terminalId : null;
}

export function findBoardHcTerminal(info: BoardServerInfo, options: HcExecOptions = {}): string | null {
  const terminals = hcBoardTerminals(options);
  if (!terminals) return null;
  for (const terminal of terminals) {
    const address = String(terminal.address ?? "");
    if (!address || address.includes("/") || terminal.state === "finished") continue;
    const detail = hcGetTerminal(address, options);
    const labels = isRecord(detail?.labels) ? detail.labels : (isRecord(terminal.labels) ? terminal.labels : {});
    if (boardDiscoveryLabels(labels) && sameBoardHome(String(labels.board_home), info.home)) {
      return address;
    }
  }
  return null;
}

export async function postBoardJson(
  info: BoardServerInfo,
  method: string,
  path: string,
  body?: unknown,
  timeoutMs = 4000,
): Promise<{ ok: boolean; status: number; data?: unknown; error?: string }> {
  try {
    const response = await fetch(`${baseUrlFor(info.host, info.port)}${path}`, {
      method,
      redirect: "error",
      headers: {
        Authorization: `Bearer ${info.token}`,
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });
    const text = await response.text();
    let data: unknown;
    try { data = text ? JSON.parse(text) : undefined; } catch { data = text; }
    return { ok: response.ok, status: response.status, data };
  } catch (error) {
    return { ok: false, status: 0, error: error instanceof Error ? error.message : String(error) };
  }
}

// 同步场景（run --board）同样用短命 Node 子进程发请求，Token 仅经环境变量传递，不进入 argv。
export function postBoardJsonSync(
  info: BoardServerInfo,
  method: string,
  path: string,
  body?: unknown,
  timeoutMs = 4000,
): { ok: boolean; status: number; data?: unknown; error?: string } {
  const script = [
    "const [method, url, body] = process.argv.slice(1, 4);",
    "const token = process.env.BOTS_BOARD_REQUEST_TOKEN || '';",
    "fetch(url, { method, headers: { Authorization: 'Bearer ' + token, ...(body !== '-' ? { 'Content-Type': 'application/json' } : {}) },",
    "  body: body !== '-' ? body : undefined, signal: AbortSignal.timeout(Number(process.argv[4])) })",
    "  .then(async r => { const text = await r.text(); process.stdout.write(JSON.stringify({ status: r.status, ok: r.ok, text })); })",
    "  .catch(err => { process.stdout.write(JSON.stringify({ status: 0, ok: false, error: String(err) })); });",
  ].join("\n");
  const res = spawnSync(process.execPath, [
    "-e", script, method, `${baseUrlFor(info.host, info.port)}${path}`,
    body === undefined ? "-" : JSON.stringify(body), String(timeoutMs),
  ], {
    encoding: "utf8",
    timeout: timeoutMs + 1500,
    env: { ...process.env, BOTS_BOARD_REQUEST_TOKEN: info.token },
    stdio: ["ignore", "pipe", "ignore"],
  });
  if (res.status !== 0 || !res.stdout) return { ok: false, status: 0, error: "request failed" };
  try {
    const parsed = JSON.parse(res.stdout) as { status: number; ok: boolean; text?: string; error?: string };
    let data: unknown;
    if (parsed.text) { try { data = JSON.parse(parsed.text); } catch { data = parsed.text; } }
    return { ok: parsed.ok, status: parsed.status, data, error: parsed.error };
  } catch {
    return { ok: false, status: 0, error: "invalid response" };
  }
}
