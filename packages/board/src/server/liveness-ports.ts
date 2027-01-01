import { existsSync } from "node:fs";
import { hcGetTerminalAsync, hcRunAsync, parseHcCliResult } from "@herdr-bots/hc/cli";
import { pendingTerminalDeliveries, readTerminalDelivery, transportRootFromEnv, waitForTerminalDeliveryAsync } from "@herdr-bots/hc/delivery";
import { publishDeliveries } from "@herdr-bots/collab/delivery";
import { readJsonFile } from "@herdr-bots/collab/io";
import type { LivenessPorts } from "@herdr-bots/collab/liveness-ports";
import { runtimeEntries } from "../config/runtime-entries.js";

export function boardLivenessPorts(env: NodeJS.ProcessEnv = process.env): LivenessPorts {
  const transportRoot = transportRootFromEnv(env);
  return {
    pendingDeliveries: homes => pendingTerminalDeliveries(homes, transportRoot),
    probeTerminal: (target, { env: callEnv, signal, timeoutMs }) =>
      hcGetTerminalAsync(target, { env: callEnv, signal, timeout: timeoutMs }),
    startPublish: (home, callEnv, options) =>
      publishDeliveries(home, callEnv, { ...options, entry: runtimeEntries().boardEntry }),
    waitDelivery: (home, id, timeoutMs) =>
      waitForTerminalDeliveryAsync(home, id, timeoutMs, transportRootFromEnv(env)),
    readDelivery: (home, id) => readTerminalDelivery(home, id, transportRoot),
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
