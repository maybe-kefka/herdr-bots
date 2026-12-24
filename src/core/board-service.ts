import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import {
  BOARD_TERMINAL_NAME, DEFAULT_BOARD_HOST, DEFAULT_BOARD_PORT, baseUrlFor, boardPaths, cliEntryPath,
  discoverBoard, discoverBoardSync, findBoardHcTerminal, hcAvailable, hcRun, isPidAlive, isRecord, postBoardJson,
  postBoardJsonSync, probeBoardHealthSync, readBoardServerInfo, tokenUrlFor, type BoardPlanState,
  type BoardServerInfo, type HcExecOptions,
} from "./board.js";
import { createBoardServer, type BoardServerController } from "./board-server.js";

export interface BoardStartOptions {
  home: string;
  host?: string;
  port?: number;
  publicUrl?: string | null;
  env?: NodeJS.ProcessEnv;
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
  started?: boolean;
  reused?: boolean;
  registered?: boolean;
  staleServerFile?: string | null;
}

function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolvePromise => setTimeout(resolvePromise, ms));
}

function validatePort(port: number): number {
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error(`Invalid board port ${port}`);
  return port;
}

export async function describeBoardInstance(
  info: BoardServerInfo,
  options: { requestedHome: string; hcTerminal?: string | null; source?: string | null; env?: NodeJS.ProcessEnv } = { requestedHome: info.home },
): Promise<BoardStatusReport> {
  const hcTerminal = options.hcTerminal ?? findBoardHcTerminal(info, { env: options.env });
  let workspaces = [info.home];
  const result = await postBoardJson(info, "GET", "/api/workspaces");
  if (result.ok && result.data && typeof result.data === "object" && Array.isArray((result.data as { workspaces?: unknown }).workspaces)) {
    workspaces = ((result.data as { workspaces: unknown[] }).workspaces).filter((item): item is string => typeof item === "string");
  }
  return {
    running: true,
    url: info.url,
    openUrl: tokenUrlFor(info),
    pid: info.pid,
    hcTerminal,
    hostHome: info.home,
    home: options.requestedHome,
    host: info.host,
    port: info.port,
    publicUrl: info.publicUrl,
    workspaces,
    source: options.source ?? null,
  };
}

export async function boardStatus(options: BoardStartOptions): Promise<BoardStatusReport> {
  const home = options.home;
  const discovery = await discoverBoard(home, { env: options.env });
  if (!discovery.running || !discovery.info) {
    return {
      running: false,
      url: null,
      openUrl: null,
      pid: null,
      hcTerminal: null,
      hostHome: null,
      home,
      host: options.host ?? DEFAULT_BOARD_HOST,
      port: validatePort(options.port ?? DEFAULT_BOARD_PORT),
      publicUrl: options.publicUrl ?? null,
      workspaces: [],
      source: null,
      staleServerFile: discovery.staleServerFile ?? null,
    };
  }
  return describeBoardInstance(discovery.info, {
    requestedHome: home,
    hcTerminal: discovery.hcTerminal ?? null,
    source: discovery.source ?? null,
    env: options.env,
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
}

function acquireStartLock(home: string, host: string, port: number): (() => void) | null {
  const paths = boardPaths(home);
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const payload = {
        pid: process.pid,
        host,
        port,
        startedAt: new Date().toISOString(),
      };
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

export async function startBoardForeground(options: BoardStartOptions & { internalServe?: boolean }): Promise<ForegroundStartResult> {
  const home = options.home;
  const host = options.host ?? DEFAULT_BOARD_HOST;
  const port = validatePort(options.port ?? DEFAULT_BOARD_PORT);
  const publicUrl = options.publicUrl ?? null;

  if (!options.internalServe) {
    const discovery = await discoverBoard(home, { env: options.env });
    if (discovery.running && discovery.info) {
      const registered = await registerBoardWorkspace(discovery.info, home);
      return {
        mode: "reuse",
        info: discovery.info,
        report: await describeBoardInstance(discovery.info, {
          requestedHome: home,
          hcTerminal: discovery.hcTerminal ?? null,
          source: discovery.source ?? null,
          env: options.env,
        }),
      };
    }
  } else {
    const local = readBoardServerInfo(home);
    if (local && probeBoardHealthSync(local)) {
      return {
        mode: "reuse",
        info: local,
        report: await describeBoardInstance(local, { requestedHome: home, env: options.env }),
      };
    }
  }

  const release = acquireStartLock(home, host, port);
  if (!release) {
    // Another process is starting the same workspace; wait for its health endpoint.
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      const local = readBoardServerInfo(home);
      if (local && probeBoardHealthSync(local)) {
        return {
          mode: "reuse",
          info: local,
          report: await describeBoardInstance(local, { requestedHome: home, env: options.env }),
        };
      }
      await sleep(200);
    }
    throw new Error("Another board process holds the start lock and did not become healthy. Inspect .herdr-bots/runtime/board/start.lock.");
  }

  const controller = createBoardServer({
    home,
    host,
    port,
    publicUrl,
    env: options.env,
  });
  try {
    const info = await controller.start();
    return { mode: "serve", info, controller };
  } catch (error) {
    release();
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

function hcBackgroundArgs(home: string, host: string, port: number, publicUrl: string | null): string[] {
  const args = [
    "run",
    "--bg",
    "--json",
    "--name",
    BOARD_TERMINAL_NAME,
    "--cwd",
    home,
    "--no-parent",
    "--no-notify",
    "--outlive-parent",
    "--rm",
    "--label",
    "kind=board",
    "--label",
    `board_home=${home}`,
    "--label",
    `board_port=${port}`,
    "--label",
    `board_host=${host}`,
  ];
  if (publicUrl) args.push("--label", `board_public_url=${publicUrl}`);
  args.push(
    "--",
    process.execPath,
    cliEntryPath(),
    "board",
    "start",
    "--home",
    home,
    "--host",
    host,
    "--port",
    String(port),
    ...(publicUrl ? ["--public-url", publicUrl] : []),
    "--internal-serve",
  );
  return args;
}

function spawnDetachedBoard(home: string, host: string, port: number, publicUrl: string | null, env: NodeJS.ProcessEnv): void {
  const args = [
    cliEntryPath(),
    "board",
    "start",
    "--home",
    home,
    "--host",
    host,
    "--port",
    String(port),
    ...(publicUrl ? ["--public-url", publicUrl] : []),
    "--internal-serve",
  ];
  const child = spawn(process.execPath, args, {
    detached: true,
    stdio: "ignore",
    env,
  });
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

function ensureBoardRunningSyncInternal(options: BoardStartOptions): BoardStatusReport {
  const home = options.home;
  const env = options.env ?? process.env;
  const hcOptions: HcExecOptions = { env };
  const host = options.host ?? DEFAULT_BOARD_HOST;
  const port = validatePort(options.port ?? DEFAULT_BOARD_PORT);
  const publicUrl = options.publicUrl ?? null;

  let discovery = discoverBoardSync(home, hcOptions);
  if (discovery.running && discovery.info) {
    const registered = registerBoardWorkspaceSync(discovery.info, home);
    return {
      running: true,
      url: discovery.info.url,
      openUrl: tokenUrlFor(discovery.info),
      pid: discovery.info.pid,
      hcTerminal: discovery.hcTerminal ?? null,
      hostHome: discovery.info.home,
      home,
      host: discovery.info.host,
      port: discovery.info.port,
      publicUrl: discovery.info.publicUrl,
      workspaces: registeredWorkspacesSync(discovery.info, home),
      source: discovery.source ?? null,
      started: false,
      reused: true,
      registered,
    };
  }

  const hasHc = hcAvailable(hcOptions);
  if (hasHc) {
    let lastError = "";
    for (let attempt = 0; attempt < 5; attempt++) {
      cleanupFinishedBoardTerminals(hcOptions);
      const res = hcRun(hcBackgroundArgs(home, host, port, publicUrl), { env, timeout: 15000 });
      if (res.status === 0) {
        const info = waitForLocalHealthSync(home, 15000);
        if (info) {
          discovery = discoverBoardSync(home, hcOptions);
          const hcTerminal = discovery.hcTerminal ?? findBoardHcTerminal(info, hcOptions);
          const registered = registerBoardWorkspaceSync(info, home);
          return {
            running: true,
            url: info.url,
            openUrl: tokenUrlFor(info),
            pid: info.pid,
            hcTerminal,
            hostHome: info.home,
            home,
            host: info.host,
            port: info.port,
            publicUrl: info.publicUrl,
            workspaces: registeredWorkspacesSync(info, home),
            source: "hc",
            started: true,
            reused: false,
            registered,
          };
        }
        lastError = "board terminal started but did not become healthy";
      } else {
        lastError = `${res.stdout ?? ""}${res.stderr ?? ""}`.trim() || (res.error ? res.error.message : "hc run failed");
      }
      // 竞态：另一工作区可能刚启动了唯一实例，复用并注册当前工作区。
      sleepSync(300);
      discovery = discoverBoardSync(home, hcOptions);
      if (discovery.running && discovery.info) {
        const registered = registerBoardWorkspaceSync(discovery.info, home);
        return {
          running: true,
          url: discovery.info.url,
          openUrl: tokenUrlFor(discovery.info),
          pid: discovery.info.pid,
          hcTerminal: discovery.hcTerminal ?? null,
          hostHome: discovery.info.home,
          home,
          host: discovery.info.host,
          port: discovery.info.port,
          publicUrl: discovery.info.publicUrl,
          workspaces: registeredWorkspacesSync(discovery.info, home),
          source: discovery.source ?? null,
          started: false,
          reused: true,
          registered,
        };
      }
    }
    throw new Error(`Failed to start background board via hc: ${lastError}`);
  }

  spawnDetachedBoard(home, host, port, publicUrl, env);
  const info = waitForLocalHealthSync(home, 10000);
  if (!info) throw new Error("Board process did not become healthy");
  const registered = registerBoardWorkspaceSync(info, home);
  return {
    running: true,
    url: info.url,
    openUrl: tokenUrlFor(info),
    pid: info.pid,
    hcTerminal: null,
    hostHome: info.home,
    home,
    host: info.host,
    port: info.port,
    publicUrl: info.publicUrl,
    workspaces: registeredWorkspacesSync(info, home),
    source: "process",
    started: true,
    reused: false,
    registered,
  };
}

export function ensureBoardRunningSync(options: BoardStartOptions): BoardStatusReport {
  return ensureBoardRunningSyncInternal(options);
}

export async function startBoardBackground(options: BoardStartOptions): Promise<BoardStatusReport> {
  return ensureBoardRunningSyncInternal(options);
}

export async function ensureBoardRunning(options: BoardStartOptions): Promise<BoardStatusReport> {
  return startBoardBackground(options);
}

export async function stopBoard(options: BoardStartOptions): Promise<{
  stopped: boolean;
  running: boolean;
  cleaned: boolean;
  hostHome: string | null;
  pid: number | null;
  removedServerFile: string | null;
}> {
  const home = options.home;
  const env = options.env ?? process.env;
  const hcOptions: HcExecOptions = { env };
  const discovery = await discoverBoard(home, hcOptions);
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
  const response = await postBoardJson(info, "POST", "/api/shutdown");
  let stopped = response.ok;
  if (!stopped) {
    // 健康探测成功但 API 拒绝/超时：退回到已核实的 PID 优雅终止。
    if (isPidAlive(info.pid)) {
      try { process.kill(info.pid, "SIGTERM"); stopped = true; } catch { /* ignore */ }
    }
  }
  const deadline = Date.now() + 6000;
  while (Date.now() < deadline) {
    if (!isPidAlive(info.pid)) break;
    const local = readBoardServerInfo(info.home);
    if (!local) break;
    await sleep(150);
  }
  const local = readBoardServerInfo(info.home);
  if (local && local.pid === info.pid && local.token === info.token) {
    rmSync(boardPaths(info.home).serverFile, { force: true });
    removedServerFile = boardPaths(info.home).serverFile;
  }
  if (discovery.hcTerminal) {
    const after = hcRun(["get", discovery.hcTerminal, "--json"], hcOptions);
    if (after.status === 0) {
      hcRun(["rm", discovery.hcTerminal], hcOptions);
    }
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
  cleanupFinishedBoardTerminals(hcOptions);
  return {
    stopped,
    running: false,
    cleaned: true,
    hostHome: info.home,
    pid: info.pid,
    removedServerFile,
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

export function boardPlanStateSync(options: {
  home: string;
  enabled: boolean;
  sources?: { file: string; key: string } | null;
  host?: string;
  port?: number;
  env?: NodeJS.ProcessEnv;
}): BoardPlanState {
  const host = options.host ?? DEFAULT_BOARD_HOST;
  const port = validatePort(options.port ?? DEFAULT_BOARD_PORT);
  if (!options.enabled) {
    return {
      enabled: false,
      action: "disabled",
      running: false,
      url: null,
      hostHome: null,
      host,
      port,
      sources: options.sources ?? null,
    };
  }
  const discovery = discoverBoardSync(options.home, { env: options.env ?? process.env });
  if (discovery.running && discovery.info) {
    return {
      enabled: true,
      action: "reuse",
      running: true,
      url: baseUrlFor(discovery.info.host, discovery.info.port, discovery.info.publicUrl),
      hostHome: discovery.info.home,
      host: discovery.info.host,
      port: discovery.info.port,
      pid: discovery.info.pid,
      hcTerminal: discovery.hcTerminal ?? null,
      source: discovery.source ?? undefined,
      sources: options.sources ?? null,
    };
  }
  return {
    enabled: true,
    action: "will-start",
    running: false,
    url: null,
    hostHome: null,
    host,
    port,
    sources: options.sources ?? null,
  };
}

export async function boardPlanState(options: {
  home: string;
  enabled: boolean;
  sources?: { file: string; key: string } | null;
  host?: string;
  port?: number;
  env?: NodeJS.ProcessEnv;
}): Promise<BoardPlanState> {
  const host = options.host ?? DEFAULT_BOARD_HOST;
  const port = validatePort(options.port ?? DEFAULT_BOARD_PORT);
  if (!options.enabled) {
    return {
      enabled: false,
      action: "disabled",
      running: false,
      url: null,
      hostHome: null,
      host,
      port,
      sources: options.sources ?? null,
    };
  }
  const discovery = await discoverBoard(options.home, { env: options.env ?? process.env });
  if (discovery.running && discovery.info) {
    return {
      enabled: true,
      action: "reuse",
      running: true,
      url: baseUrlFor(discovery.info.host, discovery.info.port, discovery.info.publicUrl),
      hostHome: discovery.info.home,
      host: discovery.info.host,
      port: discovery.info.port,
      pid: discovery.info.pid,
      hcTerminal: discovery.hcTerminal ?? null,
      source: discovery.source ?? undefined,
      sources: options.sources ?? null,
    };
  }
  return {
    enabled: true,
    action: "will-start",
    running: false,
    url: null,
    hostHome: null,
    host,
    port,
    sources: options.sources ?? null,
  };
}

export function boardEntryExists(): boolean {
  return existsSync(cliEntryPath());
}
