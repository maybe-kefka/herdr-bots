import type { TaskRecord } from "@herdr-bots/protocol/tasks";
import type { TaskLocks } from "../adapters/storage.js";
import type { Turn } from "../adapters/turn-probe.js";
import { listBoardItems } from "../capabilities/asks/items.js";
import { pendingEvents } from "../task/ack.js";

export interface TaskResponseOptions {
  held?: TaskLocks;
  turn?: Turn;
}

export function ownerReceipts(options: {
  home: string;
  task: TaskRecord;
  turn: Turn;
  ids?: readonly string[];
}): string[] {
  const { home, task, turn, ids } = options;
  if (ids === undefined && !turn) return [];
  // Only legacy Asks lack an author. Avoid reading the inbox on the normal task write path.
  const legacy = task.timeline.some(event => event.kind === "ask" && !event.askerId);
  const pending = pendingEvents(task, legacy ? listBoardItems(home) : []);
  if (ids !== undefined) return [...new Set(ids)].filter(id => pending.has(id));
  if (!turn) return [];
  return task.timeline.filter(event => {
    if (!pending.has(event.id) || (event.kind !== "message" && event.kind !== "owner" && event.kind !== "reply")) return false;
    if (event.terminalId !== turn.target || !event.deliveredAt ||
        (event.delivery !== "delivered" && event.delivery !== "resumed")) return false;
    if (event.deliveredTurn !== undefined && event.deliveredTurn >= turn.turn) return false;
    return Date.parse(event.deliveredAt) < turn.start;
  }).map(event => event.id);
}
