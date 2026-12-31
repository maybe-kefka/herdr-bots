import { isDeepStrictEqual } from "node:util";
import { sameBoardHome } from "@herdr-bots/collab/paths";
import { isTaskId, type TaskRecord, type TaskRole, type TaskTraceNode } from "@herdr-bots/protocol/tasks";

function matchesRoot(task: TaskRecord, role: TaskRole, node: TaskTraceNode) {
  if (node.kind !== "agent" || node.terminalId !== role.terminalId || !node.home || !node.launchId) return false;
  if (!sameBoardHome(node.home, role.workspace)) return false;
  const reused = role.role === "owner" && role.session === "resident" && role.reused === true;
  if (node.taskId === null) {
    return reused && node.name === role.name && !!node.role && !node.team && !node.runId && !node.parentRun &&
      !!node.cwd && (!role.active || sameBoardHome(node.cwd, task.cwd));
  }
  if (node.taskId !== task.id && !(reused && isTaskId(node.taskId))) return false;
  return role.role === "worker" && role.kind === "team"
    ? node.team === role.name && !!node.runId : node.name === role.name;
}

// An empty trace records a failed launch check at selection. An absent trace on older
// records or task-labelled launches still permits discovery from a task-labelled snapshot.
export function missingResidentLaunch(role: TaskRole) {
  return role.role === "owner" && role.session === "resident" && role.reused && role.trace?.length === 0;
}

export function sameTraceLaunch(first: TaskTraceNode, next: TaskTraceNode) {
  return first.terminalId === next.terminalId && first.kind === next.kind && first.parent === next.parent &&
    first.team === next.team && first.runId === next.runId && first.parentRun === next.parentRun &&
    first.role === next.role && first.taskId === next.taskId && first.name === next.name && first.scope === next.scope &&
    first.home === next.home && first.cwd === next.cwd && first.createdMs === next.createdMs &&
    first.launchId === next.launchId && first.cli === next.cli && first.sessionDir === next.sessionDir;
}

// A null entry means hc listed a live terminal but could not verify its launch this time.
// An absent entry means the terminal is gone or no longer a trace candidate.
export type TraceSnapshot = ReadonlyMap<string, TaskTraceNode | null>;

function updateNode(previous: TaskTraceNode, next: TaskTraceNode | null | undefined) {
  if (next === null) return previous;
  if (!next || !sameTraceLaunch(previous, next)) {
    return previous.endedAt ? previous : { ...previous, status: "finished", endedAt: new Date().toISOString() };
  }
  return next.endedAt && previous.endedAt ? { ...next, endedAt: previous.endedAt } : next;
}

function belongsToParent(task: TaskRecord, parent: TaskTraceNode, node: TaskTraceNode) {
  if (parent.kind !== "agent" || !parent.runId || !node.runId || node.parent !== parent.terminalId) return false;
  if (node.taskId && node.taskId !== task.id) return false;
  if (task.roles.some(role => role.terminalId === node.terminalId)) return false;
  if (node.kind === "job") return node.runId === parent.runId && !node.parentRun;
  if (!node.role || !node.team || node.home !== parent.home || !node.launchId) return false;
  if (node.runId === parent.runId) return node.team === parent.team && !node.parentRun;
  return node.parentRun === parent.runId;
}

// hc may report descendants before their parents. Keep the persisted order parent-first so
// a read can recheck every link without trusting an arbitrary terminal ID from the request.
function teamTrace(task: TaskRecord, root: TaskTraceNode, nodes: Iterable<TaskTraceNode>) {
  const children = new Map<string, TaskTraceNode[]>();
  for (const node of nodes) {
    if (!node.parent || node.terminalId === root.terminalId) continue;
    const siblings = children.get(node.parent) ?? [];
    siblings.push(node);
    children.set(node.parent, siblings);
  }
  const trace = [root];
  const runs = new Set([root.runId]);
  const launches = new Set([root.launchId]);
  for (const parent of trace) {
    for (const node of children.get(parent.terminalId) ?? []) {
      if (!belongsToParent(task, parent, node)) continue;
      if (node.launchId && launches.has(node.launchId)) continue;
      if (node.parentRun && runs.has(node.runId)) continue;
      launches.add(node.launchId);
      runs.add(node.runId);
      trace.push(node);
    }
  }
  return trace;
}

export function observeRole(task: TaskRecord, role: TaskRole, snapshot: TraceSnapshot): TaskRole {
  if (!role.terminalId) return role;
  const live = snapshot.get(role.terminalId);
  const saved = role.trace?.[0];
  const root = saved ? updateNode(saved, live) : live;
  if (!root || !matchesRoot(task, role, root)) return role;
  let trace = [root];
  if (role.role === "worker" && role.kind === "team") {
    const candidates = new Map<string, TaskTraceNode>();
    for (const node of role.trace?.slice(1) ?? []) {
      candidates.set(node.terminalId, updateNode(node, snapshot.get(node.terminalId)));
    }
    if (live && sameTraceLaunch(root, live)) {
      for (const node of snapshot.values()) {
        if (!node?.parent || snapshot.get(node.parent) === null) continue;
        if (!candidates.has(node.terminalId)) candidates.set(node.terminalId, node);
      }
    }
    trace = teamTrace(task, root, candidates.values());
  }
  if (isDeepStrictEqual(trace, role.trace)) return role;
  return { ...role, trace };
}

export function observeTask(task: TaskRecord, snapshot: TraceSnapshot): TaskRecord {
  const roles = task.roles.map(role => {
    // Only the resident selection probe can establish a binding without a launch task label.
    if (missingResidentLaunch(role)) return role;
    if (!role.trace && role.terminalId && snapshot.get(role.terminalId)?.taskId === null) return role;
    return observeRole(task, role, snapshot);
  });
  return roles.some((role, i) => role !== task.roles[i]) ? { ...task, roles } : task;
}

export function taskTrace(task: TaskRecord, role: TaskRole, address: string) {
  const root = role.trace?.[0];
  if (!root || !matchesRoot(task, role, root)) return null;
  if (root.terminalId === address) return root;
  if (role.role !== "worker" || role.kind !== "team" || !role.trace?.some(node => node.terminalId === address)) return null;
  return teamTrace(task, root, role.trace).find(node => node.kind === "agent" && node.terminalId === address) ?? null;
}
