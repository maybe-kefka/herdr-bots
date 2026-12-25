// 看板挂载与生命周期计划状态。
import { BOARD_TERMINAL_NAME, baseUrlFor, discoverBoard, findBoardHcTerminal } from "../store/index.js";
import { hcAvailable } from "../hc/cli.js";
import type { BoardPlanState } from "../../types.js";
import { resolveBoardSettings, type ResolvedBoardSettings } from "../../config/board-config.js";
import { boardLinkTerminalName } from "./board-link.js";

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
