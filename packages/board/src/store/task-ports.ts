import { hcGetTerminalAsync, hcTerminalsByAnyLabel } from "@herdr-bots/hc/cli";
import { inspectTerminal } from "@herdr-bots/hc/delivery";
import type { TaskServicePorts } from "@herdr-bots/collab/task-service";
import { scanTaskHandlerBots } from "../config/handlers.js";
import { runtimeEntries } from "../config/runtime-entries.js";
import { buildTaskLaunchCommand, defaultTaskLaunchExecutor, parseTaskLaunchReceipt } from "./owner-launch.js";
import { observeRole } from "./task-trace.js";
import { traceNode } from "./trace-session.js";

export const boardTaskPorts: TaskServicePorts = {
  scanBots: scanTaskHandlerBots,
  terminalProbe: {
    inspectTerminal: (target, options) => inspectTerminal(target, options),
    listTerminalsByLabel: (filters, options) => hcTerminalsByAnyLabel(filters, options),
    getTerminal: (id, options) => hcGetTerminalAsync(id, options),
  },
  traceNode,
  observeRole,
  launch: {
    buildCommand: buildTaskLaunchCommand,
    execute: defaultTaskLaunchExecutor,
    parseReceipt: parseTaskLaunchReceipt,
  },
  boardEntry: () => runtimeEntries().boardEntry,
};
