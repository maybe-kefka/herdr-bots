import { createHash } from "node:crypto";
import { baseUrlFor, isPidAlive, isRecord, postBoardJson, postBoardJsonSync, probeBoardHealth, readBoardServerInfo, tokenUrlFor, type BoardServerInfo } from "../store/index.js";
import { hcGetTerminal, hcRun, type HcExecOptions } from "../hc/cli.js";
import { cliEntryPath } from "../../workspace/paths.js";
import { shouldUsePlainTui } from "../tui/mode.js";
import { sleep } from "./helpers.js";
import type { BoardTui } from "../tui/index.js";

export interface BoardLinkPlanState {
  name: string;
  parent: string;
}

export interface BoardLinkSpawnOptions {
  name?: string;
  tabId: string;
  home: string;
  hostHome: string;
  boardUrl: string;
  bot: string | null;
  sessionId: string;
  env?: NodeJS.ProcessEnv;
  cliEntry?: string;
  nodePath?: string;
}

export interface BoardLinkSpawnResult {
  id: string;
  name: string;
  sessionId: string;
  hostHome: string;
}

export interface BoardLinkModeOptions {
  home: string;
  hostHome: string;
  sessionId: string;
  bot: string | null;
  parentTab?: string | null;
  env?: NodeJS.ProcessEnv;
  pollMs?: number;
  maxMisses?: number;
}

export interface BoardLinkTerminateOptions {
  env?: NodeJS.ProcessEnv;
  graceMs?: number;
}

function positiveInteger(raw: string | undefined, fallback: number, name: string): number {
  if (raw === undefined || raw.trim() === "") return fallback;
  const trimmed = raw.trim();
  const value = Number(trimmed);
  if (!/^\d+$/.test(trimmed) || !Number.isInteger(value) || value < 1) {
    throw new Error(`Invalid ${name} "${raw}": expected a positive integer.`);
  }
  return value;
}

function sanitizeNamePart(tabId: string): string {
  return tabId.toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^[^a-z0-9]+/, "") || "tab";
}

export function boardLinkBaseName(tabId: string): string {
  const cleaned = sanitizeNamePart(tabId);
  const base = `bots-board-${cleaned}`;
  if (base.length <= 32) return base;
  const hash = createHash("sha256").update(tabId).digest("hex").slice(0, 8);
  return `${base.slice(0, 23)}-${hash}`;
}

function liveTerminalNames(options: HcExecOptions): Set<string> {
  const names = new Set<string>();
  const res = hcRun(["ls", "--all", "--json"], { ...options, timeout: 4000 });
  if (res.error || res.status !== 0) return names;
  try {
    const parsed = JSON.parse(res.stdout) as { terminals?: Array<Record<string, unknown>> };
    if (!Array.isArray(parsed.terminals)) return names;
    for (const terminal of parsed.terminals) {
      if (!isRecord(terminal)) continue;
      if (typeof terminal.name !== "string" || !terminal.name) continue;
      if (String(terminal.state ?? "live") !== "live") continue;
      names.add(terminal.name);
    }
  } catch {
    /* keep empty set and fall back to the base name */
  }
  return names;
}

export function boardLinkTerminalName(tabId: string, options: { env?: NodeJS.ProcessEnv } = {}): string {
  const base = boardLinkBaseName(tabId);
  const live = liveTerminalNames({ env: options.env });
  if (!live.has(base)) return base;
  for (let index = 2; index < 10_000; index++) {
    const suffix = `-${index}`;
    const candidate = `${base.slice(0, 32 - suffix.length)}${suffix}`;
    if (!live.has(candidate)) return candidate;
  }
  const hash = createHash("sha256").update(`${tabId}:${Date.now()}`).digest("hex").slice(0, 6);
  return `${base.slice(0, 25)}-${hash}`;
}

export function buildBoardLinkHcArgs(options: BoardLinkSpawnOptions): string[] {
  const entry = options.cliEntry ?? cliEntryPath();
  const node = options.nodePath ?? process.execPath;
  const name = options.name ?? boardLinkBaseName(options.tabId);
  const args = [
    "run", "--bg", "--json", "--name", name,
    "--cwd", options.home,
    "--parent", options.tabId, "--no-notify", "--rm",
    "--label", "kind=board-link",
    "--label", `board_home=${options.hostHome}`,
    "--label", `board_url=${options.boardUrl}`,
    "--label", `session_id=${options.sessionId}`,
    "--label", `parent_tab=${options.tabId}`,
    "--", node, entry,
    "board", "--internal-link",
    "--home", options.home,
    "--internal-board-home", options.hostHome,
    "--internal-session-id", options.sessionId,
    "--internal-parent-tab", options.tabId,
  ];
  if (options.bot) args.push("--internal-bot", options.bot);
  return args;
}

function parseHcAddress(stdout: string): string | null {
  const lines = stdout.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  for (const candidate of [...lines.reverse(), stdout]) {
    try {
      const parsed = JSON.parse(candidate) as Record<string, unknown>;
      if (isRecord(parsed) && typeof parsed.address === "string" && parsed.address) return parsed.address;
      if (isRecord(parsed) && typeof parsed.id === "string" && parsed.id) return parsed.id;
    } catch {
      /* try next line */
    }
  }
  return null;
}

export function spawnBoardLinkTerminal(options: BoardLinkSpawnOptions): BoardLinkSpawnResult | null {
  const env = options.env ?? process.env;
  const name = boardLinkTerminalName(options.tabId, { env });
  const args = buildBoardLinkHcArgs({ ...options, name });
  const result = hcRun(args, { env, timeout: 15000 });
  if (result.error || result.status !== 0) return null;
  const id = parseHcAddress(result.stdout ?? "");
  if (!id) return null;
  return { id, name, sessionId: options.sessionId, hostHome: options.hostHome };
}

function waitUntilGone(pid: number, graceMs: number): void {
  const deadline = Date.now() + graceMs;
  while (Date.now() < deadline && isPidAlive(pid)) {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
  }
}

export function terminateBoardLinkTerminal(link: BoardLinkSpawnResult, options: BoardLinkTerminateOptions = {}): void {
  const env = options.env ?? process.env;
  const detail = hcGetTerminal(link.id, { env, timeout: 3000 });
  const pid = typeof detail?.pid === "number" && Number.isInteger(detail.pid) && detail.pid > 0 ? detail.pid : null;
  hcRun(["kill", link.id], { env, timeout: 5000 });
  if (pid !== null && isPidAlive(pid)) {
    try { process.kill(pid, "SIGTERM"); } catch { /* already exited */ }
    waitUntilGone(pid, options.graceMs ?? 1500);
    if (isPidAlive(pid)) {
      try { process.kill(pid, "SIGKILL"); } catch { /* already exited */ }
    }
  }
  const info = readBoardServerInfo(link.hostHome);
  if (info) postBoardJsonSync(info, "POST", "/api/sessions/release", { sessionId: link.sessionId }, 1500);
  hcRun(["rm", link.id], { env, timeout: 4000 });
}

export async function runBoardLinkMode(options: BoardLinkModeOptions): Promise<number> {
  const env = options.env ?? process.env;
  const home = options.home;
  const hostHome = options.hostHome;
  const pollMs = options.pollMs ?? positiveInteger(env.BOTS_BOARD_LINK_POLL_MS, 2000, "BOTS_BOARD_LINK_POLL_MS");
  const maxMisses = options.maxMisses
    ?? positiveInteger(env.BOTS_BOARD_LINK_MAX_MISSES, 3, "BOTS_BOARD_LINK_MAX_MISSES");
  let info: BoardServerInfo | null = null;
  let acquired = false;
  let finishing = false;
  let pollTimer: NodeJS.Timeout | null = null;
  let tuiSession: BoardTui | null = null;
  let resolveDone: (code: number) => void = () => undefined;
  const done = new Promise<number>(resolvePromise => { resolveDone = resolvePromise; });

  const finish = (code: number): void => {
    if (finishing) return;
    finishing = true;
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    if (tuiSession) {
      try { tuiSession.stop(); } catch { /* terminal already restored */ }
      tuiSession = null;
    }
    void (async () => {
      const target = info;
      if (target) {
        try {
          await postBoardJson(target, "POST", "/api/sessions/release", { sessionId: options.sessionId }, 1500);
        } catch {
          /* board already gone */
        }
      }
      resolveDone(code);
    })();
  };

  process.once("SIGINT", () => finish(0));
  process.once("SIGTERM", () => finish(0));
  process.once("SIGHUP", () => finish(0));

  const deadline = Date.now() + 8000;
  while (!finishing && Date.now() < deadline) {
    if (!info) {
      const candidate = readBoardServerInfo(hostHome);
      if (candidate && await probeBoardHealth(candidate, 1200)) info = candidate;
    }
    if (info) {
      const payload: Record<string, unknown> = {
        sessionId: options.sessionId,
        pid: process.pid,
        home,
      };
      if (options.bot) payload.bot = options.bot;
      const ownTerminal = env.HC_TERMINAL_ID;
      if (ownTerminal) payload.hcTerminal = ownTerminal;
      const targetTerminal = options.parentTab ?? env.BOTS_BOARD_LINK_PARENT_TAB ?? null;
      if (targetTerminal && targetTerminal !== ownTerminal) payload.targetTerminal = targetTerminal;
      const result = await postBoardJson(info, "POST", "/api/sessions/acquire", payload, 2000);
      if (result.ok) {
        acquired = true;
        break;
      }
    }
    await sleep(150);
  }

  if (finishing) return done;
  if (!info || !acquired) {
    process.stderr.write("bots board link: target board is unavailable\n");
    return 0;
  }

  const targetInfo = info;
  const usePlain = shouldUsePlainTui({
    stdinTTY: Boolean(process.stdin.isTTY),
    stdoutTTY: Boolean(process.stdout.isTTY),
    columns: process.stdout.columns ?? 0,
    rows: process.stdout.rows ?? 0,
    env,
  });
  if (usePlain) {
    const openUrl = tokenUrlFor(targetInfo);
    process.stdout.write([
      "bots-board link active",
      `board:   ${baseUrlFor(targetInfo.host, targetInfo.port, targetInfo.publicUrl)}`,
      `open:    ${openUrl}`,
      `session: ${options.sessionId}`,
      "status:  linked; board stays available while this terminal is open",
      "hint:    Ctrl+C or close this terminal to release the lease",
      "",
    ].join("\n"));
  } else {
    const parentTab = options.parentTab
      ?? env.BOTS_BOARD_LINK_PARENT_TAB
      ?? env.HC_TERMINAL_ID
      ?? null;
    const [{ BoardTui: BoardTuiClass }, { createOnlineBoardTuiSource }] = await Promise.all([
      import("../tui/index.js"),
      import("../tui/data.js"),
    ]);
    const source = createOnlineBoardTuiSource(targetInfo, { home });
    tuiSession = new BoardTuiClass({
      source,
      home,
      treeRoot: parentTab,
      appLabel: "herdr-bots board",
      initialScope: parentTab ? "tree" : "workspace",
      onQuit: () => finish(0),
    });
    tuiSession.start();
  }

  let misses = 0;
  let checking = false;
  pollTimer = setInterval(() => {
    if (finishing || checking) return;
    checking = true;
    void probeBoardHealth(targetInfo, 1200).then(alive => {
      checking = false;
      if (finishing) return;
      if (alive) {
        misses = 0;
        return;
      }
      misses += 1;
      if (misses >= maxMisses) finish(0);
    }).catch(() => {
      checking = false;
    });
  }, pollMs);

  return done;
}
