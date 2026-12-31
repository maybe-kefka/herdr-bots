import { currentTaskOwner, type TaskRecord } from "@herdr-bots/protocol/tasks";
import type { BoardDelivery } from "@herdr-bots/protocol/types";
import type { DigestRow } from "../model/inputs.js";

export function residentOwner(task: TaskRecord, terminalId: string): boolean {
  const owner = currentTaskOwner(task);
  return task.status !== "done" && owner.session === "resident" && owner.terminalId === terminalId;
}

// Keep digest IDs distinct from terminal journals, which have their own senders and receipts.
const DIGEST_PREFIX = "digest-";

export function digestDeliveryId(id: string) {
  return DIGEST_PREFIX + id;
}

export function queuedAnswer(delivery: BoardDelivery, target: string) {
  return delivery.status === "pending" && delivery.target === target && delivery.id?.startsWith(DIGEST_PREFIX);
}

export function queuedInput(event: TaskRecord["timeline"][number], target: string) {
  return (event.kind === "owner" || event.kind === "message" || event.kind === "reply")
    && event.delivery === "queued" && event.terminalId === target && event.deliveryId?.startsWith(DIGEST_PREFIX);
}

export interface DigestNotice {
  home: string;
  target: string;
  rows: DigestRow[];
}
