import {
  HcFramedAttachSession, HcRpcError, HcRequestError,
  type HcAttachResult, type HcClientAttachSession, type HcEventNotification, type HcEventSnapshot,
} from "../hc/index.js";
import { hcAvailable, hcGetTerminal, hcRun } from "../hc/cli.js";
import { isRecord } from "../store/index.js";
import { parseBoundedQueryInt, terminalDimensions } from "./terminal-view.js";
import { sendJson, SSE_HEADERS } from "./http.js";
import type { IncomingMessage, ServerResponse } from "node:http";
import { BoardServerTerminalState } from "./terminal-state.js";
import type { TerminalStreamAttachOutcome } from "./types.js";

// hc 统一事件订阅、RPC 与终端制御映射。
export abstract class BoardServerUnified extends BoardServerTerminalState {
  protected applyUnifiedSnapshot(snapshot: HcEventSnapshot): void {
    this.liveTerminals.clear();
    for (const terminal of snapshot.terminals) {
      const address = typeof terminal.address === "string" ? terminal.address : "";
      if (!address) continue;
      this.liveTerminals.set(address, {
        ...terminal,
        labels: isRecord(terminal.labels) ? { ...terminal.labels } : {},
      });
    }
    this.activateUnifiedMode();
    this.rebuildUnifiedSnapshot("unified-snapshot");
    this.reclaimSessions();
    this.scheduleDeliveryFromUnified();
  }

  protected applyUnifiedEvent(notification: HcEventNotification): void {
    const type = notification.type;
    const data = isRecord(notification.data) ? notification.data : {};
    const address = notification.terminal ?? (typeof data.address === "string" ? data.address : null);
    if (!address) return;
    if (type === "removed") {
      this.liveTerminals.delete(address);
      this.rebuildUnifiedSnapshot("unified-removed");
      this.reclaimSessions();
      this.scheduleDeliveryFromUnified();
      return;
    }
    const existing = this.liveTerminals.get(address);
    let next: Record<string, unknown>;
    if (type === "created") {
      const base: Record<string, unknown> = typeof data.address === "string" ? { ...data } : { ...(existing ?? { address }), ...data, address };
      next = { ...base, address, labels: isRecord(base.labels) ? { ...base.labels } : {} };
    } else if (type === "restarted") {
      const base = typeof data.address === "string" ? { ...existing, ...data } : { ...(existing ?? { address }), ...data };
      next = { ...base, address, state: "live", exit_code: null, finished_ms: null, reason: null };
    } else if (type === "finished") {
      const base = existing ? { ...existing } : { address };
      next = { ...base, ...data, address, state: "finished", status: data.status !== undefined ? data.status : null };
    } else if (type === "labels") {
      next = { ...(existing ?? { address }), address, labels: isRecord(data.labels) ? { ...data.labels } : {} };
    } else if (type === "foreground") {
      next = { ...(existing ?? { address }), address, foreground: { ...data } };
    } else if (type === "status") {
      const base = existing ? { ...existing } : { address, state: "live" };
      const statusPayload = data.status !== undefined
        ? data.status
        : (typeof data.state === "string" || typeof data.app === "string" ? { ...data } : null);
      next = {
        ...base,
        address,
        state: typeof base.state === "string" && base.state ? base.state : "live",
        status: statusPayload,
        ...(typeof data.status_ms === "number" ? { status_ms: data.status_ms } : {}),
      };
    } else if (type === "size") {
      next = {
        ...(existing ?? { address, state: "live" }),
        address,
        ...(typeof data.cols === "number" ? { cols: data.cols } : {}),
        ...(typeof data.rows === "number" ? { rows: data.rows } : {}),
      };
    } else if (type === "turn") {
      next = {
        ...(existing ?? { address, state: "live" }),
        address,
        ...(typeof data.turn === "number" ? { turn: data.turn } : {}),
      };
    } else if (type === "title") {
      next = {
        ...(existing ?? { address, state: "live" }),
        address,
        ...(typeof data.title === "string" ? { title: data.title } : {}),
      };
    } else if (type === "keep") {
      next = {
        ...(existing ?? { address, state: "live" }),
        address,
        ...(typeof data.keep === "boolean" ? { keep: data.keep } : {}),
      };
    } else if (type === "doc") {
      return;
    } else {
      const { state: _ignoredState, ...safeData } = data;
      next = { ...(existing ?? { address, state: "live" }), ...safeData, address };
      if (isRecord(next.labels)) next.labels = { ...next.labels };
    }
    this.liveTerminals.set(address, next);
    this.rebuildUnifiedSnapshot(`unified-${type}`);
    if (type === "finished" || type === "removed") this.reclaimSessions();
    if (["created", "restarted", "finished", "removed", "status", "turn"].includes(type)) this.scheduleDeliveryFromUnified();
  }

  protected findUnifiedTerminal(id: string): Record<string, unknown> | null {
    const direct = this.liveTerminals.get(id);
    if (direct) return direct;
    for (const raw of this.liveTerminals.values()) {
      if (typeof raw.name === "string" && raw.name === id) return raw;
    }
    return null;
  }

  protected async terminalGetViaClient(id: string): Promise<Record<string, unknown> | null> {
    if (!this.unifiedClient || !this.unifiedClient.isSubscribed()) return null;
    const raw = await this.unifiedClient.request("terminal.get", { terminal: id }, { timeoutMs: 2500 });
    return isRecord(raw) ? raw : null;
  }

  protected rpcKindStatus(kind: string | null): number {
    if (kind === "not_found") return 404;
    if (kind === "unavailable") return 503;
    if (kind === "invalid_params" || kind === "machine_unknown") return 400;
    if (kind === "finished" || kind === "live") return 409;
    return 502;
  }

  protected hcCliErrorStatus(errorKind: string | null, detail: string): number {
    if (errorKind) return this.rpcKindStatus(errorKind);
    const lower = detail.toLowerCase();
    return /not_found|not found/.test(lower) ? 404
      : /finished|not live/.test(lower) ? 409
        : /unavailable|enoent/.test(lower) ? 503 : 502;
  }

  protected rpcErrorStatus(error: HcRpcError): number {
    return this.rpcKindStatus(error.kind);
  }

  protected isUnsentRequestError(error: unknown): boolean {
    return error instanceof HcRequestError && error.delivery === "unsent";
  }

  protected unknownOutcomeError(error: unknown, operation: string): Error {
    const detail = error instanceof Error ? error.message : String(error);
    return Object.assign(new Error(`${detail}; ${operation} outcome unknown`), { statusCode: 502 });
  }

  protected async requestUnifiedTerminalAction(
    method: string,
    params: Record<string, unknown>,
    operation: string,
  ): Promise<{ handled: boolean; result?: unknown }> {
    if (!this.unifiedClient?.isSubscribed()) return { handled: false };
    try {
      const result = await this.unifiedClient.request(method, params, { timeoutMs: 8000 });
      return { handled: true, result };
    } catch (error) {
      if (error instanceof HcRpcError) throw this.httpErrorFromRpc(error);
      if (!this.isUnsentRequestError(error)) throw this.unknownOutcomeError(error, operation);
      return { handled: false };
    }
  }

  protected httpErrorFromRpc(error: HcRpcError): Error {
    return Object.assign(new Error(error.message), { statusCode: this.rpcErrorStatus(error) });
  }

  protected async lookupUnifiedTerminalOrFallback(id: string): Promise<Record<string, unknown> | null> {
    if (this.unifiedClient?.isSubscribed()) {
      const cached = this.findUnifiedTerminal(id);
      if (cached) return cached;
      try {
        return await this.terminalGetViaClient(id);
      } catch (error) {
        if (error instanceof HcRpcError) {
          if (error.kind === "not_found") return null;
          throw this.httpErrorFromRpc(error);
        }
        if (!hcAvailable({ ...this.hcOptions, timeout: 2000 })) {
          throw Object.assign(new Error("hc unavailable"), { statusCode: 503 });
        }
        return hcGetTerminal(id, { ...this.hcOptions, timeout: 2000 });
      }
    }
    return hcGetTerminal(id, { ...this.hcOptions, timeout: 2000 });
  }

  protected assertManageableLabels(raw: Record<string, unknown>): void {
    const labels = isRecord(raw.labels) ? raw.labels : {};
    if (labels.kind === "board" || labels.kind === "board-link") {
      const message = labels.kind === "board-link"
        ? "Board link terminals cannot be managed through the board API"
        : "The board terminal cannot be managed through the board API";
      throw Object.assign(new Error(message), { statusCode: 403 });
    }
  }

  protected async resolveManageableTerminal(idValue: unknown): Promise<{ id: string; raw: Record<string, unknown> }> {
    const id = this.validateTerminalId(idValue);
    if (id.includes("/")) {
      throw Object.assign(new Error("Remote terminals are not managed by this board"), { statusCode: 400 });
    }
    const raw = this.unifiedMode
      ? await this.lookupUnifiedTerminalOrFallback(id)
      : hcGetTerminal(id, { ...this.hcOptions, timeout: 2000 });
    if (!raw) throw Object.assign(new Error("Terminal not found"), { statusCode: 404 });
    this.assertManageableLabels(raw);
    return { id, raw };
  }

  protected async resolveTerminalStreamDetail(id: string): Promise<Record<string, unknown>> {
    const fail = (error: unknown): never => {
      const code = (error as NodeJS.ErrnoException).code;
      throw Object.assign(new Error(code === "ENOENT" ? "hc unavailable" : "hc get failed"), { statusCode: code === "ENOENT" ? 503 : 502 });
    };
    if (this.unifiedMode) {
      let raw: Record<string, unknown> | null = null;
      if (this.unifiedClient?.isSubscribed()) {
        raw = this.findUnifiedTerminal(id);
        if (!raw) {
          try {
            raw = await this.terminalGetViaClient(id);
          } catch (error) {
            if (error instanceof HcRpcError) throw this.httpErrorFromRpc(error);
            throw Object.assign(new Error(error instanceof Error ? error.message : String(error)), { statusCode: 502 });
          }
        }
      } else {
        const fallback = hcRun(["get", id, "--json"], { ...this.hcOptions, timeout: 3000 });
        if (fallback.error) fail(fallback.error);
        if (fallback.status !== 0) throw Object.assign(new Error("Terminal not found"), { statusCode: 404 });
        try {
          const parsed = JSON.parse(fallback.stdout);
          if (isRecord(parsed)) raw = parsed;
        } catch { raw = null; }
      }
      if (!raw) throw Object.assign(new Error("Terminal not found"), { statusCode: 404 });
      return raw;
    }
    const detailResult = hcRun(["get", id, "--json"], { ...this.hcOptions, timeout: 3000 });
    if (detailResult.error) fail(detailResult.error);
    if (detailResult.status !== 0) throw Object.assign(new Error("Terminal not found"), { statusCode: 404 });
    let detail: Record<string, unknown> | null = null;
    try {
      const parsed = JSON.parse(detailResult.stdout);
      if (isRecord(parsed)) detail = parsed;
    } catch { /* invalid hc output */ }
    if (!detail) throw Object.assign(new Error("hc get failed"), { statusCode: 502 });
    return detail;
  }



  protected async prepareTerminalStream(
    url: URL, res: ServerResponse,
  ): Promise<{
    id: string; state: string; requestedMode: "interactive" | "observe"; targetCols: number; targetRows: number;
    interactiveCols: number; interactiveRows: number; history: number;
  } | null> {
    const id = this.validateTerminalId(url.searchParams.get("id"));
    const rawHistory = url.searchParams.get("history");
    const parsedHistory = rawHistory === null || rawHistory.trim() === "" ? 200 : Number(rawHistory);
    const history = Number.isFinite(parsedHistory) ? Math.max(0, Math.min(2000, Math.floor(parsedHistory))) : 200;
    const rawMode = url.searchParams.get("mode");
    let requestedMode: "interactive" | "observe";
    if (rawMode === null || rawMode === "" || rawMode === "observe") requestedMode = "observe";
    else if (rawMode === "interactive") requestedMode = "interactive";
    else { sendJson(res, 400, { error: "Invalid stream mode" }); return null; }
    const queryCols = parseBoundedQueryInt(url.searchParams.get("cols"), 2, 500, "cols");
    const queryRows = parseBoundedQueryInt(url.searchParams.get("rows"), 1, 300, "rows");
    if (!this.hcEnabled) { sendJson(res, 503, { error: "hc unavailable" }); return null; }
    const detail = await this.resolveTerminalStreamDetail(id);
    const state = typeof detail.state === "string" ? detail.state : "unknown";
    const dimensions = terminalDimensions({}, detail);
    const targetCols = dimensions.cols ?? 80;
    const targetRows = dimensions.rows ?? 24;
    const interactiveCols = queryCols ?? targetCols;
    const interactiveRows = queryRows ?? targetRows;
    res.writeHead(200, {
      ...SSE_HEADERS,
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "no-referrer",
    });
    if (state !== "live") {
      res.write(`event: meta\ndata: ${JSON.stringify({ id, mode: "snapshot", cols: dimensions.cols, rows: dimensions.rows, state })}\n\n`);
      res.write(`event: end\ndata: ${JSON.stringify({ id, reason: "finished" })}\n\n`);
      res.end();
      return null;
    }
    return { id, state, requestedMode, targetCols, targetRows, interactiveCols, interactiveRows, history };
  }


}
