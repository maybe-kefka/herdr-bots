import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { cliEntryPath } from "../../workspace/paths.js";
import type { BoardItem, BoardServerInfo } from "./types.js";
import { boardItemDeliveryLock, boardItemFile, boardPaths, isRecord, readJsonFile } from "./paths.js";
import { isPidAlive } from "./discovery.js";
import { readBoardItem, writeBoardItem, formatBoardReply } from "./items.js";
import { hcAvailable, hcGetTerminal, hcRun, parseHcJson, type HcExecOptions } from "../hc/cli.js";

export type TerminalReadiness = "idle" | "working" | "blocked" | "exited" | "missing";

export function terminalReadiness(
  raw: Record<string, unknown> | null,
): { readiness: TerminalReadiness; detail?: string } {
  if (!raw) return { readiness: "missing" };
  if (raw.state !== "live") return { readiness: "exited", detail: String(raw.reason ?? raw.state ?? "finished") };
  const status = raw.status;
  const state = isRecord(status) ? String(status.state ?? "") : String(status ?? "");
  if (state === "working") return { readiness: "working" };
  if (state === "blocked" || state === "error") return { readiness: "blocked", detail: state };
  return { readiness: "idle" };
}

function acquireDeliveryLock(lockFile: string): (() => void) | null {
  mkdirSync(dirname(lockFile), { recursive: true, mode: 0o700 });
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      writeFileSync(lockFile, JSON.stringify({
        pid: process.pid, at: Date.now(),
      }), { encoding: "utf8", flag: "wx", mode: 0o600 });
      return () => rmSync(lockFile, { force: true });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") return null;
      const holder = readJsonFile<{ pid?: number; at?: number }>(lockFile);
      const stale = !holder || typeof holder.pid !== "number" || !isPidAlive(holder.pid) ||
        Date.now() - Number(holder.at ?? 0) > 5 * 60_000;
      if (!stale) return null;
      rmSync(lockFile, { force: true });
    }
  }
  return null;
}

export function tryDeliverBoardItem(
  home: string,
  id: string,
  options: { target?: string | null; env?: NodeJS.ProcessEnv; hc?: boolean } = {},
): BoardItem {
  const release = acquireDeliveryLock(boardItemDeliveryLock(home, id));
  if (!release) return readBoardItem(home, id);
  try {
    let item = readBoardItem(home, id);
    if (item.status !== "answered") return item;
    const previous = item.delivery ?? { status: "pending", target: null, attempts: 0 };
    const target = (options.target ?? previous.target ?? item.replyTo ?? "").trim();
    const now = new Date().toISOString();
    const failed = (error: string) => {
      item = writeBoardItem(home, {
        ...item,
        delivery: {
          status: "delivery_failed",
          target: target || null,
          attempts: (previous.attempts ?? 0) + 1,
          lastAttemptAt: now,
          error,
        },
      });
      return item;
    };
    if (!target) return failed("No reply target configured");
    if (options.hc === false) return failed("hc is not available");
    const raw = hcGetTerminal(target, { env: options.env });
    const { readiness, detail } = terminalReadiness(raw);
    if (readiness === "working") {
      // 等待忙终端时只保持 delivering，不按轮询次数递增 attempts 或重写卡片。
      if (previous.status === "delivering" && previous.target === target) return item;
      item = writeBoardItem(home, {
        ...item,
        delivery: {
          status: "delivering",
          target,
          attempts: previous.attempts ?? 0,
          ...(previous.lastAttemptAt ? { lastAttemptAt: previous.lastAttemptAt } : {}),
        },
      });
      return item;
    }
    if (readiness === "blocked") return failed(`Terminal "${target}" is ${detail ?? "blocked"}`);
    if (readiness === "exited") return failed(`Terminal "${target}" is not live`);
    if (readiness === "missing") return failed(`Terminal "${target}" not found`);
    const message = formatBoardReply(item);
    const sent = hcRun(["send", "--json", target, message], { env: options.env, timeout: 15000 });
    if (sent.error || sent.status !== 0) {
      const rawError = `${sent.stdout ?? ""}${sent.stderr ?? ""}`.trim();
      let messageError = rawError || (sent.error ? sent.error.message : `hc send exited with code ${sent.status}`);
      const parsed = parseHcJson<Record<string, unknown>>(sent.stdout ?? "");
      if (parsed && isRecord(parsed.error) && typeof parsed.error.message === "string") {
        messageError = parsed.error.message;
      }
      return failed(messageError);
    }
    const parsed = parseHcJson<Record<string, unknown>>(sent.stdout ?? "");
    if (parsed && isRecord(parsed.error)) {
      const msg = typeof parsed.error.message === "string" ? parsed.error.message : "hc send failed";
      return failed(msg);
    }
    item = writeBoardItem(home, {
      ...item,
      delivery: {
        status: "delivered",
        target,
        attempts: (previous.attempts ?? 0) + 1,
        lastAttemptAt: now,
        deliveredAt: now,
      },
    });
    return item;
  } finally {
    release();
  }
}

export function runDeliveryLoop(home: string, id: string, options: { timeoutMs?: number; intervalMs?: number } = {}): void {
  const timeoutMs = options.timeoutMs ?? Number(process.env.BOTS_BOARD_DELIVERY_TIMEOUT_MS ?? 10 * 60_000);
  const intervalMs = options.intervalMs ?? 1000;
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    let item: BoardItem;
    try { item = tryDeliverBoardItem(home, id); } catch { return; }
    if (item.delivery.status !== "delivering") return;
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, intervalMs);
  }
}

export function spawnDetachedDelivery(home: string, id: string): void {
  const child = spawn(process.execPath, [cliEntryPath(), "--internal-board-deliver", resolve(home), id], {
    detached: true,
    stdio: "ignore",
    env: process.env,
  });
  child.unref();
}
