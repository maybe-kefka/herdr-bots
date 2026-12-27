import { HcRequestError, HcRpcError } from "../hc/index.js";
import { hcAvailable, hcRun, type HcExecOptions } from "../hc/cli.js";
import { isRecord } from "../store/index.js";
import { parseHcCliResult } from "./http.js";
import {
  BatchTerminalError,
  toBatchTerminalRecord,
  type BatchCleanAdapter,
  type BatchTerminalRecord,
} from "./terminal-batch.js";

export interface BatchTerminalHost {
  hcOptions: HcExecOptions;
  isUnifiedSubscribed(): boolean;
  requestUnified(method: string, params: Record<string, unknown>): Promise<unknown>;
  cachedTerminal(id: string): Record<string, unknown> | null;
  cachedTerminals(): Record<string, unknown>[];
  listLocalCli(): Array<Record<string, unknown>> | null;
  markUnifiedFinished(address: string, raw?: Record<string, unknown> | null): void;
  removeUnifiedTerminal(address: string): void;
  refreshSnapshot(): void;
}

function mapRpcError(error: unknown, operation: string): BatchTerminalError {
  if (error instanceof HcRpcError) {
    if (error.kind === "not_found") return new BatchTerminalError("not_found", error.message);
    if (error.kind === "finished") return new BatchTerminalError("finished", error.message);
    if (error.kind === "live") return new BatchTerminalError("live", error.message);
    if (error.kind === "unavailable") return new BatchTerminalError("unavailable", error.message);
    if (error.kind === "invalid_params" || error.kind === "machine_unknown") {
      return new BatchTerminalError("invalid_params", error.message);
    }
    return new BatchTerminalError("other", error.message);
  }
  if (error instanceof HcRequestError) {
    if (error.delivery === "unsent") return new BatchTerminalError("unsent", error.message);
    return new BatchTerminalError("unknown_outcome", `${error.message}; ${operation} outcome unknown`);
  }
  const message = error instanceof Error ? error.message : String(error);
  return new BatchTerminalError("other", message);
}

function mapCliFailure(stdout: string, stderr: string, fallback: string): BatchTerminalError {
  const parsed = parseHcCliResult(stdout);
  const detail = parsed.error ?? (`${stdout}${stderr}`.trim() || fallback);
  const kind = parsed.errorKind;
  if (kind === "not_found") return new BatchTerminalError("not_found", detail);
  if (kind === "finished") return new BatchTerminalError("finished", detail);
  if (kind === "live") return new BatchTerminalError("live", detail);
  if (kind === "unavailable") return new BatchTerminalError("unavailable", detail);
  if (kind === "invalid_params" || kind === "machine_unknown") return new BatchTerminalError("invalid_params", detail);
  const lower = detail.toLowerCase();
  if (/not_found|not found/.test(lower)) return new BatchTerminalError("not_found", detail);
  if (/finished|not live/.test(lower)) return new BatchTerminalError("finished", detail);
  if (/still live|\blive\b/.test(lower)) return new BatchTerminalError("live", detail);
  if (/unavailable|enoent/.test(lower)) return new BatchTerminalError("unavailable", detail);
  return new BatchTerminalError("other", detail);
}

function cliSpawnFailure(error: unknown): BatchTerminalError {
  const code = (error as NodeJS.ErrnoException | null)?.code;
  if (code === "ENOENT") return new BatchTerminalError("unavailable", "hc unavailable");
  const message = error instanceof Error ? error.message : String(error);
  return new BatchTerminalError("other", message);
}

function parseRawRecord(value: unknown): BatchTerminalRecord | null {
  return isRecord(value) ? toBatchTerminalRecord(value) : null;
}

function cliGet(host: BatchTerminalHost, id: string): BatchTerminalRecord | null {
  const result = hcRun(["get", id, "--json"], { ...host.hcOptions, timeout: 3000 });
  if (result.error) throw cliSpawnFailure(result.error);
  if (result.status !== 0) {
    const mapped = mapCliFailure(result.stdout ?? "", result.stderr ?? "", "hc get failed");
    if (mapped.code === "not_found") return null;
    throw mapped;
  }
  let parsed: unknown;
  try { parsed = JSON.parse(result.stdout ?? ""); } catch {
    throw new BatchTerminalError("other", "Invalid hc get output");
  }
  return parseRawRecord(parsed);
}

async function unifiedGet(host: BatchTerminalHost, id: string): Promise<BatchTerminalRecord | null> {
  const cached = parseRawRecord(host.cachedTerminal(id));
  if (cached) return cached;
  try {
    const raw = await host.requestUnified("terminal.get", { terminal: id });
    return parseRawRecord(raw);
  } catch (error) {
    const mapped = mapRpcError(error, "terminal.get");
    if (mapped.code === "unsent") return cliGet(host, id);
    if (mapped.code === "not_found") return null;
    throw mapped;
  }
}

function appendRawRecord(target: Map<string, BatchTerminalRecord>, raw: Record<string, unknown>): void {
  const record = toBatchTerminalRecord(raw);
  if (record) target.set(record.address, record);
}

function collectCliRecords(host: BatchTerminalHost): BatchTerminalRecord[] | null {
  const rawList = host.listLocalCli();
  if (!rawList) return null;
  const records = new Map<string, BatchTerminalRecord>();
  for (const raw of rawList) {
    const address = typeof raw.address === "string" ? raw.address : "";
    if (!address || address.includes("/")) continue;
    try {
      const detail = cliGet(host, address);
      if (detail) records.set(detail.address, detail);
    } catch (error) {
      if (error instanceof BatchTerminalError && error.code === "not_found") continue;
      throw error;
    }
  }
  return [...records.values()];
}

async function listLocal(host: BatchTerminalHost): Promise<BatchTerminalRecord[]> {
  const records = new Map<string, BatchTerminalRecord>();
  const appendCli = (): boolean => {
    const cli = collectCliRecords(host);
    if (!cli) return false;
    for (const record of cli) records.set(record.address, record);
    return true;
  };

  if (host.isUnifiedSubscribed()) {
    for (const raw of host.cachedTerminals()) appendRawRecord(records, raw);
    let rpcError: BatchTerminalError | null = null;
    try {
      const result = await host.requestUnified("terminal.list", {});
      const terminals = isRecord(result) && Array.isArray(result.terminals) ? result.terminals : [];
      for (const raw of terminals) if (isRecord(raw)) appendRawRecord(records, raw);
      return [...records.values()];
    } catch (error) {
      rpcError = mapRpcError(error, "terminal.list");
    }
    if (appendCli()) return [...records.values()];
    if (records.size > 0) return [...records.values()];
    throw rpcError;
  }

  if (appendCli()) return [...records.values()];
  if (!hcAvailable({ ...host.hcOptions, timeout: 2000 })) {
    throw new BatchTerminalError("unavailable", "hc unavailable");
  }
  throw new BatchTerminalError("other", "hc ls failed");
}

function cliKill(host: BatchTerminalHost, address: string): void {
  const result = hcRun(["kill", address], { ...host.hcOptions, timeout: 8000 });
  if (result.error) throw cliSpawnFailure(result.error);
  if (result.status !== 0) {
    throw mapCliFailure(result.stdout ?? "", result.stderr ?? "", "hc kill failed");
  }
}

function cliKillWithCache(host: BatchTerminalHost, address: string): void {
  try {
    cliKill(host, address);
    host.markUnifiedFinished(address, null);
  } catch (error) {
    if (error instanceof BatchTerminalError && error.code === "finished") host.markUnifiedFinished(address, null);
    throw error;
  }
}

function cliRm(host: BatchTerminalHost, address: string): void {
  const result = hcRun(["rm", address], { ...host.hcOptions, timeout: 8000 });
  if (result.error) throw cliSpawnFailure(result.error);
  if (result.status !== 0) {
    throw mapCliFailure(result.stdout ?? "", result.stderr ?? "", "hc rm failed");
  }
}

function cliRmWithCache(host: BatchTerminalHost, address: string): void {
  cliRm(host, address);
  host.removeUnifiedTerminal(address);
}

export function createBatchCleanAdapter(host: BatchTerminalHost, timeoutMs: number): BatchCleanAdapter {
  return {
    timeoutMs,
    async listLocal() {
      return listLocal(host);
    },
    async resolve(id) {
      if (host.isUnifiedSubscribed()) return unifiedGet(host, id);
      return cliGet(host, id);
    },
    async kill(address) {
      if (host.isUnifiedSubscribed()) {
        try {
          const raw = await host.requestUnified("terminal.kill", { terminal: address });
          host.markUnifiedFinished(address, isRecord(raw) ? raw : null);
          return;
        } catch (error) {
          const mapped = mapRpcError(error, "terminal.kill");
          if (mapped.code === "unsent") {
            cliKillWithCache(host, address);
            return;
          }
          if (mapped.code === "finished") {
            host.markUnifiedFinished(address, null);
            throw mapped;
          }
          throw mapped;
        }
      }
      cliKillWithCache(host, address);
    },
    async rm(address) {
      if (host.isUnifiedSubscribed()) {
        try {
          await host.requestUnified("terminal.rm", { terminal: address });
          host.removeUnifiedTerminal(address);
          return;
        } catch (error) {
          const mapped = mapRpcError(error, "terminal.rm");
          if (mapped.code === "unsent") {
            cliRmWithCache(host, address);
            return;
          }
          throw mapped;
        }
      }
      cliRmWithCache(host, address);
    },
    refreshSnapshot() {
      host.refreshSnapshot();
    },
    sleep(ms) {
      return new Promise(resolvePromise => setTimeout(resolvePromise, ms));
    },
  };
}
