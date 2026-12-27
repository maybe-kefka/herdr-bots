import { isRecord } from "../store/index.js";

export const MAX_BATCH_CLEAN_IDS = 100;
const TERMINAL_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._/-]*$/;

export class BatchTerminalError extends Error {
  readonly code: string;
  readonly statusCode: number;
  constructor(code: string, message: string) {
    super(message);
    this.name = "BatchTerminalError";
    this.code = code;
    this.statusCode = code === "unavailable" ? 503
      : code === "not_found" ? 404
        : code === "invalid_params" ? 400
          : code === "forbidden" ? 403
            : 502;
  }
}

export interface BatchTerminalRecord {
  address: string;
  name: string | null;
  state: string;
  parent: string | null;
  labels: Record<string, unknown>;
}

export interface BatchCleanAdapter {
  listLocal(): Promise<BatchTerminalRecord[]>;
  resolve(id: string): Promise<BatchTerminalRecord | null>;
  kill(address: string): Promise<void>;
  rm(address: string): Promise<void>;
  refreshSnapshot(): void;
  sleep(ms: number): Promise<void>;
  timeoutMs: number;
  pollIntervalMs?: number;
}

export type BatchCleanInitialState = "live" | "finished" | "unknown";
export type BatchCleanOperation = "kill+rm" | "rm" | "none";
export type BatchCleanStage = "resolve" | "guard" | "kill" | "rm";

export interface BatchCleanItemResult {
  id: string;
  address: string;
  name: string | null;
  initialState: BatchCleanInitialState;
  operation: BatchCleanOperation;
  ok: boolean;
  stage?: BatchCleanStage;
  error?: string;
}

export interface BatchCleanResponse {
  ok: boolean;
  total: number;
  succeeded: number;
  failed: number;
  live: number;
  finished: number;
  results: BatchCleanItemResult[];
}

export function toBatchTerminalRecord(raw: Record<string, unknown>): BatchTerminalRecord | null {
  const address = typeof raw.address === "string" ? raw.address : "";
  if (!address || !TERMINAL_ID_PATTERN.test(address) || address.includes("/")) return null;
  return {
    address,
    name: typeof raw.name === "string" && raw.name ? raw.name : null,
    state: typeof raw.state === "string" && raw.state ? raw.state : "unknown",
    parent: typeof raw.parent === "string" && raw.parent ? raw.parent : null,
    labels: isRecord(raw.labels) ? { ...raw.labels } : {},
  };
}

function badRequest(message: string): Error {
  return Object.assign(new Error(message), { statusCode: 400 });
}

export function parseBatchCleanIds(body: Record<string, unknown>): string[] {
  const raw = body.ids;
  if (!Array.isArray(raw) || raw.length === 0) throw badRequest("Expected a non-empty ids array");
  if (raw.length > MAX_BATCH_CLEAN_IDS) throw badRequest(`Too many terminals: at most ${MAX_BATCH_CLEAN_IDS} per request`);
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const value of raw) {
    if (typeof value !== "string" || !TERMINAL_ID_PATTERN.test(value)) throw badRequest("Invalid terminal id");
    if (value.includes("/")) throw badRequest("Remote terminals are not managed by this board");
    if (!seen.has(value)) {
      seen.add(value);
      ids.push(value);
    }
  }
  return ids;
}

function errorCode(error: unknown): string | null {
  if (error instanceof BatchTerminalError) return error.code;
  if (error && typeof error === "object" && typeof (error as { code?: unknown }).code === "string") {
    return (error as { code: string }).code;
  }
  return null;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function initialStateOf(record: BatchTerminalRecord): BatchCleanInitialState {
  if (record.state === "live") return "live";
  if (record.state === "finished") return "finished";
  return "unknown";
}

function isProtectedRecord(record: BatchTerminalRecord): string | null {
  const kind = record.labels.kind;
  if (kind === "board") return "The board terminal cannot be managed through the board API";
  if (kind === "board-link") return "Board link terminals cannot be managed through the board API";
  return null;
}

interface PreparedEntry {
  inputId: string;
  record: BatchTerminalRecord | null;
  result: BatchCleanItemResult;
  orderIndex: number;
}

function baseResult(inputId: string, record: BatchTerminalRecord | null): BatchCleanItemResult {
  const live = record?.state === "live";
  return {
    id: inputId,
    address: record?.address ?? inputId,
    name: record?.name ?? null,
    initialState: record ? initialStateOf(record) : "unknown",
    operation: record ? (live ? "kill+rm" : "rm") : "none",
    ok: false,
  };
}

function buildChildren(records: Map<string, BatchTerminalRecord>): Map<string, string[]> {
  const children = new Map<string, string[]>();
  for (const record of records.values()) {
    if (!record.parent || record.parent === record.address) continue;
    const list = children.get(record.parent) ?? [];
    list.push(record.address);
    children.set(record.parent, list);
  }
  return children;
}

function hasUnselectedLiveDescendant(
  address: string,
  records: Map<string, BatchTerminalRecord>,
  children: Map<string, string[]>,
  selectedAddresses: Set<string>,
): boolean {
  const stack = [...(children.get(address) ?? [])];
  const seen = new Set<string>();
  while (stack.length > 0) {
    const childAddress = stack.pop()!;
    if (seen.has(childAddress)) continue;
    seen.add(childAddress);
    const child = records.get(childAddress);
    if (child && !selectedAddresses.has(childAddress) && child.state !== "finished") return true;
    stack.push(...(children.get(childAddress) ?? []));
  }
  return false;
}

function depthOf(address: string, records: Map<string, BatchTerminalRecord>): number {
  let depth = 0;
  let current = records.get(address)?.parent ?? null;
  const seen = new Set<string>([address]);
  while (current) {
    if (seen.has(current)) break;
    seen.add(current);
    const parent = records.get(current);
    if (!parent) break;
    depth += 1;
    current = parent.parent;
  }
  return depth;
}

async function sleepFor(adapter: BatchCleanAdapter, remainingMs: number, pollMs: number): Promise<void> {
  await adapter.sleep(Math.max(1, Math.min(pollMs, remainingMs)));
}

async function removeAfterKill(
  adapter: BatchCleanAdapter,
  address: string,
  timeoutMs: number,
  pollMs: number,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (true) {
    let current: BatchTerminalRecord | null | undefined;
    try {
      current = await adapter.resolve(address);
    } catch {
      current = undefined;
    }
    if (current === undefined || current === null || current.state !== "live") break;
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      throw new BatchTerminalError("timeout", "Terminal did not become removable after kill before timeout");
    }
    await sleepFor(adapter, remaining, pollMs);
  }
  while (true) {
    try {
      await adapter.rm(address);
      return;
    } catch (error) {
      const code = errorCode(error);
      if (code === "not_found") return;
      const remaining = deadline - Date.now();
      if (code === "live" && remaining > 0) {
        await sleepFor(adapter, remaining, pollMs);
        continue;
      }
      throw error;
    }
  }
}

export async function runBatchClean(ids: string[], adapter: BatchCleanAdapter): Promise<BatchCleanResponse> {
  const timeoutMs = Math.max(0, Math.floor(adapter.timeoutMs));
  const pollMs = Math.max(10, Math.floor(adapter.pollIntervalMs ?? 100));
  const localList = await adapter.listLocal();
  const localByAddress = new Map<string, BatchTerminalRecord>();
  for (const record of localList) localByAddress.set(record.address, record);

  const entries: PreparedEntry[] = [];
  const seenAddresses = new Set<string>();
  for (const [index, inputId] of ids.entries()) {
    let record: BatchTerminalRecord | null = null;
    try {
      record = await adapter.resolve(inputId);
    } catch (error) {
      const result = baseResult(inputId, null);
      result.stage = "resolve";
      result.error = errorCode(error) === "not_found" ? "Terminal not found" : errorMessage(error);
      entries.push({ inputId, record: null, result, orderIndex: index });
      continue;
    }
    if (!record) {
      const result = baseResult(inputId, null);
      result.stage = "resolve";
      result.error = "Terminal not found";
      entries.push({ inputId, record: null, result, orderIndex: index });
      continue;
    }
    if (seenAddresses.has(record.address)) {
      const result = baseResult(inputId, record);
      result.stage = "resolve";
      result.error = `Duplicate terminal selection: ${record.address}`;
      entries.push({ inputId, record, result, orderIndex: index });
      continue;
    }
    seenAddresses.add(record.address);
    localByAddress.set(record.address, record);
    entries.push({ inputId, record, result: baseResult(inputId, record), orderIndex: index });
  }

  const selectedAddresses = new Set(entries.filter(entry => entry.record).map(entry => entry.record!.address));
  const children = buildChildren(localByAddress);
  for (const entry of entries) {
    if (!entry.record || entry.result.error) continue;
    const protectedMessage = isProtectedRecord(entry.record);
    if (protectedMessage) {
      entry.result.stage = "guard";
      entry.result.operation = "none";
      entry.result.error = protectedMessage;
      continue;
    }
    if (entry.record.state === "live" &&
        hasUnselectedLiveDescendant(entry.record.address, localByAddress, children, selectedAddresses)) {
      entry.result.stage = "guard";
      entry.result.operation = "none";
      entry.result.error = "Terminal has unselected live child terminals that would end with it; select them together or leave this parent selected out";
    }
  }

  const processable = entries
    .filter(entry => entry.record && !entry.result.error)
    .sort((a, b) => depthOf(b.record!.address, localByAddress) - depthOf(a.record!.address, localByAddress) || a.orderIndex - b.orderIndex);

  try {
    for (const entry of processable) {
      const record = entry.record!;
      const live = record.state === "live";
      let stage: BatchCleanStage = live ? "kill" : "rm";
      try {
        if (live) {
          try {
            await adapter.kill(record.address);
          } catch (error) {
            if (errorCode(error) !== "finished") throw error;
          }
          stage = "rm";
          await removeAfterKill(adapter, record.address, timeoutMs, pollMs);
        } else {
          try {
            await adapter.rm(record.address);
          } catch (error) {
            if (errorCode(error) === "live") {
              entry.result.operation = "kill+rm";
              stage = "kill";
              try {
                await adapter.kill(record.address);
              } catch (killError) {
                if (errorCode(killError) !== "finished") throw killError;
              }
              stage = "rm";
              await removeAfterKill(adapter, record.address, timeoutMs, pollMs);
            } else {
              throw error;
            }
          }
        }
        entry.result.ok = true;
        delete entry.result.stage;
        delete entry.result.error;
      } catch (error) {
        entry.result.ok = false;
        entry.result.stage = stage;
        entry.result.error = errorMessage(error);
      }
    }
  } finally {
    adapter.refreshSnapshot();
  }

  const results = entries.map(entry => entry.result);
  const succeeded = results.filter(result => result.ok).length;
  const failed = results.length - succeeded;
  return {
    ok: failed === 0,
    total: results.length,
    succeeded,
    failed,
    live: results.filter(result => result.initialState === "live").length,
    finished: results.filter(result => result.initialState === "finished").length,
    results,
  };
}
