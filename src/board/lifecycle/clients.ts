// Board 客户端入口：Web 与 TUI 各自确保或复用唯一服务。
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { runBoardLinkMode } from "./board-link.js";
import { startBoardBackground } from "./background.js";
import { shouldUsePlainTui } from "../tui/mode.js";
import type { BoardStartOptions, BoardStatusReport } from "./types.js";

export interface BoardClientResult {
  report: BoardStatusReport;
  opened: boolean;
  plain: boolean;
  code: number;
}

export interface BoardWebClientOptions extends BoardStartOptions {
  json?: boolean;
  stdoutTTY?: boolean;
}

export interface BoardTuiStreamOptions {
  stdinTTY?: boolean;
  stdoutTTY?: boolean;
  columns?: number;
  rows?: number;
  env?: NodeJS.ProcessEnv;
}

export interface BoardTuiClientOptions extends BoardStartOptions, BoardTuiStreamOptions {
  json?: boolean;
}

export function shouldOpenBoardWeb(options: {
  json?: boolean;
  stdoutTTY?: boolean;
  env?: NodeJS.ProcessEnv;
}): boolean {
  if (options.json) return false;
  if ((options.env ?? process.env).BOTS_BOARD_NO_OPEN === "1") return false;
  return Boolean(options.stdoutTTY ?? process.stdout.isTTY);
}

export function boardOpenCommand(
  url: string,
  platform: NodeJS.Platform = process.platform,
): { command: string; args: string[] } {
  if (platform === "darwin") return { command: "open", args: [url] };
  if (platform === "win32") return { command: "cmd", args: ["/c", "start", "", url] };
  return { command: "xdg-open", args: [url] };
}

export function openBoardWebUi(
  url: string,
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
): boolean {
  const opener = boardOpenCommand(url, platform);
  try {
    const child = spawn(opener.command, opener.args, { detached: true, stdio: "ignore", env });
    child.on("error", () => undefined);
    child.unref();
    return true;
  } catch {
    return false;
  }
}

export function boardTuiUsesPlainMode(options: BoardTuiStreamOptions = {}): boolean {
  return shouldUsePlainTui({
    stdinTTY: Boolean(options.stdinTTY ?? process.stdin.isTTY),
    stdoutTTY: Boolean(options.stdoutTTY ?? process.stdout.isTTY),
    columns: options.columns ?? process.stdout.columns ?? 0,
    rows: options.rows ?? process.stdout.rows ?? 0,
    env: options.env ?? process.env,
  });
}

export async function runBoardWebClient(options: BoardWebClientOptions): Promise<BoardClientResult> {
  const report = await startBoardBackground(options);
  const env = options.env ?? process.env;
  const openUrl = report.openUrl ?? null;
  const opened = Boolean(openUrl) && shouldOpenBoardWeb({
    json: options.json,
    stdoutTTY: options.stdoutTTY,
    env,
  })
    ? openBoardWebUi(openUrl!, env)
    : false;
  return { report, opened, plain: false, code: 0 };
}

export async function runBoardTuiClient(options: BoardTuiClientOptions): Promise<BoardClientResult> {
  const report = await startBoardBackground(options);
  if (options.json || boardTuiUsesPlainMode(options)) {
    return { report, opened: false, plain: true, code: 0 };
  }
  const code = await runBoardLinkMode({
    home: options.home,
    hostHome: report.hostHome ?? options.home,
    sessionId: `board-tui-${randomUUID()}`,
    bot: null,
    env: options.env,
  });
  return { report, opened: false, plain: false, code };
}
