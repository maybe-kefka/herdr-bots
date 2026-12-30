import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import type { LaunchPlan } from "../types.js";
import { isRecord } from "../board/store/protocol.js";
import { hcGetTerminal, hcRun } from "../board/hc/cli.js";
import { boardPreviewFromDiscovery, type BoardBridge, type BoardServerInfo } from "../board/store/board-client.js";
import { backgroundCommand, buildAgentHcRunArgs } from "./agent-args.js";

export function parseHcRunAddress(stdout: string): string | null {
  const lines = stdout.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const candidates = [...lines.reverse(), stdout];
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate) as Record<string, unknown>;
      if (isRecord(parsed) && typeof parsed.address === "string" && parsed.address) return parsed.address;
      if (isRecord(parsed) && typeof parsed.id === "string" && parsed.id) return parsed.id;
    } catch { /* try next line */ }
  }
  return null;
}

function terminalExitCode(detail: Record<string, unknown> | null): number | null {
  if (!detail) return null;
  const raw = detail.exit_code ?? detail.exitCode;
  return typeof raw === "number" ? raw : null;
}

function readHcTerminalText(id: string, env: NodeJS.ProcessEnv): string {
  const res = hcRun(["read", id, "--lines", "200"], { env, timeout: 8000 });
  const raw = res.stdout ?? "";
  if (res.error || res.status !== 0) return `${raw}${res.stderr ?? ""}`.trim();
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (typeof parsed.text === "string") return parsed.text;
  } catch { /* plain output */ }
  return raw;
}

function writeTerminalReadOutput(id: string, childEnv: NodeJS.ProcessEnv): void {
  const output = readHcTerminalText(id, childEnv);
  if (output) process.stdout.write(output.endsWith("\n") ? output : `${output}\n`);
}

interface BoardConnection {
  bridge: BoardBridge;
  info: BoardServerInfo;
  home: string;
  bot: string;
}

// Preview can outlive the instance or its hc terminal. Rebuild the launch from a fresh discovery.
export function connectBoard(plan: LaunchPlan, bridge: BoardBridge, env: NodeJS.ProcessEnv): BoardConnection | null {
  if (!plan.board.enabled) return null;
  const { home, topLevel, bg, board } = plan;
  const { host, port, publicUrl, sources, reason } = board;
  const settings = { host, port, publicUrl };
  const discovery = bridge.discoverSync(home, { ...settings, env });
  const { info } = discovery;
  const connection = info && bridge.registerSync(info, home) ? { bridge, info, home, bot: plan.bot.name } : null;
  plan.board = boardPreviewFromDiscovery({
    home, env, settings, sources, reason, topLevel, bg,
  }, connection ? discovery : { running: false });
  plan.boardMount = plan.board.mount === "board";
  if (plan.board.url) plan.childEnvVars.BOTS_BOARD_URL = plan.board.url;
  else delete plan.childEnvVars.BOTS_BOARD_URL;
  plan.hcCommand = backgroundCommand(plan);
  return connection;
}

export function acquireForegroundBoardLease(connection: BoardConnection | null): (() => void) | null {
  if (!connection) return null;
  const { bridge, info, home, bot } = connection;
  const sessionId = randomUUID();
  if (!bridge.acquire(info, { sessionId, pid: process.pid, home, bot })) return null;
  return () => bridge.release(info, sessionId);
}

export function acquireManagedBoardLease(options: {
  connection: BoardConnection | null;
  terminalRef: string;
  env: NodeJS.ProcessEnv;
  detail?: Record<string, unknown> | null;
}): void {
  const { connection, terminalRef, env, detail } = options;
  if (!connection) return;
  const { bridge, info, home, bot } = connection;
  const raw = detail === undefined ? hcGetTerminal(terminalRef, { env, timeout: 4000 }) : detail;
  const hcTerminal = typeof raw?.address === "string" && raw.address ? raw.address : terminalRef;
  const pid = typeof raw?.pid === "number" && Number.isInteger(raw.pid) && raw.pid > 0 ? raw.pid : undefined;
  bridge.acquire(info, {
    sessionId: randomUUID(),
    ...(pid !== undefined ? { pid } : {}),
    hcTerminal,
    home,
    bot,
  });
}

export function executeForegroundAttach(plan: LaunchPlan, childEnv: NodeJS.ProcessEnv, connection: BoardConnection): number {
  const boardId = plan.board.hcTerminal;
  if (!boardId) throw new Error("Board terminal ID is unavailable for foreground attach.");
  const args = buildAgentHcRunArgs(plan, { name: plan.terminalName, json: true, parentId: boardId });
  const launch = spawnSync("hc", args, { env: childEnv, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
  if (launch.error) throw launch.error;
  if (launch.status !== 0) {
    throw new Error(`Failed to launch ${plan.terminalName}. Check hc ls before retrying.`);
  }
  const id = parseHcRunAddress(launch.stdout ?? "");
  if (!id) throw new Error(`Missing hc terminal ID for ${plan.terminalName}`);

  const before = hcGetTerminal(id, { env: childEnv, timeout: 4000 });
  acquireManagedBoardLease({ connection, terminalRef: id, env: childEnv, detail: before });
  if (!before || before.state !== "live") {
    writeTerminalReadOutput(id, childEnv);
    return terminalExitCode(before) ?? 1;
  }

  const attached = spawnSync("hc", ["attach", "--history", "200", id], { env: childEnv, stdio: "inherit" });
  if (attached.error) throw attached.error;
  const attachStatus = typeof attached.status === "number" ? attached.status : 1;

  const after = hcGetTerminal(id, { env: childEnv, timeout: 4000 });
  if (after && after.state === "live") {
    if (attachStatus !== 0) return attachStatus;
    process.stdout.write(`Detached from ${plan.bot.name} (${id}). Reattach with: hc attach ${id}\n`);
    return 0;
  }
  // 终端在预检后、attach 期间退出（或 attach 后发现已退出）：输出真实记录并返回真实退出码。
  writeTerminalReadOutput(id, childEnv);
  const exitCode = terminalExitCode(after);
  if (exitCode !== null) return exitCode;
  if (attachStatus !== 0) return attachStatus;
  return after ? 0 : 1;
}
