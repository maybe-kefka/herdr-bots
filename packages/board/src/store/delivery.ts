import { setTimeout as delay } from "node:timers/promises";
import { runtimeEntries } from "../config/runtime-entries.js";
import {
  readTerminalDelivery, runTerminalDeliveryHolder, submitTerminalDelivery, waitForTerminalDelivery,
  type QueuedDelivery, type TerminalReceipt,
} from "@herdr-bots/hc/delivery";
import type { BoardItem } from "./types.js";
import { boardItemDeliveryLock, isRecord } from "./paths.js";
import { currentTaskOwner, isTaskId } from "@herdr-bots/protocol/tasks";
import { readTaskOrNull } from "./task-storage.js";
import { digestDeliveryId, invalidateTaskContext, needsTaskDigest } from "./task-context.js";
import {
  canDeliverTaskEvent, confirmTaskDelivery, infrastructureKind, inspectOwnerTarget, prepareFollowups, type TaskDeliveryContext,
} from "./task-delivery.js";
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
  if (receipt.status === "delivered" && item.taskId) invalidateTaskContext(home, receipt.target, item.taskId);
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

function deferOwnerAnswer(home: string, item: BoardItem, { target, env }: { target: string; env: NodeJS.ProcessEnv }): boolean {
  if (!item.taskId || item.replyTo !== target) return false;
  const task = readTaskOrNull(home, item.taskId);
  if (!task || !needsTaskDigest(home, task, target)) return false;
  const owner = currentTaskOwner(task);
  const ask = task.timeline.find(event => event.kind === "ask" && event.itemId === item.id);
  if (ask?.kind !== "ask" || ask.status !== "answered" || ask.askerId !== owner.id) return false;
  const inspection = inspectOwnerTarget(target, { env });
  return inspection.status === "available" && inspection.managed;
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
    if (!options.target && !options.retry && deferOwnerAnswer(home, item, { target, env })) {
      return writeBoardItem(home, {
        ...item, delivery: { ...previous, id: digestDeliveryId(deliveryId), status: "pending", target },
      });
    }
    const result = submitTerminalDelivery({
      home, id: deliveryId, entry: runtimeEntries().boardEntry, target, message: formatBoardReply(item), env,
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

type DeliveryContext =
  | { kind: "plain" }
  | { kind: "ask"; askId: string }
  | { kind: "collab"; context: Record<string, unknown> }
  | { kind: "task"; context: TaskDeliveryContext };

// The on-disk formats predate a common discriminator. Reject partial or mixed task data.
function parseDeliveryContext(raw: unknown): DeliveryContext | null {
  if (raw === undefined) return { kind: "plain" };
  if (!isRecord(raw)) return null;
  if ("ownerTaskId" in raw || "ownerEpoch" in raw || "eventId" in raw || "target" in raw) {
    const { ownerTaskId, ownerEpoch, eventId, target } = raw;
    if ("askId" in raw || "kind" in raw || !isTaskId(ownerTaskId)
      || typeof ownerEpoch !== "number" || !Number.isSafeInteger(ownerEpoch) || ownerEpoch < 1
      || typeof eventId !== "string" || !eventId.trim() || typeof target !== "string" || !target.trim()) return null;
    return { kind: "task", context: { ownerTaskId, ownerEpoch, eventId, target } };
  }
  if ("askId" in raw) {
    if ("kind" in raw || typeof raw.askId !== "string" || !raw.askId.trim()) return null;
    return { kind: "ask", askId: raw.askId };
  }
  return raw.kind === "collab" ? { kind: "collab", context: raw } : null;
}

function taskPrefix(queue: readonly QueuedDelivery[]) {
  const prefix = [];
  for (const request of queue) {
    const route = parseDeliveryContext(request.context);
    if (route?.kind !== "task") break;
    prefix.push({ ...request, context: route.context });
  }
  return prefix;
}

// The holder also settles offline answers when the submitting CLI has already exited.
export async function runDeliveryHolder(
  home: string, deliveryId: string, confirm?: (result: TerminalReceipt, context: unknown) => unknown,
): Promise<void> {
  await runTerminalDeliveryHolder({
    home, id: deliveryId, infrastructureKind,
    prepareBatch: queue => prepareFollowups(home, taskPrefix(queue)),
    canSend(target, raw) {
      const route = parseDeliveryContext(raw);
      if (!route) return false;
      return route.kind !== "task" || canDeliverTaskEvent(home, { id: deliveryId, target }, route.context);
    },
    async confirm(result, raw) {
      const route = parseDeliveryContext(raw);
      if (!route || route.kind === "plain") return;
      if (route.kind === "task") return confirmTaskDelivery(home, result, route.context);
      if (route.kind === "collab") return confirm?.(result, route.context);
      for (let i = 0; i < RECONCILE_ATTEMPTS; i++) {
        if (reconcile(home, route.askId, result)) return;
        await delay(RECONCILE_INTERVAL_MS);
      }
    },
  });
}
