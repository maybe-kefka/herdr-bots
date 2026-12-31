import { existsSync } from "node:fs";
import { hcGetTerminalAsync, hcRunAsync, parseHcCliResult } from "@herdr-bots/hc/cli";
import { pendingTerminalDeliveries, readTerminalDelivery, waitForTerminalDeliveryAsync } from "@herdr-bots/hc/delivery";
import { publishDeliveries } from "@herdr-bots/collab/delivery";
import { readJsonFile } from "@herdr-bots/collab/io";
import type { LivenessPorts } from "@herdr-bots/collab/liveness-ports";
import { runtimeEntries } from "../config/runtime-entries.js";

export function boardLivenessPorts(): LivenessPorts {
  return {
    pendingDeliveries: homes => pendingTerminalDeliveries(homes),
    probeTerminal: (target, { env, signal, timeoutMs }) =>
      hcGetTerminalAsync(target, { env, signal, timeout: timeoutMs }),
    startPublish: (home, env, options) =>
      publishDeliveries(home, env, { ...options, entry: runtimeEntries().boardEntry }),
    waitDelivery: (home, id, timeoutMs) => waitForTerminalDeliveryAsync(home, id, timeoutMs),
    readDelivery: (home, id) => readTerminalDelivery(home, id),
    markerExists: marker => existsSync(marker),
    readMarker: marker => readJsonFile(marker),
    sendDirect: async (env, target, text, signal) => parseHcCliResult(
      await hcRunAsync(["send", "--json", target, "--", text], { env, signal }),
    ).error,
    writeLabel: async (env, address, assignment, signal) => parseHcCliResult(
      await hcRunAsync(["label", address, assignment], { env, timeout: 8000, signal }),
    ).error,
  };
}
