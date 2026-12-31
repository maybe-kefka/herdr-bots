import type { BoardItem } from "@herdr-bots/protocol/types";
import type { TerminalReceipt } from "@herdr-bots/hc/delivery";
import { writeBoardItem } from "../capabilities/asks/items.js";

export { formatAnswerValue, formatBoardReply } from "../capabilities/asks/answers.js";

export function finishAnswer(home: string, item: BoardItem, receipt: TerminalReceipt): BoardItem {
  const now = new Date().toISOString();
  const delivery = {
    id: receipt.id, target: receipt.target || item.delivery.target,
    attempts: item.delivery.attempts + 1, lastAttemptAt: now, outcome: receipt.status,
  };
  return writeBoardItem(home, {
    ...item,
    delivery: receipt.status === "delivered"
      ? { ...delivery, status: "delivered", deliveredAt: receipt.deliveredAt ?? now }
      : { ...delivery, status: "delivery_failed", error: receipt.error },
  });
}
