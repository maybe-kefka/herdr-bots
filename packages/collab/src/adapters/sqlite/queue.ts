import type { DatabaseSync } from "node:sqlite";
import { fingerprint } from "../fingerprint.js";
import { boardTransaction, tryBoardTransaction, withDatabase, withReadableDatabase } from "./connection.js";
import { parse } from "./records.js";

interface DeliveryBatch {
  message: string; taskId: string; ownerEpoch: number; target: string; ids: string[];
}

// Record the envelope before settling its originals, in the same commit as the receipts.
export function commitDelivery<T>(home: string, change: () => T, batch?: DeliveryBatch): T {
  return boardTransaction(home, () => {
    if (batch && batch.ids.every(id => deliveryStatus(home, id) === "queued")) {
      const { message, taskId, ownerEpoch, target, ids } = batch;
      withDatabase(home, db => db.prepare(`INSERT INTO delivery_batches(head_id,digest,task_id,owner_epoch,target,members)
        VALUES (?,?,?,?,?,?)`).run(ids[0], fingerprint(message), taskId, ownerEpoch, target, JSON.stringify(ids)));
    }
    return change();
  });
}

export function tryCommitDelivery<T>(home: string, change: () => T) {
  return tryBoardTransaction(home, change);
}

export function readQueuedDelivery(home: string, id: string): unknown {
  return withReadableDatabase<unknown>(home, () => null, db => {
    const row = db.prepare("SELECT data FROM delivery_queue WHERE id=? AND status='queued'").get(id);
    return row && parse(row);
  });
}

export function enqueueDelivery<T extends { target: string }>(home: string, id: string, original: T): void {
  withDatabase(home, db => db.prepare("INSERT INTO delivery_queue(id,data) VALUES (?,?)")
    .run(id, JSON.stringify(original)));
}

export function deliveryStatus(home: string, id: string) {
  const status = withReadableDatabase<unknown>(home, () => undefined,
    db => db.prepare("SELECT status FROM delivery_queue WHERE id=?").get(id)?.status);
  return typeof status === "string" ? status : undefined;
}

export function settleDelivery(home: string, id: string, status: string) {
  return withDatabase(home, db => db.prepare("UPDATE delivery_queue SET status=? WHERE id=? AND status='queued'")
    .run(status, id).changes === 1);
}

export function readDeliveryBatch(home: string, message: string) {
  return withReadableDatabase<ReturnType<typeof readDeliveryBatchRow>>(home, () => undefined, db => readDeliveryBatchRow(db, message));
}

function readDeliveryBatchRow(db: DatabaseSync, message: string) {
  const [batch, duplicate] = db.prepare("SELECT * FROM delivery_batches WHERE digest=? LIMIT 2").all(fingerprint(message));
  if (!batch || duplicate || typeof batch.members !== "string" || typeof batch.target !== "string") return;
  if (typeof batch.task_id !== "string" || typeof batch.owner_epoch !== "number") return;
  const ids: unknown = JSON.parse(batch.members);
  if (!Array.isArray(ids) || ids.length < 2 || ids[0] !== batch.head_id || new Set(ids).size !== ids.length) return;
  const original = db.prepare("SELECT data FROM delivery_queue WHERE id=? AND target=? AND status='delivered'");
  const members = [];
  for (const id of ids) {
    if (typeof id !== "string") return;
    const row = original.get(id, batch.target);
    if (!row) return;
    members.push({ id, data: parse(row) });
  }
  return { taskId: batch.task_id, ownerEpoch: batch.owner_epoch, target: batch.target, members };
}

interface DeliveryListRow {
  readonly seq: number;
  readonly id: string;
  readonly target: string;
  readonly status: string;
  readonly data: unknown;
}

export function listDeliveries(home: string, status?: string): DeliveryListRow[] {
  return withReadableDatabase<DeliveryListRow[]>(home, () => [], db => {
    const query = "SELECT seq,id,target,status,data FROM delivery_queue";
    const rows = status === undefined ? db.prepare(query + " ORDER BY seq").all()
      : db.prepare(query + " WHERE status=? ORDER BY seq").all(status);
    return rows.map(row => {
      const { seq, id, target, status } = row;
      if (typeof seq !== "number" || typeof id !== "string" || typeof target !== "string" || typeof status !== "string") {
        throw new Error("Invalid Board queue record");
      }
      return { seq, id, target, status, data: parse(row) };
    });
  });
}
