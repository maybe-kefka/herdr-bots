import { currentTaskOwner, type TaskRecord } from "@herdr-bots/protocol/tasks";
import type { CanonicalTranscriptEntry } from "@herdr-bots/bots/types";
import { verifiedBatch, type ResidentContext, type ResidentEvent } from "./batch-proof.js";

// The runner wraps a new assignment or resumption in a second [TASK] envelope.
// A reused terminal receives the inner envelope directly.
const LAUNCH = /^\[TASK\] (?:scope=[\w.-]+ \| )?task_id=([\w.-]+)(?= \| |$)/;
const DIRECT = /^\[(TASK|TASK_FOLLOWUP)\] \| task=([\w.-]+)(?= \| |$)/;
const NUDGE = /^\[HARNESS_NUDGE\] task_id=([\w.-]+)(?= \| |$)/;
const REPORT = /^\[(RESULT|BLOCKED)\] (?:scope=[^|\r\n]+ \| )?task_id=([\w.-]+) \| event_id=[\w.-]+ \| \S/;

function inboundKind(text: string, id: string) {
  const launch = LAUNCH.exec(text);
  if (launch && launch[1] !== id) return null;
  const nested = launch ? text.search(/ \| \[TASK(?:_FOLLOWUP)?\] \| /) : -1;
  const direct = DIRECT.exec(nested < 0 ? text : text.slice(nested + 3));
  if (direct) return direct[2] === id ? direct[1] : null;
  if (launch) return nested < 0 ? "TASK" : null;
  if (NUDGE.exec(text)?.[1] === id) return "HARNESS_NUDGE";
  const report = REPORT.exec(text);
  return report?.[2] === id ? report[1] : null;
}

function residentInbound(context: ResidentContext) {
  const { task, role } = context;
  const repeated = task.roles.some(item => item.id !== role.id && item.terminalId === role.terminalId);
  const workers = new Set(task.roles.filter(item => item.role === "worker" && item.ownerEpoch === role.epoch &&
    item.reportToTerminalId === role.terminalId).map(item => item.id));
  const events = new Map<string, ResidentEvent>();
  const seen = new Set<string>();
  for (const event of task.timeline) {
    if (seen.has(event.id)) {
      events.delete(event.id);
      continue;
    }
    seen.add(event.id);
    if (event.taskId !== task.id) continue;
    if (event.kind !== "owner" && event.kind !== "message" && event.kind !== "reply") continue;
    if (event.epoch !== role.epoch || (event.terminalId && event.terminalId !== role.terminalId)) continue;
    if (event.kind === "owner" && event.action === "detached") continue;
    if (event.kind === "message" && event.channel !== "user") continue;
    if (event.kind === "reply" && (!event.workerId || !workers.has(event.workerId))) continue;
    events.set(event.id, event);
  }
  return (text: string) => {
    if (text.startsWith(`[BATCH] task_id=${task.id} | `)) return verifiedBatch(context, events, text);
    const kind = inboundKind(text, task.id);
    if (!kind) return false;
    for (const field of text.matchAll(/(?:^|\s|\|)task(?:_id)?=([^\s|]*)/g)) {
      if (field[1] !== task.id) return false;
    }
    const ids = [...text.matchAll(/(?:^|\s|\|)event_id=([^\s|]*)/g)];
    const resumes = [...text.matchAll(/(?:^|\s|\|)resume_event_id=([^\s|]*)/g)];
    if (resumes.length) {
      const resumed = events.get(resumes[0][1]);
      if (kind !== "TASK_FOLLOWUP" || resumes.length !== 1 || resumed?.kind !== "owner" || resumed.action !== "resumed") return false;
    }
    const header = text.slice(0, ids[0]?.index);
    const batches = [...header.matchAll(/ \| batch_size=([^\s|]*)/g)];
    if (batches.length) {
      if (kind !== "TASK_FOLLOWUP" || batches.length !== 1 || ids.length < 2 || batches[0][1] !== String(ids.length)) return false;
      // Like single events, every member must resolve uniquely within this role's window.
      let index = 0;
      for (const event of events.values()) {
        if (event.id !== ids[index][1]) continue;
        if (event.kind !== "message") return false;
        if (++index === ids.length) return true;
      }
      return false;
    }
    if (!ids.length) return !repeated && !resumes.length;
    const event = ids.length === 1 && events.get(ids[0][1]);
    if (!event) return false;
    if (kind === "HARNESS_NUDGE") return true;
    if (kind === "TASK") return event.kind === "owner";
    if (kind === "TASK_FOLLOWUP") return event.kind === "message";
    return event.kind === "reply" && event.outcome.toUpperCase() === kind;
  };
}

function segmentBoundary(entry: CanonicalTranscriptEntry) {
  return entry.kind === "user" || entry.kind === "compaction" || (entry.kind === "tool" && entry.orphan);
}

function verified(entry: CanonicalTranscriptEntry, matches: (text: string) => boolean) {
  return entry.kind === "user" && entry.source !== "unknown" && !entry.truncated && matches(entry.text);
}

export function latestResidentInbound(entries: CanonicalTranscriptEntry[], tasks: TaskRecord[], home?: string): string | null {
  for (let index = entries.length - 1; index >= 0; index--) {
    const entry = entries[index];
    if (segmentBoundary(entry)) {
      return tasks.find(task => verified(entry, residentInbound({ task, role: currentTaskOwner(task), home })))?.id ?? null;
    }
  }
  return null;
}

export function residentSteps(entries: CanonicalTranscriptEntry[], context: ResidentContext): CanonicalTranscriptEntry[] {
  const matches = residentInbound(context);
  const steps: CanonicalTranscriptEntry[] = [];
  let active = false;
  for (const entry of entries) {
    if (segmentBoundary(entry)) {
      active = verified(entry, matches);
    } else if (active && (entry.kind === "assistant" || entry.kind === "tool")) {
      // Model and provider may be inherited from another turn of the session.
      if (entry.kind === "assistant") {
        const { text, thinking, durationMs, truncated, timestamp } = entry;
        steps.push({ kind: "assistant", text, thinking, durationMs, truncated, timestamp });
      } else steps.push({ ...entry, toolCallId: `tool-${steps.length}` });
    }
  }
  return steps;
}
