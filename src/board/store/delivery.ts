import { setTimeout as delay } from "node:timers/promises";
import { cliEntryPath } from "../../workspace/paths.js";
import {
  readTerminalDelivery, runTerminalDeliveryHolder, submitTerminalDelivery, waitForTerminalDelivery,
  type TerminalReceipt,
} from "../hc/terminal-delivery.js";
import type { BoardItem } from "./types.js";
import { boardItemDeliveryLock, isRecord } from "./paths.js";
import { canDeliverTaskEvent, confirmTaskDelivery } from "./task-delivery.js";
import { acquireFileLock } from "./file-lock.js";
import { readBoardItem, writeBoardItem, formatBoardReply } from "./items.js";

const RECONCILE_ATTEMPTS = 20;
const RECONCILE_INTERVAL_MS = 25;

interface DeliveryOptions {
  target?: string | null;
  env?: NodeJS.ProcessEnv;
  hc?: boolean;
  waitMs?: number;
  retry?: boolean;
}

function finish(home: string, item: BoardItem, receipt: TerminalReceipt): BoardItem {
  const now = new Date().toISOString();
  const delivery = {
    id: receipt.id, target: receipt.target || item.delivery.target,
    attempts: item.delivery.attempts + 1, lastAttemptAt: now, outcome: receipt.status,
  };
  return writeBoardItem(home, {
    ...item,
    delivery: receipt.status === "delivered"
      ? { ...delivery, status: "delivered", deliveredAt: now }
      : { ...delivery, status: "delivery_failed", error: receipt.error },
  });
}

function reconcile(home: string, id: string, receipt: TerminalReceipt): BoardItem | null {
  const release = acquireFileLock(boardItemDeliveryLock(home, id));
  if (!release) return null;
  try {
    const item = readBoardItem(home, id);
    if (item.delivery.status !== "delivering" || item.delivery.id !== receipt.id) return item;
    return finish(home, item, receipt);
  } finally { release(); }
}

function claim(home: string, id: string, options: DeliveryOptions): BoardItem {
  const release = acquireFileLock(boardItemDeliveryLock(home, id));
  if (!release) return readBoardItem(home, id);
  try {
    const item = readBoardItem(home, id);
    const previous = item.delivery;
    if (item.status !== "answered" || previous.status === "delivered" || previous.outcome === "unknown") return item;
    if (previous.status === "delivering" && previous.id) return item;
    if (previous.status !== "delivering" && !options.retry && !options.target) return item;
    const target = (options.target ?? previous.target ?? item.replyTo ?? "").trim();
    // The same logical attempt has the same id even if the claimant exits before updating the card.
    const deliveryId = `ask-${id}-${previous.attempts}`;
    if (!target || options.hc === false) {
      return finish(home, item, {
        id: deliveryId, status: "fatal", target, reason: "invalid_target",
        error: !target ? "No reply target configured" : "hc is not available",
      });
    }
    const env = options.env ?? process.env;
    const result = submitTerminalDelivery({
      home, id: deliveryId, entry: cliEntryPath(), target, message: formatBoardReply(item), env,
      waitMs: 0, timeoutMs: Number(env.BOTS_BOARD_DELIVERY_TIMEOUT_MS), context: { askId: id },
    });
    if (result.status !== "queued") return finish(home, item, result);
    return writeBoardItem(home, {
      ...item, delivery: { id: deliveryId, status: "delivering", target, attempts: previous.attempts },
    });
  } finally { release(); }
}

export function tryDeliverBoardItem(home: string, id: string, options: DeliveryOptions = {}): BoardItem {
  const current = readBoardItem(home, id);
  const item = current.delivery.status === "delivering" && current.delivery.id ? current : claim(home, id, options);
  if (item.delivery.status !== "delivering" || !item.delivery.id) return item;
  const result = options.waitMs === 0 ? readTerminalDelivery(home, item.delivery.id)
    : waitForTerminalDelivery(home, item.delivery.id, options.waitMs);
  if (result.status === "queued") return item;
  return reconcile(home, id, result) ?? readBoardItem(home, id);
}

// The holder also settles offline answers when the submitting CLI has already exited.
export async function runDeliveryHolder(
  home: string, deliveryId: string, confirm?: (result: TerminalReceipt, context: unknown) => unknown,
): Promise<void> {
  await runTerminalDeliveryHolder({
    home, id: deliveryId,
    canSend: (target, context) => canDeliverTaskEvent(home, { id: deliveryId, target }, context),
    async confirm(result, context) {
      if (!isRecord(context)) return;
      if (typeof context.ownerTaskId === "string") return confirmTaskDelivery(home, result, context);
      if (typeof context.askId !== "string") return confirm?.(result, context);
      for (let i = 0; i < RECONCILE_ATTEMPTS; i++) {
        if (reconcile(home, context.askId, result)) return;
        await delay(RECONCILE_INTERVAL_MS);
      }
    },
  });
}
