import type { BoardItem } from "@herdr-bots/protocol/types";
import { validateAnswers } from "@herdr-bots/protocol/fields";
import { commitAnswer } from "../../adapters/sqlite/assets.js";
import { enqueueDelivery } from "../../adapters/sqlite/queue.js";
import { readTaskOrNull } from "../../adapters/storage.js";

export function formatAnswerValue(value: unknown): string {
  if (Array.isArray(value)) return value.map(item => formatAnswerValue(item)).join(", ");
  if (typeof value === "boolean") return value ? "true" : "false";
  return String(value ?? "").replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/\|/g, "\\|");
}

export function formatBoardReply(item: BoardItem): string {
  const answers = item.answers ?? {};
  const rendered = item.fields
    .filter(field => Object.hasOwn(answers, field.name))
    .map(field => `${field.name}=${formatAnswerValue(answers[field.name])}`);
  const parts = [
    `[BOARD_REPLY] id=${item.id} scope=${item.scope ?? "-"}`,
    item.title,
    ...rendered,
  ];
  return parts.join(" | ");
}

export function queueAnswer(home: string, item: BoardItem, target: string, id = `ask-${item.id}-${item.delivery.attempts}`) {
  const task = item.taskId ? readTaskOrNull(home, item.taskId) : null;
  const event = task?.timeline.find(entry => entry.kind === "ask" && entry.itemId === item.id);
  enqueueDelivery(home, id, {
    kind: "ask", target, message: formatBoardReply(item), context: { askId: item.id },
    taskId: item.taskId, ownerEpoch: task?.ownerEpoch, eventId: event?.id,
  });
}

export function saveBoardAnswers(
  home: string,
  id: string,
  rawAnswers: unknown,
  options: { noSend?: boolean } = {},
): BoardItem {
  return commitAnswer(home, id, item => {
    if (item.status !== "open") {
      throw Object.assign(new Error(`Board item ${id} is already answered`), { statusCode: 409 });
    }
    const answers = validateAnswers(item.fields, rawAnswers);
    const now = new Date().toISOString();
    const next: BoardItem = {
      ...item,
      status: "answered",
      answers,
      answeredAt: now,
      delivery: {
        status: options.noSend ? "pending" : "delivering",
        target: item.delivery?.target ?? item.replyTo ?? null,
        attempts: item.delivery?.attempts ?? 0,
      },
    };
    if (!options.noSend && next.delivery.target) queueAnswer(home, next, next.delivery.target);
    return { ...next, updatedAt: new Date().toISOString() };
  });
}
