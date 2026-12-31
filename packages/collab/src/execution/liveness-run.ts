import { createHash } from "node:crypto";
import type { BoardItem } from "@herdr-bots/protocol/types";
import {
  candidateFor,
  childCompleted,
  isIdleStatus,
  LIVENESS_INBOX_SEQ,
  LIVENESS_PROGRESS_SEQ,
  LIVENESS_RUN_STALLED_SIG,
  LIVENESS_STATE,
  parseSeq,
  referencesTerminal,
  type LivenessTerminal,
} from "./liveness-state.js";

export function formatRunStalled(runId: string): string {
  return `[RUN_STALLED] run=${runId} | 该团队全部活跃节点均已静止且无进行中任务，可能存在互等停滞，请检查。`;
}

interface RunIdleState {
  since: number;
  signature: string;
}

interface RunStall {
  leader: LivenessTerminal;
  target: string;
  runId: string;
  signature: string;
}

function isClosed(node: LivenessTerminal): boolean {
  const state = node.labels[LIVENESS_STATE]?.trim();
  if (state !== "replied" && state !== "blocked") return false;
  return parseSeq(node.labels[LIVENESS_PROGRESS_SEQ]) >= parseSeq(node.labels[LIVENESS_INBOX_SEQ]);
}

function hasActivity(node: LivenessTerminal): boolean {
  return parseSeq(node.labels[LIVENESS_INBOX_SEQ]) > 0
    || parseSeq(node.labels[LIVENESS_PROGRESS_SEQ]) > 0
    || Boolean(node.labels[LIVENESS_STATE]?.trim());
}

function isUnclosed(node: LivenessTerminal): boolean {
  return !isClosed(node) && hasActivity(node);
}

function signatureFor(runId: string, members: LivenessTerminal[]): string {
  const entries = members.map(member => [
    member.address,
    parseSeq(member.labels[LIVENESS_INBOX_SEQ]),
    parseSeq(member.labels[LIVENESS_PROGRESS_SEQ]),
    member.labels[LIVENESS_STATE]?.trim() ?? "",
  ].join(":")).sort();
  return createHash("sha256").update(`${runId}\n${entries.join("\n")}`).digest("hex").slice(0, 32);
}

function referencesMember(token: string | undefined, members: LivenessTerminal[]): boolean {
  return members.some(member => referencesTerminal(token, member));
}

function hasActiveRunDependency(
  runId: string,
  members: LivenessTerminal[],
  terminals: LivenessTerminal[],
  items: BoardItem[],
): boolean {
  if (members.some(member => member.pendingDelivery)) return true;
  const memberSet = new Set(members.map(member => member.address));
  for (const terminal of terminals) {
    if (terminal.state !== "live") continue;
    if (terminal.kind === "job") {
      if (terminal.labels.run?.trim() === runId) return true;
      if (referencesMember(terminal.labels.owner, members)) return true;
    }
    if (terminal.kind === "agent" && referencesMember(terminal.labels.owner, members)) {
      if (memberSet.has(terminal.address)) continue;
      if (!childCompleted(terminal)) return true;
    }
  }
  for (const item of items) {
    if (item.status !== "open") continue;
    if (item.runId === runId || referencesMember(item.replyTo ?? undefined, members)) return true;
  }
  return false;
}

function pickLeader(members: LivenessTerminal[]): LivenessTerminal {
  const ownedInsideRun = (token: string | undefined) => {
    if (!token?.trim()) return false;
    return referencesMember(token, members);
  };
  const roleLeaders = members.filter(member => member.labels.role?.trim() === "leader");
  const pool = roleLeaders.length ? roleLeaders : members;
  const external = pool.find(member => !ownedInsideRun(member.labels.owner) && !ownedInsideRun(member.labels.reply_to));
  return external ?? pool[0];
}

export class RunStallTracker {
  private readonly idleState = new Map<string, RunIdleState>();
  constructor(private readonly idleDebounceMs: number) {}

  tick(terminals: LivenessTerminal[], items: BoardItem[], now: number): RunStall[] {
    const notices: RunStall[] = [];
    const groups = new Map<string, LivenessTerminal[]>();
    for (const node of terminals) {
      if (node.kind !== "agent" || node.state !== "live") continue;
      if (!candidateFor(node)) continue;
      const runId = node.labels.run?.trim();
      if (!runId) continue;
      const list = groups.get(runId) ?? [];
      list.push(node);
      groups.set(runId, list);
    }
    const activeRuns = new Set<string>();
    for (const [runId, members] of groups) {
      if (members.length < 2) continue;
      if (!members.every(member => isIdleStatus(member.status))) continue;
      if (hasActiveRunDependency(runId, members, terminals, items)) continue;
      if (!members.some(member => isUnclosed(member))) continue;
      activeRuns.add(runId);
      const signature = signatureFor(runId, members);
      const state = this.idleState.get(runId);
      if (!state || state.signature !== signature) {
        this.idleState.set(runId, { since: now, signature });
        continue;
      }
      if (now - state.since < this.idleDebounceMs) continue;
      const leader = pickLeader(members);
      const leaderUnclosed = isUnclosed(leader);
      const candidate = candidateFor(leader);
      const target = leaderUnclosed ? candidate?.reportTarget ?? leader.address : leader.address;
      if (leader.labels[LIVENESS_RUN_STALLED_SIG] !== signature) {
        notices.push({ leader, target, runId, signature });
      }
    }
    for (const runId of [...this.idleState.keys()]) {
      if (!activeRuns.has(runId)) this.idleState.delete(runId);
    }
    return notices;
  }
}
