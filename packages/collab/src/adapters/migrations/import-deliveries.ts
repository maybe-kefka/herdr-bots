import { existsSync, lstatSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { isPidAlive, readJsonFile } from "../io.js";
import { isRecord } from "@herdr-bots/protocol/types";
import { validateTaskRecord } from "@herdr-bots/protocol/task-validation";
import { isTaskId } from "@herdr-bots/protocol/tasks";
import type { LegacyRecord } from "./records.js";
import { validItem } from "../codecs.js";

interface Pending {
  source: string;
  target: string;
  taskId?: string;
  ownerEpoch?: number;
  eventIds?: string[];
  itemId?: string;
  uncertain?: boolean;
}

function references(records: Iterable<LegacyRecord>) {
  const pending = new Map<string, Pending>();
  for (const { table, source, data } of records) {
    if (table === "tasks") {
      const task = validateTaskRecord(data);
      for (const event of task.timeline) {
        if (!("delivery" in event) || (event.delivery !== "queued" && event.delivery !== "unknown")) continue;
        const id = event.deliveryId ?? `event-${event.id}`;
        const old = pending.get(id);
        pending.set(id, {
          source, target: event.terminalId ?? "", taskId: task.id, ownerEpoch: event.epoch ?? task.ownerEpoch,
          eventIds: [...old?.eventIds ?? [], event.id], uncertain: event.delivery === "unknown" || old?.uncertain,
        });
      }
    }
    if (table === "items" && validItem(data) && data.status === "answered") {
      const d = data.delivery;
      if (d.status !== "delivering" && d.outcome !== "unknown" && !(d.status === "pending" && d.id)) continue;
      pending.set(d.id ?? `ask-${data.id}-${d.attempts}`, {
        source, target: d.target ?? data.replyTo ?? "", taskId: data.taskId, itemId: data.id, uncertain: d.outcome === "unknown",
      });
    }
  }
  return pending;
}

function boardRequest(context: unknown) {
  return isRecord(context) && (isTaskId(context.ownerTaskId) || typeof context.askId === "string"
    || (context.kind === "collab" && isRecord(context.report) && isRecord(context.report.worker)
      && isTaskId(context.report.worker.taskId)));
}

function matches(context: unknown, ref: Pending | undefined): boolean {
  if (!isRecord(context)) return false;
  if (!ref) return context.kind === "collab" && boardRequest(context);
  if (ref.itemId) return context.askId === ref.itemId && !("ownerTaskId" in context || "kind" in context);
  return !("askId" in context || "kind" in context) && context.ownerTaskId === ref.taskId
    && context.ownerEpoch === ref.ownerEpoch && context.target === ref.target
    && typeof context.eventId === "string" && Boolean(ref.eventIds?.includes(context.eventId));
}

// The transport owns these journals (including live claims and shared queue files).
// Copy evidence, never move it out from under a holder or a non-Board sender.
export function legacyDeliveries(dir: string, rows: Iterable<LegacyRecord>, add: (row: LegacyRecord) => void,
  skip: (source: string, error: unknown) => void) {
  const root = join(dir, "..", "deliveries");
  const originals = new Map(Array.from(rows, row => [row.source, row]));
  const pending = references(originals.values());
  const order = new Set<string>();
  const entries = existsSync(root) && lstatSync(root).isDirectory() ? readdirSync(root, { withFileTypes: true }) : [];
  for (const entry of entries) {
    if (!entry.isFile() || !/^\.queue-.*\.json$/.test(entry.name)) continue;
    const ids = readJsonFile(join(root, entry.name));
    if (Array.isArray(ids)) for (const id of ids) if (typeof id === "string") order.add(id);
  }
  for (const id of pending.keys()) order.add(id);
  const journals = new Set(entries.filter(entry => entry.isDirectory()).map(entry => entry.name));
  for (const id of journals) order.add(id);
  for (const id of order) {
    const ref = pending.get(id);
    const path = join(root, id);
    const source = relative(dir, path);
    if (!/^[\w-]{1,100}$/.test(id)) {
      if (ref) skip(ref.source, "Invalid legacy delivery id");
      continue;
    }
    function read(file: string) {
      const name = join(path, `${file}.json`);
      if (!journals.has(id) || !existsSync(name)) return;
      const value = lstatSync(name).isFile() ? readJsonFile(name) : null;
      return isRecord(value) ? value : null;
    }
    const request = read("request") ?? read("claimed");
    if (!ref && !boardRequest(request?.context)) continue;
    const state = read("state");
    const receipt = read("receipt");
    const target = ref?.target || (typeof request?.target === "string" ? request.target : "");
    const live = typeof state?.pid === "number" && isPidAlive(state.pid);
    const unsent = state?.sending === false && !live && state.target === target && request?.target === target
      && typeof request.message === "string" && matches(request.context, ref);
    let status = "unknown";
    if (!ref?.uncertain && receipt === undefined && (unsent || (ref && id.startsWith("digest-") && !state))) status = "queued";
    if (!ref?.uncertain && receipt?.id === id && receipt.target === target && receipt.status === "delivered") status = "delivered";
    if (status === "unknown") skip(source, `Uncertain legacy delivery ${id}, do not replay`);
    if (ref && status !== "queued") applyReceipt(originals.get(ref.source), id, status, receipt);
    add({ table: "delivery_queue", id, source, data: { kind: "legacy", ...ref, target, request, state, receipt, status } });
  }
}

// Import any final evidence with the business record, including a lost holder's uncertainty.
function applyReceipt(row: LegacyRecord | undefined, id: string, status: string, receipt: unknown) {
  const deliveredAt = isRecord(receipt) && typeof receipt.deliveredAt === "string"
    && Number.isFinite(Date.parse(receipt.deliveredAt)) ? receipt.deliveredAt : undefined;
  const result = status === "delivered" ? { deliveredAt } : { error: "Missing reliable legacy send confirmation" };
  if (row?.table === "items" && validItem(row.data) && row.data.delivery.status === "delivering") {
    const delivered = status === "delivered";
    const outcome: "delivered" | "unknown" = delivered ? "delivered" : "unknown";
    const deliveryStatus: "delivered" | "delivery_failed" = delivered ? "delivered" : "delivery_failed";
    const delivery = { ...row.data.delivery, id, outcome, ...result, status: deliveryStatus };
    row.data = { ...row.data, delivery };
  }
  if (row?.table === "tasks") {
    const task = validateTaskRecord(row.data);
    const timeline = task.timeline.map(event => "delivery" in event && event.delivery === "queued"
      && (event.deliveryId ?? `event-${event.id}`) === id ? { ...event, delivery: status, ...result } : event);
    row.data = validateTaskRecord({ ...task, timeline });
  }
}
