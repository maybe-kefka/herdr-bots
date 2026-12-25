import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import {
  BOARD_TERMINAL_NAME, baseUrlFor, boardPaths, cliEntryPath,
  discoverBoard, discoverBoardSync, findBoardHcTerminal, hcAvailable, hcGetTerminal, hcRun, isPidAlive, isRecord,
  postBoardJson, postBoardJsonSync, probeBoardHealth, probeBoardHealthSync, readBoardServerInfo, tokenUrlFor,
  type BoardDiscovery, type BoardDiscoveryOptions, type BoardPlanState, type BoardServerInfo, type HcExecOptions,
} from "./board.js";
import { boardIdleGraceMs, resolveBoardSettings, type ResolvedBoardSettings } from "./board-config.js";
import { createBoardServer, type BoardServerController } from "./board-server.js";
import { boardLinkTerminalName } from "./board-link.js";

export interface BoardStartOptions {
  home: string;
  host?: string;
  port?: number;
  publicUrl?: string | null;
  env?: NodeJS.ProcessEnv;
  stopTimeoutMs?: number;
  settings?: ResolvedBoardSettings;
  autoManaged?: boolean;
  idleGraceMs?: number;
}

export interface BoardSessionLeasePayload {
  sessionId: string;
  pid?: number;
  hcTerminal?: string | null;
  home: string;
  bot?: string | null;
}

export interface BoardStatusReport {
  running: boolean;
  url: string | null;
  openUrl?: string | null;
  pid: number | null;
  hcTerminal: string | null;
  hostHome: string | null;
  home: string;
  host: string;
  port: number;
  publicUrl: string | null;
  workspaces: string[];
  source: string | null;
  autoShutdown: boolean;
  activeSessions: number;
  started?: boolean;
  reused?: boolean;
  registered?: boolean;
  staleServerFile?: string | null;
}

export interface StopBoardResult {
  stopped: boolean;
  running: boolean;
  cleaned: boolean;
  hostHome: string | null;
  pid: number | null;
  removedServerFile: string | null;
  error?: string;
}

function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolvePromise => setTimeout(resolvePromise, ms));
}

interface ResolvedBoardOptions {
  home: string;
  host: string;
  port: number;
  publicUrl: string | null;
  env: NodeJS.ProcessEnv;
}

function resolveBoardOptions(options: BoardStartOptions): ResolvedBoardOptions {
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
    env,
  };
}

export async function discoverWorkspaceBoard(
  home: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<BoardDiscovery> {
  const settings = resolveBoardSettings({ home, env });
  return discoverBoard(home, { env, host: settings.host, port: settings.port, publicUrl: settings.publicUrl });
}

function discoveryOptions(resolved: ResolvedBoardOptions): BoardDiscoveryOptions {
  return { env: resolved.env, host: resolved.host, port: resolved.port, publicUrl: resolved.publicUrl };
}

function lifecycleFromHealth(data: unknown): { autoShutdown: boolean; activeSessions: number } {
  return {
    autoShutdown: isRecord(data) && typeof data.autoShutdown === "boolean" ? data.autoShutdown : false,
    activeSessions: isRecord(data) && typeof data.activeSessions === "number" ? data.activeSessions : 0,
  };
}

function lifecycleSnapshotSync(info: BoardServerInfo): { autoShutdown: boolean; activeSessions: number } {
  const response = postBoardJsonSync(info, "GET", "/api/health");
  return response.ok ? lifecycleFromHealth(response.data) : { autoShutdown: false, activeSessions: 0 };
}

function resolveBoardTarget(target: BoardServerInfo | string): BoardServerInfo | null {
  if (typeof target !== "string") return target;
  return readBoardServerInfo(target);
}

export async function persistBoardInstance(target: BoardServerInfo | string): Promise<boolean> {
  const info = resolveBoardTarget(target);
  if (!info) return false;
  const result = await postBoardJson(info, "POST", "/api/lifecycle/persist", {});
  return result.ok;
}

export function persistBoardInstanceSync(target: BoardServerInfo | string): boolean {
  const info = resolveBoardTarget(target);
  if (!info) return false;
  return postBoardJsonSync(info, "POST", "/api/lifecycle/persist", {}).ok;
}

export function acquireBoardSessionSync(target: BoardServerInfo | string, lease: BoardSessionLeasePayload): boolean {
  const info = resolveBoardTarget(target);
  if (!info) return false;
  return postBoardJsonSync(info, "POST", "/api/sessions/acquire", lease).ok;
}

export function releaseBoardSessionSync(target: BoardServerInfo | string, sessionId: string): boolean {
  const info = resolveBoardTarget(target);
  if (!info) return false;
  return postBoardJsonSync(info, "POST", "/api/sessions/release", { sessionId }).ok;
}

function runningReport(
  info: BoardServerInfo,
  requestedHome: string,
  fields: {
    workspaces: string[];
    hcTerminal: string | null;
    source: string | null;
    autoShutdown?: boolean;
    activeSessions?: number;
    started?: boolean;
    reused?: boolean;
    registered?: boolean;
  },
): BoardStatusReport {
  return {
    running: true,
    url: info.url,
    openUrl: tokenUrlFor(info),
    pid: info.pid,
    hcTerminal: fields.hcTerminal,
    hostHome: info.home,
    home: requestedHome,
    host: info.host,
    port: info.port,
    publicUrl: info.publicUrl,
    workspaces: fields.workspaces,
    source: fields.source,
    autoShutdown: fields.autoShutdown ?? false,
    activeSessions: fields.activeSessions ?? 0,
    ...(fields.started !== undefined ? { started: fields.started } : {}),
    ...(fields.reused !== undefined ? { reused: fields.reused } : {}),
    ...(fields.registered !== undefined ? { registered: fields.registered } : {}),
  };
}

export async function describeBoardInstance(
  info: BoardServerInfo,
  options: { requestedHome: string; hcTerminal?: string | null; source?: string | null; env?: NodeJS.ProcessEnv } = { requestedHome: info.home },
): Promise<BoardStatusReport> {
  const hcTerminal = options.hcTerminal ?? findBoardHcTerminal(info, { env: options.env });
  let workspaces = [info.home];
  const result = await postBoardJson(info, "GET", "/api/workspaces");
  if (result.ok && isRecord(result.data) && Array.isArray(result.data.workspaces)) {
    workspaces = result.data.workspaces.filter((item): item is string => typeof item === "string");
  }
  const health = await postBoardJson(info, "GET", "/api/health");
  const lifecycle = health.ok ? lifecycleFromHealth(health.data) : { autoShutdown: false, activeSessions: 0 };
  return runningReport(info, options.requestedHome, {
    workspaces,
    hcTerminal,
    source: options.source ?? null,
    ...lifecycle,
  });
}

export async function boardStatus(options: BoardStartOptions): Promise<BoardStatusReport> {
  const resolved = resolveBoardOptions(options);
  const { home, env, host, port, publicUrl } = resolved;
  const discovery = await discoverBoard(home, discoveryOptions(resolved));
  if (!discovery.running || !discovery.info) {
    return {
      running: false,
      url: null,
      openUrl: null,
      pid: null,
      hcTerminal: null,
      hostHome: null,
      home,
      host,
      port,
      publicUrl,
      workspaces: [],
      source: null,
      autoShutdown: false,
      activeSessions: 0,
      staleServerFile: discovery.staleServerFile ?? null,
    };
  }
  return describeBoardInstance(discovery.info, {
    requestedHome: home,
    hcTerminal: discovery.hcTerminal ?? null,
    source: discovery.source ?? null,
    env,
  });
}

export async function registerBoardWorkspace(info: BoardServerInfo, home: string): Promise<boolean> {
  const result = await postBoardJson(info, "POST", "/api/workspaces/register", { home });
  return result.ok;
}

function registerBoardWorkspaceSync(info: BoardServerInfo, home: string): boolean {
  const result = postBoardJsonSync(info, "POST", "/api/workspaces/register", { home });
  return result.ok;
}

export interface ForegroundStartResult {
  mode: "serve" | "reuse";
  info?: BoardServerInfo;
  controller?: BoardServerController;
  report?: BoardStatusReport;
  registered?: boolean;
  hcTerminal?: string | null;
  autoShutdown?: boolean;
  activeSessions?: number;
}

function acquireStartLock(home: string, host: string, port: number): (() => void) | null {
  const paths = boardPaths(home);
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const payload = { pid: process.pid, host, port, startedAt: new Date().toISOString() };
      mkdirSync(paths.dir, { recursive: true, mode: 0o700 });
      writeFileSync(paths.lockFile, JSON.stringify(payload), { encoding: "utf8", flag: "wx", mode: 0o600 });
      return () => {
        try {
          const current = JSON.parse(readFileSync(paths.lockFile, "utf8")) as { pid?: number; startedAt?: string };
          if (current.pid === process.pid && current.startedAt === payload.startedAt) {
            rmSync(paths.lockFile, { force: true });
          }
        } catch { /* already released */ }
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      let holder: { pid?: number; startedAt?: string } | null = null;
      try {
        holder = JSON.parse(readFileSync(paths.lockFile, "utf8")) as { pid?: number; startedAt?: string };
      } catch { holder = null; }
      const started = holder?.startedAt ? Date.parse(holder.startedAt) : 0;
      const stale = !holder || typeof holder.pid !== "number" || !isPidAlive(holder.pid) ||
        (Number.isFinite(started) && Date.now() - started > 60_000);
      if (stale) {
        rmSync(paths.lockFile, { force: true });
        continue;
      }
      return null;
    }
  }
  return null;
}

// 前台实例在 hc 终端内运行时临时标记当前终端，供其他工作区经 hc 标签发现；
// 正常停止时恢复原有标签。默认端口上的实例还有 /api/health 兜底发现。
function labelForegroundTerminal(
  controller: BoardServerController,
  info: BoardServerInfo,
  env: NodeJS.ProcessEnv | undefined,
): string | null {
  const terminalId = (env ?? process.env).HC_TERMINAL_ID;
  if (!terminalId || terminalId.includes("/") || !hcAvailable({ env })) return null;
  const prior = hcGetTerminal(terminalId, { env, timeout: 2000 });
  const priorLabels = prior && isRecord(prior.labels) ? prior.labels : {};
  const keys = ["kind", "board_home", "board_port", "board_host", "board_mode"];
  const labels = [
    "label", terminalId,
    "kind=board",
    `board_home=${info.home}`,
    `board_port=${info.port}`,
    `board_host=${info.host}`,
    "board_mode=foreground",
  ];
  const result = hcRun(labels, { env, timeout: 3000 });
  if (result.error || result.status !== 0) return null;
  controller.addStopHook(() => {
    const restore = keys.map(key => {
      const previous = priorLabels[key];
      return typeof previous === "string" ? `${key}=${previous}` : `${key}=`;
    });
    hcRun(["label", terminalId, ...restore], { env, timeout: 3000 });
  });
  return terminalId;
}

async function reuseForeground(
  home: string,
  info: BoardServerInfo,
  discovery: { hcTerminal?: string | null; source?: string | null },
  env: NodeJS.ProcessEnv | undefined,
  persist: boolean,
): Promise<ForegroundStartResult> {
  if (persist) await persistBoardInstance(info);
  const registered = await registerBoardWorkspace(info, home);
  return {
    mode: "reuse",
    info,
    registered,
    report: await describeBoardInstance(info, {
      requestedHome: home,
      hcTerminal: discovery.hcTerminal ?? null,
      source: discovery.source ?? null,
      env,
    }),
  };
}

export async function startBoardForeground(options: BoardStartOptions & { internalServe?: boolean; internalAuto?: boolean }): Promise<ForegroundStartResult> {
  const resolved = resolveBoardOptions(options);
  const { home, host, port, publicUrl, env } = resolved;
  const idleGraceMs = options.idleGraceMs ?? boardIdleGraceMs(env);
  if (!Number.isInteger(idleGraceMs) || idleGraceMs < 0) {
    throw new Error(`Invalid board idle grace "${String(options.idleGraceMs)}": expected a non-negative integer.`);
  }
  const internalAuto = Boolean(options.internalAuto);
  const persistOnReuse = !internalAuto;

  if (!options.internalServe) {
    const discovery = await discoverBoard(home, discoveryOptions(resolved));
    if (discovery.running && discovery.info) {
      return reuseForeground(home, discovery.info, discovery, env, persistOnReuse);
    }
  } else {
    const local = readBoardServerInfo(home);
    if (local && probeBoardHealthSync(local)) {
      return reuseForeground(home, local, { hcTerminal: null, source: "workspace" }, env, persistOnReuse);
    }
  }

  const release = acquireStartLock(home, host, port);
  if (!release) {
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      const local = readBoardServerInfo(home);
      if (local && probeBoardHealthSync(local)) {
        return reuseForeground(home, local, { hcTerminal: null, source: "workspace" }, env, persistOnReuse);
      }
      await sleep(200);
    }
    throw new Error("Another board process holds the start lock and did not become healthy. Inspect .herdr-bots/runtime/board/start.lock.");
  }

  const controller = createBoardServer({
    home, host, port, publicUrl, env: options.env,
    autoShutdown: internalAuto,
    idleGraceMs,
  });
  try {
    const info = await controller.start();
    const hcTerminal = options.internalServe ? null : labelForegroundTerminal(controller, info, options.env);
    return {
      mode: "serve", info, controller, hcTerminal,
      autoShutdown: internalAuto, activeSessions: 0,
    };
  } catch (error) {
    release();
    if ((error as NodeJS.ErrnoException).code === "EADDRINUSE") {
      const deadline = Date.now() + 4000;
      while (Date.now() < deadline) {
        const discovery = await discoverBoard(home, discoveryOptions(resolved));
        if (discovery.running && discovery.info) {
          return reuseForeground(home, discovery.info, discovery, env, persistOnReuse);
        }
        const local = readBoardServerInfo(home);
        if (local && await probeBoardHealth(local)) {
          return reuseForeground(home, local, { hcTerminal: null, source: "workspace" }, env, persistOnReuse);
        }
        await sleep(150);
      }
      throw new Error(`Board port ${host}:${port} is already in use and no healthy board instance was discovered.`);
    }
    throw error;
  }
}

interface HcBoardTerminal {
  address: string;
  name?: string;
  state?: string;
}

function boardHcTerminals(options: HcExecOptions): HcBoardTerminal[] | null {
  const res = hcRun(["ls", "--all", "--json"], { ...options, timeout: 4000 });
  if (res.error || res.status !== 0) return null;
  try {
    const parsed = JSON.parse(res.stdout) as { terminals?: Array<Record<string, unknown>> };
    if (!Array.isArray(parsed.terminals)) return null;
    return parsed.terminals
      .filter(terminal => !String(terminal.address ?? "").includes("/"))
      .map(terminal => ({
        address: String(terminal.address ?? ""),
        name: typeof terminal.name === "string" ? terminal.name : undefined,
        state: typeof terminal.state === "string" ? terminal.state : undefined,
      }));
  } catch {
    return null;
  }
}

function cleanupFinishedBoardTerminals(options: HcExecOptions): void {
  const terminals = boardHcTerminals(options);
  if (!terminals) return;
  for (const terminal of terminals) {
    if (terminal.name !== BOARD_TERMINAL_NAME) continue;
    if (terminal.state === "live") continue;
    hcRun(["rm", terminal.address], { ...options, timeout: 4000 });
  }
}

function boardStartArgs(
  home: string, host: string, port: number, publicUrl: string | null,
  internalAuto: boolean, idleGraceMs: number,
): string[] {
  return [
    cliEntryPath(), "board", "start", "--home", home, "--host", host, "--port", String(port),
    "--public-url", publicUrl ?? "", "--internal-serve",
    ...(internalAuto ? ["--internal-auto"] : []),
    "--internal-idle-grace-ms", String(idleGraceMs),
  ];
}

function hcBackgroundArgs(
  home: string, host: string, port: number, publicUrl: string | null,
  internalAuto: boolean, idleGraceMs: number,
): string[] {
  const args = [
    "run", "--bg", "--json", "--name", BOARD_TERMINAL_NAME, "--cwd", home,
    "--no-parent",
    "--outlive-parent", "--no-notify", "--rm",
    "--label", "kind=board",
    "--label", `board_home=${home}`,
    "--label", `board_port=${port}`,
    "--label", `board_host=${host}`,
  ];
  if (publicUrl) args.push("--label", `board_public_url=${publicUrl}`);
  args.push("--", process.execPath, ...boardStartArgs(home, host, port, publicUrl, internalAuto, idleGraceMs));
  return args;
}

function spawnDetachedBoard(
  home: string, host: string, port: number, publicUrl: string | null,
  env: NodeJS.ProcessEnv, internalAuto: boolean, idleGraceMs: number,
): void {
  const child = spawn(
    process.execPath,
    boardStartArgs(home, host, port, publicUrl, internalAuto, idleGraceMs),
    { detached: true, stdio: "ignore", env },
  );
  child.unref();
}

function registeredWorkspacesSync(info: BoardServerInfo, requestedHome: string): string[] {
  const response = postBoardJsonSync(info, "GET", "/api/workspaces");
  if (response.ok && isRecord(response.data) && Array.isArray(response.data.workspaces)) {
    const list = response.data.workspaces.filter((entry): entry is string => typeof entry === "string");
    if (list.length) return list;
  }
  return [info.home, ...(requestedHome !== info.home ? [requestedHome] : [])];
}

function waitForLocalHealthSync(home: string, timeoutMs = 15000): BoardServerInfo | null {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const local = readBoardServerInfo(home);
    if (local && probeBoardHealthSync(local)) return local;
    sleepSync(150);
  }
  return null;
}

function syncRunningReport(
  info: BoardServerInfo,
  home: string,
  fields: { hcTerminal: string | null; source: string | null; started?: boolean; reused?: boolean; registered?: boolean },
): BoardStatusReport {
  return runningReport(info, home, {
    ...fields,
    ...lifecycleSnapshotSync(info),
    workspaces: registeredWorkspacesSync(info, home),
  });
}

function ensureBoardRunningSyncInternal(options: BoardStartOptions): BoardStatusReport {
  const resolved = resolveBoardOptions(options);
  const { home, host, port, publicUrl, env } = resolved;
  const idleGraceMs = options.idleGraceMs ?? boardIdleGraceMs(env);
  if (!Number.isInteger(idleGraceMs) || idleGraceMs < 0) {
    throw new Error(`Invalid board idle grace "${String(options.idleGraceMs)}": expected a non-negative integer.`);
  }
  const autoManaged = Boolean(options.autoManaged);
  const hcOptions: HcExecOptions = { env };
  const discoverOptions = discoveryOptions(resolved);

  let discovery = discoverBoardSync(home, discoverOptions);
  if (discovery.running && discovery.info) {
    const hcTerminal = discovery.hcTerminal ?? (hcAvailable(hcOptions) ? findBoardHcTerminal(discovery.info, hcOptions) : null);
    if (!autoManaged) persistBoardInstanceSync(discovery.info);
    const registered = registerBoardWorkspaceSync(discovery.info, home);
    return syncRunningReport(discovery.info, home, {
      hcTerminal,
      source: discovery.source ?? null,
      started: false,
      reused: true,
      registered,
    });
  }

  if (hcAvailable(hcOptions)) {
    let lastError = "";
    for (let attempt = 0; attempt < 5; attempt++) {
      cleanupFinishedBoardTerminals(hcOptions);
      const res = hcRun(
        hcBackgroundArgs(home, host, port, publicUrl, autoManaged, idleGraceMs),
        { env, timeout: 15000 },
      );
      if (res.status === 0) {
        const info = waitForLocalHealthSync(home, 15000);
        if (info) {
          discovery = discoverBoardSync(home, discoverOptions);
          const hcTerminal = discovery.hcTerminal ?? findBoardHcTerminal(info, hcOptions);
          const registered = registerBoardWorkspaceSync(info, home);
          return syncRunningReport(info, home, {
            hcTerminal, source: "hc", started: true, reused: false, registered,
          });
        }
        lastError = "board terminal started but did not become healthy";
      } else {
        lastError = `${res.stdout ?? ""}${res.stderr ?? ""}`.trim() || (res.error ? res.error.message : "hc run failed");
      }
      // 竞态：另一工作区可能刚启动了唯一实例，复用并注册当前工作区。
      sleepSync(300);
      discovery = discoverBoardSync(home, discoverOptions);
      if (discovery.running && discovery.info) {
        const hcTerminal = discovery.hcTerminal ?? findBoardHcTerminal(discovery.info, hcOptions);
        if (!autoManaged) persistBoardInstanceSync(discovery.info);
        const registered = registerBoardWorkspaceSync(discovery.info, home);
        return syncRunningReport(discovery.info, home, {
          hcTerminal,
          source: discovery.source ?? null,
          started: false,
          reused: true,
          registered,
        });
      }
    }
    throw new Error(`Failed to start background board via hc: ${lastError}`);
  }

  spawnDetachedBoard(home, host, port, publicUrl, env, autoManaged, idleGraceMs);
  const info = waitForLocalHealthSync(home, 10000);
  if (!info) throw new Error("Board process did not become healthy");
  const registered = registerBoardWorkspaceSync(info, home);
  return syncRunningReport(info, home, { hcTerminal: null, source: "process", started: true, reused: false, registered });
}

export function ensureBoardRunningSync(options: BoardStartOptions): BoardStatusReport {
  return ensureBoardRunningSyncInternal(options);
}

export async function startBoardBackground(options: BoardStartOptions): Promise<BoardStatusReport> {
  return ensureBoardRunningSyncInternal(options);
}

export async function stopBoard(options: BoardStartOptions): Promise<StopBoardResult> {
  const resolved = resolveBoardOptions(options);
  const { home, env } = resolved;
  const hcOptions: HcExecOptions = { env };
  const discovery = await discoverBoard(home, discoveryOptions(resolved));
  let removedServerFile: string | null = null;
  if (!discovery.running || !discovery.info) {
    const stale = discovery.staleServerFile;
    if (stale && existsSync(stale)) {
      rmSync(stale, { force: true });
      removedServerFile = stale;
    }
    cleanupStaleLock(home);
    cleanupFinishedBoardTerminals(hcOptions);
    return {
      stopped: false,
      running: false,
      cleaned: Boolean(removedServerFile),
      hostHome: null,
      pid: null,
      removedServerFile,
    };
  }
  const info = discovery.info;
  const hcTerminal = discovery.hcTerminal ?? (hcAvailable(hcOptions) ? findBoardHcTerminal(info, hcOptions) : null);
  const response = await postBoardJson(info, "POST", "/api/shutdown");
  if (!response.ok && isPidAlive(info.pid)) {
    // 健康探测成功但 API 拒绝/超时：退回到已核实的 PID 优雅终止。
    try { process.kill(info.pid, "SIGTERM"); } catch { /* ignore */ }
  }
  const deadline = Date.now() + (options.stopTimeoutMs ?? 6000);
  let alive = isPidAlive(info.pid);
  while (alive && Date.now() < deadline) {
    await sleep(100);
    alive = isPidAlive(info.pid);
  }
  const healthy = alive ? await probeBoardHealth(info, 800) : false;
  if (alive && healthy) {
    return {
      stopped: false,
      running: true,
      cleaned: false,
      hostHome: info.home,
      pid: info.pid,
      removedServerFile: null,
      error: `Board process ${info.pid} is still running after shutdown; inspect pid ${info.pid} and retry.`,
    };
  }
  const stopped = !alive;
  const local = readBoardServerInfo(info.home);
  if (local && local.pid === info.pid && local.token === info.token) {
    rmSync(boardPaths(info.home).serverFile, { force: true });
    removedServerFile = boardPaths(info.home).serverFile;
  }
  cleanupStaleLock(info.home);
  if (home !== info.home) {
    const stale = boardPaths(home).serverFile;
    if (existsSync(stale)) {
      rmSync(stale, { force: true });
      removedServerFile = stale;
    }
    cleanupStaleLock(home);
  }
  if (hcTerminal) {
    const after = hcRun(["get", hcTerminal, "--json"], hcOptions);
    if (after.status === 0) {
      let detail: Record<string, unknown> = {};
      try { detail = JSON.parse(after.stdout) as Record<string, unknown>; } catch { /* ignore */ }
      const finished = detail.state !== "live" ||
        (detail.name === BOARD_TERMINAL_NAME && typeof detail.pid === "number" && !isPidAlive(detail.pid));
      if (finished) hcRun(["rm", hcTerminal], hcOptions);
    }
  }
  cleanupFinishedBoardTerminals(hcOptions);
  return {
    stopped,
    running: false,
    cleaned: true,
    hostHome: info.home,
    pid: info.pid,
    removedServerFile,
    ...(alive ? { error: `Board process ${info.pid} is no longer healthy but still alive.` } : {}),
  };
}

function cleanupStaleLock(home: string): void {
  const lockFile = boardPaths(home).lockFile;
  try {
    const holder = JSON.parse(readFileSync(lockFile, "utf8")) as { pid?: number; startedAt?: string };
    const started = holder.startedAt ? Date.parse(holder.startedAt) : 0;
    const stale = typeof holder.pid !== "number" || !isPidAlive(holder.pid) ||
      (Number.isFinite(started) && Date.now() - started > 60_000);
    if (stale) rmSync(lockFile, { force: true });
  } catch {
    if (existsSync(lockFile)) {
      try { rmSync(lockFile, { force: true }); } catch { /* ignore */ }
    }
  }
}

export async function boardPlanState(options: {
  home: string;
  enabled: boolean;
  sources?: { file: string; key: string } | null;
  host?: string;
  port?: number;
  publicUrl?: string | null;
  settings?: ResolvedBoardSettings;
  env?: NodeJS.ProcessEnv;
  topLevel?: boolean;
  bg?: boolean;
  reason?: BoardPlanState["reason"];
  herdrTab?: boolean;
}): Promise<BoardPlanState> {
  const env = options.env ?? process.env;
  const settings = options.settings ?? resolveBoardSettings({
    home: options.home,
    env,
    host: options.host,
    port: options.port,
    publicUrl: options.publicUrl,
    publicUrlSpecified: options.publicUrl !== undefined,
    resolveHost: options.enabled,
  });
  const { host, port, publicUrl } = settings;
  const topLevel = options.topLevel ?? true;
  const bg = options.bg ?? false;
  const reason = options.reason ?? "default";
  const herdrTab = topLevel && Boolean(options.herdrTab);
  const callerTabId = herdrTab ? (env.HC_TERMINAL_ID ?? null) : null;
  if (!options.enabled) {
    return {
      enabled: false,
      action: "disabled",
      running: false,
      url: null,
      hostHome: null,
      host,
      port,
      publicUrl,
      sources: options.sources ?? null,
      reason,
      topLevel,
      mount: null,
      parent: null,
      attach: false,
      attachCommand: null,
      boardParent: null,
      link: null,
    };
  }
  const hcOk = hcAvailable({ env });
  const link = herdrTab && !bg && callerTabId && hcOk
    ? { name: boardLinkTerminalName(callerTabId, { env }), parent: callerTabId }
    : null;
  const mountFor = (boardTerminal: string | null | undefined, reused: boolean) => {
    if (herdrTab) {
      // herdr-app Tab 顶层的 Bot 直接以当前 Tab 为根，看板也挂到同一 Tab。
      return { mount: "agent" as const, parent: callerTabId };
    }
    if (topLevel) {
      if (!hcOk) return { mount: null as BoardPlanState["mount"], parent: null as string | null };
      // 复用不经 hc 启动的前台看板时没有可挂载的 hc 终端 ID，预览与执行都按直跑回退。
      if (reused && !boardTerminal) return { mount: null as BoardPlanState["mount"], parent: null as string | null };
      return { mount: "board" as const, parent: boardTerminal ?? BOARD_TERMINAL_NAME };
    }
    return { mount: hcOk ? "agent" as const : null, parent: hcOk ? (env.HC_TERMINAL_ID ?? null) : null };
  };
  const discovery = await discoverBoard(options.home, { env, host, port, publicUrl });
  if (discovery.running && discovery.info) {
    const hcTerminal = discovery.hcTerminal ?? (hcOk ? findBoardHcTerminal(discovery.info, { env }) : null);
    const { mount, parent } = mountFor(hcTerminal, true);
    const attach = topLevel && !herdrTab && !bg && hcOk && hcTerminal !== null;
    return {
      enabled: true,
      action: "reuse",
      running: true,
      url: baseUrlFor(discovery.info.host, discovery.info.port, discovery.info.publicUrl),
      hostHome: discovery.info.home,
      host: discovery.info.host,
      port: discovery.info.port,
      publicUrl: discovery.info.publicUrl,
      pid: discovery.info.pid,
      hcTerminal,
      source: discovery.source ?? undefined,
      sources: options.sources ?? null,
      reason,
      topLevel,
      mount,
      parent,
      attach,
      attachCommand: attach ? "hc attach --history 200 <id>" : null,
      boardParent: null,
      link,
    };
  }
  const attach = topLevel && !herdrTab && !bg && hcOk;
  const { mount, parent } = mountFor(null, false);
  return {
    enabled: true,
    action: "will-start",
    running: false,
    url: null,
    hostHome: null,
    host,
    port,
    publicUrl,
    sources: options.sources ?? null,
    reason,
    topLevel,
    mount,
    parent,
    attach,
    attachCommand: attach ? "hc attach --history 200 <id>" : null,
    boardParent: null,
    link,
  };
}
