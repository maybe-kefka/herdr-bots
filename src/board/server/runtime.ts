import type { IncomingMessage, ServerResponse } from "node:http";
import { createServer } from "node:http";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { atomicWriteJson, baseUrlFor, readBoardServerInfo } from "../store/index.js";
import { HcFramedClient, type HcEventNotification, type HcEventSnapshot } from "../hc/index.js";
import { sendJson, sendText, serveAsset, tokenEquals } from "./http.js";
import { BoardServerTerminalStreamRoutes } from "./routes-stream.js";
import type { BoardServerController, CreateBoardServerOptions } from "./types.js";
import type { BoardServerInfo } from "../store/types.js";

// 看板 HTTP 服务控制器：路由分发、启动与关闭。
export class BoardServerRuntime extends BoardServerTerminalStreamRoutes implements BoardServerController {
  constructor(opts: CreateBoardServerOptions) {
    super(opts);
  }

  get info(): BoardServerInfo {
    return this.serverInfo;
  }

  protected async handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
        const method = (req.method ?? "GET").toUpperCase();
        const url = new URL(req.url ?? "/", "http://127.0.0.1");
        const pathname = url.pathname;

        if (pathname === "/api/health") {
          if (method !== "GET") { sendJson(res, 405, { error: "method not allowed" }); return; }
          const lifecycle = this.lifecycleSnapshot();
          sendJson(res, 200, {
            ok: true, pid: process.pid, home: this.home, port: this.actualPort,
            ...lifecycle, lifecycle,
          });
          return;
        }

        if (pathname === "/" || pathname === "/index.html") {
          if (method !== "GET" && method !== "HEAD") { sendText(res, 405, "Method not allowed\n"); return; }
          const queryToken = url.searchParams.get("token");
          if (queryToken !== null) {
            if (!tokenEquals(queryToken, this.token)) { sendText(res, 401, "Invalid board token\n"); return; }
            const cookie = `bots_board_token=${encodeURIComponent(this.token)}; HttpOnly; SameSite=Strict; Path=/`;
            res.writeHead(302, {
              Location: "/",
              "Set-Cookie": cookie,
              "Cache-Control": "no-store",
              "Referrer-Policy": "no-referrer",
            });
            res.end();
            return;
          }
          if (!this.isAuthorized(req)) {
            sendText(res, 401, 'Board authorization required. Open the direct URL printed by "bots board" or "bots ask".\n');
            return;
          }
          serveAsset(res, "index.html");
          return;
        }
        if (pathname === "/app.js" || pathname === "/styles.css") {
          if (method !== "GET" && method !== "HEAD") { sendText(res, 405, "Method not allowed\n"); return; }
          serveAsset(res, pathname === "/app.js" ? "app.js" : "styles.css");
          return;
        }

        if (!pathname.startsWith("/api/")) {
          sendText(res, 404, "Not found\n");
          return;
        }

        if (!this.isAuthorized(req)) {
          sendJson(res, 401, { error: "unauthorized" });
          return;
        }

        const mutating = method === "POST" || method === "PUT" || method === "PATCH" || method === "DELETE";
        if (mutating && !this.csrfAllowed(req)) {
          sendJson(res, 403, { error: "forbidden" });
          return;
        }
        try {
          if (await this.handleWorkspaceApi(req, res, url, method, pathname)) return;
          if (await this.handleTerminalApi(req, res, url, method, pathname)) return;
          sendJson(res, 404, { error: "not found" });
        } catch (error) {
          const statusCode = (error as { statusCode?: number }).statusCode ?? 500;
          const message = error instanceof Error ? error.message : String(error);
          sendJson(res, statusCode, { error: message });
        }
      }

  async start(): Promise<BoardServerInfo> {
          if (this.httpServer) return this.serverInfo;
          mkdirSync(this.paths.dir, { recursive: true, mode: 0o700 });
          mkdirSync(this.paths.itemsDir, { recursive: true, mode: 0o700 });
          this.loadWorkspaces();
          this.persistWorkspaces();
          this.httpServer = createServer((req, res) => {
            void this.handleRequest(req, res).catch((error) => {
              const message = error instanceof Error ? error.message : String(error);
              if (!res.headersSent) sendJson(res, 500, { error: message });
              else res.end();
            });
          });
          await new Promise<void>((resolvePromise, reject) => {
            const onError = (error: Error) => {
              this.httpServer?.removeListener("listening", onListening);
              const failed = this.httpServer;
              this.httpServer = null;
              failed?.close();
              reject(error);
            };
            const onListening = () => {
              this.httpServer?.removeListener("error", onError);
              resolvePromise();
            };
            this.httpServer!.once("error", onError);
            this.httpServer!.once("listening", onListening);
            this.httpServer!.listen(this.requestedPort, this.host);
          });
          const address = this.httpServer.address();
          if (address && typeof address === "object") this.actualPort = address.port;
          this.serverInfo = {
            token: this.token,
            pid: process.pid,
            host: this.host,
            port: this.actualPort,
            home: this.home,
            publicUrl: this.publicUrl,
            startedAt: this.startedAt,
            url: baseUrlFor(this.host, this.actualPort, this.publicUrl),
          };
          atomicWriteJson(this.paths.serverFile, this.serverInfo, 0o600);
          if (this.hcEnabled) {
            const client = new HcFramedClient({
              env: this.env,
              detachWaitMs: this.interactiveDetachGraceMs,
              killGraceMs: this.observerKillGraceMs,
            });
            this.unifiedClient = client;
            client.on("snapshot", (snapshot: HcEventSnapshot) => this.applyUnifiedSnapshot(snapshot));
            client.on("missed", (snapshot: HcEventSnapshot) => this.applyUnifiedSnapshot(snapshot));
            client.on("event", (notification: HcEventNotification) => this.applyUnifiedEvent(notification));
            client.on("disconnected", () => {
              this.unifiedSubscribed = false;
              if (!this.stopped) this.rebuildUnifiedSnapshot("unified-disconnected");
            });
            const startPromise = client.start().then(() => true, () => false);
            const started = await new Promise<"ready" | "fallback" | "timeout">((resolveWait) => {
              let settled = false;
              const timer = setTimeout(() => {
                if (settled) return;
                settled = true;
                resolveWait("timeout");
              }, 300);
              timer.unref?.();
              void startPromise.then(ok => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                resolveWait(ok ? "ready" : "fallback");
              });
            });
            if (started === "timeout") {
              await client.abortInitialConnect().catch(() => undefined);
            }
          }
          if (this.stopped) return this.serverInfo;
          if (!this.unifiedMode) this.startHcEvents();
          this.refreshTerminals("startup");
          this.scheduler = setInterval(() => this.processDeliveries(), this.options.deliveryIntervalMs ?? 1000);
          this.scheduler.unref?.();
          if (!this.unifiedMode) {
            this.poller = setInterval(() => this.refreshTerminals("poll"), this.options.pollIntervalMs ?? 5000);
            this.poller.unref?.();
          }
          const pollMs = this.options.pollIntervalMs ?? 5000;
          const graceSweepMs = Math.max(25, Math.floor(this.idleGraceMs / 2));
          const sweepMs = this.options.sessionSweepIntervalMs ?? Math.max(25, Math.min(pollMs, graceSweepMs));
          this.sessionSweep = setInterval(() => this.reclaimSessions(), sweepMs);
          this.sessionSweep.unref?.();
          setImmediate(() => this.processDeliveries());
          return this.serverInfo;
  }

  async stop(): Promise<void> {
          if (this.stopped) return;
          this.stopped = true;
          if (this.scheduler) clearInterval(this.scheduler);
          if (this.poller) clearInterval(this.poller);
          if (this.sessionSweep) clearInterval(this.sessionSweep);
          if (this.refreshTimer) clearTimeout(this.refreshTimer);
          if (this.unifiedDeliveryTimer) clearTimeout(this.unifiedDeliveryTimer);
          this.unifiedDeliveryTimer = null;
          this.clearIdleShutdown();
          this.scheduler = null;
          this.poller = null;
          this.sessionSweep = null;
          this.refreshTimer = null;
          this.sessions.clear();
          if (this.hcEventsChild) {
            try { this.hcEventsChild.kill("SIGTERM"); } catch { /* already exited */ }
            this.hcEventsChild = null;
          }
          this.hcEventsAlive = false;
          const inFlightCancels = [...this.activeInteractiveConnects].map(entry => entry.cancel().catch(() => undefined));
          await Promise.all([
            ...inFlightCancels,
            ...[...this.terminalStreams].map(session => session.close().catch(() => undefined)),
            ...[...this.interactiveStreams.values()].map(session => session.close().catch(() => undefined)),
            ...[...this.pendingInteractiveClosures],
          ]);
          if (this.unifiedClient) {
            const client = this.unifiedClient;
            this.unifiedClient = null;
            await client.close().catch(() => undefined);
          }
          this.unifiedSubscribed = false;
          for (const client of [...this.sseClients]) {
            try { client.end(); } catch { /* closed */ }
            const timer = this.sseTimers.get(client);
            if (timer) clearInterval(timer);
            this.sseTimers.delete(client);
          }
          this.sseClients.clear();
          if (this.httpServer) {
            const server = this.httpServer;
            this.httpServer = null;
            await new Promise<void>((resolvePromise) => {
              server.close(() => resolvePromise());
              server.closeAllConnections?.();
            });
          }
          const current = readBoardServerInfo(this.home);
          if (current && current.pid === process.pid && current.token === this.token) {
            rmSync(this.paths.serverFile, { force: true });
          }
          try {
            const lock = JSON.parse(readFileSync(this.paths.lockFile, "utf8")) as { pid?: number };
            if (lock.pid === process.pid) rmSync(this.paths.lockFile, { force: true });
          } catch { /* no lock file */ }
          for (const hook of this.stopHooks.splice(0)) {
            try { hook(); } catch { /* cleanup best-effort */ }
          }
  }

  addStopHook(hook: () => void): void {
    this.stopHooks.push(hook);
  }

  clientCount(): number {
    return this.sseClients.size;
  }
}

export function createBoardServer(options: CreateBoardServerOptions): BoardServerController {
  return new BoardServerRuntime(options);
}
