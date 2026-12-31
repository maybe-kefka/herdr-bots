import { hcGetTerminalAsync, hcTerminalsByAnyLabel } from "@herdr-bots/hc/cli";
import { inspectTerminal } from "@herdr-bots/hc/delivery";
import { agyObservability, observability as codexObservability, piObservability, type SessionObservability } from "@herdr-bots/bots/observability";
import { observeRole } from "@herdr-bots/collab/evidence";
import { traceNode, type LaunchEvidencePorts } from "@herdr-bots/collab/launch-evidence";
import type { TaskServicePorts } from "@herdr-bots/collab/task-service";
import { scanTaskHandlerBots } from "../config/handlers.js";
import { runtimeEntries } from "../config/runtime-entries.js";
import { buildTaskLaunchCommand, defaultTaskLaunchExecutor, parseTaskLaunchReceipt } from "./owner-launch.js";

const BUILTIN_OBSERVERS = new Map<string, SessionObservability>([
  ["pi", piObservability], ["codex", codexObservability], ["agy", agyObservability],
]);

function launchEvidencePorts(): LaunchEvidencePorts {
  return {
    launcherEntry: runtimeEntries().botsEntry,
    adapterFor: cli => BUILTIN_OBSERVERS.get(cli) ?? null,
  };
}

export function boardTraceNode(raw: Record<string, unknown>) {
  return traceNode(raw, launchEvidencePorts());
}

export const boardTaskPorts: TaskServicePorts = {
  scanBots: scanTaskHandlerBots,
  terminalProbe: {
    inspectTerminal: (target, options) => inspectTerminal(target, options),
    listTerminalsByLabel: (filters, options) => hcTerminalsByAnyLabel(filters, options),
    getTerminal: (id, options) => hcGetTerminalAsync(id, options),
  },
  traceNode: boardTraceNode,
  observeRole,
  launch: {
    buildCommand: buildTaskLaunchCommand,
    execute: defaultTaskLaunchExecutor,
    parseReceipt: parseTaskLaunchReceipt,
  },
  boardEntry: () => runtimeEntries().boardEntry,
};
