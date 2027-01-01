// 看板后台启动与复用（hc 后台终端或 detached 进程）。
import { spawn } from "node:child_process";
import { isRecord } from "@herdr-bots/protocol";
import { discoverBoardSync, findBoardHcTerminal, postBoardJsonSync, probeBoardHealthSync, readBoardServerInfo } from "../client/discovery.js";
import { BOARD_TERMINAL_NAME, type BoardServerInfo } from "../client/types.js";
import { hcAvailable, hcRun, type HcExecOptions } from "@herdr-bots/hc/cli";
import { runtimeEntries } from "../config/runtime-entries.js";
import { assertBoardHealthSync, discoveryOptions, lifecycleSnapshotSync, resolveBoardOptions, sleepSync, type ResolvedBoardOptions } from "./helpers.js";
import { registerBoardWorkspaceSync, runningReport } from "./status.js";
import type { BoardStartOptions, BoardStatusReport } from "./types.js";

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

export function cleanupFinishedBoardTerminals(options: HcExecOptions): void {
  const terminals = boardHcTerminals(options);
  if (!terminals) return;
  for (const terminal of terminals) {
    if (terminal.name !== BOARD_TERMINAL_NAME) continue;
    if (terminal.state === "live") continue;
    hcRun(["rm", terminal.address], { ...options, timeout: 4000 });
  }
}

function boardStartArgs(options: ResolvedBoardOptions & { callerPath?: string }): string[] {
  const { home, host, port, publicUrl, callerPath } = options;
  return [
    runtimeEntries().boardEntry, "start", "--home", home, "--host", host, "--port", String(port),
    "--public-url", publicUrl ?? "", "--internal-serve",
    ...(options.apiOnly ? ["--api-only"] : []),
    ...(options.allowOrigin ? ["--allow-origin", options.allowOrigin] : []),
    ...(callerPath ? ["--internal-path", callerPath] : []),
  ];
}

export function boardForwardedPath(env: NodeJS.ProcessEnv): string | undefined {
  const pathValue = env.PATH ?? env.Path;
  return typeof pathValue === "string" && pathValue.length > 0 ? pathValue : undefined;
}

export function hcBackgroundArgs(options: ResolvedBoardOptions): string[] {
  const { home, host, port, publicUrl, env } = options;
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
  args.push("--", process.execPath, ...boardStartArgs({ ...options, callerPath: boardForwardedPath(env) }));
  return args;
}

function spawnDetachedBoard(options: ResolvedBoardOptions): void {
  const child = spawn(process.execPath, boardStartArgs(options), { detached: true, stdio: "ignore", env: options.env });
  child.unref();
}

function registeredWorkspacesSync(info: BoardServerInfo, requestedHome: string): {
  workspaces: string[];
  defaultWorkspace?: string;
  defaultWorkspaceSource?: "host" | "config" | "board";
  defaultWorkspaceError?: string | null;
} {
  const response = postBoardJsonSync(info, "GET", "/api/workspaces");
  if (response.ok && isRecord(response.data) && Array.isArray(response.data.workspaces)) {
    const list = response.data.workspaces.filter((entry): entry is string => typeof entry === "string");
    const source = response.data.defaultWorkspaceSource;
    return {
      workspaces: list.length ? list : [info.home, ...(requestedHome !== info.home ? [requestedHome] : [])],
      ...(typeof response.data.defaultWorkspace === "string" ? { defaultWorkspace: response.data.defaultWorkspace } : {}),
      ...(source === "host" || source === "config" || source === "board" ? { defaultWorkspaceSource: source } : {}),
      ...(typeof response.data.defaultWorkspaceError === "string"
        ? { defaultWorkspaceError: response.data.defaultWorkspaceError }
        : response.data.defaultWorkspaceError === null ? { defaultWorkspaceError: null } : {}),
    };
  }
  return { workspaces: [info.home, ...(requestedHome !== info.home ? [requestedHome] : [])] };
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
  const workspaceFields = registeredWorkspacesSync(info, home);
  return runningReport(info, home, {
    ...fields,
    ...lifecycleSnapshotSync(info),
    ...workspaceFields,
  });
}

export async function startBoardBackground(options: BoardStartOptions): Promise<BoardStatusReport> {
  const resolved = resolveBoardOptions(options);
  const { home, env } = resolved;
  const hcOptions: HcExecOptions = { env };
  const discoverOptions = discoveryOptions(resolved);

  let discovery = discoverBoardSync(home, discoverOptions);
  if (discovery.running && discovery.info) {
    assertBoardHealthSync(discovery.info);
    const hcTerminal = discovery.hcTerminal ?? (hcAvailable(hcOptions) ? findBoardHcTerminal(discovery.info, hcOptions) : null);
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
        hcBackgroundArgs(resolved),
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
        assertBoardHealthSync(discovery.info);
        const hcTerminal = discovery.hcTerminal ?? findBoardHcTerminal(discovery.info, hcOptions);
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

  spawnDetachedBoard(resolved);
  const info = waitForLocalHealthSync(home, 10000);
  if (!info) throw new Error("Board process did not become healthy");
  const registered = registerBoardWorkspaceSync(info, home);
  return syncRunningReport(info, home, { hcTerminal: null, source: "process", started: true, reused: false, registered });
}
