import type { IncomingMessage, ServerResponse } from "node:http";
import { createServer } from "node:http";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { atomicWriteJson } from "../client/io.js";
import { baseUrlFor, readBoardServerInfo } from "../client/discovery.js";
import { isRecord } from "@herdr-bots/protocol";
import { HcFramedClient, type HcEventNotification, type HcEventSnapshot } from "@herdr-bots/hc";
import { handlePreflight, sendJson, sendText, serveAsset, tokenEquals } from "./http.js";
import { keepBoardWalOpen } from "@herdr-bots/collab/maintenance";
import { readBoardOrigin } from "../config/board-address.js";
import { DEFAULT_OWNER_IDLE_DEBOUNCE_MS } from "@herdr-bots/collab/liveness-owner";
import { BoardServerTerminalStreamRoutes } from "./routes-stream.js";
import type { BoardServerController, CreateBoardServerOptions } from "./types.js";
import type { BoardServerInfo } from "../client/types.js";
import { DEFAULT_LIVENESS_CHECK_INTERVAL_MS, DEFAULT_LIVENESS_IDLE_DEBOUNCE_MS } from "@herdr-bots/collab/liveness";
import { BoardLivenessEngine } from "./liveness.js";

function durationOption(value: number | undefined, fallback: number, minimum: number): number {
  if (value === undefined || !Number.isFinite(value)) return fallback;
  return Math.max(minimum, Math.floor(value));
}

// 看板 HTTP 服务控制器：路由分发、启动与关闭。
export class BoardServerRuntime extends BoardServerTerminalStreamRoutes implements BoardServerController {
  private readonly allowOrigin?: string;
  private livenessTimer: NodeJS.Timeout | null = null;

  constructor(opts: CreateBoardServerOptions) {
    super(opts);
    if (opts.allowOrigin !== undefined) this.allowOrigin = readBoardOrigin(opts.allowOrigin);
    this.livenessEngine = new BoardLivenessEngine({
      env: this.env,
      idleDebounceMs: durationOption(opts.livenessIdleDebounceMs, DEFAULT_LIVENESS_IDLE_DEBOUNCE_MS, 0),
      ownerIdleDebounceMs: durationOption(opts.livenessIdleDebounceMs, DEFAULT_OWNER_IDLE_DEBOUNCE_MS, 0),
      checkIntervalMs: durationOption(opts.livenessCheckIntervalMs, DEFAULT_LIVENESS_CHECK_INTERVAL_MS, 1),
      getWorkspaces: () => this.workspaces,
      getTerminals: () => this.collectLivenessTerminals(),
      getItems: () => this.collectItems(),
    });
  }

  private startLivenessMonitor(): void {
    const engine = this.livenessEngine;
    if (!engine || this.options.livenessEnabled === false || !this.hcEnabled) return;
    const run = () => engine.tick();
    this.livenessTimer = setInterval(run, engine.checkIntervalMs);
    this.livenessTimer.unref?.();
    run();
  }

  get info(): BoardServerInfo {
    return this.serverInfo;
  }

  private authorizeApi({ req, res, url, method }: {
    req: IncomingMessage; res: ServerResponse; url: URL; method: string;
  }): boolean {
    res.setHeader("Vary", "Origin");
    if (method === "OPTIONS") {
      handlePreflight(req, res, this.allowOrigin);
      return false;
    }
    const origin = req.headers.origin;
    const crossOrigin = origin !== undefined && !this.sameOrigins(req).has(origin);
    const site = req.headers["sec-fetch-site"];
    if (crossOrigin) {
      if (origin !== this.allowOrigin) {
        sendJson(res, 403, { error: "forbidden" });
        return false;
      }
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Access-Control-Expose-Headers", "ETag");
    } else if (site && site !== "same-origin" && site !== "none") {
      sendJson(res, 403, { error: "forbidden" });
      return false;
    }
    const needsAuth = crossOrigin || url.pathname !== "/api/health";
    if (url.searchParams.has("token") || (needsAuth && !this.isAuthorized(req, crossOrigin))) {
      sendJson(res, 401, { error: "unauthorized" });
      return false;
    }
    return true;
  }

  protected async handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const method = (req.method ?? "GET").toUpperCase();
    const rawUrl = req.url ?? "/";
    const rawPath = rawUrl.split("?")[0] || "/";
    const url = new URL(rawUrl, "http://127.0.0.1");
    const pathname = url.pathname;
    if (pathname.startsWith("/api/") && !this.authorizeApi({ req, res, url, method })) return;

    if (pathname === "/api/health") {
      if (method !== "GET") { sendJson(res, 405, { error: "method not allowed" }); return; }
      const lifecycle = this.lifecycleSnapshot();
      sendJson(res, 200, {
        ok: true, pid: process.pid, home: this.home, port: this.actualPort,
        ...this.protocol,
        ...lifecycle, lifecycle,
      });
      return;
    }

    if (this.webEnabled && (pathname === "/" || pathname === "/index.html")) {
      if (method !== "GET" && method !== "HEAD") { sendText(res, 405, "Method not allowed\n"); return; }
      if (req.headers.origin !== undefined && !this.sameOrigins(req).has(req.headers.origin)) {
        sendText(res, 403, "Forbidden\n");
        return;
      }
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
        sendText(res, 401, 'Board authorization required. Open the direct URL printed by "board" or "board ask".\n');
        return;
      }
      serveAsset(res, "index.html", this.buildSnapshot.asset("index.html"));
      return;
    }
    if (this.webEnabled && (pathname === "/app.js" || pathname === "/styles.css")) {
      if (method !== "GET" && method !== "HEAD") { sendText(res, 405, "Method not allowed\n"); return; }
      const assetName = pathname === "/app.js" ? "app.js" : "styles.css";
      serveAsset(res, assetName, this.buildSnapshot.asset(assetName));
      return;
    }

    if (rawPath === "/a" || rawPath.startsWith("/a/") || pathname === "/a" || pathname.startsWith("/a/")) {
      await this.handleArtifactSandboxRequest(res, url, method);
      return;
    }

    if (!pathname.startsWith("/api/")) {
      sendText(res, 404, "Not found\n");
      return;
    }

    try {
      if (await this.handleTaskApi(req, res, url, method, pathname)) return;
      if (await this.handleArtifactApi(req, res, url, method, pathname)) return;
      if (await this.handleFsApi(req, res, url, method, pathname)) return;
      if (await this.handleLaunchApi(req, res, url, method, pathname)) return;
      if (await this.handleWorkspaceApi(req, res, url, method, pathname)) return;
      if (await this.handleTerminalApi(req, res, url, method, pathname)) return;
      sendJson(res, 404, { error: "not found" });
    } catch (error) {
      const statusCode = (error as { statusCode?: number }).statusCode ?? 500;
      const message = error instanceof Error ? error.message : String(error);
      const code = (error as { code?: unknown }).code;
      const details = (error as { details?: unknown }).details;
      sendJson(res, statusCode, {
        ...(isRecord(details) ? details : {}),
        error: message,
        ...(typeof code === "string" && code ? { code } : {}),
      });
    }
  }

  async start(): Promise<BoardServerInfo> {
    if (this.httpServer) return this.serverInfo;
    mkdirSync(this.paths.dir, { recursive: true, mode: 0o700 });
    mkdirSync(this.paths.itemsDir, { recursive: true, mode: 0o700 });
    this.loadWorkspaces();
    this.persistWorkspaces();
    this.syncActiveWork();
    this.initializeArtifacts();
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
    atomicWriteJson(this.servicePaths.serverFile, this.serverInfo, 0o600);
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
    await this.refreshInBackground();
    if (this.stopped) return this.serverInfo;
    this.addStopHook(keepBoardWalOpen(this.home));
    this.scheduler = setInterval(() => {
      this.processDeliveries();
      this.pollArtifacts();
    }, this.options.deliveryIntervalMs ?? 1000);
    this.scheduler.unref?.();
    if (!this.unifiedMode) {
      this.poller = setInterval(() => void this.refreshInBackground(), this.options.pollIntervalMs ?? 5000);
      this.poller.unref?.();
    }
    const pollMs = this.options.pollIntervalMs ?? 5000;
    const sweepMs = this.options.sessionSweepIntervalMs ?? Math.max(25, pollMs);
    this.sessionSweep = setInterval(() => { this.reclaimSessions(); this.syncActiveWork(); }, sweepMs);
    this.sessionSweep.unref?.();
    this.publishedLifecycleSignature = JSON.stringify(this.lifecycleSnapshot());
    this.buildMonitor = setInterval(() => {
      if (this.stopped) return;
      this.publishLifecycle();
    }, Math.max(10, Math.floor(this.options.buildMonitorIntervalMs ?? 2000)));
    this.buildMonitor.unref?.();
    this.startLivenessMonitor();
    setImmediate(() => this.processDeliveries());
    return this.serverInfo;
  }

  async stop(): Promise<void> {
    if (this.stopped) return;
    this.stopped = true;
    if (this.scheduler) clearInterval(this.scheduler);
    if (this.poller) clearInterval(this.poller);
    if (this.sessionSweep) clearInterval(this.sessionSweep);
    if (this.buildMonitor) clearInterval(this.buildMonitor);
    if (this.livenessTimer) clearInterval(this.livenessTimer);
    this.livenessTimer = null;
    if (this.refreshTimer) clearTimeout(this.refreshTimer);
    if (this.unifiedDeliveryTimer) clearTimeout(this.unifiedDeliveryTimer);
    this.unifiedDeliveryTimer = null;
    this.scheduler = null;
    this.poller = null;
    this.sessionSweep = null;
    this.buildMonitor = null;
    this.refreshTimer = null;
    this.sessions.clear();
    if (this.hcEventsChild) {
      try { this.hcEventsChild.kill("SIGTERM"); } catch { /* already exited */ }
      this.hcEventsChild = null;
    }
    this.hcEventsAlive = false;
    const inFlightCancels = [...this.activeInteractiveConnects].map(entry => entry.cancel().catch(() => undefined));
    await Promise.all([
      this.stopTerminalScan(),
      this.livenessEngine?.stop(),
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
      rmSync(this.servicePaths.serverFile, { force: true });
    }
    try {
      const lock = JSON.parse(readFileSync(this.servicePaths.lockFile, "utf8")) as { pid?: number };
      if (lock.pid === process.pid) rmSync(this.servicePaths.lockFile, { force: true });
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
