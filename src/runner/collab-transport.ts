import { submitCollabDelivery as submit } from "@herdr-bots/bots/runner";
import { bindRuntime } from "../config/runtime-entries.js";

export { type CollabReceipt, type CollabSubmission, confirmCollabDelivery } from "@herdr-bots/bots/runner";
export const submitCollabDelivery = bindRuntime(submit);
