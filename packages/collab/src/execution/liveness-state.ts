import { isRecord, type BoardItem } from "@herdr-bots/protocol/types";

export const LIVENESS_INBOX_SEQ = "bots.inbox_seq";
export const LIVENESS_PROGRESS_SEQ = "bots.progress_seq";
export const LIVENESS_NUDGED_SEQ = "bots.nudged_seq";
export const LIVENESS_STALLED_SEQ = "bots.stalled_seq";
export const LIVENESS_STATE = "bots.state";
export const LIVENESS_RUN_STALLED_SIG = "bots.run_stalled_sig";

export interface LivenessTerminal {
  raw: Record<string, unknown>;
  address: string;
  name: string | null;
  kind: string | null;
  state: string;
  status: string | null;
  labels: Record<string, string>;
  pendingDelivery: boolean;
}

interface LivenessCandidate {
  owner: string | null;
  replyTo: string | null;
  reportTarget: string | null;
  scope: string;
}

export function normalizedStatus(raw: Record<string, unknown>, detail: Record<string, unknown> | null): string | null {
  if (typeof raw.status === "string") return raw.status;
  if (isRecord(raw.status) && typeof raw.status.state === "string") return raw.status.state;
  if (detail && isRecord(detail.status) && typeof detail.status.state === "string") return detail.status.state;
  if (detail && typeof detail.status === "string") return detail.status;
  return null;
}

export function parseSeq(value: string | undefined): number {
  if (!value) return 0;
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return 0;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : 0;
}

function normalizeLabels(raw: Record<string, unknown>): Record<string, string> {
  if (!isRecord(raw.labels)) return {};
  const labels: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw.labels)) {
    if (value !== null && value !== undefined) labels[key] = String(value);
  }
  return labels;
}

export function toTerminal(raw: Record<string, unknown>, pending?: ReadonlySet<string>): LivenessTerminal {
  const labels = normalizeLabels(raw);
  const status = normalizedStatus(raw, null);
  return {
    raw,
    pendingDelivery: typeof raw.address === "string" && !!pending?.has(raw.address),
    address: typeof raw.address === "string" ? raw.address : "",
    name: typeof raw.name === "string" && raw.name ? raw.name : null,
    kind: labels.kind ?? null,
    state: typeof raw.state === "string" && raw.state ? raw.state : "unknown",
    status: status ? status.trim().toLowerCase() : null,
    labels,
  };
}

export function referencesTerminal(token: string | undefined, terminal: { address: string; name: string | null }): boolean {
  if (!token) return false;
  return token === terminal.address || (terminal.name !== null && token === terminal.name);
}

function localTargetToken(token: string | undefined, self: { address: string; name: string | null }): string | null {
  const trimmed = typeof token === "string" ? token.trim() : "";
  if (!trimmed || trimmed.includes("/") || trimmed.includes("\0")) return null;
  if (trimmed === self.address || (self.name !== null && trimmed === self.name)) return null;
  return trimmed;
}

export function candidateFor(node: LivenessTerminal): LivenessCandidate | null {
  if (node.kind !== "agent" || !node.address || node.address.includes("/")) return null;
  const owner = localTargetToken(node.labels.owner, node);
  const replyTo = localTargetToken(node.labels.reply_to, node);
  if (!owner && !replyTo) return null;
  const scope = node.labels.scope?.trim() || "-";
  return { owner, replyTo, reportTarget: owner ?? replyTo, scope };
}

export function isIdleStatus(status: string | null): boolean {
  return status === "idle" || status === "done";
}

export function isCrashState(node: LivenessTerminal): boolean {
  return node.state === "finished" || node.status === "error";
}

export function exitDescription(node: LivenessTerminal): string {
  const raw = node.raw;
  const code = raw.exit_code ?? raw.exitCode;
  if (typeof code === "number" && Number.isFinite(code)) return String(code);
  if (typeof code === "string" && code.trim()) return code.trim();
  if (typeof raw.reason === "string" && raw.reason.trim()) return raw.reason.trim();
  if (typeof raw.signal === "string" && raw.signal.trim()) return raw.signal.trim();
  return node.status === "error" ? "error" : "unknown";
}

export function childCompleted(child: LivenessTerminal): boolean {
  const state = child.labels[LIVENESS_STATE]?.trim();
  if (state !== "replied" && state !== "blocked") return false;
  return parseSeq(child.labels[LIVENESS_PROGRESS_SEQ]) >= parseSeq(child.labels[LIVENESS_INBOX_SEQ]);
}

export function isWaiting(node: LivenessTerminal, terminals: LivenessTerminal[], items: BoardItem[]): boolean {
  if (node.pendingDelivery) return true;
  for (const other of terminals) {
    if (other.address === node.address) continue;
    if (other.state !== "live") continue;
    if (other.kind === "job" && referencesTerminal(other.labels.owner, node)) return true;
    if (other.kind === "agent" && referencesTerminal(other.labels.owner, node) && !childCompleted(other)) return true;
    if (!other.address.includes("/") && other.labels.reply_to === node.address) return true;
  }
  for (const item of items) {
    if (item.status === "open" && referencesTerminal(item.replyTo ?? undefined, node)) return true;
  }
  return false;
}
