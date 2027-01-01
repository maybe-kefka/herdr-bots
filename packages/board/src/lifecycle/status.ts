import { isRecord } from "@herdr-bots/protocol";
import { discoverBoard, findBoardHcTerminal, postBoardJson, tokenUrlFor } from "../client/discovery.js";
import type { BoardServerInfo } from "../client/types.js";
import type { BoardStartOptions, BoardStatusReport } from "./types.js";
import { assertBoardHealth, discoveryOptions, lifecycleFromHealth, resolveBoardOptions } from "./helpers.js";

export {
  acquireBoardSessionSync, releaseBoardSessionSync, registerBoardWorkspace, registerBoardWorkspaceSync,
} from "../client/board-client.js";

export function runningReport(
  info: BoardServerInfo,
  requestedHome: string,
  fields: {
    workspaces: string[];
    defaultWorkspace?: string | null;
    defaultWorkspaceSource?: "host" | "config" | "board";
    defaultWorkspaceError?: string | null;
    hcTerminal: string | null;
    source: string | null;
    webEnabled?: boolean;
    activeSessions?: number;
    staleBuild?: boolean;
    started?: boolean;
    reused?: boolean;
    registered?: boolean;
  },
): BoardStatusReport {
  return {
    running: true,
    url: info.url,
    openUrl: fields.webEnabled === false ? null : tokenUrlFor(info),
    pid: info.pid,
    hcTerminal: fields.hcTerminal,
    hostHome: info.home,
    home: requestedHome,
    host: info.host,
    port: info.port,
    publicUrl: info.publicUrl,
    workspaces: fields.workspaces,
    ...(fields.defaultWorkspace !== undefined ? { defaultWorkspace: fields.defaultWorkspace } : {}),
    ...(fields.defaultWorkspaceSource !== undefined ? { defaultWorkspaceSource: fields.defaultWorkspaceSource } : {}),
    ...(fields.defaultWorkspaceError !== undefined ? { defaultWorkspaceError: fields.defaultWorkspaceError } : {}),
    source: fields.source,
    activeSessions: fields.activeSessions ?? 0,
    ...(fields.staleBuild !== undefined ? { staleBuild: fields.staleBuild } : {}),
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
  await assertBoardHealth(info);
  let workspaces = [info.home];
  let defaultWorkspace: string | undefined;
  let defaultWorkspaceSource: "host" | "config" | "board" | undefined;
  let defaultWorkspaceError: string | null | undefined;
  const result = await postBoardJson(info, "GET", "/api/workspaces");
  if (result.ok && isRecord(result.data) && Array.isArray(result.data.workspaces)) {
    workspaces = result.data.workspaces.filter((item): item is string => typeof item === "string");
    if (typeof result.data.defaultWorkspace === "string") defaultWorkspace = result.data.defaultWorkspace;
    if (result.data.defaultWorkspaceSource === "host" || result.data.defaultWorkspaceSource === "config" || result.data.defaultWorkspaceSource === "board") {
      defaultWorkspaceSource = result.data.defaultWorkspaceSource;
    }
    if (typeof result.data.defaultWorkspaceError === "string") defaultWorkspaceError = result.data.defaultWorkspaceError;
    else if (result.data.defaultWorkspaceError === null) defaultWorkspaceError = null;
  }
  const health = await postBoardJson(info, "GET", "/api/health");
  const lifecycle = health.ok ? lifecycleFromHealth(health.data) : { activeSessions: 0 };
  return runningReport(info, options.requestedHome, {
    workspaces,
    ...(defaultWorkspace !== undefined ? { defaultWorkspace } : {}),
    ...(defaultWorkspaceSource !== undefined ? { defaultWorkspaceSource } : {}),
    ...(defaultWorkspaceError !== undefined ? { defaultWorkspaceError } : {}),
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
