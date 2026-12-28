import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { cliEntryPath } from "../../workspace/paths.js";
import type { BoardItem } from "./types.js";
import { boardItemDeliveryLock, isRecord } from "./paths.js";
import { acquireFileLock } from "./file-lock.js";
import { readBoardItem, writeBoardItem, formatBoardReply } from "./items.js";
import { hcGetTerminal, hcRun, parseHcJson } from "../hc/cli.js";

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

export function tryDeliverBoardItem(
  home: string,
  id: string,
  options: { target?: string | null; env?: NodeJS.ProcessEnv; hc?: boolean } = {},
): BoardItem {
  const release = acquireFileLock(boardItemDeliveryLock(home, id));
  if (!release) return readBoardItem(home, id);
  try {
    let item = readBoardItem(home, id);
    if (item.status !== "answered") return item;
    const previous = item.delivery ?? { status: "pending", target: null, attempts: 0 };
    // Delivered or pending cards must not be sent again; retries/forwards explicitly mark delivering first.
    if (previous.status === "delivered") return item;
    if (previous.status !== "delivering" && previous.status !== "delivery_failed") return item;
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
