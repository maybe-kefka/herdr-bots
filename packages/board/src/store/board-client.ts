import { resolveBoardSettings, type ResolvedBoardSettings } from "../config/board-config.js";
import type { BoardPlanState } from "../types.js";
import { hcAvailable } from "@herdr-bots/hc/cli";
import {
  baseUrlFor, detectHerdrTabId, discoverBoard, discoverBoardSync, findBoardHcTerminal, postBoardJson, postBoardJsonSync,
  readBoardServerInfo, type BoardDiscoveryOptions,
} from "./discovery.js";
import type { BoardDiscovery, BoardServerInfo, BoardSessionLeasePayload } from "./types.js";

export * from "./discovery.js";
export type { BoardDiscovery, BoardServerInfo, BoardSessionLeasePayload } from "./types.js";

export interface BoardProbeOptions extends BoardDiscoveryOptions {
  enabled?: boolean;
}

export interface BoardPreviewOptions extends BoardProbeOptions {
  home: string;
  settings?: ResolvedBoardSettings;
  sources?: BoardPlanState["sources"];
  reason?: BoardPlanState["reason"];
  topLevel?: boolean;
  bg?: boolean;
  herdrTab?: boolean;
}

type Detached = {
  running: false;
  url: null;
  hostHome: null;
  mount: null;
  parent: null;
  attach: false;
  attachCommand: null;
};

export type BoardPreview = Omit<BoardPlanState, "action"> & (
  | (Detached & { action: "disabled"; enabled: false })
  | (Detached & { action: "offline"; enabled: true })
  | { action: "reuse"; enabled: true; running: true; url: string; hostHome: string; pid: number }
);

async function discover(home: string, options: BoardProbeOptions = {}): Promise<BoardDiscovery> {
  return options.enabled === false ? { running: false } : discoverBoard(home, options);
}

function discoverSync(home: string, options: BoardProbeOptions = {}): BoardDiscovery {
  return options.enabled === false ? { running: false } : discoverBoardSync(home, options);
}

async function preview(options: BoardPreviewOptions): Promise<BoardPreview> {
  const enabled = options.enabled !== false;
  const { home, env = process.env } = options;
  const settings = options.settings ?? resolveBoardSettings({
    home, env, host: options.host, port: options.port, publicUrl: options.publicUrl, resolveHost: enabled,
  });
  const discovery = await discover(home, { ...settings, enabled, env, timeout: options.timeout });
  return boardPreviewFromDiscovery({ ...options, settings }, discovery);
}

export function boardPreviewFromDiscovery(
  options: BoardPreviewOptions & { settings: ResolvedBoardSettings },
  discovery: BoardDiscovery,
): BoardPreview {
  const { env = process.env, settings: { host, port, publicUrl } } = options;
  const plan = {
    running: false, url: null, hostHome: null,
    host, port, publicUrl, sources: options.sources ?? null, reason: options.reason ?? "default",
    topLevel: options.topLevel ?? true, mount: null, parent: null, attach: false,
    attachCommand: null,
  } as const;
  if (options.enabled === false) return { ...plan, enabled: false, action: "disabled" };
  const { info, source, hcTerminal: terminal } = discovery;
  if (!info) return { ...plan, enabled: true, action: "offline" };

  const hcTerminal = terminal ?? (source === "workspace" ? findBoardHcTerminal(info, { env }) : null);
  const herdrTab = plan.topLevel && (options.herdrTab ?? Boolean(detectHerdrTabId(env)));
  const useBoardTerminal = plan.topLevel && !herdrTab;
  const parent = useBoardTerminal ? hcTerminal
    : env.HC_TERMINAL_ID && hcAvailable({ env }) ? env.HC_TERMINAL_ID : null;
  const mount = parent ? (useBoardTerminal ? "board" : "agent") : null;
  const attach = mount === "board" && !options.bg;
  return {
    ...plan, enabled: true, action: "reuse", running: true, source, hcTerminal,
    url: baseUrlFor(info.host, info.port, info.publicUrl), hostHome: info.home,
    host: info.host, port: info.port, publicUrl: info.publicUrl, pid: info.pid,
    mount, parent, attach, attachCommand: attach ? "hc attach --history 200 <id>" : null,
  };
}

export function resolveBoardTarget(target: BoardServerInfo | string): BoardServerInfo | null {
  if (typeof target !== "string") return target;
  return readBoardServerInfo(target);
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

export async function registerBoardWorkspace(info: BoardServerInfo, home: string): Promise<boolean> {
  const result = await postBoardJson(info, "POST", "/api/workspaces/register", { home });
  return result.ok;
}

export function registerBoardWorkspaceSync(info: BoardServerInfo, home: string): boolean {
  const result = postBoardJsonSync(info, "POST", "/api/workspaces/register", { home });
  return result.ok;
}

export interface BoardBridge {
  preview: typeof preview;
  discover: typeof discover;
  discoverSync: typeof discoverSync;
  register: typeof registerBoardWorkspace;
  registerSync: typeof registerBoardWorkspaceSync;
  acquire: typeof acquireBoardSessionSync;
  release: typeof releaseBoardSessionSync;
  request: typeof postBoardJson;
}

export const boardBridge: BoardBridge = {
  preview, discover, discoverSync,
  register: registerBoardWorkspace, registerSync: registerBoardWorkspaceSync,
  acquire: acquireBoardSessionSync, release: releaseBoardSessionSync, request: postBoardJson,
};
