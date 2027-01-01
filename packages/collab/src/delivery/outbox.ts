import { boardItemDeliveryLock } from "../adapters/paths.js";
import { publishHcDelivery, type HcPublishRequest } from "../adapters/hc-publisher.js";
import { isCollabContext } from "@herdr-bots/bots/runner";
import { acquireFileLock, readTerminalDelivery, transportRootFromEnv, type TerminalReceipt } from "@herdr-bots/hc/delivery";
import { currentTaskOwner, isTaskId } from "@herdr-bots/protocol/tasks";
import { isRecord, type BoardItem } from "@herdr-bots/protocol/types";
import { loadTerminalState, readTaskOrNull, saveTerminalState } from "../adapters/storage.js";
import {
  deliveryStatus, listDeliveries, readQueuedDelivery, settleDelivery, tryCommitDelivery,
} from "../adapters/sqlite/queue.js";
import { finishAnswer } from "./answer.js";
import { queueAnswer } from "../capabilities/asks/answers.js";
import { readBoardItem, writeBoardItem } from "../capabilities/asks/items.js";
import { digestDeliveryId } from "../task/context.js";
import { invalidateTaskContext, needsTaskDigest } from "../task/digest.js";
import { applyTaskReceipts } from "../task/receipts.js";
import { isWorkerReport } from "../task/workers.js";
import { recordTaskWorkerReply } from "../task/reports.js";

function request(id: string, data: unknown) {
  if (!isRecord(data) || typeof data.target !== "string") return;
  if (data.kind === "legacy" && !data.request && id.startsWith("digest-") && isTaskId(data.taskId)) {
    return { id, kind: "index" as const, taskId: data.taskId, target: data.target, message: "" };
  }
  const raw = data.kind === "legacy" ? data.request : data;
  if (!isRecord(raw) || typeof raw.message !== "string" || raw.target !== data.target) return;
  const { target, message, context } = raw;
  if (!isRecord(context)) return;
  const base = { id, target, message, legacy: data.kind === "legacy" };
  if (typeof context.askId === "string" && !("kind" in context || "ownerTaskId" in context)) {
    return { ...base, kind: "ask" as const, askId: context.askId, ownerEpoch: data.ownerEpoch };
  }
  if (isCollabContext(context) && isWorkerReport(context.report, context.from)) {
    return { ...base, kind: "worker" as const, context: { ...context }, report: context.report };
  }
  if (context.kind === "agentNudge" && typeof context.inbox === "number") {
    return { ...base, kind: "agentNudge" as const, inbox: context.inbox };
  }
  if (context.kind === "nudge" && isTaskId(context.taskId) && typeof context.eventId === "string"
    && typeof context.ownerEpoch === "number") {
    return { ...base, kind: "nudge" as const, taskId: context.taskId, eventId: context.eventId, ownerEpoch: context.ownerEpoch };
  }
  const { ownerTaskId, eventId, ownerEpoch } = context;
  if (isTaskId(ownerTaskId) && typeof eventId === "string" && typeof ownerEpoch === "number"
    && target === context.target && !("kind" in context || "askId" in context)) {
    return { ...base, kind: "task" as const, context: { ownerTaskId, ownerEpoch, eventId, target }, managed: data.managed !== false };
  }
}

export type Outgoing = NonNullable<ReturnType<typeof request>>;

export function queuedDelivery(home: string, id: string) {
  return request(id, readQueuedDelivery(home, id));
}

export function settleOutgoing(home: string, row: Outgoing, receipt: TerminalReceipt, superseded = false) {
  const status = receipt.status === "fatal" || receipt.status === "retryable" ? "failed" : receipt.status;
  if (!settleDelivery(home, row.id, status)) return;
  if (row.id.startsWith("digest-") || row.kind === "ask" || row.kind === "task" || row.kind === "worker") {
    const context = { home, terminalId: row.target };
    const state = loadTerminalState(context, true);
    if (state.sending === row.id) {
      delete state.sending;
      if (status === "delivered" && state.selection.state === "active") state.selection.state = "stale";
      saveTerminalState(context, state);
    }
    if (row.id.startsWith("digest-")) return;
  }
  if (row.kind === "nudge" && receipt.status === "delivered") invalidateTaskContext(home, row.target, row.taskId);
  if (row.kind === "task") applyTaskReceipts(home, receipt, [row]);
  if (row.kind === "ask") {
    const item = readBoardItem(home, row.askId);
    if (item.delivery.status !== "delivering" || item.delivery.id !== row.id) return;
    if (receipt.status === "delivered" && item.taskId) invalidateTaskContext(home, receipt.target, item.taskId);
    finishAnswer(home, item, receipt);
  }
  if (row.kind === "worker" && receipt.status === "delivered") {
    const { worker, workerId, ownerEpoch, eventId, outcome, body } = row.report;
    const confirmation = { workerId, ownerEpoch, eventId, starter: row.target, superseded,
      deliveredAt: receipt.deliveredAt ?? new Date().toISOString(), deliveredTurn: receipt.deliveredTurn };
    recordTaskWorkerReply({ ...worker, home, confirmation }, outcome, body);
  }
}

export interface DeliveryOptions {
  target?: string | null;
  env?: NodeJS.ProcessEnv;
  hc?: boolean;
  waitMs?: number;
  retry?: boolean;
  entry: string;
}

export function claimAnswer(home: string, id: string, options: DeliveryOptions): BoardItem {
  const release = acquireFileLock(boardItemDeliveryLock(home, id));
  if (!release) return readBoardItem(home, id);
  try {
    const attempt = tryCommitDelivery(home, () => {
      const item = readBoardItem(home, id);
      const previous = item.delivery;
      if (item.status !== "answered" || previous.status === "delivered" || previous.outcome === "unknown") return item;
      if ((previous.status === "delivering" && previous.id) || previous.id?.startsWith("digest-")) return item;
      if (previous.status !== "delivering" && !options.retry && !options.target) return item;
      const target = (options.target ?? previous.target ?? item.replyTo ?? "").trim();
      const original = `ask-${id}-${previous.attempts}`;
      const redirect = previous.target !== target && deliveryStatus(home, original) === "queued";
      if (redirect) settleDelivery(home, original, "cancelled");
      const deliveryId = redirect ? original + "-forward" : original;
      if (!target || options.hc === false) {
        settleDelivery(home, deliveryId, "failed");
        return finishAnswer(home, item, {
          id: deliveryId, status: "fatal", target, reason: "invalid_target",
          error: !target ? "No reply target configured" : "hc is not available",
        });
      }
      if (!deliveryStatus(home, deliveryId)) queueAnswer(home, item, target, deliveryId);
      const task = item.taskId && readTaskOrNull(home, item.taskId);
      const deferred = task && !options.retry && needsTaskDigest(home, task, target)
        && task.timeline.some(event => event.kind === "ask" && event.itemId === id && event.askerId === currentTaskOwner(task).id);
      return writeBoardItem(home, {
        ...item, delivery: {
          id: deferred ? digestDeliveryId(deliveryId) : deliveryId, status: deferred ? "pending" : "delivering",
          target, attempts: previous.attempts,
        },
      });
    });
    return attempt?.value ?? readBoardItem(home, id);
  } finally { release(); }
}

interface Publication {
  target?: string;
  until?: string;
  digest?: boolean;
  nudgeSignal?: AbortSignal;
  entry: string;
}

// A concurrent publisher always walks earlier committed attempts for this target first.
// No SQLite writer is held while starting holders, waiting for hc, or reading its journal.
export function publishDeliveries(home: string, env: NodeJS.ProcessEnv, options: Publication) {
  const published: string[] = [];
  const transportRoot = transportRootFromEnv(env);
  for (const { id, target, data } of listDeliveries(home, "queued")) {
    if (options.target && target !== options.target) continue;
    const row = request(id, data);
    if (!row) continue;
    let digest = id.startsWith("digest-");
    if (row.kind === "ask") {
      const item = readBoardItem(home, row.askId);
      const { delivery } = item.delivery.id ? item : claimAnswer(home, row.askId, { entry: options.entry });
      if (!delivery.id) continue;
      digest ||= delivery.id === `digest-${id}`;
    }
    const existing = readTerminalDelivery(home, id, transportRoot);
    if (digest && !options.digest && !existing.target) continue;
    if (existing.status !== "queued") {
      const sender = row.kind === "worker" ? row.context.from : undefined;
      const publish: HcPublishRequest = {
        home, transportRoot, id, entry: options.entry, target, sender, message: row.message, env,
        pinned: row.kind !== "ask" || !!row.ownerEpoch,
        signal: options.until === id && (row.kind === "agentNudge" || row.kind === "nudge") ? options.nudgeSignal : undefined,
        timeoutMs: Number(env.BOTS_BOARD_DELIVERY_TIMEOUT_MS),
      };
      const result = publishHcDelivery(publish);
      if (result.status !== "queued" && result.status !== "retryable") {
        tryCommitDelivery(home, () => settleOutgoing(home, row, result));
      }
    }
    published.push(id);
    if (options.until === id) break;
  }
  return published;
}
