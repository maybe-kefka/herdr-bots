import { isRecord } from "./types.js";
import { boardTaskDir, contextPath } from "@herdr-bots/collab/paths";
import { confirmCollabDelivery } from "@herdr-bots/bots/runner";
import type { QueuedDelivery, TerminalReceipt } from "@herdr-bots/hc/delivery";
import { currentTaskOwner, type TaskRecord } from "@herdr-bots/protocol/tasks";
import { selectDeliveryBatch, type DeliveryCandidate } from "@herdr-bots/collab/delivery";
import { listBoardItems, readBoardItem, writeBoardItem } from "./items.js";
import { queuedDelivery, settleOutgoing, type Outgoing } from "./outbox.js";
import { boardTransaction, deliveryStatus, recordDeliveryBatch, settleDelivery } from "./sqlite.js";
import { pendingEvents } from "./task-ack.js";
import { digestDeliveryId, needsTaskDigest, reserveDigest, taskDigestRow, type DigestNotice } from "./task-context.js";
import { loadState } from "./task-context-storage.js";
import { recordTaskWorkerReply } from "./task-workers.js";
import { sendableEvent, withOwnerLock } from "./task-receipts.js";
import { commitTask, readTaskOrNull } from "./task-storage.js";

const DIGEST_TITLE_LIMIT = 80;

function digestText(rows: DigestNotice["rows"]): string {
  const header = "[TASK_DIGEST] Use board task use <task_id> to read the pending input.";
  return [header, ...rows.map(row => {
    const title = Array.from(row.title.replace(/[\s\p{Cc}]+/gu, " ").trim()).slice(0, DIGEST_TITLE_LIMIT).join("");
    const types = [...new Set(row.inputs.map(event => event.kind))].join(",");
    return `task_id=${row.taskId} | title=${JSON.stringify(title)} | count=${row.inputs.length} | types=${types}`;
  })].join("\n");
}

function workerInput(home: string, task: TaskRecord, row: Extract<Outgoing, { kind: "worker" }>) {
  const { target, id, message } = row;
  const { workerId, worker, eventId, outcome, ownerEpoch } = row.report;
  const role = task.roles.find(role => role.id === workerId && role.terminalId === worker.terminalId);
  if (ownerEpoch !== task.ownerEpoch || worker.home !== home || role?.role !== "worker"
    || role.reportToTerminalId !== target || role.ownerEpoch !== ownerEpoch) return;
  const event = task.timeline.find(entry => entry.id === eventId);
  if (event && (event.kind !== "reply" || event.delivery !== "queued" || event.deliveryId !== id
    || !pendingEvents(task, []).has(event.id))) return;
  // A later assignment archives a blocked role without consuming its accepted reply.
  if (!event && role.status === "archived") return;
  const kind = outcome === "result" ? "RESULT" as const : "BLOCKED" as const;
  return { kind, eventId: eventId ?? id, message: `<hc from="${worker.terminalId}">${message}</hc>` };
}

function legacyIndex(home: string, row: Extract<Outgoing, { kind: "index" }>): DeliveryCandidate | undefined {
  const { target, id } = row;
  const task = readTaskOrNull(home, row.taskId);
  if (!task || currentTaskOwner(task).terminalId !== target) return;
  const digest = taskDigestRow(home, task, { items: listBoardItems(home) });
  const input = digest?.inputs.find(input => {
    const event = task.timeline.find(entry => entry.id === input.eventId);
    if (event?.kind === "ask") return readBoardItem(home, event.itemId).delivery.id === id;
    return event && "deliveryId" in event && event.deliveryId === id;
  });
  if (!input) return;
  const base = { ...row, eventId: input.eventId, ownerEpoch: task.ownerEpoch, status: "queued" as const,
    current: { ...task, target, active: false, pending: true } };
  return input.kind === "TASK_FOLLOWUP" ? { ...base, kind: input.kind, taskDir: boardTaskDir(home, task.id) }
    : { ...base, kind: input.kind };
}

function currentAsk(task: TaskRecord, row: Extract<Outgoing, { kind: "ask" }>) {
  if (row.ownerEpoch !== undefined && row.ownerEpoch !== task.ownerEpoch) return;
  const ask = task.timeline.find(event => event.kind === "ask" && event.itemId === row.askId);
  if (ask?.kind !== "ask" || ask.status !== "answered") return;
  const asker = task.roles.find(role => role.id === ask.askerId);
  if (asker?.role === "owner" && asker.id !== currentTaskOwner(task).id) return;
  if (asker?.role === "worker" && asker.ownerEpoch !== task.ownerEpoch) return;
  if (task.timeline.slice(task.timeline.indexOf(ask) + 1).some(event => event.kind === "done")) return;
  return ask;
}

function candidate(home: string, row: Outgoing): DeliveryCandidate | "single" | undefined {
  const { id, target, message } = row;
  if (row.kind === "agentNudge") return "single";
  if (row.kind === "index") {
    return legacyIndex(home, row);
  }
  const item = row.kind === "ask" ? readBoardItem(home, row.askId) : undefined;
  if (item) {
    const { delivery } = item;
    if (item.status !== "answered" || delivery.target !== target || delivery.outcome === "unknown") return;
    if (!(delivery.id === id && delivery.status === "delivering")
      && !(delivery.id === `digest-${id}` && delivery.status === "pending")) return;
    if (!item.taskId) return "single";
  }
  const taskId = row.kind === "task" ? row.context.ownerTaskId : row.kind === "worker" ? row.report.worker.taskId
    : row.kind === "nudge" ? row.taskId : item?.taskId;
  const task = taskId && readTaskOrNull(home, taskId);
  if (!task || task.status === "done") return;
  const owner = currentTaskOwner(task);
  const active = (row.kind === "task" && !row.managed) || !needsTaskDigest(home, task, target);
  const current = { ...task, target: owner.terminalId, active, pending: true };
  const base = { id, target, message, taskId: task.id, ownerEpoch: task.ownerEpoch, status: "queued" as const, current };
  if (row.kind === "ask") {
    const ask = currentAsk(task, row);
    if (!ask) return;
    if (target !== owner.terminalId) return "single";
    return { ...base, kind: "BOARD_REPLY", eventId: ask.id };
  }
  if (target !== owner.terminalId) return;
  if (row.kind === "worker") {
    const input = workerInput(home, task, row);
    if (!input) return;
    if (!row.report.eventId) return row.legacy && active ? "single" : undefined;
    return { ...base, ...input };
  }
  const pending = pendingEvents(task, []);
  if (row.kind === "nudge") {
    if (row.ownerEpoch !== task.ownerEpoch || !pending.has(row.eventId)) return;
    if (!active && taskDigestRow(home, task, { items: [] })) return;
    return { ...base, current: { ...current, active: true }, eventId: row.eventId, kind: "HARNESS_NUDGE" };
  }
  const event = sendableEvent(task, row);
  if (!event || !pending.has(event.id)) return;
  if (event.kind === "owner") return { ...base, kind: "TASK", eventId: event.id };
  if (row.legacy && active && !message.startsWith("[TASK_FOLLOWUP]")) return "single";
  return { ...base, kind: "TASK_FOLLOWUP", taskDir: boardTaskDir(home, task.id), eventId: event.id };
}

export function canSendOutgoing(home: string, id: string, target: string, terminal?: Record<string, unknown>) {
  const row = queuedDelivery(home, id);
  if (row?.kind === "agentNudge" && terminal) {
    const { labels } = terminal;
    return isRecord(labels) && labels.kind === "agent" && Number(labels["bots.inbox_seq"]) === row.inbox
      && Number(labels["bots.progress_seq"] ?? 0) < row.inbox && Number(labels["bots.nudged_seq"] ?? 0) < row.inbox;
  }
  return !!row && (row.target === target || row.kind === "ask") && !!candidate(home, row);
}

async function confirm(home: string, result: TerminalReceipt, { rows, batch }: {
  rows: Outgoing[];
  batch?: { message: string; taskId: string; ownerEpoch: number };
}) {
  const superseded = new Set<string>();
  const confirmations: unknown[] = [];
  for (const row of rows) {
    const labels = row.kind === "worker" ? await confirmCollabDelivery(result, row.context, {
      step: "checking Worker progress",
      async run(later) { if (later) superseded.add(row.id); },
    }) : undefined;
    confirmations.push(labels);
  }
  const commit = () => boardTransaction(home, db => {
    // Capture the actual envelope before its transport receipts can expire. The originals stay immutable.
    if (batch && result.status === "delivered" && result.id === rows[0].id
      && rows.every(row => row.target === result.target && deliveryStatus(home, row.id) === "queued")) {
      recordDeliveryBatch(db, { ...batch, target: result.target, ids: rows.map(row => row.id) });
    }
    for (const row of rows) settleOutgoing(home, row, { ...result, id: row.id }, superseded.has(row.id));
  });
  const worker = rows.find(row => row.kind === "worker");
  if (worker) await withOwnerLock(home, worker.report.worker.taskId, commit);
  else commit();
  return confirmations;
}

// Only the index reached the terminal. Bodies stay pending until the Owner selects the task.
function deferBody(home: string, row: Outgoing) {
  if (row.id.startsWith("digest-")) return;
  const id = digestDeliveryId(row.id);
  if (row.kind === "ask") {
    const item = readBoardItem(home, row.askId);
    if (item.delivery.status === "delivering" && item.delivery.id === row.id) {
      writeBoardItem(home, { ...item, delivery: { ...item.delivery, id, status: "pending" } });
    }
  }
  if (row.kind === "task") {
    commitTask(home, row.context.ownerTaskId, task => ({
      ...task, timeline: task.timeline.map(event => "deliveryId" in event && event.deliveryId === row.id
        && event.delivery === "queued" ? { ...event, deliveryId: id } : event),
    }));
  }
  if (row.kind === "worker") {
    const { worker, workerId, ownerEpoch, eventId, outcome, body } = row.report;
    const confirmation = { workerId, ownerEpoch, eventId, starter: row.target, superseded: false, digestId: id };
    recordTaskWorkerReply({ ...worker, home, confirmation }, outcome, body);
  }
}

function digestBatch(home: string, rows: Outgoing[], indexes: DigestNotice["rows"]) {
  const { target, id } = rows[0];
  const file = contextPath(home, target);
  const state = loadState(file);
  const claim = reserveDigest(file, state, indexes, id);
  return {
    count: rows.length, message: digestText(indexes),
    refused: () => claim.finish("refused"),
    async confirm(result: TerminalReceipt) {
      boardTransaction(home, () => {
        for (const row of rows) {
          if (settleDelivery(home, row.id, result.status)) deferBody(home, row);
        }
        claim.finish(result.status === "delivered" || result.status === "unknown" ? result.status : "refused");
      });
    },
  };
}

export function prepareOutgoing(home: string, queue: readonly QueuedDelivery[]) {
  return boardTransaction(home, () => {
    const rows: Outgoing[] = [];
    const candidates: DeliveryCandidate[] = [];
    for (const { id, context, message, target } of queue) {
      if (!isRecord(context) || context.kind !== "outbox" || context.id !== id) break;
      const row = queuedDelivery(home, id);
      if (!row || row.target !== target || row.message !== message) break;
      const item = candidate(home, row);
      if (item === "single" && !rows.length) {
        return { count: 1, message, confirm: (result: TerminalReceipt) => confirm(home, result, { rows: [row] }) };
      }
      if (!item || item === "single") break;
      candidates.push(item);
      rows.push(row);
    }
    const batch = selectDeliveryBatch(candidates);
    if (!batch) return;
    const members = rows.slice(0, batch.count);
    if (batch.kind === "digest") return digestBatch(home, members, batch.rows);
    const message = batch.count === 1 ? members[0].message : batch.message;
    const { taskId, ownerEpoch } = candidates[0];
    const mixed = batch.count > 1 && message.startsWith("[BATCH] ") ? { message, taskId, ownerEpoch } : undefined;
    return {
      count: batch.count, message,
      current: () => members.every(({ id }) => {
        const row = queuedDelivery(home, id);
        const item = row && candidate(home, row);
        return !!item && item !== "single" && item.current?.active === true;
      }),
      confirm: (result: TerminalReceipt) => confirm(home, result, { rows: members, batch: mixed }),
    };
  });
}
