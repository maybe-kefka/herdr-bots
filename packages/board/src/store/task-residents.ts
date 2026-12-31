import { isAbsolute } from "node:path";
import { isRecord } from "./types.js";
import { sameBoardHome } from "@herdr-bots/collab/paths";
import { hcTerminalsByAnyLabel } from "@herdr-bots/hc/cli";
import { assertSafeAgentCwd } from "@herdr-bots/bots/workspace";
import { inspectTerminal } from "@herdr-bots/hc/delivery";
import type { BoardTerminalView } from "@herdr-bots/protocol/terminal-types";
import type { TaskHandlerCatalogPayload, TaskHandlerEntry, TaskHandlerInstance } from "@herdr-bots/protocol/task-handlers";
import type { TaskRecord } from "@herdr-bots/protocol/tasks";
import { listTasks } from "@herdr-bots/collab/storage";
import { traceNode } from "./trace-session.js";

export type ResidentHandler = Pick<TaskHandlerEntry, "name" | "workspace" | "session" | "role"> & {
  mode?: TaskHandlerEntry["mode"];
};

function matchesResident(handler: ResidentHandler, terminal: { labels?: unknown; address?: unknown; cwd?: unknown }, tasks: TaskRecord[]) {
  const { labels, address, cwd } = terminal;
  if (handler.session !== "resident" || !isRecord(labels) || labels.kind !== "agent" || labels.bot !== handler.name
    || labels.team || labels.run || labels.parent_run || labels.owner || labels.reply_to
    || labels.role !== (handler.role ?? handler.name)
    || (handler.mode && labels.mode !== handler.mode)
    || typeof labels["bots.home"] !== "string" || !isAbsolute(labels["bots.home"])
    || !sameBoardHome(labels["bots.home"], handler.workspace) || typeof cwd !== "string" || !isAbsolute(cwd)) return false;

  // A task label alone may belong to a Worker or an exclusive Owner on another Board.
  let knownTask = !labels.task;
  for (const task of tasks) {
    for (const role of task.roles) {
      if (role.terminalId !== address) continue;
      if (role.role !== "owner" || role.session !== "resident" || role.name !== handler.name
        || !sameBoardHome(role.workspace, handler.workspace) || (role.active && !sameBoardHome(task.cwd, cwd))) return false;
      if (labels.task === task.id) knownTask = true;
    }
  }
  return knownTask;
}

export function withResidentInstances(
  home: string, catalog: TaskHandlerCatalogPayload, terminals: readonly BoardTerminalView[],
): TaskHandlerCatalogPayload {
  if (!terminals.length) return catalog;
  const tasks = listTasks(home);
  const handlers = catalog.workspaces.flatMap(group => group.ownHandlers);
  const roots = catalog.workspaces.map(group => group.path);
  const instances: TaskHandlerInstance[] = [];
  for (const terminal of terminals) {
    const { address, cwd, status } = terminal;
    if (!terminal.workspaceMatch || !cwd || terminal.state !== "live" || terminal.exitCode !== null
      || address.includes("/") || status === "blocked" || status === "error") continue;
    const handler = handlers.find(entry => matchesResident(entry, terminal, tasks));
    if (!handler) continue;
    try { assertSafeAgentCwd(cwd, roots); } catch { continue; }
    instances.push({ terminalId: address, name: handler.name, workspace: handler.workspace, cwd, status: status ?? "idle" });
  }
  return instances.length ? { ...catalog, instances } : catalog;
}

export function findResident(
  context: { home: string; env?: NodeJS.ProcessEnv; targetTerminalId?: string }, handler: ResidentHandler, cwd: string,
) {
  const tasks = listTasks(context.home);
  const probed = new Set<string>();
  let failure: string | undefined;
  const probe = (id: string, registered = false) => {
    if (probed.has(id)) return null;
    probed.add(id);
    const result = inspectTerminal(id, { env: context.env, timeout: 2500 });
    if (result.status === "fatal") {
      if (registered && result.reason !== "missing" && result.reason !== "exited") {
        failure = result.error;
      }
      return null;
    }
    if (result.target !== id) return null;
    const { terminal } = result;
    if (typeof terminal.cwd !== "string" || !sameBoardHome(terminal.cwd, cwd)
      || !matchesResident(handler, terminal, tasks)) return null;
    return { ok: true, reused: true, terminalId: id, managed: true, node: traceNode(terminal) };
  };
  if (context.targetTerminalId !== undefined) return probe(context.targetTerminalId);
  for (const task of tasks) {
    if (task.status === "done" || !sameBoardHome(task.cwd, cwd)) continue;
    const owner = task.roles.find(role => role.role === "owner" && role.active);
    if (owner?.role !== "owner" || !owner.terminalId || owner.session !== "resident" || owner.epoch !== task.ownerEpoch
      || owner.name !== handler.name || !sameBoardHome(owner.workspace, handler.workspace)) continue;
    const match = probe(owner.terminalId, true);
    if (match) return match;
  }
  const live = hcTerminalsByAnyLabel([`bot=${handler.name}`], { env: context.env, timeout: 2500 });
  for (const terminal of live ?? []) {
    if (typeof terminal.address !== "string" || terminal.address.includes("/")) continue;
    if (typeof terminal.cwd === "string" && !sameBoardHome(terminal.cwd, cwd)) continue;
    const match = probe(terminal.address);
    if (match) return match;
  }
  return failure ? { ok: false, reused: false, terminalId: null, error: failure } : null;
}
