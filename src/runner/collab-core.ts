import { executeReply as reply, executeSend as send } from "@herdr-bots/bots/runner";
import { bindRuntime } from "../config/runtime-entries.js";

export {
  executeClose, confirmCollabDelivery, type ReplyOptions, type SendOptions,
  type ReplyReceipt, type SendReceipt, type ReplyExtension,
} from "@herdr-bots/bots/runner";
export const executeReply = bindRuntime(reply);
export const executeSend = bindRuntime(send);
