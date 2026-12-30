import type { QueuedDelivery } from "@herdr-bots/hc/delivery";
import type { TaskDeliveryState, TaskRecord } from "@herdr-bots/protocol/tasks";
import type { DigestNotice, TaskInput } from "./task-context.js";

interface DeliveryAttempt extends QueuedDelivery {
  readonly taskId: string;
  readonly ownerEpoch: number;
  readonly eventId: string;
  readonly status: TaskDeliveryState;
  // Resolve against the live recipient and outstanding event after the ready probe.
  readonly current: (Pick<TaskRecord, "id" | "title" | "ownerEpoch" | "status"> & {
    readonly target: string | null;
    readonly active: boolean;
    readonly pending: boolean;
  }) | null;
}

export type DeliveryCandidate = DeliveryAttempt & (
  | { readonly kind: "TASK_FOLLOWUP"; readonly taskDir: string }
  | { readonly kind: Exclude<TaskInput["kind"], "TASK_FOLLOWUP"> | "HARNESS_NUDGE" }
);

type DeliveryBatch =
  | { kind: "send"; count: number; message: string }
  | { kind: "digest"; count: number; rows: DigestNotice["rows"] };

function followupHeader(item: Extract<DeliveryCandidate, { kind: "TASK_FOLLOWUP" }>) {
  return `[TASK_FOLLOWUP] | task=${item.taskId} | task_dir=${item.taskDir} | `;
}

function activeMessage(members: DeliveryCandidate[]): string {
  const latest = members.map(item => item.kind).lastIndexOf("HARNESS_NUDGE");
  const parts = members.filter((item, i) => item.kind !== "HARNESS_NUDGE" || i === latest);
  const first = parts[0];
  if (parts.length === 1) return first.message;
  if (first.kind === "TASK_FOLLOWUP" && parts.every(item => item.kind === first.kind && item.taskDir === first.taskDir)) {
    const prefix = followupHeader(first);
    const bodies = parts.map(item => item.message.slice(prefix.length));
    return `${prefix}batch_size=${parts.length} | ${bodies.join("\n\n")}`;
  }
  const header = `[BATCH] task_id=${first.taskId} | batch_size=${parts.length}`;
  return [header, ...parts.map(item => item.message)].join("\n\n");
}

// An ineligible head must be reconciled separately. Never skip over it or resend it alone.
export function selectDeliveryBatch(queue: readonly DeliveryCandidate[]): DeliveryBatch | undefined {
  const head = queue[0];
  if (!head) return;
  const rows = new Map<string, DigestNotice["rows"][number]>();
  const members: DeliveryCandidate[] = [];
  let count = 0;
  for (const item of queue) {
    const { current } = item;
    if (item.status !== "queued" || !current?.pending || current.status === "done" || current.id !== item.taskId
      || item.ownerEpoch !== current.ownerEpoch || current.target !== item.target || item.target !== head.target
      || current.active !== head.current?.active) break;
    if (current.active) {
      if (item.taskId !== head.taskId || item.ownerEpoch !== head.ownerEpoch) break;
      if (item.kind === "TASK_FOLLOWUP" && !item.message.startsWith(`${followupHeader(item)}event_id=${item.eventId} | `)) break;
      members.push(item);
    } else {
      if (item.kind === "HARNESS_NUDGE") break;
      const { taskId, ownerEpoch, eventId, kind } = item;
      const key = `${taskId}:${ownerEpoch}`;
      const row: DigestNotice["rows"][number] = rows.get(key) ?? { key, taskId, title: current.title, inputs: [], fresh: true };
      row.inputs.push({ eventId, kind });
      rows.set(key, row);
    }
    count++;
  }
  if (!count) return;
  if (rows.size) return { kind: "digest", count, rows: [...rows.values()] };
  return { kind: "send", count, message: activeMessage(members) };
}
