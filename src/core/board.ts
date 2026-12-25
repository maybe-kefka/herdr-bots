import { randomBytes } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import {
  chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { ASSETS_DIR, PACKAGE_ROOT } from "./paths.js";
import { DEFAULT_BOARD_HOST, DEFAULT_BOARD_PORT, resolveBoardHost, resolveBoardSettings } from "./board-config.js";

export { DEFAULT_BOARD_HOST, DEFAULT_BOARD_PORT } from "./board-config.js";
export const BOARD_TERMINAL_NAME = "bots-board";
export const BOARD_PREVIEW_LIMIT = 256 * 1024;

export type BoardFieldType = "text" | "textarea" | "select" | "multiselect" | "boolean";

export interface BoardField {
  name: string;
  type: BoardFieldType;
  label: string;
  required?: boolean;
  options?: string[];
  defaultValue?: string | boolean | string[];
}

export type BoardDeliveryStatus = "pending" | "delivering" | "delivered" | "delivery_failed";

export interface BoardDelivery {
  status: BoardDeliveryStatus;
  target: string | null;
  attempts: number;
  lastAttemptAt?: string;
  deliveredAt?: string;
  error?: string;
}

export interface BoardItem {
  id: string;
  home: string;
  title: string;
  summary: string;
  scope: string | null;
  replyTo: string | null;
  bot: string | null;
  team: string | null;
  role: string | null;
  runId: string | null;
  status: "open" | "answered";
  fields: BoardField[];
  files: string[];
  answers?: Record<string, unknown>;
  answeredAt?: string;
  createdAt: string;
  updatedAt?: string;
  delivery: BoardDelivery;
}

export interface BoardServerInfo {
  token: string;
  pid: number;
  host: string;
  port: number;
  home: string;
  publicUrl: string | null;
  startedAt: string;
  url: string;
}

export interface BoardDiscovery {
  running: boolean;
  info?: BoardServerInfo;
  source?: "workspace" | "hc" | "port";
  hcTerminal?: string | null;
  staleServerFile?: string | null;
}

export type BoardPlanReason = "default" | "--board" | "--no-board" | "config" | "hc-unavailable";
export type BoardMountMode = "board" | "agent" | null;

export interface BoardPlanState {
  enabled: boolean;
  action: "disabled" | "reuse" | "will-start";
  running: boolean;
  url: string | null;
  hostHome: string | null;
  host: string;
  port: number;
  publicUrl: string | null;
  pid?: number;
  hcTerminal?: string | null;
  source?: string;
  sources?: { file: string; key: string } | null;
  reason?: BoardPlanReason;
  topLevel?: boolean;
  mount?: BoardMountMode;
  parent?: string | null;
  attach?: boolean;
  attachCommand?: string | null;
  boardParent?: string | null;
  link?: import("./board-link.js").BoardLinkPlanState | null;
}

export function defaultBoardPort(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.BOTS_BOARD_PORT;
  if (typeof raw !== "string" || !raw.trim()) return DEFAULT_BOARD_PORT;
  const value = Number(raw.trim());
  return Number.isInteger(value) && value >= 1 && value <= 65535 ? value : DEFAULT_BOARD_PORT;
}

export function boardPaths(home: string) {
  const dir = join(resolve(home), ".herdr-bots", "runtime", "board");
  return {
    dir,
    itemsDir: join(dir, "items"),
    serverFile: join(dir, "server.json"),
    lockFile: join(dir, "start.lock"),
    workspacesFile: join(dir, "workspaces.json"),
  };
}

export function boardItemFile(home: string, id: string): string {
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(id)) throw new Error(`Invalid board item id "${id}"`);
  return join(boardPaths(home).itemsDir, `${id}.json`);
}

function boardItemDeliveryLock(home: string, id: string): string {
  return join(boardPaths(home).itemsDir, `${id}.deliver.lock`);
}

export function atomicWriteJson(file: string, value: unknown, mode = 0o600): void {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const temp = `${file}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
  try {
    writeFileSync(temp, `${JSON.stringify(value, null, 2)}\n`, { encoding: "utf8", flag: "wx", mode });
    if (process.platform !== "win32") chmodSync(temp, mode);
    renameSync(temp, file);
    if (process.platform !== "win32") chmodSync(file, mode);
  } finally {
    rmSync(temp, { force: true });
  }
}

function readJsonFile<T>(file: string): T | null {
  try {
    if (!existsSync(file)) return null;
    return JSON.parse(readFileSync(file, "utf8")) as T;
  } catch {
    return null;
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

function canonicalPath(path: string): string {
  try {
    return realpathSync(path);
  } catch {
    return resolve(path);
  }
}

export function sameBoardHome(a: string, b: string): boolean {
  return canonicalPath(a) === canonicalPath(b);
}

export function isInsideDir(target: string, baseDir: string): boolean {
  const rel = relative(canonicalPath(baseDir), canonicalPath(target));
  return rel === "" || (!rel.startsWith("..") && !rel.startsWith(`..${sep}`));
}

export function readBoardServerInfo(home: string): BoardServerInfo | null {
  const raw = readJsonFile<Record<string, unknown>>(boardPaths(home).serverFile);
  if (!raw || typeof raw.token !== "string" || typeof raw.pid !== "number" ||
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

export function isPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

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

function parseHcJson<T>(stdout: string): T | null {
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

function discoverViaDefaultPortSync(options: BoardDiscoveryOptions = {}): BoardDiscovery | null {
  const port = discoveryPort(options);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) return null;
  for (const host of discoveryHosts(discoveryHost(options))) {
    const data = fetchBoardHealthSync(host, port, 800);
    if (!isRecord(data) || data.ok !== true || typeof data.home !== "string") continue;
    const info = readBoardServerInfo(data.home);
    if (!info || !healthMatches(data, info) || !probeBoardHealthSync(info, 1000)) continue;
    return { running: true, info, source: "port", hcTerminal: null };
  }
  return null;
}

async function discoverViaDefaultPort(options: BoardDiscoveryOptions = {}): Promise<BoardDiscovery | null> {
  const port = discoveryPort(options);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) return null;
  for (const host of discoveryHosts(discoveryHost(options))) {
    const data = await fetchBoardHealth(host, port, 800);
    if (!isRecord(data) || data.ok !== true || typeof data.home !== "string") continue;
    const info = readBoardServerInfo(data.home);
    if (!info || !healthMatches(data, info) || !await probeBoardHealth(info, 1000)) continue;
    return { running: true, info, source: "port", hcTerminal: null };
  }
  return null;
}

export function discoverBoardSync(home: string, options: BoardDiscoveryOptions = {}): BoardDiscovery {
  options = resolveDiscoveryOptions(home, options);
  const paths = boardPaths(home);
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
      if (labels.kind !== "board" || typeof labels.board_home !== "string") continue;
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
  const paths = boardPaths(home);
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
      if (labels.kind !== "board" || typeof labels.board_home !== "string") continue;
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
    if (labels.kind === "board" && typeof labels.board_home === "string" && sameBoardHome(labels.board_home, info.home)) {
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

const FIELD_TYPES = new Set<BoardFieldType>(["text", "textarea", "select", "multiselect", "boolean"]);
const FIELD_NAME = /^[A-Za-z_][A-Za-z0-9_-]*$/;

function normalizeField(raw: unknown, where: string): BoardField {
  if (!isRecord(raw)) throw new Error(`${where}: expected a field object`);
  const allowed = new Set(["name", "type", "label", "required", "options", "defaultValue", "default"]);
  const extra = Object.keys(raw).find(key => !allowed.has(key));
  if (extra) throw new Error(`${where}: unknown property "${extra}"`);
  const name = raw.name;
  const type = raw.type;
  if (typeof name !== "string" || !FIELD_NAME.test(name)) throw new Error(`${where}: invalid field name "${String(name)}"`);
  if (typeof type !== "string" || !FIELD_TYPES.has(type as BoardFieldType)) {
    throw new Error(`${where}: unsupported field type "${String(type)}"`);
  }
  const label = typeof raw.label === "string" && raw.label.trim() ? raw.label.trim() : name;
  if (raw.label !== undefined && typeof raw.label !== "string") throw new Error(`${where}: label must be a string`);
  if (raw.required !== undefined && typeof raw.required !== "boolean") throw new Error(`${where}: required must be boolean`);
  let options: string[] | undefined;
  if (raw.options !== undefined) {
    if (!Array.isArray(raw.options) || raw.options.some(option => typeof option !== "string" || !option.trim())) {
      throw new Error(`${where}: options must be a list of non-empty strings`);
    }
    options = [...new Set(raw.options.map(option => option.trim()))];
  }
  if ((type === "select" || type === "multiselect") && (!options || options.length === 0)) {
    throw new Error(`${where}: ${type} requires options`);
  }
  if ((type === "text" || type === "textarea" || type === "boolean") && options) {
    throw new Error(`${where}: ${type} does not accept options`);
  }
  const field: BoardField = {
    name,
    type: type as BoardFieldType,
    label,
    ...(raw.required ? { required: true } : {}),
    ...(options ? { options } : {}),
  };
  const defaultValueRaw = raw.defaultValue !== undefined ? raw.defaultValue : raw.default;
  if (defaultValueRaw !== undefined) {
    field.defaultValue = normalizeFieldValue(field, defaultValueRaw, where);
  }
  return field;
}

function normalizeFieldValue(field: BoardField, value: unknown, where: string): string | boolean | string[] {
  if (field.type === "boolean") {
    if (typeof value !== "boolean") throw new Error(`${where}: default value must be boolean`);
    return value;
  }
  if (field.type === "multiselect") {
    const list = typeof value === "string"
      ? value.split(",").map(item => item.trim()).filter(Boolean)
      : value;
    if (!Array.isArray(list) || list.some(item => typeof item !== "string" || !field.options?.includes(item))) {
      throw new Error(`${where}: default value must select from options`);
    }
    return [...new Set(list)];
  }
  if (typeof value !== "string") throw new Error(`${where}: default value must be a string`);
  if (field.type === "select") {
    if (!field.options?.includes(value)) throw new Error(`${where}: default value must select from options`);
    return value;
  }
  return value;
}

export function validateFields(fields: unknown): BoardField[] {
  if (!Array.isArray(fields)) throw new Error("Board fields must be an array");
  const result: BoardField[] = [];
  const seen = new Set<string>();
  fields.forEach((raw, index) => {
    const field = normalizeField(raw, `fields[${index}]`);
    if (seen.has(field.name)) throw new Error(`Duplicate board field "${field.name}"`);
    seen.add(field.name);
    result.push(field);
  });
  return result;
}

function normalizeSpecDefault(field: BoardField, raw: string, where: string): string | boolean | string[] {
  if (field.type === "boolean") {
    const lower = raw.trim().toLowerCase();
    if (lower === "true") return true;
    if (lower === "false") return false;
    throw new Error(`${where}: default value must be boolean (true or false)`);
  }
  return normalizeFieldValue(field, raw, where);
}

export function parseFieldSpec(spec: string): BoardField {
  const text = spec.trim();
  if (!text) throw new Error("Empty --field specification");
  const first = text.indexOf(":");
  const second = first === -1 ? -1 : text.indexOf(":", first + 1);
  if (first <= 0 || second <= first + 1) {
    throw new Error(`Invalid --field "${spec}": expected name:type:label[:options][:required][:default=value]`);
  }
  const name = text.slice(0, first).trim();
  const type = text.slice(first + 1, second).trim();
  const rest = text.slice(second + 1);
  const tokens = rest.split(":");
  const label = tokens.shift() ?? "";
  if (!FIELD_NAME.test(name)) throw new Error(`Invalid --field name "${name}"`);
  if (!FIELD_TYPES.has(type as BoardFieldType)) {
    throw new Error(`Unsupported --field type "${type}" for "${name}" (use text, textarea, select, multiselect, boolean)`);
  }
  const field: BoardField = { name, type: type as BoardFieldType, label: label.trim() || name };
  const needsOptions = field.type === "select" || field.type === "multiselect";
  let optionsSeen = false;
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i].trim();
    if (!token) continue;
    const lower = token.toLowerCase();
    if (lower === "required" || lower === "req") {
      field.required = true;
      continue;
    }
    if (lower.startsWith("default=")) {
      // default= 值可包含冒号（URL、时间戳等），末尾的 :required/:req 仍作为必填修饰符。
      const remainder = [token.slice(token.indexOf("=") + 1), ...tokens.slice(i + 1)];
      while (remainder.length > 1 && /^(required|req)$/i.test(remainder[remainder.length - 1].trim())) {
        field.required = true;
        remainder.pop();
      }
      field.defaultValue = normalizeSpecDefault(field, remainder.join(":"), `--field ${name}`);
      break;
    }
    if (needsOptions && !optionsSeen) {
      const options = token.split(",").map(item => item.trim()).filter(Boolean);
      if (options.length === 0) throw new Error(`--field ${name}: expected options after label`);
      field.options = [...new Set(options)];
      optionsSeen = true;
      continue;
    }
    throw new Error(`Invalid --field token "${token}" for "${name}"`);
  }
  if (needsOptions && !field.options?.length) {
    throw new Error(`--field ${name}: ${field.type} requires options (name:type:label:opt1,opt2)`);
  }
  return field;
}

export function validateAnswers(fields: BoardField[], rawAnswers: unknown): Record<string, unknown> {
  if (!isRecord(rawAnswers)) throw new Error("Answers must be a JSON object");
  const byName = new Map(fields.map(field => [field.name, field]));
  for (const key of Object.keys(rawAnswers)) {
    if (!byName.has(key)) throw new Error(`Unknown answer field "${key}"`);
  }
  const normalized: Record<string, unknown> = {};
  for (const field of fields) {
    let value = rawAnswers[field.name];
    if (value === undefined && field.defaultValue !== undefined) value = field.defaultValue;
    const empty = value === undefined || value === null ||
      (typeof value === "string" && value.trim() === "") ||
      (Array.isArray(value) && value.length === 0);
    if (empty) {
      if (field.required) throw new Error(`Missing required field "${field.label}" (${field.name})`);
      if (value !== undefined && value !== null) normalized[field.name] = value;
      continue;
    }
    if (field.type === "boolean") {
      if (typeof value !== "boolean") throw new Error(`Field "${field.name}" expects a boolean`);
      normalized[field.name] = value;
    } else if (field.type === "text" || field.type === "textarea") {
      if (typeof value !== "string") throw new Error(`Field "${field.name}" expects a string`);
      normalized[field.name] = value;
    } else if (field.type === "select") {
      if (typeof value !== "string" || !field.options?.includes(value)) {
        throw new Error(`Field "${field.name}" expects one of: ${field.options?.join(", ")}`);
      }
      normalized[field.name] = value;
    } else {
      if (!Array.isArray(value) || value.some(item => typeof item !== "string" || !field.options?.includes(item))) {
        throw new Error(`Field "${field.name}" expects a list from: ${field.options?.join(", ")}`);
      }
      normalized[field.name] = [...new Set(value)];
    }
  }
  return normalized;
}

export function coerceAnswerValue(field: BoardField, raw: string): unknown {
  if (field.type === "boolean") {
    if (raw === "true") return true;
    if (raw === "false") return false;
    throw new Error(`Field "${field.name}" expects true or false`);
  }
  if (field.type === "multiselect") {
    return raw.trim() === "" ? [] : raw.split(",").map(item => item.trim()).filter(Boolean);
  }
  return raw;
}

export function answersFromPairs(fields: BoardField[], pairs: string[]): Record<string, unknown> {
  const byName = new Map(fields.map(field => [field.name, field]));
  const answers: Record<string, unknown> = {};
  for (const pair of pairs) {
    const index = pair.indexOf("=");
    if (index <= 0) throw new Error(`Invalid --answer "${pair}": expected field=value`);
    const name = pair.slice(0, index).trim();
    const raw = pair.slice(index + 1);
    const field = byName.get(name);
    if (!field) throw new Error(`Unknown answer field "${name}"`);
    answers[name] = coerceAnswerValue(field, raw);
  }
  return answers;
}

export function parseSpecFields(value: unknown): BoardField[] {
  if (value === undefined) return [];
  return validateFields(value);
}

export function canonicalizeFiles(files: unknown, cwd = process.cwd()): string[] {
  if (files === undefined) return [];
  if (!Array.isArray(files)) throw new Error("files must be an array of paths");
  const result: string[] = [];
  for (const item of files) {
    if (typeof item !== "string" || !item.trim() || item.includes("\0")) {
      throw new Error("file paths must be non-empty strings");
    }
    const abs = resolve(cwd, item);
    let real: string;
    try {
      real = realpathSync(abs);
    } catch {
      throw new Error(`File not found: ${item}`);
    }
    if (!statSync(real).isFile()) throw new Error(`Not a regular file: ${item}`);
    if (!result.includes(real)) result.push(real);
  }
  return result;
}

export function createBoardItem(options: {
  home: string;
  title: string;
  summary?: string;
  scope?: string | null;
  replyTo?: string | null;
  fields?: BoardField[];
  files?: string[];
  cwd?: string;
  env?: NodeJS.ProcessEnv;
}): BoardItem {
  const home = resolve(options.home);
  const title = options.title?.trim();
  if (!title) throw new Error("Board item title is required");
  const fields = validateFields(options.fields ?? []);
  const files = canonicalizeFiles(options.files ?? [], options.cwd ?? process.cwd());
  const env = options.env ?? process.env;
  const now = new Date().toISOString();
  const id = `q-${Date.now().toString(36)}-${randomBytes(4).toString("hex")}`;
  const replyTo = options.replyTo?.trim() || null;
  const item: BoardItem = {
    id,
    home,
    title,
    summary: options.summary ?? "",
    scope: options.scope?.trim() || null,
    replyTo,
    bot: env.BOTS_CURRENT_BOT ?? null,
    team: env.BOTS_CURRENT_TEAM ?? null,
    role: env.BOTS_CURRENT_ROLE ?? null,
    runId: env.BOTS_TEAM_RUN_ID ?? null,
    status: "open",
    fields,
    files,
    createdAt: now,
    delivery: {
      status: "pending",
      target: replyTo,
      attempts: 0,
    },
  };
  atomicWriteJson(boardItemFile(home, id), item, 0o600);
  return item;
}

export function listBoardItems(home: string): BoardItem[] {
  const dir = boardPaths(home).itemsDir;
  if (!isDirectory(dir)) return [];
  const items: BoardItem[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".json")) continue;
    const parsed = readJsonFile<BoardItem>(join(dir, entry.name));
    if (!parsed || typeof parsed.id !== "string" || typeof parsed.title !== "string") continue;
    items.push(parsed);
  }
  return items.sort((a, b) => (b.createdAt.localeCompare(a.createdAt)) || a.id.localeCompare(b.id));
}

export function readBoardItem(home: string, id: string): BoardItem {
  const file = boardItemFile(home, id);
  const parsed = readJsonFile<BoardItem>(file);
  if (!parsed || typeof parsed.id !== "string") throw new Error(`Board item not found: ${id}`);
  return parsed;
}

export class BoardFilePreviewError extends Error {
  statusCode: number;
  limit?: number;
  constructor(message: string, statusCode: number, limit?: number) {
    super(message);
    this.name = "BoardFilePreviewError";
    this.statusCode = statusCode;
    if (limit !== undefined) this.limit = limit;
  }
}

export interface BoardFilePreview {
  path: string;
  content: string;
  size: number;
}

export function readBoardFilePreview(home: string, id: string, path: string): BoardFilePreview {
  let item: BoardItem;
  try {
    item = readBoardItem(home, id);
  } catch {
    throw new BoardFilePreviewError("item not found", 404);
  }
  if (!item.files.includes(path)) {
    throw new BoardFilePreviewError("file is not in the item whitelist", 403);
  }
  let canonical: string;
  try {
    canonical = realpathSync(path);
  } catch {
    throw new BoardFilePreviewError("file not found", 404);
  }
  if (canonical !== path || !item.files.includes(canonical)) {
    throw new BoardFilePreviewError("file path is no longer permitted", 403);
  }
  let info;
  try {
    info = statSync(canonical);
  } catch {
    throw new BoardFilePreviewError("file not found", 404);
  }
  if (!info.isFile()) throw new BoardFilePreviewError("not a regular file", 403);
  if (info.size > BOARD_PREVIEW_LIMIT) {
    throw new BoardFilePreviewError("file too large", 413, BOARD_PREVIEW_LIMIT);
  }
  return { path: canonical, content: readFileSync(canonical, "utf8"), size: info.size };
}

export function writeBoardItem(home: string, item: BoardItem): BoardItem {
  const next = { ...item, updatedAt: new Date().toISOString() };
  atomicWriteJson(boardItemFile(home, next.id), next, 0o600);
  return next;
}

export function formatAnswerValue(value: unknown): string {
  if (Array.isArray(value)) return value.map(item => formatAnswerValue(item)).join(", ");
  if (typeof value === "boolean") return value ? "true" : "false";
  return String(value ?? "").replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/\|/g, "\\|");
}

export function formatBoardReply(item: BoardItem): string {
  const answers = item.answers ?? {};
  const rendered = item.fields
    .filter(field => Object.hasOwn(answers, field.name))
    .map(field => `${field.name}=${formatAnswerValue(answers[field.name])}`);
  const parts = [
    `[BOARD_REPLY] id=${item.id} scope=${item.scope ?? "-"}`,
    item.title,
    ...rendered,
  ];
  return parts.join(" | ");
}

export function saveBoardAnswers(
  home: string,
  id: string,
  rawAnswers: unknown,
  options: { noSend?: boolean } = {},
): BoardItem {
  const item = readBoardItem(home, id);
  if (item.status !== "open") {
    throw Object.assign(new Error(`Board item ${id} is already answered`), { statusCode: 409 });
  }
  const answers = validateAnswers(item.fields, rawAnswers);
  const now = new Date().toISOString();
  const next: BoardItem = {
    ...item,
    status: "answered",
    answers,
    answeredAt: now,
    delivery: {
      status: options.noSend ? "pending" : "delivering",
      target: item.delivery?.target ?? item.replyTo ?? null,
      attempts: item.delivery?.attempts ?? 0,
    },
  };
  return writeBoardItem(home, next);
}

export type TerminalReadiness = "idle" | "working" | "blocked" | "exited" | "missing";

export function terminalReadiness(
  raw: Record<string, unknown> | null,
): { readiness: TerminalReadiness; detail?: string } {
  if (!raw) return { readiness: "missing" };
  if (raw.state !== "live") return { readiness: "exited", detail: String(raw.reason ?? raw.state ?? "finished") };
  const status = raw.status;
  const state = isRecord(status) ? String(status.state ?? "") : String(status ?? "");
  if (state === "working") return { readiness: "working" };
  if (state === "blocked" || state === "error") return { readiness: "blocked", detail: state };
  return { readiness: "idle" };
}

function acquireDeliveryLock(lockFile: string): (() => void) | null {
  mkdirSync(dirname(lockFile), { recursive: true, mode: 0o700 });
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      writeFileSync(lockFile, JSON.stringify({
        pid: process.pid, at: Date.now(),
      }), { encoding: "utf8", flag: "wx", mode: 0o600 });
      return () => rmSync(lockFile, { force: true });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") return null;
      const holder = readJsonFile<{ pid?: number; at?: number }>(lockFile);
      const stale = !holder || typeof holder.pid !== "number" || !isPidAlive(holder.pid) ||
        Date.now() - Number(holder.at ?? 0) > 5 * 60_000;
      if (!stale) return null;
      rmSync(lockFile, { force: true });
    }
  }
  return null;
}

export function tryDeliverBoardItem(
  home: string,
  id: string,
  options: { target?: string | null; env?: NodeJS.ProcessEnv; hc?: boolean } = {},
): BoardItem {
  const release = acquireDeliveryLock(boardItemDeliveryLock(home, id));
  if (!release) return readBoardItem(home, id);
  try {
    let item = readBoardItem(home, id);
    if (item.status !== "answered") return item;
    const previous = item.delivery ?? { status: "pending", target: null, attempts: 0 };
    const target = (options.target ?? previous.target ?? item.replyTo ?? "").trim();
    const now = new Date().toISOString();
    const failed = (error: string) => {
      item = writeBoardItem(home, {
        ...item,
        delivery: {
          status: "delivery_failed",
          target: target || null,
          attempts: (previous.attempts ?? 0) + 1,
          lastAttemptAt: now,
          error,
        },
      });
      return item;
    };
    if (!target) return failed("No reply target configured");
    if (options.hc === false) return failed("hc is not available");
    const raw = hcGetTerminal(target, { env: options.env });
    const { readiness, detail } = terminalReadiness(raw);
    if (readiness === "working") {
      // 等待忙终端时只保持 delivering，不按轮询次数递增 attempts 或重写卡片。
      if (previous.status === "delivering" && previous.target === target) return item;
      item = writeBoardItem(home, {
        ...item,
        delivery: {
          status: "delivering",
          target,
          attempts: previous.attempts ?? 0,
          ...(previous.lastAttemptAt ? { lastAttemptAt: previous.lastAttemptAt } : {}),
        },
      });
      return item;
    }
    if (readiness === "blocked") return failed(`Terminal "${target}" is ${detail ?? "blocked"}`);
    if (readiness === "exited") return failed(`Terminal "${target}" is not live`);
    if (readiness === "missing") return failed(`Terminal "${target}" not found`);
    const message = formatBoardReply(item);
    const sent = hcRun(["send", "--json", target, message], { env: options.env, timeout: 15000 });
    if (sent.error || sent.status !== 0) {
      const rawError = `${sent.stdout ?? ""}${sent.stderr ?? ""}`.trim();
      let messageError = rawError || (sent.error ? sent.error.message : `hc send exited with code ${sent.status}`);
      const parsed = parseHcJson<Record<string, unknown>>(sent.stdout ?? "");
      if (parsed && isRecord(parsed.error) && typeof parsed.error.message === "string") {
        messageError = parsed.error.message;
      }
      return failed(messageError);
    }
    const parsed = parseHcJson<Record<string, unknown>>(sent.stdout ?? "");
    if (parsed && isRecord(parsed.error)) {
      const msg = typeof parsed.error.message === "string" ? parsed.error.message : "hc send failed";
      return failed(msg);
    }
    item = writeBoardItem(home, {
      ...item,
      delivery: {
        status: "delivered",
        target,
        attempts: (previous.attempts ?? 0) + 1,
        lastAttemptAt: now,
        deliveredAt: now,
      },
    });
    return item;
  } finally {
    release();
  }
}

export function runDeliveryLoop(home: string, id: string, options: { timeoutMs?: number; intervalMs?: number } = {}): void {
  const timeoutMs = options.timeoutMs ?? Number(process.env.BOTS_BOARD_DELIVERY_TIMEOUT_MS ?? 10 * 60_000);
  const intervalMs = options.intervalMs ?? 1000;
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    let item: BoardItem;
    try { item = tryDeliverBoardItem(home, id); } catch { return; }
    if (item.delivery.status !== "delivering") return;
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, intervalMs);
  }
}

export function cliEntryPath(): string {
  if (import.meta.url.endsWith(".mjs")) return join(PACKAGE_ROOT, "bots.mjs");
  return join(PACKAGE_ROOT, "dist", "entry.js");
}

export function spawnDetachedDelivery(home: string, id: string): void {
  const child = spawn(process.execPath, [cliEntryPath(), "--internal-board-deliver", resolve(home), id], {
    detached: true,
    stdio: "ignore",
    env: process.env,
  });
  child.unref();
}

export function boardAssetsDir(): string {
  const bundled = join(ASSETS_DIR, "board");
  if (existsSync(bundled)) return bundled;
  // dist/ 源码运行模式：静态产物统一构建到随包 Skill 资产目录，避免维护第二份手写副本。
  const built = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "assets", "board");
  return existsSync(built) ? built : bundled;
}

export function readBoardAsset(name: "index.html" | "app.js" | "styles.css"): string | null {
  const safe = new Set(["index.html", "app.js", "styles.css"]);
  if (!safe.has(name)) return null;
  try { return readFileSync(join(boardAssetsDir(), name), "utf8"); } catch { return null; }
}

