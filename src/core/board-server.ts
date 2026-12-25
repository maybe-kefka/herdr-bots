import { randomBytes, timingSafeEqual } from "node:crypto";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, statSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { createInterface } from "node:readline";
import { join, resolve } from "node:path";
import {
  BOARD_PREVIEW_LIMIT, DEFAULT_BOARD_HOST, DEFAULT_BOARD_PORT, BoardFilePreviewError, atomicWriteJson, baseUrlFor, boardPaths,
  isInsideDir, isPidAlive, isRecord, readBoardAsset, readBoardFilePreview, listBoardItems, readBoardItem, readBoardServerInfo,
  sameBoardHome, saveBoardAnswers, tryDeliverBoardItem, writeBoardItem, hcAvailable, hcRun, hcGetTerminal,
  type HcExecOptions, type BoardItem, type BoardServerInfo,
} from "./board.js";
import { boardIdleGraceMs } from "./board-config.js";
import { clampTranscriptLimit, readTerminalTranscript } from "./board-transcript.js";
import {
  HcFramedAttachSession, HcFramedClient, HcRpcError, HcRequestError, type HcAttachResult, type HcClientAttachSession,
  type HcEventNotification, type HcEventSnapshot,
} from "./board-hc-framed.js";

export type BoardTerminalGroup = "working" | "needs_attention" | "idle" | "finished";

export interface BoardTerminalView {
  address: string;
  name: string | null;
  agent: string | null;
  cwd: string | null;
  state: string;
  status: string | null;
  turn: number | null;
  where: string | null;
  parent: string | null;
  exitCode: number | null;
  cols: number | null;
  rows: number | null;
  labels: Record<string, string>;
  group: BoardTerminalGroup;
  workspaceMatch: boolean;
  workspace: string | null;
  kind: string | null;
}

export interface BoardTerminalSnapshot {
  available: boolean;
  terminals: BoardTerminalView[];
  hostHome: string;
  events: boolean;
  updatedAt: string;
}

export interface CreateBoardServerOptions {
  home: string;
  host?: string;
  port?: number;
  publicUrl?: string | null;
  hcEnabled?: boolean;
  env?: NodeJS.ProcessEnv;
  pollIntervalMs?: number;
  deliveryIntervalMs?: number;
  terminalStreamHeartbeatMs?: number;
  terminalObserverKillGraceMs?: number;
  interactiveDetachGraceMs?: number;
  autoShutdown?: boolean;
  idleGraceMs?: number;
  sessionSweepIntervalMs?: number;
}

export interface BoardSessionLease {
  sessionId: string;
  pid?: number;
  hcTerminal: string | null;
  home: string;
  bot: string | null;
  acquiredAt: string;
}

export interface BoardLifecycleSnapshot {
  activeSessions: number;
  autoShutdown: boolean;
  idleGraceMs: number;
  shutdownAt: string | null;
}

interface TerminalStreamSession {
  readonly terminalId: string;
  notifySize(cols: number, rows: number): void;
  close(): Promise<void>;
}

interface InteractiveTerminalSession {
  readonly streamId: string;
  readonly terminalId: string;
  sendInput(dataBase64: string): boolean;
  resize(cols: number, rows: number): boolean;
  close(): Promise<void>;
}

const MAX_TERMINAL_INPUT_BYTES = 64 * 1024;
const MAX_TERMINAL_INPUT_BASE64 = Math.ceil(MAX_TERMINAL_INPUT_BYTES / 3) * 4;
export const MAX_TERMINAL_SEND_TEXT = 8192;

export interface BoardServerController {
  readonly home: string;
  readonly info: BoardServerInfo;
  start(): Promise<BoardServerInfo>;
  stop(): Promise<void>;
  refreshTerminals(reason?: string): BoardTerminalSnapshot;
  processDeliveries(): void;
  addStopHook(hook: () => void): void;
  clientCount(): number;
}

const SSE_HEADERS = {
  "Content-Type": "text/event-stream; charset=utf-8",
  "Cache-Control": "no-cache, no-transform",
  Connection: "keep-alive",
  "X-Accel-Buffering": "no",
};

function nowIso(): string {
  return new Date().toISOString();
}

function parseCookies(header: string | undefined): Map<string, string> {
  const cookies = new Map<string, string>();
  for (const part of (header ?? "").split(";")) {
    const index = part.indexOf("=");
    if (index <= 0) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    try { cookies.set(key, decodeURIComponent(value)); } catch { cookies.set(key, value); }
  }
  return cookies;
}

function tokenEquals(candidate: string, expected: string): boolean {
  const a = Buffer.from(candidate);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function parseDimension(value: unknown): number | null {
  const numeric = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
  return Number.isFinite(numeric) && numeric > 0 ? Math.floor(numeric) : null;
}

function parseBoundedQueryInt(raw: string | null, min: number, max: number, name: string): number | null {
  if (raw === null || raw.trim() === "") return null;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    throw Object.assign(new Error(`Invalid ${name}`), { statusCode: 400 });
  }
  const value = Number(trimmed);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw Object.assign(new Error(`Invalid ${name}`), { statusCode: 400 });
  }
  return value;
}

function terminalDimensions(raw: Record<string, unknown>, detail: Record<string, unknown> | null): { cols: number | null; rows: number | null } {
  return {
    cols: parseDimension(detail?.cols) ?? parseDimension(raw.cols),
    rows: parseDimension(detail?.rows) ?? parseDimension(raw.rows),
  };
}

function normalizedStatus(raw: Record<string, unknown>, detail: Record<string, unknown> | null): string | null {
  if (typeof raw.status === "string") return raw.status;
  if (isRecord(raw.status) && typeof raw.status.state === "string") return raw.status.state;
  if (detail && isRecord(detail.status) && typeof detail.status.state === "string") return detail.status.state;
  if (detail && typeof detail.status === "string") return detail.status;
  return null;
}

export function classifyTerminal(
  terminal: Pick<BoardTerminalView, "address" | "name" | "state" | "status" | "labels" | "exitCode">,
  openTargets: Set<string>,
): BoardTerminalGroup {
  const status = terminal.status?.toLowerCase() ?? "";
  const blocked = status === "blocked" || status === "error";
  const deliveryBlocked = terminal.labels.delivery === "blocked";
  const linked = openTargets.has(terminal.address) || (terminal.name !== null && openTargets.has(terminal.name));
  if (linked || blocked || deliveryBlocked) return "needs_attention";
  if (terminal.state !== "live" || terminal.exitCode !== null) return "finished";
  if (status === "working") return "working";
  return "idle";
}

export function buildTerminalView(
  raw: Record<string, unknown>,
  detail: Record<string, unknown> | null,
  openTargets: Set<string>,
  hostHome: string,
  workspaceRoots: string[] = [hostHome],
): BoardTerminalView {
  const rawLabels = isRecord(raw.labels) ? raw.labels : {};
  const detailLabels = detail && isRecord(detail.labels) ? detail.labels : {};
  const labels: Record<string, string> = {};
  for (const [key, value] of [...Object.entries(rawLabels), ...Object.entries(detailLabels)]) {
    labels[key] = String(value);
  }
  const address = String(raw.address ?? "");
  const cwd = typeof raw.cwd === "string" ? raw.cwd : null;
  const foregroundName = isRecord(raw.foreground) && typeof raw.foreground.name === "string" ? raw.foreground.name : null;
  let workspace: string | null = null;
  if (cwd) {
    for (const root of workspaceRoots) {
      if (!root || !isInsideDir(cwd, root)) continue;
      if (!workspace || root.length > workspace.length) workspace = root;
    }
  }
  const dimensions = terminalDimensions(raw, detail);
  const base = {
    address,
    name: typeof raw.name === "string" && raw.name ? raw.name : null,
    agent: typeof raw.agent === "string" ? raw.agent : foregroundName,
    cwd,
    state: String(raw.state ?? "unknown"),
    status: normalizedStatus(raw, detail),
    turn: typeof raw.turn === "number" ? raw.turn : null,
    where: typeof raw.where === "string" ? raw.where : (typeof labels.where === "string" ? labels.where : null),
    parent: typeof raw.parent === "string" ? raw.parent : null,
    exitCode: typeof raw.exit_code === "number" ? raw.exit_code : (typeof raw.exitCode === "number" ? raw.exitCode : null),
    cols: dimensions.cols,
    rows: dimensions.rows,
    labels,
    workspaceMatch: workspace !== null,
    workspace,
    kind: labels.kind ?? null,
    group: "idle" as BoardTerminalGroup,
  };
  base.group = classifyTerminal(base, openTargets);
  return base;
}

function readBody(req: IncomingMessage, limit = 1_000_000): Promise<string> {
  return new Promise((resolvePromise, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error("Request body too large"), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolvePromise(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const text = await readBody(req);
  if (!text.trim()) return {};
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch {
    throw Object.assign(new Error("Invalid JSON body"), { statusCode: 400 });
  }
  if (!isRecord(parsed)) throw Object.assign(new Error("Expected a JSON object body"), { statusCode: 400 });
  return parsed;
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  if (res.writableEnded) return;
  const body = `${JSON.stringify(payload)}\n`;
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Content-Length": Buffer.byteLength(body).toString(),
  });
  res.end(body);
}

function sendText(res: ServerResponse, status: number, text: string): void {
  if (res.writableEnded) return;
  res.writeHead(status, {
    "Content-Type": "text/plain; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(text);
}

function serveAsset(res: ServerResponse, name: "index.html" | "app.js" | "styles.css"): void {
  const files: Record<string, string> = {
    "index.html": "text/html; charset=utf-8",
    "app.js": "text/javascript; charset=utf-8",
    "styles.css": "text/css; charset=utf-8",
  };
  const content = readBoardAsset(name);
  if (content === null) {
    sendText(res, 404, "Board asset missing. Run npm run build.\n");
    return;
  }
  res.writeHead(200, {
    "Content-Type": files[name],
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'",
    "Content-Length": Buffer.byteLength(content).toString(),
  });
  res.end(content);
}

interface ParsedHcCliResult {
  result: unknown;
  error: string | null;
  errorKind: string | null;
}

function parseHcCliResult(stdout: string): ParsedHcCliResult {
  let result: unknown = null;
  let error: string | null = null;
  let errorKind: string | null = null;
  try {
    const parsed = JSON.parse(stdout);
    if (isRecord(parsed)) {
      if (parsed.error !== undefined) {
        let detail = isRecord(parsed.error) && typeof parsed.error.message === "string"
          ? parsed.error.message
          : typeof parsed.error === "string" ? parsed.error : JSON.stringify(parsed.error);
        const kind = isRecord(parsed.error) && isRecord(parsed.error.data) && typeof parsed.error.data.kind === "string"
          ? parsed.error.data.kind
          : isRecord(parsed.error) && typeof parsed.error.kind === "string" ? parsed.error.kind : "";
        if (kind) errorKind = kind;
        if (kind && !detail.includes(kind)) detail = `${kind}: ${detail}`;
        error = detail;
      } else {
        result = parsed;
      }
    }
  } catch { /* plain text output */ }
  return { result, error, errorKind };
}

export function createBoardServer(options: CreateBoardServerOptions): BoardServerController {
  const home = resolve(options.home);
  const host = options.host ?? DEFAULT_BOARD_HOST;
  const requestedPort = options.port ?? DEFAULT_BOARD_PORT;
  const publicUrl = options.publicUrl ? options.publicUrl.replace(/\/+$/, "") : null;
  const hcEnabled = options.hcEnabled !== false;
  const env = options.env ?? process.env;
  const hcOptions: HcExecOptions = { env };
  const streamHeartbeatMs = Math.max(10, Math.floor(options.terminalStreamHeartbeatMs ?? 15000));
  const observerKillGraceMs = Math.max(10, Math.floor(options.terminalObserverKillGraceMs ?? 500));
  const interactiveDetachGraceMs = Math.max(10, Math.floor(options.interactiveDetachGraceMs ?? 250));
  const idleGraceMs = options.idleGraceMs ?? boardIdleGraceMs(env);
  if (!Number.isInteger(idleGraceMs) || idleGraceMs < 0) {
    throw new Error(`Invalid board idle grace "${String(options.idleGraceMs)}": expected a non-negative integer.`);
  }
  let autoShutdown = Boolean(options.autoShutdown);
  let everAcquired = false;
  let idleShutdownAt: string | null = null;
  let publishedLifecycleSignature = "";
  const sessions = new Map<string, BoardSessionLease>();
  let idleTimer: NodeJS.Timeout | null = null;
  let sessionSweep: NodeJS.Timeout | null = null;
  const paths = boardPaths(home);
  const token = randomBytes(32).toString("base64url");
  const startedAt = nowIso();

  let actualPort = requestedPort;
  let serverInfo: BoardServerInfo = {
    token,
    pid: process.pid,
    host,
    port: actualPort,
    home,
    publicUrl,
    startedAt,
    url: baseUrlFor(host, actualPort, publicUrl),
  };

  const workspaces: string[] = [home];
  const stopHooks: Array<() => void> = [];
  const terminalStreams = new Set<TerminalStreamSession>();
  const interactiveStreams = new Map<string, InteractiveTerminalSession>();
  const pendingInteractiveClosures = new Set<Promise<void>>();
  const activeInteractiveConnects = new Set<{ cancel(): Promise<void> }>();
  let unifiedClient: HcFramedClient | null = null;
  let unifiedMode = false;
  let unifiedSubscribed = false;
  const liveTerminals = new Map<string, Record<string, unknown>>();
  let unifiedDeliveryTimer: NodeJS.Timeout | null = null;
  const sseClients = new Set<ServerResponse>();
  const sseTimers = new Map<ServerResponse, NodeJS.Timeout>();
  let httpServer: Server | null = null;
  let scheduler: NodeJS.Timeout | null = null;
  let poller: NodeJS.Timeout | null = null;
  let hcEventsChild: ChildProcess | null = null;
  let hcEventsAlive = false;
  let refreshTimer: NodeJS.Timeout | null = null;
  let refreshPending = false;
  let deliveryRunning = false;
  let deliveryQueued = false;
  let stopped = false;
  let lastTerminalSignature = "";
  let terminalSnapshot: BoardTerminalSnapshot = {
    available: false,
    terminals: [],
    hostHome: home,
    events: false,
    updatedAt: startedAt,
  };

  function sameWorkspace(a: string, b: string): boolean {
    return sameBoardHome(a, b);
  }

  function findRegistered(homePath: string): string | null {
    return workspaces.find(workspace => sameWorkspace(workspace, homePath)) ?? null;
  }

  function loadWorkspaces(): void {
    const parsed = (() => {
      try { return JSON.parse(readFileSync(paths.workspacesFile, "utf8")) as unknown; } catch { return null; }
    })();
    if (!isRecord(parsed) || !Array.isArray(parsed.workspaces)) return;
    for (const entry of parsed.workspaces) {
      if (typeof entry !== "string" || !entry.trim()) continue;
      const candidate = resolve(entry);
      if (!existsSync(candidate) || findRegistered(candidate)) continue;
      workspaces.push(candidate);
    }
  }

  function trackInteractiveClosure(promise: Promise<void>): Promise<void> {
    pendingInteractiveClosures.add(promise);
    void promise.then(
      () => { pendingInteractiveClosures.delete(promise); },
      () => { pendingInteractiveClosures.delete(promise); },
    );
    return promise;
  }

  function persistWorkspaces(): void {
    atomicWriteJson(paths.workspacesFile, { workspaces }, 0o600);
  }

  function lifecycleSnapshot(): BoardLifecycleSnapshot {
    const countingDown = Boolean(autoShutdown && everAcquired && sessions.size === 0 && idleTimer && idleShutdownAt);
    return {
      activeSessions: sessions.size,
      autoShutdown,
      idleGraceMs,
      shutdownAt: countingDown ? idleShutdownAt : null,
    };
  }

  function publishLifecycle(): void {
    const snapshot = lifecycleSnapshot();
    const signature = JSON.stringify(snapshot);
    if (signature === publishedLifecycleSignature) return;
    publishedLifecycleSignature = signature;
    broadcast("lifecycle", snapshot);
  }

  function clearIdleShutdown(): void {
    if (idleTimer) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
    idleShutdownAt = null;
  }

  function scheduleIdleShutdown(): void {
    if (stopped || !autoShutdown || !everAcquired || sessions.size > 0 || idleTimer) return;
    idleShutdownAt = new Date(Date.now() + idleGraceMs).toISOString();
    idleTimer = setTimeout(() => {
      idleTimer = null;
      idleShutdownAt = null;
      if (stopped || !autoShutdown || sessions.size > 0) return;
      void controller.stop();
    }, idleGraceMs);
    idleTimer.unref?.();
  }

  function persistInstance(): void {
    autoShutdown = false;
    clearIdleShutdown();
    publishLifecycle();
  }

  function validateSessionId(value: unknown): string {
    if (typeof value !== "string" || !value.trim() || value.length > 256 || value.includes("\0")) {
      throw Object.assign(new Error("Expected a non-empty sessionId"), { statusCode: 400 });
    }
    return value.trim();
  }

  function reclaimSessions(): void {
    if (stopped || sessions.size === 0) return;
    let terminalStates: Map<string, string> | null = null;
    let hcListed = false;
    const removed: string[] = [];
    const pidDead = (lease: BoardSessionLease) => lease.pid !== undefined && !isPidAlive(lease.pid);
    for (const [id, lease] of [...sessions]) {
      if (lease.hcTerminal && hcEnabled) {
        if (!hcListed) {
          hcListed = true;
          const sourceTerminals = unifiedMode && unifiedSubscribed
            ? [...liveTerminals.values()]
            : hcLsLocal();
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
    for (const id of removed) sessions.delete(id);
    if (removed.length > 0) {
      if (sessions.size === 0) scheduleIdleShutdown();
      publishLifecycle();
    }
  }

  function collectItems(): BoardItem[] {
    const result: BoardItem[] = [];
    for (const workspace of workspaces) {
      for (const item of listBoardItems(workspace)) {
        result.push({ ...item, home: workspace });
      }
    }
    return result.sort((a, b) => (b.createdAt.localeCompare(a.createdAt)) || a.id.localeCompare(b.id));
  }

  function collectOpenTargets(): Set<string> {
    const targets = new Set<string>();
    for (const item of collectItems()) {
      if (item.status !== "open") continue;
      if (item.replyTo) targets.add(item.replyTo);
      if (item.delivery?.target) targets.add(item.delivery.target);
    }
    return targets;
  }

  type SseReason = "reset" | "update";

  function withSseReason(data: unknown, reason: SseReason): unknown {
    if (isRecord(data)) return { ...data, reason };
    return { data, reason };
  }

  function broadcast(event: string, data: unknown, reason: SseReason = "update"): void {
    const frame = `event: ${event}\ndata: ${JSON.stringify(withSseReason(data, reason))}\n\n`;
    for (const client of [...sseClients]) {
      try {
        if (client.writableEnded) throw new Error("closed");
        client.write(frame);
      } catch {
        sseClients.delete(client);
        const timer = sseTimers.get(client);
        if (timer) clearInterval(timer);
        sseTimers.delete(client);
      }
    }
  }

  function broadcastItems(reason: SseReason = "update"): void {
    broadcast("items", { hostHome: home, items: collectItems(), lifecycle: lifecycleSnapshot() }, reason);
  }

  function broadcastWorkspaces(reason: SseReason = "update"): void {
    broadcast("workspaces", { hostHome: home, workspaces: [...workspaces] }, reason);
  }

  function broadcastTerminals(reason: SseReason = "update"): void {
    broadcast("terminals", terminalSnapshot, reason);
  }

  function hcLsLocal(): Array<Record<string, unknown>> | null {
    if (!hcEnabled) return null;
    const res = hcRun(["ls", "--all", "--json"], { ...hcOptions, timeout: 5000 });
    if (res.error || res.status !== 0) return null;
    let parsed: unknown;
    try { parsed = JSON.parse(res.stdout); } catch { return null; }
    if (!isRecord(parsed) || !Array.isArray(parsed.terminals)) return null;
    return parsed.terminals.filter(isRecord).filter(terminal => {
      const address = String(terminal.address ?? "");
      return address.length > 0 && !address.includes("/");
    });
  }

  function finalizeTerminalSnapshot(available: boolean, views: BoardTerminalView[], eventsFlag: boolean): BoardTerminalSnapshot {
    if (available) {
      for (const session of [...terminalStreams]) {
        const view = views.find(entry => entry.address === session.terminalId || entry.name === session.terminalId);
        if (view && view.cols !== null && view.rows !== null) session.notifySize(view.cols, view.rows);
      }
    }
    const next: BoardTerminalSnapshot = {
      available,
      terminals: views,
      hostHome: home,
      events: eventsFlag,
      updatedAt: nowIso(),
    };
    const signature = JSON.stringify({
      available: next.available,
      events: next.events,
      terminals: next.terminals,
    });
    terminalSnapshot = next;
    if (signature !== lastTerminalSignature) {
      lastTerminalSignature = signature;
      broadcastTerminals();
    }
    return terminalSnapshot;
  }

  function rebuildUnifiedSnapshot(_reason?: string): BoardTerminalSnapshot {
    if (stopped) return terminalSnapshot;
    const openTargets = collectOpenTargets();
    const views: BoardTerminalView[] = [];
    for (const raw of liveTerminals.values()) {
      const address = String(raw.address ?? "");
      if (!address || address.includes("/")) continue;
      const view = buildTerminalView(raw, null, openTargets, home, workspaces);
      // 看板不展示单个 board 服务终端与内部 board-link 租约终端。
      if (view.labels.kind === "board" || view.labels.kind === "board-link") continue;
      views.push(view);
    }
    return finalizeTerminalSnapshot(true, views, unifiedSubscribed);
  }

  function refreshTerminals(_reason?: string): BoardTerminalSnapshot {
    if (stopped) return terminalSnapshot;
    if (unifiedMode) return rebuildUnifiedSnapshot(_reason);
    const rawTerminals = hcLsLocal();
    if (!rawTerminals) {
      return finalizeTerminalSnapshot(false, [], hcEventsAlive);
    }
    const openTargets = collectOpenTargets();
    const views: BoardTerminalView[] = [];
    for (const raw of rawTerminals) {
      const address = String(raw.address ?? "");
      const detail = hcGetTerminal(address, { ...hcOptions, timeout: 2000 });
      const view = buildTerminalView(raw, detail, openTargets, home, workspaces);
      // 看板不展示单个 board 服务终端与内部 board-link 租约终端。
      if (view.labels.kind === "board" || view.labels.kind === "board-link") continue;
      views.push(view);
    }
    return finalizeTerminalSnapshot(true, views, hcEventsAlive);
  }

  function activateUnifiedMode(): void {
    unifiedMode = true;
    unifiedSubscribed = true;
    if (poller) {
      clearInterval(poller);
      poller = null;
    }
    if (refreshTimer) {
      clearTimeout(refreshTimer);
      refreshTimer = null;
      refreshPending = false;
    }
    if (hcEventsChild) {
      try { hcEventsChild.kill("SIGTERM"); } catch { /* already exited */ }
      hcEventsChild = null;
    }
    hcEventsAlive = false;
  }

  function scheduleDeliveryFromUnified(): void {
    if (stopped || unifiedDeliveryTimer) return;
    unifiedDeliveryTimer = setTimeout(() => {
      unifiedDeliveryTimer = null;
      if (!stopped) processDeliveries();
    }, 0);
    unifiedDeliveryTimer.unref?.();
  }

  function applyUnifiedSnapshot(snapshot: HcEventSnapshot): void {
    liveTerminals.clear();
    for (const terminal of snapshot.terminals) {
      const address = typeof terminal.address === "string" ? terminal.address : "";
      if (!address) continue;
      liveTerminals.set(address, {
        ...terminal,
        labels: isRecord(terminal.labels) ? { ...terminal.labels } : {},
      });
    }
    activateUnifiedMode();
    rebuildUnifiedSnapshot("unified-snapshot");
    reclaimSessions();
    scheduleDeliveryFromUnified();
  }

  function applyUnifiedEvent(notification: HcEventNotification): void {
    const type = notification.type;
    const data = isRecord(notification.data) ? notification.data : {};
    const address = notification.terminal ?? (typeof data.address === "string" ? data.address : null);
    if (!address) return;
    if (type === "removed") {
      liveTerminals.delete(address);
      rebuildUnifiedSnapshot("unified-removed");
      reclaimSessions();
      scheduleDeliveryFromUnified();
      return;
    }
    const existing = liveTerminals.get(address);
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
    liveTerminals.set(address, next);
    rebuildUnifiedSnapshot(`unified-${type}`);
    if (type === "finished" || type === "removed") reclaimSessions();
    if (["created", "restarted", "finished", "removed", "status", "turn"].includes(type)) scheduleDeliveryFromUnified();
  }

  function findUnifiedTerminal(id: string): Record<string, unknown> | null {
    const direct = liveTerminals.get(id);
    if (direct) return direct;
    for (const raw of liveTerminals.values()) {
      if (typeof raw.name === "string" && raw.name === id) return raw;
    }
    return null;
  }

  async function terminalGetViaClient(id: string): Promise<Record<string, unknown> | null> {
    if (!unifiedClient || !unifiedClient.isSubscribed()) return null;
    const raw = await unifiedClient.request("terminal.get", { terminal: id }, { timeoutMs: 2500 });
    return isRecord(raw) ? raw : null;
  }

  function rpcKindStatus(kind: string | null): number {
    if (kind === "not_found") return 404;
    if (kind === "unavailable") return 503;
    if (kind === "invalid_params" || kind === "machine_unknown") return 400;
    if (kind === "finished" || kind === "live") return 409;
    return 502;
  }

  function hcCliErrorStatus(errorKind: string | null, detail: string): number {
    if (errorKind) return rpcKindStatus(errorKind);
    const lower = detail.toLowerCase();
    return /not_found|not found/.test(lower) ? 404
      : /finished|not live/.test(lower) ? 409
        : /unavailable|enoent/.test(lower) ? 503 : 502;
  }

  function rpcErrorStatus(error: HcRpcError): number {
    return rpcKindStatus(error.kind);
  }

  function isUnsentRequestError(error: unknown): boolean {
    return error instanceof HcRequestError && error.delivery === "unsent";
  }

  function unknownOutcomeError(error: unknown, operation: string): Error {
    const detail = error instanceof Error ? error.message : String(error);
    return Object.assign(new Error(`${detail}; ${operation} outcome unknown`), { statusCode: 502 });
  }

  async function requestUnifiedTerminalAction(
    method: string,
    params: Record<string, unknown>,
    operation: string,
  ): Promise<{ handled: boolean; result?: unknown }> {
    if (!unifiedClient?.isSubscribed()) return { handled: false };
    try {
      const result = await unifiedClient.request(method, params, { timeoutMs: 8000 });
      return { handled: true, result };
    } catch (error) {
      if (error instanceof HcRpcError) throw httpErrorFromRpc(error);
      if (!isUnsentRequestError(error)) throw unknownOutcomeError(error, operation);
      return { handled: false };
    }
  }

  function httpErrorFromRpc(error: HcRpcError): Error {
    return Object.assign(new Error(error.message), { statusCode: rpcErrorStatus(error) });
  }

  async function lookupUnifiedTerminalOrFallback(id: string): Promise<Record<string, unknown> | null> {
    if (unifiedClient?.isSubscribed()) {
      const cached = findUnifiedTerminal(id);
      if (cached) return cached;
      try {
        return await terminalGetViaClient(id);
      } catch (error) {
        if (error instanceof HcRpcError) {
          if (error.kind === "not_found") return null;
          throw httpErrorFromRpc(error);
        }
        if (!hcAvailable({ ...hcOptions, timeout: 2000 })) {
          throw Object.assign(new Error("hc unavailable"), { statusCode: 503 });
        }
        return hcGetTerminal(id, { ...hcOptions, timeout: 2000 });
      }
    }
    return hcGetTerminal(id, { ...hcOptions, timeout: 2000 });
  }

  function assertManageableLabels(raw: Record<string, unknown>): void {
    const labels = isRecord(raw.labels) ? raw.labels : {};
    if (labels.kind === "board" || labels.kind === "board-link") {
      const message = labels.kind === "board-link"
        ? "Board link terminals cannot be managed through the board API"
        : "The board terminal cannot be managed through the board API";
      throw Object.assign(new Error(message), { statusCode: 403 });
    }
  }

  async function resolveManageableTerminal(idValue: unknown): Promise<{ id: string; raw: Record<string, unknown> }> {
    const id = validateTerminalId(idValue);
    if (id.includes("/")) {
      throw Object.assign(new Error("Remote terminals are not managed by this board"), { statusCode: 400 });
    }
    const raw = unifiedMode
      ? await lookupUnifiedTerminalOrFallback(id)
      : hcGetTerminal(id, { ...hcOptions, timeout: 2000 });
    if (!raw) throw Object.assign(new Error("Terminal not found"), { statusCode: 404 });
    assertManageableLabels(raw);
    return { id, raw };
  }

  function scheduleRefresh(delay = 75): void {
    if (refreshPending || stopped) return;
    refreshPending = true;
    refreshTimer = setTimeout(() => {
      refreshPending = false;
      refreshTimer = null;
      refreshTerminals("events");
    }, delay);
    refreshTimer.unref?.();
  }

  function startHcEvents(): void {
    if (stopped || !hcEnabled || !existsSync(join(home, ".herdr-bots"))) return;
    try {
      const child = spawn("hc", ["events", "--json"], {
        env,
        stdio: ["ignore", "pipe", "ignore"],
      });
      hcEventsChild = child;
      hcEventsAlive = true;
      child.on("error", () => {
        hcEventsAlive = false;
        if (hcEventsChild === child) hcEventsChild = null;
        scheduleRefresh();
      });
      child.on("exit", () => {
        hcEventsAlive = false;
        if (hcEventsChild === child) hcEventsChild = null;
        scheduleRefresh();
      });
      if (child.stdout) {
        const lines = createInterface({ input: child.stdout });
        lines.on("line", (line) => {
          if (!line.trim()) return;
          reclaimSessions();
          scheduleRefresh();
        });
      }
    } catch {
      hcEventsAlive = false;
    }
  }

  function processOnce(): void {
    for (const workspace of [...workspaces]) {
      let items: BoardItem[];
      try { items = listBoardItems(workspace); } catch { continue; }
      for (const item of items) {
        if (item.status !== "answered") continue;
        if (item.delivery?.status !== "delivering") continue;
        let updated: BoardItem;
        try {
          updated = tryDeliverBoardItem(workspace, item.id, { env, hc: hcEnabled });
        } catch {
          continue;
        }
        if (updated.delivery.status !== item.delivery.status ||
            updated.delivery.attempts !== item.delivery.attempts ||
            updated.delivery.deliveredAt !== item.delivery.deliveredAt ||
            updated.delivery.error !== item.delivery.error) {
          broadcastItems();
        }
      }
    }
  }

  function processDeliveries(): void {
    if (stopped) return;
    if (deliveryRunning) {
      deliveryQueued = true;
      return;
    }
    deliveryRunning = true;
    try {
      do {
        deliveryQueued = false;
        processOnce();
      } while (deliveryQueued && !stopped);
    } finally {
      deliveryRunning = false;
    }
  }

  function isAuthorized(req: IncomingMessage): boolean {
    const header = req.headers.authorization;
    if (typeof header === "string" && header.startsWith("Bearer ")) {
      if (tokenEquals(header.slice(7).trim(), token)) return true;
    }
    const cookies = parseCookies(req.headers.cookie);
    const cookieToken = cookies.get("bots_board_token");
    return Boolean(cookieToken && tokenEquals(cookieToken, token));
  }

  function allowedOrigins(req: IncomingMessage): Set<string> {
    const allowed = new Set<string>();
    if (req.headers.host) {
      try { allowed.add(new URL(`http://${req.headers.host}`).origin); } catch { /* ignore */ }
    }
    if (publicUrl) {
      try { allowed.add(new URL(publicUrl).origin); } catch { /* ignore */ }
    }
    return allowed;
  }

  function csrfAllowed(req: IncomingMessage): boolean {
    const origin = req.headers.origin;
    if (typeof origin === "string" && origin) {
      let originNorm: string;
      try { originNorm = new URL(origin).origin; } catch { return false; }
      if (!allowedOrigins(req).has(originNorm)) return false;
    }
    const site = req.headers["sec-fetch-site"];
    if (typeof site === "string" && site) {
      const normalized = site.toLowerCase();
      if (normalized !== "same-origin" && normalized !== "none") return false;
    }
    return true;
  }

  function validateTerminalId(id: unknown): string {
    if (typeof id !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(id)) {
      throw Object.assign(new Error("Invalid terminal id"), { statusCode: 400 });
    }
    return id;
  }

  function registerWorkspace(rawHome: unknown): string {
    if (typeof rawHome !== "string" || !rawHome.trim() || rawHome.includes("\0")) {
      throw Object.assign(new Error("Expected a non-empty workspace path"), { statusCode: 400 });
    }
    const candidate = resolve(rawHome.trim());
    let real: string;
    try { real = realpathSync(candidate); } catch {
      throw Object.assign(new Error(`Workspace directory not found: ${candidate}`), { statusCode: 400 });
    }
    if (!statSync(real).isDirectory()) {
      throw Object.assign(new Error(`Workspace is not a directory: ${real}`), { statusCode: 400 });
    }
    const existing = findRegistered(real);
    if (!existing) {
      workspaces.push(real);
      persistWorkspaces();
      broadcastWorkspaces();
    }
    return existing ?? real;
  }

  async function handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const method = (req.method ?? "GET").toUpperCase();
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const pathname = url.pathname;

    if (pathname === "/api/health") {
      if (method !== "GET") { sendJson(res, 405, { error: "method not allowed" }); return; }
      const lifecycle = lifecycleSnapshot();
      sendJson(res, 200, {
        ok: true, pid: process.pid, home, port: actualPort,
        ...lifecycle, lifecycle,
      });
      return;
    }

    if (pathname === "/" || pathname === "/index.html") {
      if (method !== "GET" && method !== "HEAD") { sendText(res, 405, "Method not allowed\n"); return; }
      const queryToken = url.searchParams.get("token");
      if (queryToken !== null) {
        if (!tokenEquals(queryToken, token)) { sendText(res, 401, "Invalid board token\n"); return; }
        const cookie = `bots_board_token=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/`;
        res.writeHead(302, {
          Location: "/",
          "Set-Cookie": cookie,
          "Cache-Control": "no-store",
          "Referrer-Policy": "no-referrer",
        });
        res.end();
        return;
      }
      if (!isAuthorized(req)) {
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

    if (!isAuthorized(req)) {
      sendJson(res, 401, { error: "unauthorized" });
      return;
    }

    const mutating = method === "POST" || method === "PUT" || method === "PATCH" || method === "DELETE";
    if (mutating && !csrfAllowed(req)) {
      sendJson(res, 403, { error: "forbidden" });
      return;
    }

    try {
      if (pathname === "/api/workspaces" && method === "GET") {
        sendJson(res, 200, { hostHome: home, workspaces: [...workspaces] });
        return;
      }

      if (pathname === "/api/workspaces/register" && method === "POST") {
        const body = await readJsonBody(req);
        registerWorkspace(body.home);
        if (body.persist === true) persistInstance();
        broadcastItems();
        sendJson(res, 200, { hostHome: home, workspaces: [...workspaces], autoShutdown, activeSessions: sessions.size });
        setImmediate(() => processDeliveries());
        return;
      }

      if (pathname === "/api/sessions/acquire" && method === "POST") {
        const body = await readJsonBody(req);
        const sessionId = validateSessionId(body.sessionId);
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
        sessions.set(sessionId, lease);
        everAcquired = true;
        clearIdleShutdown();
        publishLifecycle();
        sendJson(res, 200, { ok: true, sessionId, activeSessions: sessions.size, autoShutdown });
        return;
      }

      if (pathname === "/api/sessions/release" && method === "POST") {
        const body = await readJsonBody(req);
        const sessionId = validateSessionId(body.sessionId);
        sessions.delete(sessionId);
        scheduleIdleShutdown();
        publishLifecycle();
        sendJson(res, 200, { ok: true, sessionId, activeSessions: sessions.size, autoShutdown });
        return;
      }

      if (pathname === "/api/lifecycle/persist" && method === "POST") {
        persistInstance();
        sendJson(res, 200, { ok: true, autoShutdown, activeSessions: sessions.size });
        return;
      }

      if (pathname === "/api/items" && method === "GET") {
        const filterHome = url.searchParams.get("home");
        let items = collectItems();
        if (filterHome) {
          const registered = findRegistered(filterHome);
          items = registered ? items.filter(item => sameWorkspace(item.home, registered)) : [];
        }
        sendJson(res, 200, { hostHome: home, workspaces: [...workspaces], items, lifecycle: lifecycleSnapshot() });
        return;
      }

      if (pathname === "/api/items/submit" && method === "POST") {
        const body = await readJsonBody(req);
        const registered = typeof body.home === "string" ? findRegistered(body.home) : null;
        if (!registered) { sendJson(res, 400, { error: "workspace not registered" }); return; }
        if (typeof body.id !== "string" || !body.id) { sendJson(res, 400, { error: "missing item id" }); return; }
        let item: BoardItem;
        try {
          item = saveBoardAnswers(registered, body.id, body.answers);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          const statusCode = (error as { statusCode?: number }).statusCode;
          const status = statusCode ?? (/not found/i.test(message) ? 404 : 400);
          sendJson(res, status, { error: message });
          return;
        }
        broadcastItems();
        sendJson(res, 200, { item, saved: true });
        setImmediate(() => processDeliveries());
        return;
      }

      if (pathname === "/api/items/deliver" && method === "POST") {
        const body = await readJsonBody(req);
        const registered = typeof body.home === "string" ? findRegistered(body.home) : null;
        if (!registered) { sendJson(res, 400, { error: "workspace not registered" }); return; }
        if (typeof body.id !== "string" || !body.id) { sendJson(res, 400, { error: "missing item id" }); return; }
        let item: BoardItem;
        try {
          item = readBoardItem(registered, body.id);
        } catch {
          sendJson(res, 404, { error: "item not found" });
          return;
        }
        if (item.status !== "answered") {
          sendJson(res, 409, { error: "item has not been answered yet" });
          return;
        }
        if (body.replyTo !== undefined) {
          if (typeof body.replyTo !== "string" || !body.replyTo.trim() ||
              !/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(body.replyTo.trim())) {
            sendJson(res, 400, { error: "invalid replyTo terminal" });
            return;
          }
          item = {
            ...item,
            delivery: {
              status: "delivering",
              target: body.replyTo.trim(),
              attempts: item.delivery?.attempts ?? 0,
            },
          };
        } else {
          item = {
            ...item,
            delivery: {
              status: "delivering",
              target: item.delivery?.target ?? item.replyTo ?? null,
              attempts: item.delivery?.attempts ?? 0,
            },
          };
        }
        const updated = writeBoardItem(registered, item);
        broadcastItems();
        sendJson(res, 200, { item: updated });
        setImmediate(() => processDeliveries());
        return;
      }

      if (pathname === "/api/items/file" && method === "GET") {
        const homeParam = url.searchParams.get("home");
        const idParam = url.searchParams.get("id");
        const fileParam = url.searchParams.get("path");
        const registered = homeParam ? findRegistered(homeParam) : null;
        if (!registered || !idParam || !fileParam) {
          sendJson(res, 400, { error: "missing file preview parameters" });
          return;
        }
        try {
          const preview = readBoardFilePreview(registered, idParam, fileParam);
          sendJson(res, 200, preview);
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
        return;
      }

      if (pathname === "/api/terminals" && method === "GET") {
        const snapshot = refreshTerminals("api");
        const scope = url.searchParams.get("scope") === "all" ? "all" : "current";
        const terminals = scope === "all"
          ? snapshot.terminals
          : snapshot.terminals.filter(terminal => terminal.workspaceMatch);
        sendJson(res, 200, {
          available: snapshot.available,
          events: snapshot.events,
          hostHome: home,
          scope,
          total: snapshot.terminals.length,
          terminals,
          updatedAt: snapshot.updatedAt,
        });
        return;
      }

      if (pathname === "/api/terminals/stream" && method === "GET") {
        const id = validateTerminalId(url.searchParams.get("id"));
        const rawHistory = url.searchParams.get("history");
        const parsedHistory = rawHistory === null || rawHistory.trim() === "" ? 200 : Number(rawHistory);
        const history = Number.isFinite(parsedHistory) ? Math.max(0, Math.min(2000, Math.floor(parsedHistory))) : 200;
        const rawMode = url.searchParams.get("mode");
        let requestedMode: "interactive" | "observe";
        if (rawMode === null || rawMode === "" || rawMode === "observe") requestedMode = "observe";
        else if (rawMode === "interactive") requestedMode = "interactive";
        else { sendJson(res, 400, { error: "Invalid stream mode" }); return; }
        const queryCols = parseBoundedQueryInt(url.searchParams.get("cols"), 2, 500, "cols");
        const queryRows = parseBoundedQueryInt(url.searchParams.get("rows"), 1, 300, "rows");
        if (!hcEnabled) { sendJson(res, 503, { error: "hc unavailable" }); return; }
        let detail: Record<string, unknown> | null = null;
        if (unifiedMode) {
          let raw: Record<string, unknown> | null = null;
          if (unifiedClient?.isSubscribed()) {
            raw = findUnifiedTerminal(id);
            if (!raw) {
              try {
                raw = await terminalGetViaClient(id);
              } catch (error) {
                if (error instanceof HcRpcError) throw httpErrorFromRpc(error);
                sendJson(res, 502, { error: error instanceof Error ? error.message : String(error) });
                return;
              }
            }
          } else {
            const fallback = hcRun(["get", id, "--json"], { ...hcOptions, timeout: 3000 });
            if (fallback.error) {
              const code = (fallback.error as NodeJS.ErrnoException).code;
              sendJson(res, code === "ENOENT" ? 503 : 502, { error: code === "ENOENT" ? "hc unavailable" : "hc get failed" });
              return;
            }
            if (fallback.status !== 0) { sendJson(res, 404, { error: "Terminal not found" }); return; }
            try {
              const parsed = JSON.parse(fallback.stdout);
              if (isRecord(parsed)) raw = parsed;
            } catch { raw = null; }
          }
          if (!raw) { sendJson(res, 404, { error: "Terminal not found" }); return; }
          detail = raw;
        } else {
          const detailResult = hcRun(["get", id, "--json"], { ...hcOptions, timeout: 3000 });
          if (detailResult.error) {
            const code = (detailResult.error as NodeJS.ErrnoException).code;
            sendJson(res, code === "ENOENT" ? 503 : 502, { error: code === "ENOENT" ? "hc unavailable" : "hc get failed" });
            return;
          }
          if (detailResult.status !== 0) { sendJson(res, 404, { error: "Terminal not found" }); return; }
          try {
            const parsed = JSON.parse(detailResult.stdout);
            if (isRecord(parsed)) detail = parsed;
          } catch { /* invalid hc output */ }
          if (!detail) { sendJson(res, 502, { error: "hc get failed" }); return; }
        }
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
          return;
        }

        let fallbackReason: string | null = null;
        let framed: HcFramedAttachSession | null = null;
        let attached: HcAttachResult | null = null;
        let unifiedAttach: HcClientAttachSession | null = null;
        let unifiedAttachRole: "interactive" | "observe" | null = null;
        let streamAborted = false;
        let cancelConnect: (() => Promise<void>) | null = null;
        const onEarlyAbort = () => {
          streamAborted = true;
          if (cancelConnect) void cancelConnect();
        };
        req.once("close", onEarlyAbort);
        req.once("aborted", onEarlyAbort);
        res.once("close", onEarlyAbort);
        res.once("error", onEarlyAbort);
        const removeEarlyAbort = () => {
          req.removeListener("close", onEarlyAbort);
          req.removeListener("aborted", onEarlyAbort);
          res.removeListener("close", onEarlyAbort);
          res.removeListener("error", onEarlyAbort);
        };
        if (req.destroyed || res.destroyed || res.writableEnded || res.writableFinished) streamAborted = true;
        const unifiedSubscribedNow = Boolean(unifiedClient && unifiedClient.isSubscribed());
        const unifiedInitialPending = Boolean(!unifiedMode && unifiedClient && unifiedClient.currentState() === "connecting" && requestedMode === "interactive");
        const useUnifiedAttach = unifiedSubscribedNow || unifiedInitialPending;
        if (requestedMode === "interactive") {
          let manageable = false;
          try {
            await resolveManageableTerminal(id);
            manageable = true;
          } catch (error) {
            fallbackReason = error instanceof Error ? error.message : String(error);
          }
          if (manageable && !streamAborted && !stopped) {
            if (useUnifiedAttach && unifiedClient) {
              const clientRef = unifiedClient;
              const controller = new AbortController();
              let attachPromise: Promise<HcClientAttachSession> | null = null;
              let cancelPromise: Promise<void> | null = null;
              const cancelCandidate = (): Promise<void> => {
                if (!cancelPromise) {
                  cancelPromise = trackInteractiveClosure((async () => {
                    controller.abort();
                    await attachPromise?.catch(() => undefined);
                  })());
                }
                return cancelPromise;
              };
              const connectEntry = { cancel: cancelCandidate };
              activeInteractiveConnects.add(connectEntry);
              cancelConnect = cancelCandidate;
              try {
                attachPromise = clientRef.attach({
                  terminal: id,
                  cols: interactiveCols,
                  rows: interactiveRows,
                  history,
                  observe: false,
                  resizeNotifications: true,
                }, { signal: controller.signal });
                unifiedAttach = await attachPromise;
                unifiedAttachRole = "interactive";
              } catch (error) {
                if (!streamAborted && !stopped) {
                  fallbackReason = error instanceof Error ? error.message : String(error);
                }
                unifiedAttach = null;
                unifiedAttachRole = null;
              } finally {
                activeInteractiveConnects.delete(connectEntry);
                cancelConnect = null;
              }
            } else {
              const candidate = new HcFramedAttachSession({ env });
              let cancelPromise: Promise<void> | null = null;
              const cancelCandidate = (): Promise<void> => {
                if (!cancelPromise) {
                  cancelPromise = trackInteractiveClosure(candidate.terminate({
                    detachWaitMs: interactiveDetachGraceMs,
                    killGraceMs: observerKillGraceMs,
                  }).catch(() => undefined));
                }
                return cancelPromise;
              };
              const connectEntry = { cancel: cancelCandidate };
              activeInteractiveConnects.add(connectEntry);
              cancelConnect = cancelCandidate;
              try {
                attached = await candidate.attach({
                  terminal: id,
                  cols: interactiveCols,
                  rows: interactiveRows,
                  history,
                  observe: false,
                  resizeNotifications: true,
                });
                framed = candidate;
              } catch (error) {
                await cancelCandidate();
                fallbackReason = error instanceof Error ? error.message : String(error);
                framed = null;
                attached = null;
              } finally {
                activeInteractiveConnects.delete(connectEntry);
                cancelConnect = null;
              }
            }
          }
        } else if (unifiedSubscribedNow && unifiedClient && !streamAborted && !stopped) {
          const clientRef = unifiedClient;
          const controller = new AbortController();
          let attachPromise: Promise<HcClientAttachSession> | null = null;
          let cancelPromise: Promise<void> | null = null;
          const cancelCandidate = (): Promise<void> => {
            if (!cancelPromise) {
              cancelPromise = trackInteractiveClosure((async () => {
                controller.abort();
                await attachPromise?.catch(() => undefined);
              })());
            }
            return cancelPromise;
          };
          const connectEntry = { cancel: cancelCandidate };
          activeInteractiveConnects.add(connectEntry);
          cancelConnect = cancelCandidate;
          try {
            attachPromise = clientRef.attach({
              terminal: id,
              cols: targetCols,
              rows: targetRows,
              history,
              observe: true,
              resizeNotifications: false,
            }, { signal: controller.signal });
            unifiedAttach = await attachPromise;
            unifiedAttachRole = "observe";
          } catch {
            unifiedAttach = null;
            unifiedAttachRole = null;
          } finally {
            activeInteractiveConnects.delete(connectEntry);
            cancelConnect = null;
          }
        }
        removeEarlyAbort();
        if (streamAborted || stopped || req.destroyed || res.destroyed || res.writableEnded || res.writableFinished) {
          if (unifiedAttach) {
            const active = unifiedAttach;
            unifiedAttach = null;
            unifiedAttachRole = null;
            try { active.detach(); } catch { /* already closed */ }
          }
          if (framed) {
            await trackInteractiveClosure(framed.terminate({
              detachWaitMs: interactiveDetachGraceMs,
              killGraceMs: observerKillGraceMs,
            }).catch(() => undefined));
            framed = null;
            attached = null;
          }
          return;
        }
        const hasInteractiveSource = Boolean(framed && attached) || Boolean(unifiedAttach && unifiedAttachRole === "interactive");
        const streamId = hasInteractiveSource ? randomBytes(16).toString("base64url") : null;
        const interactiveMetaCols = unifiedAttach && unifiedAttachRole === "interactive" ? unifiedAttach.cols : (attached?.cols ?? interactiveCols);
        const interactiveMetaRows = unifiedAttach && unifiedAttachRole === "interactive" ? unifiedAttach.rows : (attached?.rows ?? interactiveRows);
        const liveMetaCols = unifiedAttach ? unifiedAttach.cols : targetCols;
        const liveMetaRows = unifiedAttach ? unifiedAttach.rows : targetRows;
        let cleaned = false;
        let child: ChildProcess | null = null;
        let heartbeat: NodeJS.Timeout | null = null;
        let killTimer: NodeJS.Timeout | null = null;
        let settleTimer: NodeJS.Timeout | null = null;
        let stopPromise: Promise<void> | null = null;
        let interactiveStopPromise: Promise<void> | null = null;
        let interactiveFailed = false;
        let interactiveRemoteClosed = false;
        let lastCols = targetCols;
        let lastRows = targetRows;
        let session: TerminalStreamSession | null = null;
        let interactiveSession: InteractiveTerminalSession | null = null;

        function writeEvent(event: string, payload: unknown): boolean {
          if (cleaned || res.destroyed || res.writableEnded || res.writableFinished) return false;
          try {
            res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
            return true;
          } catch {
            teardown();
            return false;
          }
        }

        function teardown(closeResponse = false): void {
          if (cleaned) return;
          cleaned = true;
          if (heartbeat) { clearInterval(heartbeat); heartbeat = null; }
          if (killTimer) { clearTimeout(killTimer); killTimer = null; }
          if (session) terminalStreams.delete(session);
          if (streamId) interactiveStreams.delete(streamId);
          req.removeListener("close", onRequestClose);
          res.removeListener("close", onResponseClose);
          res.removeListener("error", onResponseError);
          if (closeResponse && !res.writableEnded) {
            try { res.end(); } catch { /* already closed */ }
          }
        }

        function stopObserveChild(): Promise<void> {
          const proc = child;
          if (!proc || proc.exitCode !== null || proc.signalCode !== null) return Promise.resolve();
          if (stopPromise) return stopPromise;
          stopPromise = new Promise<void>((resolveStop) => {
            let settled = false;
            const settle = () => {
              if (settled) return;
              settled = true;
              if (killTimer) { clearTimeout(killTimer); killTimer = null; }
              if (settleTimer) { clearTimeout(settleTimer); settleTimer = null; }
              proc.removeListener("exit", settle);
              proc.removeListener("error", settle);
              resolveStop();
            };
            proc.once("exit", settle);
            proc.once("error", settle);
            try { proc.kill("SIGTERM"); } catch { settle(); return; }
            killTimer = setTimeout(() => {
              killTimer = null;
              try {
                if (proc.exitCode === null && proc.signalCode === null) proc.kill("SIGKILL");
              } catch { /* already exited */ }
              settleTimer = setTimeout(settle, 500);
              settleTimer.unref?.();
            }, observerKillGraceMs);
            killTimer.unref?.();
          });
          return stopPromise;
        }

        function stopInteractiveChild(): Promise<void> {
          const activeSession = framed;
          if (!activeSession || !interactiveSession) return Promise.resolve();
          if (interactiveStopPromise) return interactiveStopPromise;
          const promise = activeSession.terminate({
            detachWaitMs: interactiveRemoteClosed ? 0 : interactiveDetachGraceMs,
            killGraceMs: observerKillGraceMs,
          }).catch(() => undefined);
          interactiveStopPromise = promise;
          trackInteractiveClosure(promise);
          return promise;
        }

        function stopChild(): Promise<void> {
          if (unifiedAttach) {
            const active = unifiedAttach;
            if (!active.isDetached && !active.isRemoteClosed) active.detach();
            return Promise.resolve();
          }
          return framed ? stopInteractiveChild() : stopObserveChild();
        }

        function onRequestClose(): void {
          teardown();
          void stopChild();
        }

        function onResponseClose(): void {
          teardown();
          void stopChild();
        }

        function onResponseError(): void {
          teardown();
          void stopChild();
        }

        function onObserveStdout(chunk: Buffer): void {
          if (!writeEvent("chunk", { data: chunk.toString("base64") })) {
            teardown();
            void stopChild();
          }
        }

        function onObserveError(): void {
          if (cleaned) return;
          writeEvent("end", { id, reason: "observer-error" });
          teardown(true);
          void stopChild();
        }

        function onObserveClose(code: number | null): void {
          if (cleaned) return;
          const reason = code === 0 ? "finished" : "observer-exit";
          writeEvent("end", { id, reason });
          teardown(true);
        }

        function onUnifiedObserveClose(info: unknown): void {
          if (cleaned) return;
          const payload = isRecord(info) ? info : {};
          const graceful = payload.graceful === true;
          const code = typeof payload.code === "number" ? payload.code : null;
          const reason = graceful || code === 0 ? "finished" : "observer-exit";
          writeEvent("end", { id, reason });
          teardown(true);
          void stopChild();
        }

        function onUnifiedObserveError(): void {
          if (cleaned) return;
          writeEvent("end", { id, reason: "observer-error" });
          teardown(true);
          void stopChild();
        }

        function onSessionData(chunk: Buffer): void {
          if (!writeEvent("chunk", { data: chunk.toString("base64") })) {
            teardown();
            void stopChild();
          }
        }

        function onSessionResize(size: { cols: number; rows: number }): void {
          if (cleaned) return;
          if (!writeEvent("size", { id, cols: size.cols, rows: size.rows })) {
            teardown();
            void stopChild();
          }
        }

        function onSessionClose(info: unknown): void {
          if (cleaned) return;
          interactiveRemoteClosed = true;
          const payload = isRecord(info) ? info : {};
          const graceful = payload.graceful === true;
          const code = typeof payload.code === "number" ? payload.code : null;
          const reason = graceful || code === 0 ? "finished" : "interactive-exit";
          writeEvent("end", { id, reason });
          teardown(true);
          void stopChild();
        }

        function onSessionError(): void {
          if (cleaned) return;
          interactiveFailed = true;
          writeEvent("end", { id, reason: "interactive-error" });
          teardown(true);
          void stopChild();
        }

        if (hasInteractiveSource && streamId && interactiveSession === null) {
          const sharedInteractive = unifiedAttachRole === "interactive" ? unifiedAttach : null;
          const perStreamInteractive = framed;
          interactiveSession = {
            streamId,
            terminalId: id,
            sendInput(dataBase64: string) {
              if (cleaned || interactiveFailed) return false;
              const payload = Buffer.from(dataBase64, "base64");
              if (sharedInteractive) return sharedInteractive.sendInput(payload);
              return perStreamInteractive ? perStreamInteractive.sendInput(payload) : false;
            },
            resize(nextCols: number, nextRows: number) {
              if (cleaned || interactiveFailed) return false;
              if (sharedInteractive) return sharedInteractive.sendResize(nextCols, nextRows);
              return perStreamInteractive ? perStreamInteractive.sendResize(nextCols, nextRows) : false;
            },
            async close() {
              teardown(true);
              await stopChild();
            },
          };
          interactiveStreams.set(streamId, interactiveSession);
          if (sharedInteractive) {
            sharedInteractive.on("data", onSessionData);
            sharedInteractive.on("resize", onSessionResize);
            sharedInteractive.on("close", onSessionClose);
            sharedInteractive.on("error", onSessionError);
          } else if (perStreamInteractive) {
            perStreamInteractive.on("data", onSessionData);
            perStreamInteractive.on("resize", onSessionResize);
            perStreamInteractive.on("close", onSessionClose);
            perStreamInteractive.on("error", onSessionError);
          }
        } else {
          session = {
            terminalId: id,
            notifySize(nextCols: number, nextRows: number) {
              if (cleaned) return;
              if (nextCols === lastCols && nextRows === lastRows) return;
              lastCols = nextCols;
              lastRows = nextRows;
              if (!writeEvent("size", { id, cols: nextCols, rows: nextRows })) {
                teardown();
                void stopChild();
              }
            },
            async close() {
              teardown(true);
              await stopChild();
            },
          };
          terminalStreams.add(session);
          if (unifiedAttach && unifiedAttachRole === "observe") {
            unifiedAttach.on("data", onObserveStdout);
            unifiedAttach.on("close", onUnifiedObserveClose);
            unifiedAttach.on("error", onUnifiedObserveError);
          }
        }

        const metaPayload = (unifiedAttachRole === "interactive" || (framed && streamId))
          ? { id, streamId, mode: "interactive", cols: interactiveMetaCols, rows: interactiveMetaRows, state }
          : fallbackReason
            ? { id, mode: "live", streamId: null, cols: targetCols, rows: targetRows, state, fallbackReason }
            : { id, mode: "live", cols: liveMetaCols, rows: liveMetaRows, state };
        req.on("close", onRequestClose);
        res.on("close", onResponseClose);
        res.on("error", onResponseError);
        try {
          res.write(`event: meta\ndata: ${JSON.stringify(metaPayload)}\n\n`);
        } catch {
          teardown(true);
          void stopChild();
          return;
        }
        if (res.destroyed || res.writableEnded || res.writableFinished) {
          teardown();
          void stopChild();
          return;
        }
        heartbeat = setInterval(() => {
          if (cleaned || res.destroyed || res.writableEnded) return;
          try {
            res.write(": ping\n\n");
          } catch {
            teardown();
            void stopChild();
            return;
          }
          if (res.destroyed || res.writableEnded) {
            teardown();
            void stopChild();
          }
        }, streamHeartbeatMs);
        heartbeat.unref?.();
        if (!framed && !unifiedAttach) {
          try {
            child = spawn("hc", ["attach", "--observe", "--history", String(history), id], {
              env,
              stdio: ["ignore", "pipe", "pipe"],
            });
          } catch {
            writeEvent("end", { id, reason: "observer-error" });
            teardown(true);
            return;
          }
          child.stdout?.on("data", onObserveStdout);
          child.stderr?.on("data", () => { /* observer notices are not streamed */ });
          child.on("error", onObserveError);
          child.on("close", onObserveClose);
        }
        return;
      }

      if (pathname === "/api/terminals/input" && method === "POST") {
        const body = await readJsonBody(req);
        if (typeof body.streamId !== "string" || !body.streamId.trim()) {
          sendJson(res, 400, { error: "Expected a non-empty streamId" });
          return;
        }
        const streamId = body.streamId.trim();
        const data = body.data;
        if (typeof data !== "string" || !data || data.length > MAX_TERMINAL_INPUT_BASE64 ||
            data.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) {
          sendJson(res, 400, { error: "Expected base64 data up to 64 KiB" });
          return;
        }
        const decoded = Buffer.from(data, "base64");
        if (decoded.toString("base64") !== data || decoded.length > MAX_TERMINAL_INPUT_BYTES) {
          sendJson(res, 400, { error: "Expected base64 data up to 64 KiB" });
          return;
        }
        const stream = interactiveStreams.get(streamId);
        if (!stream) {
          sendJson(res, 404, { error: "Unknown or closed terminal stream" });
          return;
        }
        if (!stream.sendInput(data)) {
          sendJson(res, 404, { error: "Unknown or closed terminal stream" });
          return;
        }
        sendJson(res, 200, { ok: true, streamId });
        return;
      }

      if (pathname === "/api/terminals/resize" && method === "POST") {
        const body = await readJsonBody(req);
        if (typeof body.streamId !== "string" || !body.streamId.trim()) {
          sendJson(res, 400, { error: "Expected a non-empty streamId" });
          return;
        }
        const streamId = body.streamId.trim();
        const cols = body.cols;
        const rows = body.rows;
        if (typeof cols !== "number" || !Number.isInteger(cols) || cols < 2 || cols > 500 ||
            typeof rows !== "number" || !Number.isInteger(rows) || rows < 1 || rows > 300) {
          sendJson(res, 400, { error: "Expected integer cols 2..500 and rows 1..300" });
          return;
        }
        const stream = interactiveStreams.get(streamId);
        if (!stream) {
          sendJson(res, 404, { error: "Unknown or closed terminal stream" });
          return;
        }
        if (!stream.resize(cols, rows)) {
          sendJson(res, 404, { error: "Unknown or closed terminal stream" });
          return;
        }
        sendJson(res, 200, { ok: true, streamId, cols, rows });
        return;
      }

      if (pathname === "/api/terminals/transcript" && method === "GET") {
        const id = validateTerminalId(url.searchParams.get("id"));
        if (id.includes("/")) {
          throw Object.assign(new Error("Remote terminals are not managed by this board"), { statusCode: 400 });
        }
        const limit = clampTranscriptLimit(url.searchParams.get("limit"));
        if (!hcEnabled) { sendJson(res, 503, { error: "hc unavailable" }); return; }
        let raw: Record<string, unknown> | null = null;
        try {
          raw = await lookupUnifiedTerminalOrFallback(id);
        } catch (error) {
          if (error instanceof HcRpcError) throw httpErrorFromRpc(error);
          const statusCode = (error as { statusCode?: number }).statusCode;
          if (statusCode) throw error;
          sendJson(res, 502, { error: error instanceof Error ? error.message : String(error) });
          return;
        }
        if (!raw) { sendJson(res, 404, { error: "Terminal not found" }); return; }
        const foreground = isRecord(raw.foreground) ? raw.foreground : null;
        const argv = Array.isArray(raw.argv) ? raw.argv : foreground && Array.isArray(foreground.argv) ? foreground.argv : null;
        const transcript = readTerminalTranscript(argv, workspaces, { limit });
        sendJson(res, 200, transcript);
        return;
      }

      if (pathname === "/api/terminals/read" && method === "GET") {
        const id = validateTerminalId(url.searchParams.get("id"));
        const rawLines = Number(url.searchParams.get("lines") ?? 200);
        const lines = Number.isFinite(rawLines) ? Math.max(1, Math.min(2000, Math.floor(rawLines))) : 200;
        if (!hcEnabled) { sendJson(res, 503, { error: "hc unavailable" }); return; }
        if (unifiedClient?.isSubscribed()) {
          try {
            const readResult = await unifiedClient.request("terminal.read", { terminal: id, lines }, { timeoutMs: 8000 });
            const parsed = isRecord(readResult) ? readResult : {};
            const output = typeof parsed.text === "string" ? parsed.text : "";
            const complete = parsed.complete ?? null;
            let detail = findUnifiedTerminal(id);
            if (!detail) {
              try { detail = await terminalGetViaClient(id); } catch { detail = null; }
            }
            const dimensions = detail ? terminalDimensions({}, detail) : { cols: null, rows: null };
            sendJson(res, 200, { id, output, complete, cols: dimensions.cols, rows: dimensions.rows });
            return;
          } catch (error) {
            if (error instanceof HcRpcError) throw httpErrorFromRpc(error);
            // 连接中断时继续走既有 CLI 读取路径。
          }
        }
        const result = hcRun(["read", id, "--lines", String(lines), "--json"], { env, timeout: 8000 });
        if (result.error || result.status !== 0) {
          sendJson(res, 502, { error: `${result.stdout ?? ""}${result.stderr ?? ""}`.trim() || "hc read failed" });
          return;
        }
        let output = result.stdout;
        let complete: unknown = null;
        try {
          const parsed = JSON.parse(result.stdout) as Record<string, unknown>;
          if (typeof parsed.text === "string") output = parsed.text;
          complete = parsed.complete ?? null;
        } catch { /* plain text output */ }
        const detail = hcGetTerminal(id, { ...hcOptions, timeout: 2000 });
        const dimensions = detail ? terminalDimensions({}, detail) : { cols: null, rows: null };
        sendJson(res, 200, { id, output, complete, cols: dimensions.cols, rows: dimensions.rows });
        return;
      }

      if ((pathname === "/api/terminals/kill" || pathname === "/api/terminals/rm") && method === "POST") {
        const body = await readJsonBody(req);
        if (!hcEnabled) { sendJson(res, 503, { error: "hc unavailable" }); return; }
        const action = pathname.endsWith("/kill") ? "kill" : "rm";
        if (unifiedClient?.isSubscribed()) {
          try {
            const { id, raw } = await resolveManageableTerminal(body.id);
            const method = action === "kill" ? "terminal.kill" : "terminal.rm";
            await unifiedClient.request(method, { terminal: id }, { timeoutMs: 8000 });
            const address = typeof raw.address === "string" && raw.address ? raw.address : id;
            if (action === "kill") {
              const existing = liveTerminals.get(address) ?? raw;
              liveTerminals.set(address, { ...existing, address, state: "finished", reason: "killed", exit_code: 1, status: null });
              rebuildUnifiedSnapshot("unified-kill");
            } else {
              liveTerminals.delete(address);
              rebuildUnifiedSnapshot("unified-rm");
            }
            scheduleDeliveryFromUnified();
            sendJson(res, 200, { ok: true, action, id });
            return;
          } catch (error) {
            if (error instanceof HcRpcError) throw httpErrorFromRpc(error);
            if ((error as { statusCode?: number }).statusCode) throw error;
            if (!isUnsentRequestError(error)) throw unknownOutcomeError(error, action);
            // 请求确认未发送时继续走既有 CLI 操作路径。
          }
        }
        const { id } = await resolveManageableTerminal(body.id);
        const result = hcRun([action, id], { env, timeout: 8000 });
        if (result.error || result.status !== 0) {
          sendJson(res, 502, { error: `${result.stdout ?? ""}${result.stderr ?? ""}`.trim() || `hc ${action} failed` });
          return;
        }
        setTimeout(() => refreshTerminals("after-terminal-action"), 100).unref?.();
        sendJson(res, 200, { ok: true, action, id });
        return;
      }

      if (pathname === "/api/terminals/interrupt" && method === "POST") {
        const body = await readJsonBody(req);
        if (!hcEnabled) { sendJson(res, 503, { error: "hc unavailable" }); return; }
        const id = validateTerminalId(body.id);
        if (id.includes("/")) {
          throw Object.assign(new Error("Remote terminals are not managed by this board"), { statusCode: 400 });
        }
        const viaUnified = Boolean(unifiedClient?.isSubscribed());
        let cliAvailable: boolean | null = null;
        const cliAvailableOnce = (): boolean => {
          if (cliAvailable === null) cliAvailable = hcAvailable({ ...hcOptions, timeout: 2000 });
          return cliAvailable;
        };
        if (!viaUnified && !cliAvailableOnce()) {
          sendJson(res, 503, { error: "hc unavailable" });
          return;
        }
        const { raw } = await resolveManageableTerminal(id);
        const terminalState = typeof raw.state === "string" ? raw.state : "unknown";
        if (terminalState !== "live") { sendJson(res, 409, { error: "Terminal is not live" }); return; }
        if (viaUnified) {
          const unified = await requestUnifiedTerminalAction("terminal.interrupt", { terminal: id, timeout: 5 }, "terminal.interrupt");
          if (unified.handled) {
            sendJson(res, 200, { ok: true, id, result: unified.result });
            return;
          }
        }
        if (!cliAvailableOnce()) { sendJson(res, 503, { error: "hc unavailable" }); return; }
        const cliResult = hcRun(["interrupt", id, "--timeout", "5", "--json"], { env, timeout: 8000 });
        if (cliResult.error) {
          const code = (cliResult.error as NodeJS.ErrnoException).code;
          sendJson(res, code === "ENOENT" ? 503 : 502, { error: code === "ENOENT" ? "hc unavailable" : cliResult.error.message });
          return;
        }
        const parsed = parseHcCliResult(cliResult.stdout ?? "");
        if (cliResult.status !== 0 || parsed.error) {
          const detail = parsed.error ?? (`${cliResult.stdout ?? ""}${cliResult.stderr ?? ""}`.trim() || `hc interrupt exited with code ${cliResult.status}`);
          sendJson(res, hcCliErrorStatus(parsed.errorKind, detail), { error: detail });
          return;
        }
        sendJson(res, 200, { ok: true, id, result: parsed.result ?? { raw: cliResult.stdout.trim() } });
        return;
      }

      if (pathname === "/api/terminals/send" && method === "POST") {
        const body = await readJsonBody(req);
        if (!hcEnabled) { sendJson(res, 503, { error: "hc unavailable" }); return; }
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
        const viaUnified = Boolean(unifiedClient?.isSubscribed());
        if (!viaUnified && !hcAvailable({ ...hcOptions, timeout: 2000 })) {
          sendJson(res, 503, { error: "hc unavailable" });
          return;
        }
        const { id, raw } = await resolveManageableTerminal(body.id);
        if (String(raw.state ?? "unknown") !== "live") {
          sendJson(res, 409, { error: "Terminal is not live" });
          return;
        }
        if (viaUnified) {
          const unified = await requestUnifiedTerminalAction("terminal.send", { terminal: id, text }, "terminal.send");
          if (unified.handled) {
            sendJson(res, 200, { ok: true, id, result: unified.result });
            return;
          }
        }
        const result = hcRun(["send", "--json", id, "--", text], { env, timeout: 8000 });
        if (result.error) {
          const code = (result.error as NodeJS.ErrnoException).code;
          sendJson(res, code === "ENOENT" ? 503 : 502, { error: code === "ENOENT" ? "hc unavailable" : result.error.message });
          return;
        }
        const parsed = parseHcCliResult(result.stdout ?? "");
        if (result.status !== 0 || parsed.error) {
          const detail = parsed.error ?? (`${result.stdout ?? ""}${result.stderr ?? ""}`.trim() || `hc send exited with code ${result.status}`);
          sendJson(res, hcCliErrorStatus(parsed.errorKind, detail), { error: detail });
          return;
        }
        sendJson(res, 200, { ok: true, id, result: parsed.result ?? { raw: result.stdout.trim() } });
        return;
      }

      if (pathname === "/api/events" && method === "GET") {
        res.writeHead(200, {
          ...SSE_HEADERS,
          "X-Content-Type-Options": "nosniff",
          "X-Frame-Options": "DENY",
          "Referrer-Policy": "no-referrer",
        });
        refreshTerminals("sse-initial");
        const lifecycle = lifecycleSnapshot();
        res.write(`event: ready\ndata: ${JSON.stringify({ pid: process.pid, home, hostHome: home, lifecycle, reason: "reset" })}\n\n`);
        res.write(`event: workspaces\ndata: ${JSON.stringify({ hostHome: home, workspaces: [...workspaces], reason: "reset" })}\n\n`);
        res.write(`event: items\ndata: ${JSON.stringify({ hostHome: home, items: collectItems(), lifecycle, reason: "reset" })}\n\n`);
        res.write(`event: terminals\ndata: ${JSON.stringify({ ...terminalSnapshot, reason: "reset" })}\n\n`);
        res.write(`event: lifecycle\ndata: ${JSON.stringify({ ...lifecycle, reason: "reset" })}\n\n`);
        sseClients.add(res);
        const heartbeat = setInterval(() => {
          try { res.write(": ping\n\n"); } catch { /* closed */ }
        }, 15000);
        heartbeat.unref?.();
        sseTimers.set(res, heartbeat);
        const cleanup = () => {
          sseClients.delete(res);
          const timer = sseTimers.get(res);
          if (timer) clearInterval(timer);
          sseTimers.delete(res);
        };
        req.on("close", cleanup);
        res.on("close", cleanup);
        res.on("error", cleanup);
        return;
      }

      if (pathname === "/api/shutdown" && method === "POST") {
        sendJson(res, 200, { ok: true, pid: process.pid, home });
        setImmediate(() => { void controller.stop(); });
        return;
      }

      sendJson(res, 404, { error: "not found" });
    } catch (error) {
      const statusCode = (error as { statusCode?: number }).statusCode ?? 500;
      const message = error instanceof Error ? error.message : String(error);
      sendJson(res, statusCode, { error: message });
    }
  }

  const controller: BoardServerController = {
    home,
    get info() { return serverInfo; },
    async start(): Promise<BoardServerInfo> {
      if (httpServer) return serverInfo;
      mkdirSync(paths.dir, { recursive: true, mode: 0o700 });
      mkdirSync(paths.itemsDir, { recursive: true, mode: 0o700 });
      loadWorkspaces();
      persistWorkspaces();
      httpServer = createServer((req, res) => {
        void handleRequest(req, res).catch((error) => {
          const message = error instanceof Error ? error.message : String(error);
          if (!res.headersSent) sendJson(res, 500, { error: message });
          else res.end();
        });
      });
      await new Promise<void>((resolvePromise, reject) => {
        const onError = (error: Error) => {
          httpServer?.removeListener("listening", onListening);
          const failed = httpServer;
          httpServer = null;
          failed?.close();
          reject(error);
        };
        const onListening = () => {
          httpServer?.removeListener("error", onError);
          resolvePromise();
        };
        httpServer!.once("error", onError);
        httpServer!.once("listening", onListening);
        httpServer!.listen(requestedPort, host);
      });
      const address = httpServer.address();
      if (address && typeof address === "object") actualPort = address.port;
      serverInfo = {
        token,
        pid: process.pid,
        host,
        port: actualPort,
        home,
        publicUrl,
        startedAt,
        url: baseUrlFor(host, actualPort, publicUrl),
      };
      atomicWriteJson(paths.serverFile, serverInfo, 0o600);
      if (hcEnabled) {
        const client = new HcFramedClient({
          env,
          detachWaitMs: interactiveDetachGraceMs,
          killGraceMs: observerKillGraceMs,
        });
        unifiedClient = client;
        client.on("snapshot", (snapshot: HcEventSnapshot) => applyUnifiedSnapshot(snapshot));
        client.on("missed", (snapshot: HcEventSnapshot) => applyUnifiedSnapshot(snapshot));
        client.on("event", (notification: HcEventNotification) => applyUnifiedEvent(notification));
        client.on("disconnected", () => {
          unifiedSubscribed = false;
          if (!stopped) rebuildUnifiedSnapshot("unified-disconnected");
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
      if (stopped) return serverInfo;
      if (!unifiedMode) startHcEvents();
      refreshTerminals("startup");
      scheduler = setInterval(() => processDeliveries(), options.deliveryIntervalMs ?? 1000);
      scheduler.unref?.();
      if (!unifiedMode) {
        poller = setInterval(() => refreshTerminals("poll"), options.pollIntervalMs ?? 5000);
        poller.unref?.();
      }
      const pollMs = options.pollIntervalMs ?? 5000;
      const graceSweepMs = Math.max(25, Math.floor(idleGraceMs / 2));
      const sweepMs = options.sessionSweepIntervalMs ?? Math.max(25, Math.min(pollMs, graceSweepMs));
      sessionSweep = setInterval(() => reclaimSessions(), sweepMs);
      sessionSweep.unref?.();
      setImmediate(() => processDeliveries());
      return serverInfo;
    },
    async stop(): Promise<void> {
      if (stopped) return;
      stopped = true;
      if (scheduler) clearInterval(scheduler);
      if (poller) clearInterval(poller);
      if (sessionSweep) clearInterval(sessionSweep);
      if (refreshTimer) clearTimeout(refreshTimer);
      if (unifiedDeliveryTimer) clearTimeout(unifiedDeliveryTimer);
      unifiedDeliveryTimer = null;
      clearIdleShutdown();
      scheduler = null;
      poller = null;
      sessionSweep = null;
      refreshTimer = null;
      sessions.clear();
      if (hcEventsChild) {
        try { hcEventsChild.kill("SIGTERM"); } catch { /* already exited */ }
        hcEventsChild = null;
      }
      hcEventsAlive = false;
      const inFlightCancels = [...activeInteractiveConnects].map(entry => entry.cancel().catch(() => undefined));
      await Promise.all([
        ...inFlightCancels,
        ...[...terminalStreams].map(session => session.close().catch(() => undefined)),
        ...[...interactiveStreams.values()].map(session => session.close().catch(() => undefined)),
        ...[...pendingInteractiveClosures],
      ]);
      if (unifiedClient) {
        const client = unifiedClient;
        unifiedClient = null;
        await client.close().catch(() => undefined);
      }
      unifiedSubscribed = false;
      for (const client of [...sseClients]) {
        try { client.end(); } catch { /* closed */ }
        const timer = sseTimers.get(client);
        if (timer) clearInterval(timer);
        sseTimers.delete(client);
      }
      sseClients.clear();
      if (httpServer) {
        const server = httpServer;
        httpServer = null;
        await new Promise<void>((resolvePromise) => {
          server.close(() => resolvePromise());
          server.closeAllConnections?.();
        });
      }
      const current = readBoardServerInfo(home);
      if (current && current.pid === process.pid && current.token === token) {
        rmSync(paths.serverFile, { force: true });
      }
      try {
        const lock = JSON.parse(readFileSync(paths.lockFile, "utf8")) as { pid?: number };
        if (lock.pid === process.pid) rmSync(paths.lockFile, { force: true });
      } catch { /* no lock file */ }
      for (const hook of stopHooks.splice(0)) {
        try { hook(); } catch { /* cleanup best-effort */ }
      }
    },
    refreshTerminals,
    processDeliveries,
    addStopHook(hook: () => void) { stopHooks.push(hook); },
    clientCount: () => sseClients.size,
  };

  return controller;
}
