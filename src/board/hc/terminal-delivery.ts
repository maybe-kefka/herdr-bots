import type { HcProbeOptions } from "@herdr-bots/hc/cli";
import {
  inspectTerminal as inspect, runTerminalDeliveryHolder as runHolder, runTerminalSend as send,
  type HolderOptions, type SendOptions,
} from "@herdr-bots/hc/delivery";
import { isRecordValue } from "./client-parse.js";

export {
  cleanupTerminalDeliveries, pendingTerminalDeliveries, readTerminalDelivery, submitTerminalDelivery,
  waitForTerminalDelivery, waitForTerminalDeliveryAsync, type TerminalDelivery, type TerminalReceipt,
  type TerminalInspection, type TerminalOutcome,
} from "@herdr-bots/hc/delivery";

function infrastructureKind({ kind, labels }: Record<string, unknown>) {
  return [kind, isRecordValue(labels) && labels.kind].find(value => value === "board" || value === "board-link");
}

export function inspectTerminal(target: string, options: HcProbeOptions = {}) {
  return inspect(target, { ...options, infrastructureKind });
}

export function runTerminalSend(request: Parameters<typeof send>[0], options: SendOptions = {}) {
  return send(request, { ...options, infrastructureKind });
}

export function runTerminalDeliveryHolder(options: HolderOptions) {
  return runHolder({ ...options, infrastructureKind });
}
