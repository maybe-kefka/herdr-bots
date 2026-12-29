import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { findHomeDir, normalizeHomePath } from "../workspace/paths.js";
import { inferHcErrorKind, parseHcCliResult } from "../board/hc/hc-cli-result.js";

export const INBOX_SEQ = "bots.inbox_seq";
export const PROGRESS_SEQ = "bots.progress_seq";
export const STATE_LABEL = "bots.state";

export interface HcTerminalDetail {
  address: string;
  name: string | null;
  state: string;
  parent: string | null;
  kind: string | null;
  labels: Record<string, string>;
}

export interface HcExecResult {
  status: number | null;
  stdout: string;
  stderr: string;
  error?: Error;
}

export class HcCliError extends Error {
  readonly kind: string | null;
  readonly code: string | null;
  constructor(message: string, kind: string | null = null) {
    super(message);
    this.name = "HcCliError";
    this.kind = kind;
    this.code = kind;
  }
}

export function hcExec(args: string[], timeout = 15000): HcExecResult {
  const res = spawnSync("hc", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout });
  return {
    status: res.status,
    stdout: res.stdout ?? "",
    stderr: res.stderr ?? "",
    ...(res.error ? { error: res.error } : {}),
  };
}

function parseHcFailure(res: HcExecResult): { kind: string | null; message: string } {
  const candidates = [
    res.stdout.trim(),
    res.stderr.trim(),
    ...res.stdout.split(/\r?\n/).reverse().map(line => line.trim()),
    ...res.stderr.split(/\r?\n/).reverse().map(line => line.trim()),
  ];
  for (const candidate of candidates) {
    if (!candidate.startsWith("{")) continue;
    const parsed = parseHcCliResult(candidate);
    if (!parsed.error) continue;
    const kind = parsed.errorKind ?? inferHcErrorKind(parsed.error);
    return { kind, message: parsed.error };
  }
  if (res.error) return { kind: "unavailable", message: res.error.message };
  const message = (res.stdout || res.stderr).trim() || `hc exited with status ${res.status}`;
  return { kind: inferHcErrorKind(message), message };
}

export function hcFailure(res: HcExecResult, operation: string): HcCliError {
  const { kind, message } = parseHcFailure(res);
  return new HcCliError(`${operation}: ${message}`, kind);
}

function toDetail(raw: Record<string, unknown>): HcTerminalDetail | null {
  const address = typeof raw.address === "string" ? raw.address : "";
  if (!address) return null;
  const labels: Record<string, string> = {};
  if (raw.labels && typeof raw.labels === "object" && !Array.isArray(raw.labels)) {
    for (const [key, value] of Object.entries(raw.labels as Record<string, unknown>)) {
      if (value !== null && value !== undefined) labels[key] = String(value);
    }
  }
  return {
    address,
    name: typeof raw.name === "string" && raw.name ? raw.name : null,
    state: typeof raw.state === "string" && raw.state ? raw.state : "unknown",
    parent: typeof raw.parent === "string" && raw.parent ? raw.parent : null,
    kind: labels.kind ?? null,
    labels,
  };
}

export function hcGetDetail(id: string, timeout = 8000): HcTerminalDetail | null {
  if (!id || /\s/.test(id)) return null;
  const res = hcExec(["get", id, "--json"], timeout);
  if (res.error || res.status !== 0) return null;
  try {
    const parsed = JSON.parse(res.stdout) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return toDetail(parsed as Record<string, unknown>);
  } catch {
    return null;
  }
}

export function listLocalTerminalDetails(): HcTerminalDetail[] {
  const res = hcExec(["ls", "--all", "--json"], 12000);
  if (res.error || res.status !== 0) throw hcFailure(res, "hc ls failed");
  let parsed: unknown;
  try {
    parsed = JSON.parse(res.stdout);
  } catch {
    throw new HcCliError("hc ls failed: invalid JSON output");
  }
  const terminals = parsed && typeof parsed === "object" && !Array.isArray(parsed)
    ? (parsed as { terminals?: unknown }).terminals : null;
  if (!Array.isArray(terminals)) throw new HcCliError("hc ls failed: missing terminals list");
  const details = new Map<string, HcTerminalDetail>();
  for (const entry of terminals) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const address = (entry as { address?: unknown }).address;
    if (typeof address !== "string" || !address || address.includes("/")) continue;
    const detail = hcGetDetail(address);
    if (detail && !detail.address.includes("/")) details.set(detail.address, detail);
  }
  return [...details.values()];
}

export function isInfrastructureTerminal(detail: { kind?: string | null; labels?: Record<string, string> }): boolean {
  const kind = detail.kind ?? detail.labels?.kind ?? null;
  return kind === "board" || kind === "board-link";
}

export function parseSeq(value: string | undefined): number {
  if (!value) return 0;
  if (!/^\d+$/.test(value.trim())) return 0;
  const parsed = Number(value.trim());
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : 0;
}

function lockRoot(lockHome?: string | null): string {
  const explicit = lockHome?.trim();
  if (explicit) return join(normalizeHomePath(explicit), ".herdr-bots", "runtime", "locks");
  const found = findHomeDir({ callerCwd: process.cwd() });
  if (found) return join(found.home, ".herdr-bots", "runtime", "locks");
  const uid = typeof process.getuid === "function" ? process.getuid() : "user";
  return join(tmpdir(), `herdr-bots-locks-${uid}`);
}

export function withLabelLock<T>(key: string, fn: () => T, lockHome?: string | null): T {
  const root = lockRoot(lockHome);
  mkdirSync(root, { recursive: true });
  const hash = createHash("sha256").update(key).digest("hex").slice(0, 20);
  const lockDir = join(root, hash);
  const deadline = Date.now() + 12000;
  while (true) {
    try {
      mkdirSync(lockDir);
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      try {
        if (Date.now() - statSync(lockDir).mtimeMs > 15000) {
          rmSync(lockDir, { recursive: true, force: true });
          continue;
        }
      } catch {
        continue;
      }
      if (Date.now() > deadline) throw new HcCliError(`Timed out waiting for terminal label lock (${key})`);
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
    }
  }
  try {
    return fn();
  } finally {
    rmSync(lockDir, { recursive: true, force: true });
  }
}

export function hcLabel(address: string, labels: Record<string, string>, timeout = 8000): void {
  const pairs = Object.entries(labels).map(([key, value]) => `${key}=${value}`);
  if (!pairs.length) return;
  const res = hcExec(["label", address, ...pairs], timeout);
  if (res.error || res.status !== 0) throw hcFailure(res, `hc label failed for ${address}`);
}

const SEQUENCE_UPDATE_TIMEOUT_MS = 5000;

export function incrementInboxSeq(address: string, lockHome?: string | null): number {
  return withLabelLock(`inbox:${address}`, () => {
    const detail = hcGetDetail(address, SEQUENCE_UPDATE_TIMEOUT_MS);
    if (!detail) throw new HcCliError(`Target terminal not found while updating inbox sequence: ${address}`);
    const next = parseSeq(detail.labels[INBOX_SEQ]) + 1;
    hcLabel(detail.address, { [INBOX_SEQ]: String(next) }, SEQUENCE_UPDATE_TIMEOUT_MS);
    return next;
  }, lockHome);
}

export function updateProgressState(
  address: string, state: "replied" | "blocked" | "sent", submittedInbox: number,
): { progressSeq: number; superseded: boolean; labelError?: unknown } {
  return withLabelLock(`progress:${address}`, () => {
    const detail = hcGetDetail(address, SEQUENCE_UPDATE_TIMEOUT_MS);
    if (!detail) throw new HcCliError(`Sender terminal not found while updating progress: ${address}`);
    const inbox = parseSeq(detail.labels[INBOX_SEQ]);
    const progress = parseSeq(detail.labels[PROGRESS_SEQ]);
    // Preserve the initial progress marker only if no inbox has arrived since submission.
    const next = Math.max(submittedInbox, inbox === 0 ? 1 : 0);
    if (progress > next) return { progressSeq: progress, superseded: true };
    const result = { progressSeq: next, superseded: inbox > submittedInbox };
    try {
      hcLabel(detail.address, { [PROGRESS_SEQ]: String(next), [STATE_LABEL]: state }, SEQUENCE_UPDATE_TIMEOUT_MS);
      return result;
    } catch (labelError) {
      return { ...result, labelError };
    }
  });
}
