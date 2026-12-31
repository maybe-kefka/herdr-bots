import type { IncomingMessage, ServerResponse } from "node:http";
import { HcRequestError, HcRpcError } from "@herdr-bots/hc";
import { hcAvailable, hcGetTerminal, hcRun, parseHcCliResult } from "@herdr-bots/hc/cli";
import { clampTranscriptLimit } from "@herdr-bots/bots/types";
import { sessionTerminal, traceTerminal } from "@herdr-bots/collab/launch-evidence";
import { listTasks, readTaskOrNull } from "@herdr-bots/collab/storage";
import { isRecord } from "@herdr-bots/protocol";
import { sameTraceLaunch, taskTrace } from "@herdr-bots/collab/evidence";
import { boardTraceNode as traceNode } from "../runner/task-ports.js";
import { isTaskId, type TaskRecord } from "@herdr-bots/protocol/tasks";
import { sendJson, readJsonBody } from "./http.js";
import { terminalDimensions } from "./terminal-view.js";
import { parseBatchCleanIds, runBatchClean } from "./terminal-batch.js";
import { createBatchCleanAdapter, type BatchTerminalHost } from "./terminal-batch-adapter.js";
import { MAX_TERMINAL_INPUT_BASE64, MAX_TERMINAL_INPUT_BYTES, MAX_TERMINAL_SEND_TEXT } from "./types.js";
import { BoardServerTaskRoutes } from "./routes-tasks.js";

function transcriptRole(task: TaskRecord, address: string, roleId: string | null) {
  const roles = task.roles.filter(role => role.terminalId === address ||
    (roleId === role.id && taskTrace(task, role, address)));
  if (roles.length === 1) return roleId === null || roles[0].id === roleId ? roles[0] : null;
  if (roles.some(role => role.role !== "owner" || role.session !== "resident")) return null;
  return roles.find(role => role.id === roleId) ?? null;
}

// 看板终端列表、转录、控制与输入路由。
export abstract class BoardServerTerminalApiRoutes extends BoardServerTaskRoutes {
  protected abstract handleTerminalStream(req: IncomingMessage, res: ServerResponse, url: URL): Promise<void>;

  protected async handleTerminalApi(
    req: IncomingMessage, res: ServerResponse, url: URL, method: string, pathname: string,
  ): Promise<boolean> {
    if (pathname === "/api/terminals" && method === "GET") {
      const snapshot = this.refreshTerminals("api");
      const scope = url.searchParams.get("scope") === "all" ? "all" : "current";
      const terminals = scope === "all"
        ? snapshot.terminals
        : snapshot.terminals.filter(terminal => terminal.workspaceMatch);
      sendJson(res, 200, {
        available: snapshot.available,
        events: snapshot.events,
        hostHome: this.home,
        scope,
        total: snapshot.terminals.length,
        terminals,
        updatedAt: snapshot.updatedAt,
      });
      return true;
    }

    if (pathname === "/api/terminals/stream" && method === "GET") {
      await this.handleTerminalStream(req, res, url);
      return true;
    }

    if (pathname === "/api/terminals/input" && method === "POST") {
      const body = await readJsonBody(req);
      if (typeof body.streamId !== "string" || !body.streamId.trim()) {
        sendJson(res, 400, { error: "Expected a non-empty streamId" });
        return true;
      }
      const streamId = body.streamId.trim();
      const data = body.data;
      if (typeof data !== "string" || !data || data.length > MAX_TERMINAL_INPUT_BASE64 ||
          data.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) {
        sendJson(res, 400, { error: "Expected base64 data up to 64 KiB" });
        return true;
      }
      const decoded = Buffer.from(data, "base64");
      if (decoded.toString("base64") !== data || decoded.length > MAX_TERMINAL_INPUT_BYTES) {
        sendJson(res, 400, { error: "Expected base64 data up to 64 KiB" });
        return true;
      }
      const stream = this.interactiveStreams.get(streamId);
      if (!stream) {
        sendJson(res, 404, { error: "Unknown or closed terminal stream" });
        return true;
      }
      if (!stream.sendInput(data)) {
        sendJson(res, 404, { error: "Unknown or closed terminal stream" });
        return true;
      }
      sendJson(res, 200, { ok: true, streamId });
      return true;
    }

    if (pathname === "/api/terminals/resize" && method === "POST") {
      const body = await readJsonBody(req);
      if (typeof body.streamId !== "string" || !body.streamId.trim()) {
        sendJson(res, 400, { error: "Expected a non-empty streamId" });
        return true;
      }
      const streamId = body.streamId.trim();
      const cols = body.cols;
      const rows = body.rows;
      if (typeof cols !== "number" || !Number.isInteger(cols) || cols < 2 || cols > 500 ||
          typeof rows !== "number" || !Number.isInteger(rows) || rows < 1 || rows > 300) {
        sendJson(res, 400, { error: "Expected integer cols 2..500 and rows 1..300" });
        return true;
      }
      const stream = this.interactiveStreams.get(streamId);
      if (!stream) {
        sendJson(res, 404, { error: "Unknown or closed terminal stream" });
        return true;
      }
      if (!stream.resize(cols, rows)) {
        sendJson(res, 404, { error: "Unknown or closed terminal stream" });
        return true;
      }
      sendJson(res, 200, { ok: true, streamId, cols, rows });
      return true;
    }

    if (pathname === "/api/terminals/transcript" && method === "GET") {
      const id = this.validateTerminalId(url.searchParams.get("id"));
      if (id.includes("/")) {
        throw Object.assign(new Error("Remote terminals are not managed by this board"), { statusCode: 400 });
      }
      const limit = clampTranscriptLimit(url.searchParams.get("limit"));
      if (!this.hcEnabled) { sendJson(res, 503, { error: "hc unavailable" }); return true; }
      let raw: Record<string, unknown> | null = null;
      try {
        raw = await this.lookupUnifiedTerminalOrFallback(id);
      } catch (error) {
        if (error instanceof HcRpcError) throw this.httpErrorFromRpc(error);
        const statusCode = (error as { statusCode?: number }).statusCode;
        if (statusCode) throw error;
        sendJson(res, 502, { error: error instanceof Error ? error.message : String(error) });
        return true;
      }
      const taskId = url.searchParams.get("taskId");
      const roleId = url.searchParams.get("roleId");
      if (taskId !== null || roleId !== null || url.searchParams.has("revision")) {
        const unique = ["id", "taskId", "roleId"].every(key => url.searchParams.getAll(key).length <= 1);
        const task = unique && taskId ? readTaskOrNull(this.home, taskId) : null;
        const role = task && transcriptRole(task, id, roleId);
        const labels = isRecord(raw?.labels) ? raw.labels : {};
        // A reused resident keeps the task label of the original launch.
        const reused = role?.role === "owner" && role.session === "resident" && role.reused && isTaskId(labels.task);
        if (!task || task.id !== taskId || !role || (labels.task && labels.task !== taskId && !reused)) {
          sendJson(res, 403, { error: "Terminal is not visible in this task" });
          return true;
        }
        const saved = taskTrace(task, role, id);
        const current = raw && traceNode(raw);
        const terminal = raw ? sessionTerminal(id, raw) : saved && traceTerminal(saved);
        if (!terminal || (saved && raw && (!current || !sameTraceLaunch(saved, current)))) {
          sendJson(res, 200, { available: false, cli: null, entries: [], finished: true });
          return true;
        }
        const revision = url.searchParams.get("revision");
        const snapshot = await this.transcripts.task({
          terminal, workspaces: this.workspaces, task, role, limit, revision,
        });
        sendJson(res, 200, { ...snapshot, finished: !raw || raw.state === "finished" });
        return true;
      }
      if (!raw) {
        const records = listTasks(this.home).flatMap(task => task.roles.flatMap(role => {
          const node = taskTrace(task, role, id);
          return node ? [{ node, role, task }] : [];
        }));
        const match = records[0];
        const terminal = match && traceTerminal(match.node);
        if (!terminal || records.some(other => !sameTraceLaunch(match.node, other.node))) {
          sendJson(res, 404, { error: "Terminal not found" });
          return true;
        }
        const { task, role } = match;
        sendJson(res, 200, await this.transcripts.terminal({ terminal, task, role, revision: null, workspaces: this.workspaces, limit }));
        return true;
      }
      const transcript = await this.transcripts.terminal({ terminal: sessionTerminal(id, raw), workspaces: this.workspaces, limit });
      sendJson(res, 200, transcript);
      return true;
    }

    if (pathname === "/api/terminals/read" && method === "GET") {
      const id = this.validateTerminalId(url.searchParams.get("id"));
      const rawLines = Number(url.searchParams.get("lines") ?? 200);
      const lines = Number.isFinite(rawLines) ? Math.max(1, Math.min(2000, Math.floor(rawLines))) : 200;
      if (!this.hcEnabled) { sendJson(res, 503, { error: "hc unavailable" }); return true; }
      if (this.unifiedClient?.isSubscribed()) {
        try {
          const readResult = await this.unifiedClient.request("terminal.read", { terminal: id, lines }, { timeoutMs: 8000 });
          const parsed = isRecord(readResult) ? readResult : {};
          const output = typeof parsed.text === "string" ? parsed.text : "";
          const complete = parsed.complete ?? null;
          let detail = this.findUnifiedTerminal(id);
          if (!detail) {
            try { detail = await this.terminalGetViaClient(id); } catch { detail = null; }
          }
          const dimensions = detail ? terminalDimensions({}, detail) : { cols: null, rows: null };
          sendJson(res, 200, { id, output, complete, cols: dimensions.cols, rows: dimensions.rows });
          return true;
        } catch (error) {
          if (error instanceof HcRpcError) throw this.httpErrorFromRpc(error);
          // 连接中断时继续走既有 CLI 读取路径。
        }
      }
      const result = hcRun(["read", id, "--lines", String(lines), "--json"], { env: this.env, timeout: 8000 });
      if (result.error || result.status !== 0) {
        sendJson(res, 502, { error: `${result.stdout ?? ""}${result.stderr ?? ""}`.trim() || "hc read failed" });
        return true;
      }
      let output = result.stdout;
      let complete: unknown = null;
      try {
        const parsed = JSON.parse(result.stdout) as Record<string, unknown>;
        if (typeof parsed.text === "string") output = parsed.text;
        complete = parsed.complete ?? null;
      } catch { /* plain text output */ }
      const detail = hcGetTerminal(id, { ...this.hcOptions, timeout: 2000 });
      const dimensions = detail ? terminalDimensions({}, detail) : { cols: null, rows: null };
      sendJson(res, 200, { id, output, complete, cols: dimensions.cols, rows: dimensions.rows });
      return true;
    }

    if (pathname === "/api/terminals/batch-clean" && method === "POST") {
      if (!this.hcEnabled) { sendJson(res, 503, { error: "hc unavailable" }); return true; }
      const body = await readJsonBody(req);
      const ids = parseBatchCleanIds(body);
      const outcome = await runBatchClean(ids, this.createBatchCleanAdapter());
      sendJson(res, 200, outcome);
      return true;
    }

    if ((pathname === "/api/terminals/kill" || pathname === "/api/terminals/rm") && method === "POST") {
      const body = await readJsonBody(req);
      if (!this.hcEnabled) { sendJson(res, 503, { error: "hc unavailable" }); return true; }
      const action = pathname.endsWith("/kill") ? "kill" : "rm";
      if (this.unifiedClient?.isSubscribed()) {
        try {
          const { id, raw } = await this.resolveManageableTerminal(body.id);
          const method = action === "kill" ? "terminal.kill" : "terminal.rm";
          await this.unifiedClient.request(method, { terminal: id }, { timeoutMs: 8000 });
          const address = typeof raw.address === "string" && raw.address ? raw.address : id;
          if (action === "kill") {
            const existing = this.liveTerminals.get(address) ?? raw;
            this.liveTerminals.set(address, { ...existing, address, state: "finished", reason: "killed", exit_code: 1, status: null });
            this.rebuildUnifiedSnapshot("unified-kill");
          } else {
            this.liveTerminals.delete(address);
            this.rebuildUnifiedSnapshot("unified-rm");
          }
          this.scheduleDeliveryFromUnified();
          sendJson(res, 200, { ok: true, action, id });
          return true;
        } catch (error) {
          if (error instanceof HcRpcError) throw this.httpErrorFromRpc(error);
          if ((error as { statusCode?: number }).statusCode) throw error;
          if (!this.isUnsentRequestError(error)) throw this.unknownOutcomeError(error, action);
          // 请求确认未发送时继续走既有 CLI 操作路径。
        }
      }
      const { id } = await this.resolveManageableTerminal(body.id);
      const result = hcRun([action, id], { env: this.env, timeout: 8000 });
      if (result.error || result.status !== 0) {
        sendJson(res, 502, { error: `${result.stdout ?? ""}${result.stderr ?? ""}`.trim() || `hc ${action} failed` });
        return true;
      }
      setTimeout(() => this.refreshTerminals("after-terminal-action"), 100).unref?.();
      sendJson(res, 200, { ok: true, action, id });
      return true;
    }

    if (pathname === "/api/terminals/interrupt" && method === "POST") {
      const body = await readJsonBody(req);
      if (!this.hcEnabled) { sendJson(res, 503, { error: "hc unavailable" }); return true; }
      const id = this.validateTerminalId(body.id);
      if (id.includes("/")) {
        throw Object.assign(new Error("Remote terminals are not managed by this board"), { statusCode: 400 });
      }
      const viaUnified = Boolean(this.unifiedClient?.isSubscribed());
      let cliAvailable: boolean | null = null;
      const cliAvailableOnce = (): boolean => {
        if (cliAvailable === null) cliAvailable = hcAvailable({ ...this.hcOptions, timeout: 2000 });
        return cliAvailable;
      };
      if (!viaUnified && !cliAvailableOnce()) {
        sendJson(res, 503, { error: "hc unavailable" });
        return true;
      }
      const { raw } = await this.resolveManageableTerminal(id);
      const terminalState = typeof raw.state === "string" ? raw.state : "unknown";
      if (terminalState !== "live") { sendJson(res, 409, { error: "Terminal is not live" }); return true; }
      if (viaUnified) {
        const unified = await this.requestUnifiedTerminalAction("terminal.interrupt", { terminal: id, timeout: 5 }, "terminal.interrupt");
        if (unified.handled) {
          sendJson(res, 200, { ok: true, id, result: unified.result });
          return true;
        }
      }
      if (!cliAvailableOnce()) { sendJson(res, 503, { error: "hc unavailable" }); return true; }
      const cliResult = hcRun(["interrupt", id, "--timeout", "5", "--json"], { env: this.env, timeout: 8000 });
      if (cliResult.error) {
        const code = (cliResult.error as NodeJS.ErrnoException).code;
        sendJson(res, code === "ENOENT" ? 503 : 502, { error: code === "ENOENT" ? "hc unavailable" : cliResult.error.message });
        return true;
      }
      const parsed = parseHcCliResult(cliResult.stdout ?? "");
      if (cliResult.status !== 0 || parsed.error) {
        const detail = parsed.error ?? (`${cliResult.stdout ?? ""}${cliResult.stderr ?? ""}`.trim() || `hc interrupt exited with code ${cliResult.status}`);
        sendJson(res, this.hcCliErrorStatus(parsed.errorKind, detail), { error: detail });
        return true;
      }
      sendJson(res, 200, { ok: true, id, result: parsed.result ?? { raw: cliResult.stdout.trim() } });
      return true;
    }

    if (pathname === "/api/terminals/send" && method === "POST") {
      const body = await readJsonBody(req);
      if (!this.hcEnabled) { sendJson(res, 503, { error: "hc unavailable" }); return true; }
      if (typeof body.text !== "string") {
        throw Object.assign(new Error("Expected text to send"), { statusCode: 400 });
      }
      const text = body.text;
      if (!text.trim()) {
        throw Object.assign(new Error("Expected non-empty text"), { statusCode: 400 });
      }
      if (text.length > MAX_TERMINAL_SEND_TEXT) {
        throw Object.assign(new Error(`Text exceeds ${MAX_TERMINAL_SEND_TEXT} characters`), { statusCode: 400 });
      }
      if (text.includes("\0")) {
        throw Object.assign(new Error("Text must not contain NUL bytes"), { statusCode: 400 });
      }
      const viaUnified = Boolean(this.unifiedClient?.isSubscribed());
      if (!viaUnified && !hcAvailable({ ...this.hcOptions, timeout: 2000 })) {
        sendJson(res, 503, { error: "hc unavailable" });
        return true;
      }
      const { id, raw } = await this.resolveManageableTerminal(body.id);
      if (String(raw.state ?? "unknown") !== "live") {
        sendJson(res, 409, { error: "Terminal is not live" });
        return true;
      }
      if (viaUnified) {
        const unified = await this.requestUnifiedTerminalAction("terminal.send", { terminal: id, text }, "terminal.send");
        if (unified.handled) {
          sendJson(res, 200, { ok: true, id, result: unified.result });
          return true;
        }
      }
      const result = hcRun(["send", "--json", id, "--", text], { env: this.env, timeout: 8000 });
      if (result.error) {
        const code = (result.error as NodeJS.ErrnoException).code;
        sendJson(res, code === "ENOENT" ? 503 : 502, { error: code === "ENOENT" ? "hc unavailable" : result.error.message });
        return true;
      }
      const parsed = parseHcCliResult(result.stdout ?? "");
      if (result.status !== 0 || parsed.error) {
        const detail = parsed.error ?? (`${result.stdout ?? ""}${result.stderr ?? ""}`.trim() || `hc send exited with code ${result.status}`);
        sendJson(res, this.hcCliErrorStatus(parsed.errorKind, detail), { error: detail });
        return true;
      }
      sendJson(res, 200, { ok: true, id, result: parsed.result ?? { raw: result.stdout.trim() } });
      return true;
    }
    return false;
  }

  protected createBatchCleanAdapter() {
    const host: BatchTerminalHost = {
      hcOptions: this.hcOptions,
      isUnifiedSubscribed: () => Boolean(this.unifiedClient?.isSubscribed()),
      requestUnified: (method, params) => {
        const client = this.unifiedClient;
        if (!client || !client.isSubscribed()) {
          return Promise.reject(new HcRequestError(`hc connect is not subscribed for ${method}`, "unsent"));
        }
        return client.request(method, params, { timeoutMs: 8000 });
      },
      cachedTerminal: id => this.findUnifiedTerminal(id),
      cachedTerminals: () => [...this.liveTerminals.values()],
      listLocalCli: () => this.hcLsLocal(),
      markUnifiedFinished: (address, raw) => {
        const existing: Record<string, unknown> = this.liveTerminals.get(address) ?? {};
        const merged: Record<string, unknown> = { ...existing, ...(raw ?? {}), address, state: "finished", status: null };
        if (raw?.reason === undefined && existing.reason === undefined) merged.reason = "killed";
        if (raw?.exit_code === undefined && existing.exit_code === undefined) merged.exit_code = 1;
        this.liveTerminals.set(address, merged);
      },
      removeUnifiedTerminal: address => { this.liveTerminals.delete(address); },
      refreshSnapshot: () => {
        if (this.unifiedClient?.isSubscribed()) {
          this.rebuildUnifiedSnapshot("batch-clean");
          this.reclaimSessions();
          this.scheduleDeliveryFromUnified();
        } else {
          this.refreshTerminals("batch-clean");
        }
      },
    };
    const timeoutMs = Math.max(0, Math.floor(this.options.terminalBatchCleanTimeoutMs ?? 5000));
    return createBatchCleanAdapter(host, timeoutMs);
  }
}
