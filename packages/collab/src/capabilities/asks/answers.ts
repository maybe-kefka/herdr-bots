import type { BoardItem } from "@herdr-bots/protocol/types";
import { validateAnswers } from "@herdr-bots/protocol/fields";
import { boardTransaction } from "../../adapters/sqlite/connection.js";
import {
  readAskMeta, readStoredItem, storeOpenAnswer,
} from "../../adapters/sqlite/assets.js";
import { enqueueDelivery } from "../../adapters/sqlite/queue.js";
import { readTaskOrNull } from "../../adapters/storage.js";
import { TaskStoreError } from "../../model/errors.js";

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
  const meta = readAskMeta(home, item.id);
  enqueueDelivery(home, id, {
    kind: "ask", target, message: formatBoardReply(item), context: { askId: item.id },
    taskId: item.taskId, ownerEpoch: meta?.askedEpoch ?? task?.ownerEpoch, eventId: event?.id,
  });
}

interface AnswerOptions {
  readonly noSend?: boolean;
}

interface AskAnswerHooks {
  readonly validateScope?: (item: BoardItem) => void;
  readonly onAnswered?: (item: BoardItem) => void;
}

export function answerStoredAsk(
  home: string, id: string, rawAnswers: unknown, options: AnswerOptions = {}, hooks: AskAnswerHooks = {},
): BoardItem {
  return boardTransaction(home, () => {
    const current = readStoredItem(home, id);
    if (!current) throw new TaskStoreError(`Board item not found: ${id}`, 404, "not_found");
    hooks.validateScope?.(current);
    if (current.status !== "open") {
      throw new TaskStoreError(`Board item ${id} is already answered`, 409, "already_answered");
    }
    const answers = validateAnswers(current.fields, rawAnswers);
    const now = new Date().toISOString();
    const target = current.delivery?.target ?? current.replyTo ?? null;
    const send = !options.noSend && typeof target === "string" && target.trim().length > 0;
    const next: BoardItem = {
      ...current,
      status: "answered",
      answers,
      answeredAt: now,
      delivery: {
        status: send ? "delivering" : "pending",
        target,
        attempts: current.delivery?.attempts ?? 0,
      },
      updatedAt: now,
    };
    storeOpenAnswer(home, next);
    hooks.onAnswered?.(next);
    if (send && target) queueAnswer(home, next, target);
    return next;
  });
}

export function saveBoardAnswers(
  home: string,
  id: string,
  rawAnswers: unknown,
  options: AnswerOptions = {},
): BoardItem {
  return answerStoredAsk(home, id, rawAnswers, options);
}
