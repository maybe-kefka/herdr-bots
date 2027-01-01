import type { IncomingMessage, ServerResponse } from "node:http";
import { resolve } from "node:path";
import { listTasks, readTaskOrNull } from "@herdr-bots/collab/storage";
import {
  answerBoardItemEntryAsync, BoardFilePreviewError, queryBoardItems, readBoardFilePreview, readBoardFileRaw,
  readBoardItem, type AskStatusFilter,
} from "@herdr-bots/collab/asks";
import { TaskStoreError } from "@herdr-bots/collab/errors";
import { createCollaboration } from "@herdr-bots/collab/scoped";
import { tryDeliverBoardItem } from "@herdr-bots/collab/delivery";
import { runtimeEntries } from "../config/runtime-entries.js";
import type { BoardItem } from "@herdr-bots/protocol";
import { optionalStringField, parseAskBody, requireLocalCommand } from "./command-input.js";
import { nowIso, readJsonBody, sendJson, sendRouteError, SSE_HEADERS } from "./http.js";
import { BoardServerLaunchRoutes } from "./routes-launch.js";
import type { BoardSessionLease } from "./types.js";
import { DEFAULT_LIVENESS_CHECK_INTERVAL_MS, DEFAULT_LIVENESS_IDLE_DEBOUNCE_MS } from "@herdr-bots/collab/liveness";
import { browseWorkspaceDirectory } from "./workspace-browse.js";

function itemStatus(raw: string | null): AskStatusFilter | undefined {
  if (raw === null) return undefined;
  if (raw === "open" || raw === "answered" || raw === "all") return raw;
  throw new TaskStoreError("status must be one of open, answered, all", 400, "invalid_status");
}

function itemLimit(raw: string | null): number | undefined {
  if (raw === null) return undefined;
  if (!/^[1-9]\d*$/.test(raw)) {
    throw new TaskStoreError("limit must be an integer between 1 and 200", 400, "invalid_limit");
  }
  return Number(raw);
}

// 看板工作区、卡片、生命周期与 SSE 事件路由。
export abstract class BoardServerWorkspaceRoutes extends BoardServerLaunchRoutes {
  protected async handleWorkspaceApi(
    req: IncomingMessage, res: ServerResponse, url: URL, method: string, pathname: string,
  ): Promise<boolean> {
    if (await this.handleWorkspaceCatalogApi(req, res, url, method, pathname)) return true;
    if (await this.handleItemApi(req, res, url, method, pathname)) return true;
    if (pathname === "/api/workspaces" && method === "GET") {
      sendJson(res, 200, this.registry.snapshot());
      return true;
    }

    if (pathname === "/api/workspaces/browse" && method === "GET") {
      const rawPath = url.searchParams.get("path");
      const includeHidden = url.searchParams.get("hidden") === "1" || url.searchParams.get("hidden") === "true";
      const payload = browseWorkspaceDirectory({
        rawPath,
        includeHidden,
        hostHome: this.home,
        workspaces: this.workspaces,
      });
      sendJson(res, 200, payload);
      return true;
    }

    if (pathname === "/api/liveness" && method === "GET") {
      const snapshot = this.livenessEngine?.snapshot() ?? {
        idleDebounceMs: DEFAULT_LIVENESS_IDLE_DEBOUNCE_MS,
        checkIntervalMs: DEFAULT_LIVENESS_CHECK_INTERVAL_MS,
        tracking: [],
        diagnostics: [],
      };
      sendJson(res, 200, { enabled: this.options.livenessEnabled !== false, ...snapshot });
      return true;
    }

    if (pathname === "/api/workspaces/register" && method === "POST") {
      const body = await readJsonBody(req);
      const result = this.registerWorkspace(body.home);
      this.syncActiveWork();
      this.refreshArtifacts(true, "update");
      this.broadcastItems();
      sendJson(res, 200, {
        ...this.registry.snapshot(), added: result.added, workspace: result.workspace,
        activeSessions: this.sessions.size,
      });
      setImmediate(() => this.processDeliveries());
      return true;
    }

    if (pathname === "/api/workspaces/remove" && method === "POST") {
      const body = await readJsonBody(req);
      const result = this.removeWorkspace(body.home);
      this.syncActiveWork();
      this.refreshArtifacts(true, "update");
      this.broadcastItems();
      sendJson(res, 200, { ...this.registry.snapshot(), ...result });
      return true;
    }

    if (pathname === "/api/workspaces/default" && method === "POST") {
      const body = await readJsonBody(req);
      const workspace = this.setDefaultWorkspace(body.home);
      sendJson(res, 200, { ...this.registry.snapshot(), defaultWorkspace: workspace });
      return true;
    }

    if (pathname === "/api/sessions/acquire" && method === "POST") {
      const body = await readJsonBody(req);
      const sessionId = this.validateSessionId(body.sessionId);
      if (typeof body.home !== "string" || !body.home.trim() || body.home.includes("\0")) {
        throw Object.assign(new Error("Expected a non-empty home path"), { statusCode: 400 });
      }
      let pid: number | undefined;
      if (body.pid !== undefined && body.pid !== null) {
        if (typeof body.pid !== "number" || !Number.isInteger(body.pid) || body.pid <= 0) {
          throw Object.assign(new Error("pid must be a positive integer"), { statusCode: 400 });
        }
        pid = body.pid;
      }
      let hcTerminal: string | null = null;
      if (body.hcTerminal !== undefined && body.hcTerminal !== null) {
        if (typeof body.hcTerminal !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._/:-]*$/.test(body.hcTerminal)) {
          throw Object.assign(new Error("Invalid hcTerminal"), { statusCode: 400 });
        }
        hcTerminal = body.hcTerminal;
      }
      let bot: string | null = null;
      if (body.bot !== undefined && body.bot !== null) {
        if (typeof body.bot !== "string" || !body.bot.trim() || body.bot.includes("\0")) {
          throw Object.assign(new Error("Invalid bot name"), { statusCode: 400 });
        }
        bot = body.bot.trim();
      }
      const lease: BoardSessionLease = {
        sessionId,
        ...(pid !== undefined ? { pid } : {}),
        hcTerminal,
        home: resolve(body.home.trim()),
        bot,
        acquiredAt: nowIso(),
      };
      this.sessions.set(sessionId, lease);
      this.syncActiveWork();
      this.publishLifecycle();
      sendJson(res, 200, { ok: true, sessionId, activeSessions: this.sessions.size });
      return true;
    }

    if (pathname === "/api/sessions/release" && method === "POST") {
      const body = await readJsonBody(req);
      const sessionId = this.validateSessionId(body.sessionId);
      this.sessions.delete(sessionId);
      this.syncActiveWork();
      this.publishLifecycle();
      sendJson(res, 200, { ok: true, sessionId, activeSessions: this.sessions.size });
      return true;
    }

    if (pathname === "/api/events" && method === "GET") {
      res.writeHead(200, {
        ...SSE_HEADERS,
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "DENY",
        "Referrer-Policy": "no-referrer",
      });
      void this.refreshInBackground();
      const lifecycle = this.lifecycleSnapshot();
      const artifacts = this.collectArtifactViews();
      const clientId = this.fsWatch.openClient();
      const fsSeq = this.fsWatch.currentSeq();
      res.write(`event: ready\ndata: ${JSON.stringify({ pid: process.pid, home: this.home, ...this.protocol, ...this.registry.snapshot(), lifecycle, artifacts, clientId, fsSeq, reason: "reset" })}\n\n`);
      res.write(`event: workspaces\ndata: ${JSON.stringify({ ...this.registry.snapshot(), reason: "reset" })}\n\n`);
      res.write(`event: items\ndata: ${JSON.stringify({ ...this.registry.snapshot(), items: this.collectItems(), lifecycle, reason: "reset" })}\n\n`);
      res.write(`event: tasks\ndata: ${JSON.stringify({ tasks: listTasks(this.home), reason: "reset" })}\n\n`);
      res.write(`event: artifacts\ndata: ${JSON.stringify({ ...this.registry.snapshot(), artifacts, reason: "reset" })}\n\n`);
      res.write(`event: terminals\ndata: ${JSON.stringify({ ...this.terminalSnapshot, reason: "reset" })}\n\n`);
      res.write(`event: lifecycle\ndata: ${JSON.stringify({ ...lifecycle, reason: "reset" })}\n\n`);
      this.sseClients.add(res);
      const heartbeat = setInterval(() => {
        try { res.write(": ping\n\n"); } catch { /* closed */ }
      }, 15000);
      heartbeat.unref?.();
      this.sseTimers.set(res, heartbeat);
      let cleaned = false;
      const cleanup = () => {
        if (cleaned) return;
        cleaned = true;
        this.sseClients.delete(res);
        const timer = this.sseTimers.get(res);
        if (timer) clearInterval(timer);
        this.sseTimers.delete(res);
        this.fsWatch.releaseClient(clientId);
      };
      req.on("close", cleanup);
      res.on("close", cleanup);
      res.on("error", cleanup);
      return true;
    }

    if (pathname === "/api/shutdown" && method === "POST") {
      sendJson(res, 200, { ok: true, pid: process.pid, home: this.home });
      setImmediate(() => { void this.stop(); });
      return true;
    }

    return false;
  }
  private async handleItemApi(
    req: IncomingMessage, res: ServerResponse, url: URL, method: string, pathname: string,
  ): Promise<boolean> {
    if (pathname === "/api/items" && method === "POST") {
      requireLocalCommand(req, this.token);
      const body = await readJsonBody(req);
      const home = typeof body.home === "string" && this.findRegistered(body.home);
      if (!home) { sendJson(res, 400, { error: "workspace not registered" }); return true; }
      if (body.taskId !== undefined) { sendJson(res, 400, { error: "Use the task Ask route" }); return true; }
      let item: BoardItem;
      try {
        const env: NodeJS.ProcessEnv = {
          ...this.env, BOTS_CURRENT_BOT: optionalStringField(body, "bot"), BOTS_CURRENT_TEAM: optionalStringField(body, "team"),
          BOTS_CURRENT_ROLE: optionalStringField(body, "role"), BOTS_TEAM_RUN_ID: optionalStringField(body, "runId"),
        };
        item = createCollaboration({ home: this.home, env }).workspace(this.workspaceIdOf(home)).asks.create({
          ...parseAskBody(body), cwd: home, env,
        });
      } catch (error) {
        sendRouteError(res, error);
        return true;
      }
      this.syncActiveWork();
      this.broadcastItems();
      sendJson(res, 200, { item });
      return true;
    }

    if (pathname === "/api/items" && method === "GET") {
      const filterHome = url.searchParams.get("home");
      const workspaceParam = url.searchParams.get("workspaceId");
      const status = itemStatus(url.searchParams.get("status"));
      const limit = itemLimit(url.searchParams.get("limit"));
      const cursor = url.searchParams.get("cursor") ?? undefined;
      const id = url.searchParams.get("id") ?? undefined;
      let workspaceId: string | undefined;
      let missingHome = false;
      if (filterHome) {
        const registered = this.findRegistered(filterHome);
        if (registered) workspaceId = this.workspaceIdOf(registered);
        else missingHome = true;
      }
      if (workspaceParam !== null) {
        if (!workspaceParam.trim() || workspaceParam.includes("\0")) {
          throw new TaskStoreError("workspaceId must be a non-empty string", 400, "invalid_workspaceId");
        }
        if (workspaceId !== undefined && workspaceId !== workspaceParam) {
          throw new TaskStoreError("workspaceId does not match home", 400, "invalid_workspaceId");
        }
        if (!missingHome) workspaceId = workspaceParam;
      }
      const page = missingHome
        ? { items: [], nextCursor: null, hasMore: false }
        : queryBoardItems(this.home, {
          ...(status !== undefined ? { status } : {}),
          ...(workspaceId !== undefined ? { workspaceId } : {}),
          ...(id !== undefined ? { id } : {}),
          ...(limit !== undefined ? { limit } : {}),
          ...(cursor !== undefined ? { cursor } : {}),
        });
      sendJson(res, 200, {
        ...this.registry.snapshot(), items: page.items, lifecycle: this.lifecycleSnapshot(),
        nextCursor: page.nextCursor, hasMore: page.hasMore,
      });
      return true;
    }

    if (pathname === "/api/items/submit" && method === "POST") {
      const body = await readJsonBody(req);
      if (body.noSend === true) requireLocalCommand(req, this.token);
      const registered = typeof body.home === "string" ? this.findRegistered(body.home) : null;
      if (!registered) { sendJson(res, 400, { error: "workspace not registered" }); return true; }
      if (typeof body.id !== "string" || !body.id) { sendJson(res, 400, { error: "missing item id" }); return true; }
      let answered: Awaited<ReturnType<typeof answerBoardItemEntryAsync>>;
      try {
        const current = readBoardItem(this.home, body.id);
        if (!this.sameWorkspace(current.home, registered)) throw new Error(`Board item not found: ${body.id}`);
        answered = await answerBoardItemEntryAsync(this.home, body.id, body.answers, { noSend: body.noSend === true });
      } catch (error) {
        if (!(error as { statusCode?: number }).statusCode) {
          const message = error instanceof Error ? error.message : String(error);
          sendJson(res, /not found/i.test(message) ? 404 : 400, { error: message });
        } else sendRouteError(res, error);
        return true;
      }
      this.syncActiveWork(answered.task ?? undefined);
      this.broadcastItems();
      sendJson(res, 200, {
        item: answered.item, saved: true,
        ...(answered.task ? { task: answered.task } : {}),
      });
      setImmediate(() => this.processDeliveries());
      return true;
    }

    if (pathname === "/api/items/notify" && method === "POST") {
      const body = await readJsonBody(req);
      const registered = typeof body.home === "string" ? this.findRegistered(body.home) : null;
      if (!registered) { sendJson(res, 400, { error: "workspace not registered" }); return true; }
      if (typeof body.id !== "string" || !body.id) { sendJson(res, 400, { error: "missing item id" }); return true; }
      let item: BoardItem;
      try {
        item = readBoardItem(this.home, body.id);
      } catch {
        sendJson(res, 404, { error: "item not found" });
        return true;
      }
      if (!this.sameWorkspace(item.home, registered)) { sendJson(res, 404, { error: "item not found" }); return true; }
      const task = item.taskId ? readTaskOrNull(this.home, item.taskId) : null;
      this.syncActiveWork(task ?? undefined);
      this.broadcastItems();
      sendJson(res, 200, { ok: true, item, ...(task ? { task } : {}) });
      return true;
    }

    if (pathname === "/api/items/deliver" && method === "POST") {
      const body = await readJsonBody(req);
      const registered = typeof body.home === "string" ? this.findRegistered(body.home) : null;
      if (!registered) { sendJson(res, 400, { error: "workspace not registered" }); return true; }
      if (typeof body.id !== "string" || !body.id) { sendJson(res, 400, { error: "missing item id" }); return true; }
      let item: BoardItem;
      try {
        item = readBoardItem(this.home, body.id);
      } catch {
        sendJson(res, 404, { error: "item not found" });
        return true;
      }
      if (!this.sameWorkspace(item.home, registered)) { sendJson(res, 404, { error: "item not found" }); return true; }
      if (item.status !== "answered") {
        sendJson(res, 409, { error: "item has not been answered yet" });
        return true;
      }
      if (body.replyTo !== undefined) {
        if (typeof body.replyTo !== "string" || !body.replyTo.trim() ||
            !/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(body.replyTo.trim())) {
          sendJson(res, 400, { error: "invalid replyTo terminal" });
          return true;
        }
      }
      const updated = tryDeliverBoardItem(this.home, item.id, {
        env: this.env, hc: this.hcEnabled, waitMs: 0, retry: true, entry: runtimeEntries().boardEntry,
        target: typeof body.replyTo === "string" ? body.replyTo : undefined,
      });
      this.syncActiveWork();
      this.broadcastItems();
      sendJson(res, 200, { item: updated });
      setImmediate(() => this.processDeliveries());
      return true;
    }

    if (pathname === "/api/items/file" && method === "GET") {
      const homeParam = url.searchParams.get("home");
      const idParam = url.searchParams.get("id");
      const fileParam = url.searchParams.get("path");
      const rawParam = url.searchParams.get("raw");
      const registered = homeParam ? this.findRegistered(homeParam) : null;
      if (!registered || !idParam || !fileParam) {
        sendJson(res, 400, { error: "missing file preview parameters" });
        return true;
      }
      try {
        let item: BoardItem;
        try {
          item = readBoardItem(this.home, idParam);
        } catch {
          sendJson(res, 404, { error: "item not found" });
          return true;
        }
        if (!this.sameWorkspace(item.home, registered)) {
          sendJson(res, 404, { error: "item not found" });
          return true;
        }
        if (rawParam === "1" || rawParam === "true") {
          const raw = readBoardFileRaw(this.home, idParam, fileParam);
          res.writeHead(200, {
            "Content-Type": raw.mime,
            "Content-Length": String(raw.data.length),
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
            "X-Frame-Options": "DENY",
            "Referrer-Policy": "no-referrer",
            "Content-Security-Policy": "default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; sandbox",
          });
          res.end(raw.data);
          return true;
        }
        const preview = readBoardFilePreview(this.home, idParam, fileParam);
        const rawUrl = `/api/items/file?home=${encodeURIComponent(registered)}&id=${encodeURIComponent(idParam)}&path=${encodeURIComponent(fileParam)}&raw=1`;
        sendJson(res, 200, preview.kind === "image" ? { ...preview, rawUrl } : preview);
      } catch (error) {
        if (error instanceof BoardFilePreviewError) {
          sendJson(res, error.statusCode, {
            error: error.message,
            ...(error.limit !== undefined ? { limit: error.limit } : {}),
          });
        } else {
          sendJson(res, 500, { error: error instanceof Error ? error.message : String(error) });
        }
      }
      return true;
    }


    return false;
  }

}
