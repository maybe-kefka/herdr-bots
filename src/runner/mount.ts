import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import type { LaunchPlan } from "../types.js";
import { isRecord } from "../board/store/index.js";
import { hcGetTerminal, hcRun } from "../board/hc/cli.js";
import { acquireBoardSessionSync, releaseBoardSessionSync } from "../board/lifecycle/index.js";
import { buildAgentHcRunArgs } from "./agent-args.js";

export function refreshHcBackgroundEnv(args: string[], childEnvVars: Record<string, string>): string[] {
  const next = [...args];
  const delimiterIndex = next.indexOf("--");
  if (delimiterIndex === -1) return next;
  if (next[delimiterIndex + 1] === "env") {
    const start = delimiterIndex + 2;
    let end = start;
    while (end < next.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(next[end])) end++;
    const entries = Object.entries(childEnvVars).map(([key, value]) => `${key}=${value}`);
    next.splice(start, end - start, ...entries);
  } else if (process.platform === "win32") {
    const payloadMarker = next.indexOf("--", delimiterIndex + 1);
    if (payloadMarker !== -1 && payloadMarker + 1 < next.length) {
      next[payloadMarker + 1] = JSON.stringify(childEnvVars);
    }
  }
  return next;
}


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

export function acquireForegroundBoardLease(plan: LaunchPlan): string | null {
  if (!plan.board.enabled || !plan.board.hostHome) return null;
  const sessionId = randomUUID();
  acquireBoardSessionSync(plan.board.hostHome, {
    sessionId,
    pid: process.pid,
    home: plan.home,
    bot: plan.bot.name,
  });
  return sessionId;
}

export function releaseForegroundBoardLease(plan: LaunchPlan, sessionId: string | null): void {
  if (!sessionId || !plan.board.hostHome) return;
  releaseBoardSessionSync(plan.board.hostHome, sessionId);
}

export function acquireManagedBoardLease(
  plan: LaunchPlan,
  terminalRef: string,
  env: NodeJS.ProcessEnv,
  detail?: Record<string, unknown> | null,
): void {
  if (!plan.board.enabled || !plan.board.hostHome) return;
  const raw = detail === undefined ? hcGetTerminal(terminalRef, { env, timeout: 4000 }) : detail;
  const hcTerminal = typeof raw?.address === "string" && raw.address ? raw.address : terminalRef;
  const pid = typeof raw?.pid === "number" && Number.isInteger(raw.pid) && raw.pid > 0 ? raw.pid : undefined;
  acquireBoardSessionSync(plan.board.hostHome, {
    sessionId: randomUUID(),
    ...(pid !== undefined ? { pid } : {}),
    hcTerminal,
    home: plan.home,
    bot: plan.bot.name,
  });
}

export function executeForegroundAttach(plan: LaunchPlan, childEnv: NodeJS.ProcessEnv): number {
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
  acquireManagedBoardLease(plan, id, childEnv, before);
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
