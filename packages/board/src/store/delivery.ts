import { setTimeout as delay } from "node:timers/promises";
import { claimAnswer, publishDeliveries, type DeliveryOptions, queuedDelivery, settleOutgoing } from "./outbox.js";
import { settleDelivery, tryBoardTransaction } from "./sqlite.js";
import { canSendOutgoing, prepareOutgoing } from "./outbox-batch.js";
import {
  readTerminalDelivery, runTerminalDeliveryHolder, waitForTerminalDelivery,
  type QueuedDelivery, type TerminalReceipt,
} from "@herdr-bots/hc/delivery";
import type { BoardItem } from "./types.js";
import { isRecord } from "./paths.js";
import { isTaskId } from "@herdr-bots/protocol/tasks";
import {
  canDeliverTaskEvent, confirmTaskDelivery, infrastructureKind, prepareFollowups, type TaskDeliveryContext,
} from "./task-delivery.js";
import { finishAnswer, readBoardItem } from "./items.js";

const RECONCILE_ATTEMPTS = 20;
const RECONCILE_INTERVAL_MS = 25;

export function tryDeliverBoardItem(home: string, id: string, options: DeliveryOptions = {}): BoardItem {
  const current = readBoardItem(home, id);
  const item = current.delivery.status === "delivering" && current.delivery.id ? current : claimAnswer(home, id, options);
  if (item.delivery.status !== "delivering" || !item.delivery.id) return item;
  const { target, id: deliveryId } = item.delivery;
  if (target && options.hc !== false) publishDeliveries(home, options.env ?? process.env, { target, until: deliveryId });
  const result = options.waitMs === 0 ? readTerminalDelivery(home, deliveryId)
    : waitForTerminalDelivery(home, deliveryId, options.waitMs);
  if (result.status === "queued" || result.status === "retryable") return item;
  return tryBoardTransaction(home, () => {
    const latest = readBoardItem(home, id);
    if (latest.delivery.status !== "delivering" || latest.delivery.id !== deliveryId) return latest;
    settleDelivery(home, deliveryId, result.status === "fatal" ? "failed" : result.status);
    return finishAnswer(home, latest, result);
  })?.value ?? item;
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
    prepareBatch: queue => isRecord(queue[0].context) && queue[0].context.kind === "outbox"
      ? prepareOutgoing(home, queue) : prepareFollowups(home, taskPrefix(queue)),
    canSend(target, raw, terminal) {
      if (isRecord(raw) && raw.kind === "outbox" && raw.id === deliveryId) return canSendOutgoing(home, deliveryId, target, terminal);
      const route = parseDeliveryContext(raw);
      if (!route) return false;
      return route.kind !== "task" || canDeliverTaskEvent(home, { id: deliveryId, target }, route.context);
    },
    async confirm(result, raw) {
      if (isRecord(raw) && raw.kind === "outbox") {
        return tryBoardTransaction(home, () => {
          const row = queuedDelivery(home, deliveryId);
          if (row) settleOutgoing(home, row, result);
        });
      }
      const route = parseDeliveryContext(raw);
      if (!route || route.kind === "plain") return;
      if (route.kind === "task") return confirmTaskDelivery(home, result, route.context);
      if (route.kind === "collab") return confirm?.(result, route.context);
      for (let i = 0; i < RECONCILE_ATTEMPTS; i++) {
        if (tryBoardTransaction(home, () => {
          const item = readBoardItem(home, route.askId);
          if (item.delivery.status === "delivering" && item.delivery.id === result.id) finishAnswer(home, item, result);
        })) return;
        await delay(RECONCILE_INTERVAL_MS);
      }
    },
  });
}
