import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import { loadConfig, resolveBoardConfig } from "../../config/local-config.js";
import type { ChildProcess } from "node:child_process";
import type { Server, IncomingMessage, ServerResponse } from "node:http";
import { DEFAULT_BOARD_HOST, DEFAULT_BOARD_PORT, boardIdleGraceMs } from "../../config/board-config.js";
import { hcRun, type HcExecOptions } from "../hc/cli.js";
import type { HcFramedClient } from "../hc/index.js";
import {
  baseUrlFor, boardPaths, isPidAlive, isRecord, listBoardItems, sameBoardHome, tryDeliverBoardItem,
  WorkspaceRegistry, type BoardItem, type BoardServerInfo, type RegisterWorkspaceResult, type TaskRecord,
} from "../store/index.js";
import type { BoardWorkspacesPayload } from "../shared/catalog.js";
import type { BoardSessionLease, BoardLifecycleSnapshot, CreateBoardServerOptions, InteractiveTerminalSession, TerminalStreamSession } from "./types.js";
import type { BoardTerminalSnapshot } from "../shared/terminal-types.js";
import { nowIso, parseCookies, tokenEquals } from "./http.js";
import { BoardBuildSnapshot } from "./build-snapshot.js";
import type { BoardLivenessEngine } from "./liveness.js";
import { collectBoardActiveWork, hasActiveWork, HostTaskFeed, type BoardActiveWork } from "./active-work.js";

type SseReason = "reset" | "update";

export abstract class BoardServerCore {
  readonly home: string;
  protected readonly host: string;
  protected readonly requestedPort: number;
  protected readonly publicUrl: string | null;
  protected readonly hcEnabled: boolean;
  protected readonly env: NodeJS.ProcessEnv;
  protected readonly hcOptions: HcExecOptions;
  protected readonly streamHeartbeatMs: number;
  protected readonly observerKillGraceMs: number;
  protected readonly interactiveDetachGraceMs: number;
  protected readonly idleGraceMs: number;
  protected autoShutdown: boolean;
  protected everAcquired: boolean;
  protected idleShutdownAt: string | null;
  protected publishedLifecycleSignature: string;
  protected activeWork: BoardActiveWork = { deliveringAsks: 0, activeTasks: 0 };
  private readonly taskFeed = new HostTaskFeed();
  protected readonly sessions: Map<string, BoardSessionLease>;
  protected readonly boardLinkTargets: Map<string, string>;
  protected idleTimer: NodeJS.Timeout | null;
  protected sessionSweep: NodeJS.Timeout | null;
  protected readonly paths: ReturnType<typeof boardPaths>;
  protected readonly token: string;
  protected readonly startedAt: string;
  protected actualPort: number;
  protected serverInfo: BoardServerInfo;
  protected readonly registry: WorkspaceRegistry;
  protected readonly stopHooks: Array<() => void>;
  protected readonly terminalStreams: Set<TerminalStreamSession>;
  protected readonly interactiveStreams: Map<string, InteractiveTerminalSession>;
  protected readonly pendingInteractiveClosures: Set<Promise<void>>;
  protected readonly activeInteractiveConnects: Set<{ cancel(): Promise<void> }>;
  protected unifiedClient: HcFramedClient | null;
  protected unifiedMode: boolean;
  protected unifiedSubscribed: boolean;
  protected readonly liveTerminals: Map<string, Record<string, unknown>>;
  protected unifiedDeliveryTimer: NodeJS.Timeout | null;
  protected readonly sseClients: Set<ServerResponse>;
  protected readonly sseTimers: Map<ServerResponse, NodeJS.Timeout>;
  protected httpServer: Server | null;
  protected scheduler: NodeJS.Timeout | null;
  protected poller: NodeJS.Timeout | null;
  protected hcEventsChild: ChildProcess | null;
  protected hcEventsAlive: boolean;
  protected refreshTimer: NodeJS.Timeout | null;
  protected refreshPending: boolean;
  protected deliveryRunning: boolean;
  protected deliveryQueued: boolean;
  protected stopped: boolean;
  protected lastTerminalSignature: string;
  protected terminalSnapshot: BoardTerminalSnapshot;
  protected readonly buildSnapshot: BoardBuildSnapshot;
  protected buildMonitor: NodeJS.Timeout | null;
  protected livenessEngine: BoardLivenessEngine | null = null;
  protected readonly options: CreateBoardServerOptions;

  constructor(options: CreateBoardServerOptions) {
    this.options = options;
    const home = resolve(options.home);
    this.home = home;
    const host = options.host ?? DEFAULT_BOARD_HOST;
    this.host = host;
    const requestedPort = options.port ?? DEFAULT_BOARD_PORT;
    this.requestedPort = requestedPort;
    const publicUrl = options.publicUrl ? options.publicUrl.replace(/\/+$/, "") : null;
    this.publicUrl = publicUrl;
    this.hcEnabled = options.hcEnabled !== false;
    const env = options.env ?? process.env;
    this.env = env;
    this.hcOptions = { env: this.env };
    this.streamHeartbeatMs = Math.max(10, Math.floor(this.options.terminalStreamHeartbeatMs ?? 15000));
    this.observerKillGraceMs = Math.max(10, Math.floor(this.options.terminalObserverKillGraceMs ?? 500));
    this.interactiveDetachGraceMs = Math.max(10, Math.floor(this.options.interactiveDetachGraceMs ?? 250));
    this.idleGraceMs = this.options.idleGraceMs ?? boardIdleGraceMs(this.env);
    if (!Number.isInteger(this.idleGraceMs) || this.idleGraceMs < 0) {
      throw new Error(`Invalid board idle grace "${String(this.options.idleGraceMs)}": expected a non-negative integer.`);
    }
    this.autoShutdown = Boolean(this.options.autoShutdown);
    this.everAcquired = false;
    this.idleShutdownAt = null;
    this.publishedLifecycleSignature = "";
    this.sessions = new Map();
    this.boardLinkTargets = new Map();
    this.idleTimer = null;
    this.sessionSweep = null;
    this.paths = boardPaths(this.home);
    let configuredDefault: string | null = null;
    if (options.defaultWorkspace !== undefined) {
      configuredDefault = options.defaultWorkspace;
    } else {
      try {
        configuredDefault = resolveBoardConfig(loadConfig(this.home)).defaultWorkspace ?? null;
      } catch {
        configuredDefault = null;
      }
    }
    this.registry = new WorkspaceRegistry(this.home, this.paths.workspacesFile, { configuredDefault });
    this.token = randomBytes(32).toString("base64url");
    this.startedAt = nowIso();
    this.actualPort = this.requestedPort;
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
    this.stopHooks = [];
    this.terminalStreams = new Set();
    this.interactiveStreams = new Map();
    this.pendingInteractiveClosures = new Set();
    this.activeInteractiveConnects = new Set();
    this.unifiedClient = null;
    this.unifiedMode = false;
    this.unifiedSubscribed = false;
    this.liveTerminals = new Map();
    this.unifiedDeliveryTimer = null;
    this.sseClients = new Set();
    this.sseTimers = new Map();
    this.httpServer = null;
    this.scheduler = null;
    this.poller = null;
    this.hcEventsChild = null;
    this.hcEventsAlive = false;
    this.refreshTimer = null;
    this.refreshPending = false;
    this.deliveryRunning = false;
    this.deliveryQueued = false;
    this.stopped = false;
    this.lastTerminalSignature = "";
    this.terminalSnapshot = {
      available: false,
      terminals: [],
      hostHome: this.home,
      events: false,
      updatedAt: this.startedAt,
    };
    this.buildSnapshot = new BoardBuildSnapshot({
      assetsDir: options.buildAssetsDir,
      watchFiles: options.buildWatchFiles,
      checkTtlMs: options.buildCheckTtlMs,
    });
    this.buildMonitor = null;
  }

  protected abstract stop(): Promise<void>;

  protected sameWorkspace(a: string, b: string): boolean {
    return sameBoardHome(a, b);
  }

  protected get workspaces(): string[] {
    return this.registry.workspaces;
  }

  workspaceSnapshot(): BoardWorkspacesPayload {
    return this.registry.snapshot();
  }

  protected findRegistered(homePath: string): string | null {
    return this.registry.findRegistered(homePath);
  }

  protected loadWorkspaces(): void {
    this.registry.load();
  }

  protected trackInteractiveClosure(promise: Promise<void>): Promise<void> {
    this.pendingInteractiveClosures.add(promise);
    void promise.then(
      () => { this.pendingInteractiveClosures.delete(promise); },
      () => { this.pendingInteractiveClosures.delete(promise); },
    );
    return promise;
  }

  protected persistWorkspaces(): void {
    this.registry.persist();
  }

  protected lifecycleSnapshot(): BoardLifecycleSnapshot {
    const countingDown = Boolean(this.autoShutdown && this.everAcquired && this.sessions.size === 0 && this.idleTimer && this.idleShutdownAt);
    const sessions = [...this.sessions.values()].map(lease => ({
      sessionId: lease.sessionId,
      hcTerminal: lease.targetTerminal ?? (lease.hcTerminal ? (this.boardLinkTargets.get(lease.hcTerminal) ?? lease.hcTerminal) : null),
      bot: lease.bot,
      home: lease.home,
      acquiredAt: lease.acquiredAt,
    }));
    return {
      activeSessions: this.sessions.size,
      sessions,
      autoShutdown: this.autoShutdown,
      idleGraceMs: this.idleGraceMs,
      shutdownAt: countingDown ? this.idleShutdownAt : null,
      staleBuild: this.buildSnapshot.isStale(),
      activeWork: { ...this.activeWork },
    };
  }

  protected publishLifecycle(): void {
    const snapshot = this.lifecycleSnapshot();
    const signature = JSON.stringify(snapshot);
    if (signature === this.publishedLifecycleSignature) return;
    this.publishedLifecycleSignature = signature;
    this.broadcast("lifecycle", snapshot);
  }

  protected clearIdleShutdown(): void {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    this.idleShutdownAt = null;
  }

  protected syncActiveWork(schedule = true, task?: TaskRecord): BoardActiveWork {
    const { work: next, hostTasks } = collectBoardActiveWork(this.workspaces, this.home);
    let changed = next.deliveringAsks !== this.activeWork.deliveringAsks || next.activeTasks !== this.activeWork.activeTasks;
    this.activeWork = next;
    if (this.autoShutdown && this.idleTimer && hasActiveWork(next)) { this.clearIdleShutdown(); changed = true; }
    if (schedule && this.autoShutdown && !hasActiveWork(next) && this.sessions.size === 0
        && this.everAcquired && !this.idleTimer && !this.stopped) { this.scheduleIdleShutdown(); changed = true; }
    if (changed) this.publishLifecycle();
    const update = this.taskFeed.update(hostTasks, task);
    if (update && this.sseClients.size) this.broadcast("tasks", update);
    return next;
  }

  protected scheduleIdleShutdown(): void {
    if (this.stopped || !this.autoShutdown || !this.everAcquired || this.sessions.size > 0
        || this.idleTimer || hasActiveWork(this.activeWork)) return;
    this.idleShutdownAt = new Date(Date.now() + this.idleGraceMs).toISOString();
    this.idleTimer = setTimeout(() => {
      this.idleTimer = null;
      this.idleShutdownAt = null;
      if (this.stopped || !this.autoShutdown || this.sessions.size > 0) return;
      if (hasActiveWork(this.syncActiveWork(false))) return;
      void this.stop();
    }, this.idleGraceMs);
    this.idleTimer.unref?.();
  }

  protected persistInstance(): void {
    this.autoShutdown = false;
    this.clearIdleShutdown();
    this.publishLifecycle();
  }

  protected validateSessionId(value: unknown): string {
    if (typeof value !== "string" || !value.trim() || value.length > 256 || value.includes("\0")) {
      throw Object.assign(new Error("Expected a non-empty sessionId"), { statusCode: 400 });
    }
    return value.trim();
  }

  protected reclaimSessions(): void {
    if (this.stopped || this.sessions.size === 0) return;
    let terminalStates: Map<string, string> | null = null;
    let hcListed = false;
    const removed: string[] = [];
    const pidDead = (lease: BoardSessionLease) => lease.pid !== undefined && !isPidAlive(lease.pid);
    for (const [id, lease] of [...this.sessions]) {
      if (lease.hcTerminal && this.hcEnabled) {
        if (!hcListed) {
          hcListed = true;
          const sourceTerminals = this.unifiedMode && this.unifiedSubscribed
            ? [...this.liveTerminals.values()]
            : this.hcLsLocal();
          if (sourceTerminals) {
            terminalStates = new Map();
            for (const terminal of sourceTerminals) {
              const address = String(terminal.address ?? "");
              const state = String(terminal.state ?? "unknown");
              if (address) terminalStates.set(address, state);
              if (typeof terminal.name === "string" && terminal.name) terminalStates.set(terminal.name, state);
            }
          } else {
            terminalStates = null;
          }
        }
      }
      if (lease.hcTerminal && terminalStates) {
        const state = terminalStates.get(lease.hcTerminal);
        if (state !== "live") removed.push(id);
      } else if (pidDead(lease)) {
        removed.push(id);
      }
    }
    for (const id of removed) this.sessions.delete(id);
    if (removed.length > 0) {
      if (this.sessions.size === 0) this.syncActiveWork();
      this.publishLifecycle();
    }
  }

  protected collectItems(): BoardItem[] {
    const result: BoardItem[] = [];
    for (const workspace of this.workspaces) {
      for (const item of listBoardItems(workspace)) {
        result.push({ ...item, home: workspace });
      }
    }
    return result.sort((a, b) => (b.createdAt.localeCompare(a.createdAt)) || a.id.localeCompare(b.id));
  }

  protected collectOpenTargets(): Set<string> {
    const targets = new Set<string>();
    for (const item of this.collectItems()) {
      if (item.status !== "open") continue;
      if (item.replyTo) targets.add(item.replyTo);
      if (item.delivery?.target) targets.add(item.delivery.target);
    }
    return targets;
  }

  protected withSseReason(data: unknown, reason: SseReason): unknown {
    if (isRecord(data)) return { ...data, reason };
    return { data, reason };
  }

  protected broadcast(event: string, data: unknown, reason: SseReason = "update"): void {
    const frame = `event: ${event}\ndata: ${JSON.stringify(this.withSseReason(data, reason))}\n\n`;
    for (const client of [...this.sseClients]) {
      try {
        if (client.writableEnded) throw new Error("closed");
        client.write(frame);
      } catch {
        this.sseClients.delete(client);
        const timer = this.sseTimers.get(client);
        if (timer) clearInterval(timer);
        this.sseTimers.delete(client);
      }
    }
  }

  protected broadcastItems(reason: SseReason = "update"): void {
    this.broadcast("items", { ...this.registry.snapshot(), items: this.collectItems(), lifecycle: this.lifecycleSnapshot() }, reason);
  }

  protected broadcastWorkspaces(reason: SseReason = "update"): void {
    this.broadcast("workspaces", this.registry.snapshot(), reason);
  }

  protected broadcastTerminals(reason: SseReason = "update"): void {
    this.broadcast("terminals", this.terminalSnapshot, reason);
  }

  protected hcLsLocal(): Array<Record<string, unknown>> | null {
    if (!this.hcEnabled) return null;
    const res = hcRun(["ls", "--all", "--json"], { ...this.hcOptions, timeout: 5000 });
    if (res.error || res.status !== 0) return null;
    let parsed: unknown;
    try { parsed = JSON.parse(res.stdout); } catch { return null; }
    if (!isRecord(parsed) || !Array.isArray(parsed.terminals)) return null;
    return parsed.terminals.filter(isRecord).filter(terminal => {
      const address = String(terminal.address ?? "");
      return address.length > 0 && !address.includes("/");
    });
  }

  protected scheduleDeliveryFromUnified(): void {
    if (this.stopped || this.unifiedDeliveryTimer) return;
    this.unifiedDeliveryTimer = setTimeout(() => {
      this.unifiedDeliveryTimer = null;
      if (!this.stopped) this.processDeliveries();
    }, 0);
    this.unifiedDeliveryTimer.unref?.();
  }

  private pendingAnswers = new Set<string>();
  protected processOnce(): void {
    const pending = new Set<string>();
    let changed = false;
    for (const workspace of [...this.workspaces]) {
      let items: BoardItem[];
      try { items = listBoardItems(workspace); } catch { continue; }
      for (const item of items) {
        const key = workspace + "/" + item.id;
        if (item.delivery?.status !== "delivering") {
          if (this.pendingAnswers.has(key)) changed = true;
          continue;
        }
        try {
          const updated = tryDeliverBoardItem(workspace, item.id, { env: this.env, hc: this.hcEnabled, waitMs: 0 });
          if (updated.delivery.status === "delivering") pending.add(key);
          if (updated.delivery.status !== item.delivery.status || updated.delivery.id !== item.delivery.id) changed = true;
        } catch { continue; }
      }
    }
    this.pendingAnswers = pending;
    if (changed) { this.syncActiveWork(); this.broadcastItems(); }
  }

  processDeliveries(): void {
    if (this.stopped) return;
    if (this.deliveryRunning) {
      this.deliveryQueued = true;
      return;
    }
    this.deliveryRunning = true;
    try {
      do {
        this.deliveryQueued = false;
        this.processOnce();
      } while (this.deliveryQueued && !this.stopped);
    } finally {
      this.deliveryRunning = false;
      if (!this.stopped) this.syncActiveWork();
    }
  }

  protected isAuthorized(req: IncomingMessage): boolean {
    const header = req.headers.authorization;
    if (typeof header === "string" && header.startsWith("Bearer ")) {
      if (tokenEquals(header.slice(7).trim(), this.token)) return true;
    }
    const cookies = parseCookies(req.headers.cookie);
    const cookieToken = cookies.get("bots_board_token");
    return Boolean(cookieToken && tokenEquals(cookieToken, this.token));
  }

  protected allowedOrigins(req: IncomingMessage): Set<string> {
    const allowed = new Set<string>();
    if (req.headers.host) {
      try { allowed.add(new URL(`http://${req.headers.host}`).origin); } catch { /* ignore */ }
    }
    if (this.publicUrl) {
      try { allowed.add(new URL(this.publicUrl).origin); } catch { /* ignore */ }
    }
    return allowed;
  }

  protected csrfAllowed(req: IncomingMessage): boolean {
    const origin = req.headers.origin;
    if (typeof origin === "string" && origin) {
      let originNorm: string;
      try { originNorm = new URL(origin).origin; } catch { return false; }
      if (!this.allowedOrigins(req).has(originNorm)) return false;
    }
    const site = req.headers["sec-fetch-site"];
    if (typeof site === "string" && site) {
      const normalized = site.toLowerCase();
      if (normalized !== "same-origin" && normalized !== "none") return false;
    }
    return true;
  }

  protected validateTerminalId(id: unknown): string {
    if (typeof id !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(id)) {
      throw Object.assign(new Error("Invalid terminal id"), { statusCode: 400 });
    }
    return id;
  }

  protected registerWorkspace(rawHome: unknown): RegisterWorkspaceResult {
    const result = this.registry.register(rawHome);
    if (result.added) this.broadcastWorkspaces();
    return result;
  }

  protected removeWorkspace(rawHome: unknown) {
    const result = this.registry.remove(rawHome);
    this.broadcastWorkspaces();
    return result;
  }

  protected setDefaultWorkspace(rawHome: unknown): string {
    const workspace = this.registry.setDefault(rawHome);
    this.broadcastWorkspaces();
    return workspace;
  }
}
