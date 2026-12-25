import { spawn, type ChildProcess } from "node:child_process";
import { EventEmitter } from "node:events";
import { StringDecoder } from "node:string_decoder";

export const HC_FRAME_DATA = 0;
export const HC_FRAME_CREDIT = 1;
export const HC_FRAME_CLOSE = 2;
export const HC_FRAME_RESIZE = 3;
export const HC_FRAME_FOCUS = 4;
export const HC_FRAME_HEADER_BYTES = 9;

export interface HcFrame {
  channel: number;
  kind: number;
  payload: Buffer;
}

export function encodeHcFrame(channel: number, kind: number, payload: Buffer | Uint8Array = Buffer.alloc(0)): Buffer {
  if (!Number.isInteger(channel) || channel < 0 || channel > 0xffffffff) {
    throw new RangeError(`Invalid frame channel: ${String(channel)}`);
  }
  if (!Number.isInteger(kind) || kind < 0 || kind > 0xff) {
    throw new RangeError(`Invalid frame kind: ${String(kind)}`);
  }
  const body = Buffer.isBuffer(payload) ? payload : Buffer.from(payload);
  const frame = Buffer.alloc(HC_FRAME_HEADER_BYTES + body.length);
  frame.writeUInt32LE(channel >>> 0, 0);
  frame.writeUInt8(kind & 0xff, 4);
  frame.writeUInt32LE(body.length >>> 0, 5);
  body.copy(frame, HC_FRAME_HEADER_BYTES);
  return frame;
}

export interface HcFrameDecoder {
  push(chunk: Buffer | Uint8Array): HcFrame[];
  pendingBytes(): number;
}

export function createHcFrameDecoder(): HcFrameDecoder {
  let pending = Buffer.alloc(0);
  return {
    push(chunk: Buffer | Uint8Array): HcFrame[] {
      const incoming = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      pending = pending.length > 0 ? Buffer.concat([pending, incoming]) : Buffer.from(incoming);
      const frames: HcFrame[] = [];
      while (pending.length >= HC_FRAME_HEADER_BYTES) {
        const channel = pending.readUInt32LE(0);
        const kind = pending.readUInt8(4);
        const length = pending.readUInt32LE(5);
        if (pending.length < HC_FRAME_HEADER_BYTES + length) break;
        const payload = Buffer.from(pending.subarray(HC_FRAME_HEADER_BYTES, HC_FRAME_HEADER_BYTES + length));
        frames.push({ channel, kind, payload });
        pending = pending.subarray(HC_FRAME_HEADER_BYTES + length);
      }
      if (pending.length === 0) pending = Buffer.alloc(0);
      return frames;
    },
    pendingBytes(): number {
      return pending.length;
    },
  };
}

export function encodeResizePayload(cols: number, rows: number): Buffer {
  if (!Number.isInteger(cols) || cols < 0 || cols > 0xffff) throw new RangeError(`Invalid resize cols: ${String(cols)}`);
  if (!Number.isInteger(rows) || rows < 0 || rows > 0xffff) throw new RangeError(`Invalid resize rows: ${String(rows)}`);
  const payload = Buffer.alloc(4);
  payload.writeUInt16LE(cols, 0);
  payload.writeUInt16LE(rows, 2);
  return payload;
}

export function decodeResizePayload(payload: Buffer | Uint8Array): { cols: number; rows: number } | null {
  const bytes = Buffer.isBuffer(payload) ? payload : Buffer.from(payload);
  if (bytes.length < 4) return null;
  return { cols: bytes.readUInt16LE(0), rows: bytes.readUInt16LE(2) };
}

export function encodeCreditPayload(consumedBytes: number): Buffer {
  if (!Number.isInteger(consumedBytes) || consumedBytes < 0 || consumedBytes > 0xffffffff) {
    throw new RangeError(`Invalid credit bytes: ${String(consumedBytes)}`);
  }
  const payload = Buffer.alloc(4);
  payload.writeUInt32LE(consumedBytes >>> 0, 0);
  return payload;
}

function errorFromUnknown(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}

function describeRpcError(error: unknown): string {
  if (error && typeof error === "object") {
    const record = error as Record<string, unknown>;
    const data = record.data && typeof record.data === "object" ? record.data as Record<string, unknown> : null;
    const kind = data && typeof data.kind === "string" ? data.kind : null;
    const message = typeof record.message === "string" ? record.message : null;
    if (kind && message && kind !== message) return `${kind}: ${message}`;
    return kind ?? message ?? JSON.stringify(error);
  }
  return String(error);
}

function positiveDimension(value: unknown, fallback: number): number {
  const number = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(number) && number > 0 ? Math.floor(number) : fallback;
}

export interface HcFramedSessionOptions {
  env?: NodeJS.ProcessEnv;
  command?: string;
  handshakeTimeoutMs?: number;
  requestTimeoutMs?: number;
}

export interface HcAttachRequest {
  terminal: string;
  cols: number;
  rows: number;
  history: number;
  observe?: boolean;
  resizeNotifications?: boolean;
}

export interface HcAttachResult {
  channel: number;
  cols: number;
  rows: number;
  resizeNotifications: boolean;
  automaticInput: boolean;
  terminal: Record<string, unknown> | null;
}

type QueuedEvent = { type: string; payload?: unknown };

export class HcFramedAttachSession extends EventEmitter {
  private readonly env: NodeJS.ProcessEnv;
  private readonly command: string;
  private readonly handshakeTimeoutMs: number;
  private readonly requestTimeoutMs: number;
  private childProc: ChildProcess | null = null;
  private decoder = createHcFrameDecoder();
  private lineBuffer = Buffer.alloc(0);
  private stderrTail = "";
  private framed = false;
  private attachChannel: number | null = null;
  private attachRequest: HcAttachRequest | null = null;
  private attachPromise: { resolve: (result: HcAttachResult) => void; reject: (error: Error) => void } | null = null;
  private attachTimer: NodeJS.Timeout | null = null;
  private attachFailed = false;
  private detached = false;
  private remoteClosed = false;
  private closeNotified = false;
  private channelZeroText = "";
  private readonly channelZeroDecoder = new StringDecoder("utf8");
  private readonly eventQueue: QueuedEvent[] = [];
  private flushScheduled = false;
  private stdoutListener: ((chunk: Buffer) => void) | null = null;
  private stderrListener: ((chunk: Buffer) => void) | null = null;
  private terminatePromise: Promise<void> | null = null;

  constructor(options: HcFramedSessionOptions = {}) {
    super();
    this.env = options.env ?? process.env;
    this.command = options.command?.trim() || "hc";
    this.handshakeTimeoutMs = Math.max(50, Math.floor(options.handshakeTimeoutMs ?? 4000));
    this.requestTimeoutMs = Math.max(50, Math.floor(options.requestTimeoutMs ?? 5000));
  }

  get child(): ChildProcess | null {
    return this.childProc;
  }

  attach(request: HcAttachRequest): Promise<HcAttachResult> {
    if (this.childProc) return Promise.reject(new Error("HcFramedAttachSession is already attached"));
    this.attachRequest = request;
    let child: ChildProcess;
    try {
      child = spawn(this.command, ["connect"], { env: this.env, stdio: ["pipe", "pipe", "pipe"] });
    } catch (error) {
      return Promise.reject(errorFromUnknown(error));
    }
    this.childProc = child;
    child.stdin?.on("error", () => { /* broken pipe is reported through close/exit */ });
    this.stdoutListener = (chunk: Buffer) => this.handleStdout(chunk);
    child.stdout?.on("data", this.stdoutListener);
    this.stderrListener = (chunk: Buffer) => {
      this.stderrTail = `${this.stderrTail}${chunk.toString("utf8")}`.slice(-512);
    };
    child.stderr?.on("data", this.stderrListener);
    child.on("error", this.boundChildError);
    child.on("exit", this.boundChildExit);
    return new Promise<HcAttachResult>((resolve, reject) => {
      this.attachPromise = { resolve, reject };
      this.armAttachTimer(this.handshakeTimeoutMs, "hc connect handshake timed out");
      const hello = { jsonrpc: "2.0", id: 1, method: "hello", params: { generation: 1, framed: true } };
      if (!this.writeRaw(`${JSON.stringify(hello)}\n`)) {
        this.failAttach(new Error("hc connect stdin is unavailable"));
      }
    });
  }

  sendInput(data: Buffer | Uint8Array): boolean {
    if (this.attachChannel === null || this.detached || this.remoteClosed) return false;
    return this.writeFrame(this.attachChannel, HC_FRAME_DATA, Buffer.isBuffer(data) ? data : Buffer.from(data));
  }

  sendResize(cols: number, rows: number): boolean {
    if (this.attachChannel === null || this.detached || this.remoteClosed) return false;
    try {
      return this.writeFrame(this.attachChannel, HC_FRAME_RESIZE, encodeResizePayload(cols, rows));
    } catch {
      return false;
    }
  }

  detach(): boolean {
    if (this.attachChannel === null || this.detached) return false;
    this.detached = true;
    return this.writeFrame(this.attachChannel, HC_FRAME_CLOSE, Buffer.alloc(0));
  }

  kill(signal: NodeJS.Signals = "SIGTERM"): void {
    const child = this.childProc;
    if (!child || child.exitCode !== null || child.signalCode !== null) return;
    try {
      child.kill(signal);
    } catch {
      /* already exited */
    }
  }

  terminate(options: { detachWaitMs?: number; killGraceMs?: number; killWaitMs?: number } = {}): Promise<void> {
    if (this.terminatePromise) return this.terminatePromise;
    const detachWaitMs = Math.max(0, Math.floor(options.detachWaitMs ?? 250));
    const killGraceMs = Math.max(0, Math.floor(options.killGraceMs ?? 500));
    const killWaitMs = Math.max(0, Math.floor(options.killWaitMs ?? 500));
    this.terminatePromise = this.terminateInternal(detachWaitMs, killGraceMs, killWaitMs);
    return this.terminatePromise;
  }

  private async terminateInternal(detachWaitMs: number, killGraceMs: number, killWaitMs: number): Promise<void> {
    if (this.attachPromise) this.failAttach(new Error("hc connect session terminated"));
    this.clearAttachTimer();
    const proc = this.childProc;
    if (!proc || proc.pid === undefined || proc.exitCode !== null || proc.signalCode !== null) {
      this.dispose();
      this.childProc = null;
      return;
    }
    const shouldDetach = this.attachChannel !== null && !this.detached && !this.remoteClosed;
    if (shouldDetach) {
      try { this.detach(); } catch { /* stdin unavailable */ }
    }
    let exited = false;
    const exitPromise = new Promise<void>(resolveExit => {
      const done = () => {
        exited = true;
        proc.removeListener("exit", done);
        proc.removeListener("error", done);
        resolveExit();
      };
      proc.once("exit", done);
      proc.once("error", done);
    });
    const wait = (ms: number) => new Promise<void>(resolveWait => {
      const timer = setTimeout(resolveWait, ms);
      timer.unref?.();
    });
    const hasExited = () => exited || proc.exitCode !== null || proc.signalCode !== null;
    if (shouldDetach && detachWaitMs > 0 && !hasExited()) {
      await Promise.race([exitPromise, wait(detachWaitMs)]);
    }
    if (!hasExited()) {
      try { proc.kill("SIGTERM"); } catch { /* already exited */ }
      if (killGraceMs > 0 && !hasExited()) await Promise.race([exitPromise, wait(killGraceMs)]);
    }
    if (!hasExited()) {
      try { proc.kill("SIGKILL"); } catch { /* already exited */ }
      if (killWaitMs > 0 && !hasExited()) await Promise.race([exitPromise, wait(killWaitMs)]);
    }
    this.dispose();
    this.childProc = null;
  }

  dispose(): void {
    this.clearAttachTimer();
    const child = this.childProc;
    if (!child) return;
    if (this.stdoutListener) child.stdout?.removeListener("data", this.stdoutListener);
    if (this.stderrListener) child.stderr?.removeListener("data", this.stderrListener);
    child.removeListener("error", this.boundChildError);
    child.removeListener("exit", this.boundChildExit);
    this.stdoutListener = null;
    this.stderrListener = null;
    try { child.stdin?.destroy(); } catch { /* closed */ }
    try { child.stdout?.destroy(); } catch { /* closed */ }
    try { child.stderr?.destroy(); } catch { /* closed */ }
  }

  private readonly boundChildError = (error: Error): void => this.handleChildError(error);
  private readonly boundChildExit = (code: number | null, signal: NodeJS.Signals | null): void => this.handleChildExit(code, signal);

  private writeRaw(line: string): boolean {
    const stdin = this.childProc?.stdin;
    if (!stdin || stdin.destroyed || stdin.writableEnded || !stdin.writable) return false;
    try {
      stdin.write(line);
      return true;
    } catch {
      return false;
    }
  }

  private writeFrame(channel: number, kind: number, payload: Buffer): boolean {
    const stdin = this.childProc?.stdin;
    if (!stdin || stdin.destroyed || stdin.writableEnded || !stdin.writable) return false;
    try {
      stdin.write(encodeHcFrame(channel, kind, payload));
      return true;
    } catch {
      return false;
    }
  }

  private armAttachTimer(timeoutMs: number, message: string): void {
    this.clearAttachTimer();
    this.attachTimer = setTimeout(() => {
      this.attachTimer = null;
      this.failAttach(new Error(message));
    }, timeoutMs);
    this.attachTimer.unref?.();
  }

  private clearAttachTimer(): void {
    if (!this.attachTimer) return;
    clearTimeout(this.attachTimer);
    this.attachTimer = null;
  }

  private failAttach(error: Error): void {
    const pending = this.attachPromise;
    if (!pending) return;
    this.attachPromise = null;
    this.attachFailed = true;
    this.clearAttachTimer();
    pending.reject(error);
  }

  private handleChildError(error: Error): void {
    if (this.attachPromise) {
      this.failAttach(error);
      return;
    }
    if (this.attachFailed) return;
    this.queueEvent("error", error);
    this.notifyClose({ graceful: false, code: null, signal: null });
  }

  private handleChildExit(code: number | null, signal: NodeJS.Signals | null): void {
    this.clearAttachTimer();
    if (this.attachPromise) {
      const suffix = this.stderrTail.trim();
      const detail = code !== null ? ` (code ${code})` : signal ? ` (${signal})` : "";
      this.failAttach(new Error(`hc connect exited before attach${detail}${suffix ? `: ${suffix}` : ""}`));
      return;
    }
    if (this.attachFailed) return;
    if (!this.remoteClosed) this.notifyClose({ graceful: false, code, signal });
  }

  private handleStdout(chunk: Buffer): void {
    if (this.attachFailed) return;
    if (!this.framed) {
      this.lineBuffer = this.lineBuffer.length > 0 ? Buffer.concat([this.lineBuffer, chunk]) : Buffer.from(chunk);
      const newline = this.lineBuffer.indexOf(0x0a);
      if (newline < 0) return;
      const line = this.lineBuffer.subarray(0, newline).toString("utf8").trim();
      const rest = this.lineBuffer.subarray(newline + 1);
      this.lineBuffer = Buffer.alloc(0);
      if (!line) return;
      this.handleHelloLine(line);
      if (this.framed && rest.length > 0) this.handleFramedChunk(rest);
      return;
    }
    this.handleFramedChunk(chunk);
  }

  private handleHelloLine(line: string): void {
    let message: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(line);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("expected an object");
      message = parsed as Record<string, unknown>;
    } catch {
      this.failAttach(new Error("hc connect returned an invalid hello response"));
      return;
    }
    if (message.error !== undefined) {
      this.failAttach(new Error(`hc connect hello failed: ${describeRpcError(message.error)}`));
      return;
    }
    const result = message.result && typeof message.result === "object" ? message.result as Record<string, unknown> : null;
    if (!result || result.framed !== true) {
      this.failAttach(new Error("hc connect did not confirm framed mode"));
      return;
    }
    this.framed = true;
    this.clearAttachTimer();
    this.armAttachTimer(this.requestTimeoutMs, "hc terminal.attach timed out");
    const request = this.attachRequest;
    if (!request) {
      this.failAttach(new Error("hc connect attach request missing"));
      return;
    }
    const attachMessage = {
      jsonrpc: "2.0",
      id: 2,
      method: "terminal.attach",
      params: {
        terminal: request.terminal,
        cols: request.cols,
        rows: request.rows,
        history: request.history,
        observe: request.observe === true,
        resize_notifications: request.resizeNotifications !== false,
      },
    };
    if (!this.writeFrame(0, HC_FRAME_DATA, Buffer.from(JSON.stringify(attachMessage)))) {
      this.failAttach(new Error("hc connect stdin closed before attach"));
    }
  }

  private handleFramedChunk(chunk: Buffer): void {
    for (const frame of this.decoder.push(chunk)) this.handleFrame(frame);
  }

  private handleFrame(frame: HcFrame): void {
    if (frame.channel === 0 && frame.kind === HC_FRAME_DATA) {
      this.handleChannelZero(frame.payload);
      return;
    }
    if (this.attachChannel !== null && frame.channel === this.attachChannel && frame.kind === HC_FRAME_DATA) {
      if (frame.payload.length > 0) {
        this.writeFrame(this.attachChannel, HC_FRAME_CREDIT, encodeCreditPayload(frame.payload.length));
      }
      this.queueEvent("data", frame.payload);
      return;
    }
    if (this.attachChannel !== null && frame.channel === this.attachChannel && frame.kind === HC_FRAME_RESIZE) {
      const size = decodeResizePayload(frame.payload);
      if (size) this.queueEvent("resize", size);
      return;
    }
    if (this.attachChannel !== null && frame.channel === this.attachChannel && frame.kind === HC_FRAME_CLOSE) {
      this.remoteClosed = true;
      this.notifyClose({ graceful: true, code: 0, signal: null });
    }
  }

  private handleChannelZero(payload: Buffer): void {
    this.channelZeroText += this.channelZeroDecoder.write(payload);
    while (this.channelZeroText.length > 0) {
      const newline = this.channelZeroText.indexOf("\n");
      let candidate: string | null = null;
      if (newline >= 0) {
        candidate = this.channelZeroText.slice(0, newline);
        this.channelZeroText = this.channelZeroText.slice(newline + 1);
      } else {
        try {
          JSON.parse(this.channelZeroText);
          candidate = this.channelZeroText;
          this.channelZeroText = "";
        } catch {
          break;
        }
      }
      if (candidate !== null) {
        const trimmed = candidate.trim();
        if (trimmed) this.handleRpcMessage(trimmed);
      }
    }
  }

  private handleRpcMessage(text: string): void {
    let message: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(text);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return;
      message = parsed as Record<string, unknown>;
    } catch {
      return;
    }
    if (message.id !== 2 || !this.attachPromise) return;
    if (message.error !== undefined) {
      this.failAttach(new Error(`hc terminal.attach failed: ${describeRpcError(message.error)}`));
      return;
    }
    const result = message.result && typeof message.result === "object" ? message.result as Record<string, unknown> : null;
    const channel = typeof result?.channel === "number" && Number.isInteger(result.channel) && result.channel >= 1
      ? result.channel
      : null;
    if (!result || channel === null) {
      this.failAttach(new Error("hc terminal.attach returned an invalid channel"));
      return;
    }
    const terminal = result.terminal && typeof result.terminal === "object" && !Array.isArray(result.terminal)
      ? result.terminal as Record<string, unknown>
      : null;
    const request = this.attachRequest;
    const attached: HcAttachResult = {
      channel,
      cols: positiveDimension(terminal?.cols, request?.cols ?? 80),
      rows: positiveDimension(terminal?.rows, request?.rows ?? 24),
      resizeNotifications: result.resize_notifications === true,
      automaticInput: result.automatic_input === true,
      terminal,
    };
    this.attachChannel = channel;
    this.clearAttachTimer();
    const pending = this.attachPromise;
    this.attachPromise = null;
    pending.resolve(attached);
  }

  private queueEvent(type: string, payload?: unknown): void {
    this.eventQueue.push({ type, payload });
    if (this.flushScheduled) return;
    this.flushScheduled = true;
    queueMicrotask(() => {
      this.flushScheduled = false;
      const events = this.eventQueue.splice(0);
      for (const event of events) {
        if (event.type === "error") {
          const error = errorFromUnknown(event.payload);
          if (this.listenerCount("error") > 0) this.emit("error", error);
        } else {
          this.emit(event.type, event.payload);
        }
      }
    });
  }

  private notifyClose(payload: { graceful: boolean; code: number | null; signal: NodeJS.Signals | null }): void {
    if (this.closeNotified) return;
    this.closeNotified = true;
    this.queueEvent("close", payload);
  }
}

export class HcRpcError extends Error {
  readonly code: number | null;
  readonly kind: string | null;
  readonly data: unknown;

  constructor(message: string, options: { code?: number | null; kind?: string | null; data?: unknown } = {}) {
    super(message);
    this.name = "HcRpcError";
    this.code = options.code ?? null;
    this.kind = options.kind ?? null;
    this.data = options.data ?? null;
  }
}

export class HcUnsupportedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "HcUnsupportedError";
  }
}

export class HcRequestError extends Error {
  readonly delivery: "unsent" | "unknown";

  constructor(message: string, delivery: "unsent" | "unknown") {
    super(message);
    this.name = "HcRequestError";
    this.delivery = delivery;
  }
}

export interface HcFramedClientOptions {
  env?: NodeJS.ProcessEnv;
  command?: string;
  handshakeTimeoutMs?: number;
  requestTimeoutMs?: number;
  reconnectMinMs?: number;
  reconnectMaxMs?: number;
  detachWaitMs?: number;
  killGraceMs?: number;
  killWaitMs?: number;
}

export interface HcEventSnapshot {
  seq: number;
  terminals: Array<Record<string, unknown>>;
}

export interface HcEventNotification {
  type: string;
  terminal: string | null;
  data: Record<string, unknown>;
  seq: number | null;
}

export interface HcClientAttachOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

function isRecordValue(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function parseSubscribeSnapshot(result: unknown): { seq: number; channel: number | null; terminals: Array<Record<string, unknown>> } {
  if (!isRecordValue(result)) throw new Error("hc events.subscribe returned an invalid result");
  const seq = typeof result.seq === "number" && Number.isFinite(result.seq) ? Math.floor(result.seq) : 0;
  const channel = typeof result.channel === "number" && Number.isInteger(result.channel) && result.channel >= 0
    ? result.channel
    : null;
  const rawTerminals = Array.isArray(result.terminals) ? result.terminals : [];
  const terminals = rawTerminals.filter(isRecordValue).filter(entry => typeof entry.address === "string");
  return { seq, channel, terminals };
}

function parseMissedSnapshot(params: unknown): HcEventSnapshot | null {
  if (!isRecordValue(params)) return null;
  let rawTerminals: unknown = params.terminals;
  if (!Array.isArray(rawTerminals) && isRecordValue(params.data) && Array.isArray(params.data.terminals)) {
    rawTerminals = params.data.terminals;
  }
  if (!Array.isArray(rawTerminals)) return null;
  const seq = typeof params.seq === "number" && Number.isFinite(params.seq)
    ? Math.floor(params.seq)
    : (isRecordValue(params.data) && typeof params.data.seq === "number" && Number.isFinite(params.data.seq)
      ? Math.floor(params.data.seq)
      : 0);
  return {
    seq,
    terminals: rawTerminals.filter(isRecordValue).filter(entry => typeof entry.address === "string"),
  };
}

function parseAttachBroadcast(result: unknown, request: HcAttachRequest): HcAttachResult {
  if (!isRecordValue(result)) throw new Error("hc terminal.attach returned an invalid result");
  const channel = typeof result.channel === "number" && Number.isInteger(result.channel) && result.channel >= 1
    ? result.channel
    : null;
  if (channel === null) throw new Error("hc terminal.attach returned an invalid channel");
  const terminal = isRecordValue(result.terminal) ? result.terminal : null;
  return {
    channel,
    cols: positiveDimension(terminal?.cols, request.cols),
    rows: positiveDimension(terminal?.rows, request.rows),
    resizeNotifications: result.resize_notifications === true,
    automaticInput: result.automatic_input === true,
    terminal,
  };
}

export class HcClientAttachSession extends EventEmitter {
  readonly channel: number;
  readonly cols: number;
  readonly rows: number;
  readonly resizeNotifications: boolean;
  readonly automaticInput: boolean;
  readonly terminal: Record<string, unknown> | null;
  private readonly client: HcFramedClient;
  private detached = false;
  private remoteClosed = false;
  private transportClosed = false;
  private readonly queued: QueuedEvent[] = [];
  private flushScheduled = false;

  constructor(client: HcFramedClient, channel: number, result: Omit<HcAttachResult, "channel">) {
    super();
    this.client = client;
    this.channel = channel;
    this.cols = result.cols;
    this.rows = result.rows;
    this.resizeNotifications = result.resizeNotifications;
    this.automaticInput = result.automaticInput;
    this.terminal = result.terminal;
  }

  sendInput(data: Buffer | Uint8Array): boolean {
    if (this.detached || this.remoteClosed || this.transportClosed) return false;
    return this.client.writeFrame(this.channel, HC_FRAME_DATA, Buffer.isBuffer(data) ? data : Buffer.from(data));
  }

  sendResize(cols: number, rows: number): boolean {
    if (this.detached || this.remoteClosed || this.transportClosed) return false;
    try {
      return this.client.writeFrame(this.channel, HC_FRAME_RESIZE, encodeResizePayload(cols, rows));
    } catch {
      return false;
    }
  }

  detach(): boolean {
    if (this.detached || this.remoteClosed || this.transportClosed) return false;
    this.detached = true;
    return this.client.writeFrame(this.channel, HC_FRAME_CLOSE, Buffer.alloc(0));
  }

  get isDetached(): boolean {
    return this.detached;
  }

  get isRemoteClosed(): boolean {
    return this.remoteClosed;
  }

  handleFrame(frame: HcFrame): void {
    if (frame.kind === HC_FRAME_DATA) {
      if (frame.payload.length > 0) {
        this.client.writeFrame(this.channel, HC_FRAME_CREDIT, encodeCreditPayload(frame.payload.length));
      }
      this.queueEvent("data", frame.payload);
      return;
    }
    if (frame.kind === HC_FRAME_RESIZE) {
      const size = decodeResizePayload(frame.payload);
      if (size) this.queueEvent("resize", size);
      return;
    }
    if (frame.kind === HC_FRAME_CLOSE) {
      if (this.remoteClosed) return;
      this.remoteClosed = true;
      this.client.forgetAttachChannel(this.channel);
      this.queueEvent("close", { graceful: true, code: 0, signal: null });
    }
  }

  handleTransportClose(error?: Error): void {
    if (this.transportClosed || this.remoteClosed) return;
    this.transportClosed = true;
    this.client.forgetAttachChannel(this.channel);
    if (error && this.listenerCount("error") > 0) this.queueEvent("error", error);
    this.queueEvent("close", { graceful: false, code: null, signal: null });
  }

  private queueEvent(type: string, payload?: unknown): void {
    this.queued.push({ type, payload });
    if (this.flushScheduled) return;
    this.flushScheduled = true;
    queueMicrotask(() => {
      this.flushScheduled = false;
      for (const event of this.queued.splice(0)) {
        if (event.type === "error") {
          if (this.listenerCount("error") > 0) this.emit("error", errorFromUnknown(event.payload));
        } else {
          this.emit(event.type, event.payload);
        }
      }
    });
  }
}

interface PendingRpc {
  method: string;
  resolve: (result: unknown) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
  onResult?: (result: unknown) => void;
  cleanup?: () => void;
}

interface ConnectWaiter {
  resolve: () => void;
  reject: (error: Error) => void;
}

export class HcFramedClient extends EventEmitter {
  private readonly env: NodeJS.ProcessEnv;
  private readonly command: string;
  private readonly handshakeTimeoutMs: number;
  private readonly requestTimeoutMs: number;
  private readonly reconnectMinMs: number;
  private readonly reconnectMaxMs: number;
  private readonly detachWaitMs: number;
  private readonly killGraceMs: number;
  private readonly killWaitMs: number;
  private state: "idle" | "connecting" | "subscribed" | "reconnecting" | "closed" = "idle";
  private stopped = false;
  private everSubscribed = false;
  private childProc: ChildProcess | null = null;
  private decoder = createHcFrameDecoder();
  private lineBuffer = Buffer.alloc(0);
  private stderrTail = "";
  private framed = false;
  private channelZeroText = "";
  private channelZeroDecoder = new StringDecoder("utf8");
  private eventText = "";
  private eventDecoder = new StringDecoder("utf8");
  private eventsChannel: number | null = null;
  private lastSeq = 0;
  private nextId = 1;
  private helloId = 0;
  private helloReject: ((error: Error) => void) | null = null;
  private helloResolve: (() => void) | null = null;
  private handshakeTimer: NodeJS.Timeout | null = null;
  private readonly pending = new Map<number, PendingRpc>();
  private readonly abandonedAttachIds = new Set<number>();
  private readonly orphanedChannels = new Set<number>();
  private readonly attachSessions = new Map<number, HcClientAttachSession>();
  private readonly connectWaiters = new Set<ConnectWaiter>();
  private reconnectTimer: NodeJS.Timeout | null = null;
  private reconnectAttempts = 0;
  private reconnectPromise: Promise<void> | null = null;
  private closePromise: Promise<void> | null = null;
  private stdoutListener: ((chunk: Buffer) => void) | null = null;
  private stderrListener: ((chunk: Buffer) => void) | null = null;

  constructor(options: HcFramedClientOptions = {}) {
    super();
    this.env = options.env ?? process.env;
    this.command = options.command?.trim() || "hc";
    this.handshakeTimeoutMs = Math.max(50, Math.floor(options.handshakeTimeoutMs ?? 4000));
    this.requestTimeoutMs = Math.max(50, Math.floor(options.requestTimeoutMs ?? 5000));
    this.reconnectMinMs = Math.max(20, Math.floor(options.reconnectMinMs ?? 250));
    this.reconnectMaxMs = Math.max(this.reconnectMinMs, Math.floor(options.reconnectMaxMs ?? 5000));
    this.detachWaitMs = Math.max(0, Math.floor(options.detachWaitMs ?? 250));
    this.killGraceMs = Math.max(0, Math.floor(options.killGraceMs ?? 500));
    this.killWaitMs = Math.max(0, Math.floor(options.killWaitMs ?? 500));
  }

  get child(): ChildProcess | null {
    return this.childProc;
  }

  isSubscribed(): boolean {
    return this.state === "subscribed";
  }

  isConnecting(): boolean {
    return this.state === "connecting" || this.state === "reconnecting";
  }

  currentState(): string {
    return this.state;
  }

  async start(subscribeParams: Record<string, unknown> = {}): Promise<HcEventSnapshot> {
    if (this.state === "subscribed") throw new Error("HcFramedClient is already subscribed");
    this.stopped = false;
    this.state = "connecting";
    try {
      return await this.openConnection(subscribeParams);
    } catch (error) {
      this.stopped = true;
      this.state = "closed";
      this.failConnectWaiters(errorFromUnknown(error));
      await this.terminateCurrentChild({ detachWaitMs: 0 });
      throw error;
    }
  }

  async subscribeEvents(params: Record<string, unknown> = {}): Promise<HcEventSnapshot> {
    const result = await this.requestInternal("events.subscribe", params, {
      timeoutMs: this.requestTimeoutMs,
      allowBeforeSubscribe: true,
      onResult: (raw) => {
        const parsed = parseSubscribeSnapshot(raw);
        this.eventsChannel = parsed.channel;
        this.lastSeq = parsed.seq;
        this.eventText = "";
        this.eventDecoder = new StringDecoder("utf8");
        // Apply the snapshot synchronously before any event frames from the same stdout chunk
        // can be processed, so subsequent events always layer on top of a hydrated map.
        this.state = "subscribed";
        this.everSubscribed = true;
        this.reconnectAttempts = 0;
        this.emit("snapshot", { seq: parsed.seq, terminals: parsed.terminals } satisfies HcEventSnapshot);
        this.resolveConnectWaiters();
      },
    });
    if (this.stopped || this.state === "closed") {
      throw new Error("hc connect closed before subscribe completed");
    }
    const parsed = parseSubscribeSnapshot(result);
    return { seq: parsed.seq, terminals: parsed.terminals };
  }

  private async openConnection(subscribeParams: Record<string, unknown>): Promise<HcEventSnapshot> {
    this.framed = false;
    this.lineBuffer = Buffer.alloc(0);
    this.channelZeroText = "";
    this.channelZeroDecoder = new StringDecoder("utf8");
    this.eventText = "";
    this.eventDecoder = new StringDecoder("utf8");
    this.eventsChannel = null;
    this.decoder = createHcFrameDecoder();
    this.stderrTail = "";
    let child: ChildProcess;
    try {
      child = spawn(this.command, ["connect"], { env: this.env, stdio: ["pipe", "pipe", "pipe"] });
    } catch (error) {
      throw errorFromUnknown(error);
    }
    this.childProc = child;
    child.stdin?.on("error", () => { /* broken pipe is reported through close/exit */ });
    this.stdoutListener = (chunk: Buffer) => this.handleStdout(chunk);
    child.stdout?.on("data", this.stdoutListener);
    this.stderrListener = (chunk: Buffer) => {
      this.stderrTail = `${this.stderrTail}${chunk.toString("utf8")}`.slice(-512);
    };
    child.stderr?.on("data", this.stderrListener);
    child.on("error", this.boundChildError);
    child.on("exit", this.boundChildExit);

    await new Promise<void>((resolveHello, rejectHello) => {
      this.helloReject = rejectHello;
      this.helloResolve = resolveHello;
      this.armHandshakeTimer(this.handshakeTimeoutMs, `hc connect handshake timed out`);
      this.helloId = this.nextId++;
      const hello = { jsonrpc: "2.0", id: this.helloId, method: "hello", params: { generation: 1, framed: true } };
      if (!this.writeRaw(`${JSON.stringify(hello)}\n`)) {
        this.failHello(new Error("hc connect stdin is unavailable"));
      }
    });
    return await this.subscribeEvents(subscribeParams);
  }

  request<T = unknown>(method: string, params: Record<string, unknown> = {}, options: { timeoutMs?: number; signal?: AbortSignal } = {}): Promise<T> {
    if (!this.isSubscribed()) {
      return Promise.reject(new HcRequestError(`hc connect is not subscribed for ${method}`, "unsent"));
    }
    return this.requestInternal<T>(method, params, options);
  }

  private requestInternal<T = unknown>(
    method: string,
    params: Record<string, unknown>,
    options: { timeoutMs?: number; onResult?: (result: unknown) => void; signal?: AbortSignal; allowBeforeSubscribe?: boolean } = {},
  ): Promise<T> {
    if (this.stopped || this.state === "closed" || this.state === "idle" || this.state === "reconnecting") {
      return Promise.reject(new HcRequestError(`hc connect is not connected for ${method}`, "unsent"));
    }
    if (!options.allowBeforeSubscribe && !this.isSubscribed()) {
      return Promise.reject(new HcRequestError(`hc connect is not subscribed for ${method}`, "unsent"));
    }
    const id = this.nextId++;
    const timeoutMs = Math.max(10, Math.floor(options.timeoutMs ?? this.requestTimeoutMs));
    return new Promise<T>((resolve, reject) => {
      let settled = false;
      let written = false;
      const cleanupSignal = () => {
        if (options.signal) options.signal.removeEventListener("abort", onAbort);
      };
      const finish = (error: Error | null, result?: unknown) => {
        if (settled) return;
        settled = true;
        const entry = this.pending.get(id);
        if (entry) {
          clearTimeout(entry.timer);
          this.pending.delete(id);
          entry.cleanup?.();
          if (error && written && entry.method === "terminal.attach") {
            this.abandonedAttachIds.add(id);
          }
        }
        cleanupSignal();
        if (error) reject(error);
        else resolve(result as T);
      };
      const onAbort = () => finish(new HcRequestError(`hc ${method} aborted`, "unknown"));
      const timer = setTimeout(() => {
        finish(new HcRequestError(`hc ${method} timed out`, "unknown"));
      }, timeoutMs);
      timer.unref?.();
      const entry: PendingRpc = {
        method,
        resolve: result => finish(null, result),
        reject: error => finish(error),
        timer,
        onResult: options.onResult,
      };
      if (options.signal) {
        if (options.signal.aborted) {
          clearTimeout(timer);
          finish(new HcRequestError(`hc ${method} aborted`, "unknown"));
          return;
        }
        options.signal.addEventListener("abort", onAbort, { once: true });
        entry.cleanup = cleanupSignal;
      }
      this.pending.set(id, entry);
      const message = { jsonrpc: "2.0", id, method, params };
      if (!this.writeFrame(0, HC_FRAME_DATA, Buffer.from(`${JSON.stringify(message)}\n`))) {
        finish(new HcRequestError(`hc connect stdin closed before ${method}`, "unsent"));
        return;
      }
      written = true;
    });
  }

  attach(request: HcAttachRequest, options: HcClientAttachOptions = {}): Promise<HcClientAttachSession> {
    if (this.stopped || this.state === "closed" || this.state === "idle") {
      return Promise.reject(new Error("HcFramedClient is closed"));
    }
    return new Promise<HcClientAttachSession>((resolveAttach, rejectAttach) => {
      const startRequest = () => {
        let session: HcClientAttachSession | null = null;
        this.requestInternal("terminal.attach", {
          terminal: request.terminal,
          cols: request.cols,
          rows: request.rows,
          history: request.history,
          observe: request.observe === true,
          resize_notifications: request.resizeNotifications !== false,
        }, {
          timeoutMs: options.timeoutMs ?? this.requestTimeoutMs,
          signal: options.signal,
          onResult: (raw) => {
            const parsed = parseAttachBroadcast(raw, request);
            const created = new HcClientAttachSession(this, parsed.channel, parsed);
            session = created;
            this.attachSessions.set(parsed.channel, created);
            resolveAttach(created);
          },
        }).then(() => {
          if (session) resolveAttach(session);
          else rejectAttach(new Error("hc terminal.attach returned an invalid result"));
        }, (error: unknown) => {
          if (session) this.forgetAttachChannel((session as HcClientAttachSession).channel);
          rejectAttach(errorFromUnknown(error));
        });
      };
      if (!this.isSubscribed()) {
        this.waitForSubscribed(options.signal, options.timeoutMs ?? this.handshakeTimeoutMs + this.requestTimeoutMs).then(() => {
          if (!this.isSubscribed()) rejectAttach(new Error("HcFramedClient is not subscribed"));
          else startRequest();
        }, rejectAttach);
      } else {
        startRequest();
      }
    });
  }

  private waitForSubscribed(signal?: AbortSignal, timeoutMs = this.handshakeTimeoutMs + this.requestTimeoutMs): Promise<void> {
    if (this.state === "subscribed") return Promise.resolve();
    if (this.stopped || this.state === "closed") return Promise.reject(new Error("HcFramedClient is closed"));
    return new Promise<void>((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        settle(new Error("hc connect subscribe timed out"));
      }, Math.max(50, Math.floor(timeoutMs)));
      timer.unref?.();
      const onAbort = () => settle(new Error("hc connect attach aborted"));
      const waiter: ConnectWaiter = {
        resolve: () => settle(null),
        reject: error => settle(error),
      };
      const settle = (error: Error | null) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
        this.connectWaiters.delete(waiter);
        if (error) reject(error);
        else resolve();
      };
      if (signal) {
        if (signal.aborted) {
          settle(new Error("hc connect attach aborted"));
          return;
        }
        signal.addEventListener("abort", onAbort, { once: true });
      }
      this.connectWaiters.add(waiter);
    });
  }

  async abortInitialConnect(): Promise<void> {
    if (this.state !== "connecting" || this.everSubscribed) return;
    this.stopped = true;
    const error = new Error("hc connect initial connection cancelled");
    this.failHello(error);
    this.failPending(error);
    this.failConnectWaiters(error);
    await this.terminateCurrentChild({ detachWaitMs: 0, killGraceMs: Math.min(this.killGraceMs, 250), killWaitMs: Math.min(this.killWaitMs, 300) });
    this.clearReconnectTimer();
    this.state = "closed";
  }

  async close(): Promise<void> {
    if (this.closePromise) return this.closePromise;
    this.closePromise = this.closeInternal();
    return this.closePromise;
  }

  private async closeInternal(): Promise<void> {
    this.stopped = true;
    this.clearReconnectTimer();
    this.abandonedAttachIds.clear();
    this.orphanedChannels.clear();
    this.failHello(new Error("hc connect closed"));
    const closedError = new Error("hc connect closed");
    this.failPending(closedError);
    this.failConnectWaiters(closedError);
    const proc = this.childProc;
    let anyDetached = false;
    for (const session of [...this.attachSessions.values()]) {
      if (session.isRemoteClosed) continue;
      if (session.isDetached) {
        anyDetached = true;
        continue;
      }
      try {
        if (session.detach()) anyDetached = true;
      } catch { /* stdin unavailable */ }
    }
    if (proc && proc.pid !== undefined && proc.exitCode === null && proc.signalCode === null) {
      let exited = false;
      const exitPromise = new Promise<void>(resolveExit => {
        const done = () => {
          exited = true;
          proc.removeListener("exit", done);
          proc.removeListener("error", done);
          resolveExit();
        };
        proc.once("exit", done);
        proc.once("error", done);
      });
      const wait = (ms: number) => new Promise<void>(resolveWait => {
        const timer = setTimeout(resolveWait, ms);
        timer.unref?.();
      });
      const hasExited = () => exited || proc.exitCode !== null || proc.signalCode !== null;
      if (anyDetached && this.detachWaitMs > 0 && !hasExited()) {
        await Promise.race([exitPromise, wait(this.detachWaitMs)]);
      }
      if (!hasExited()) {
        try { proc.kill("SIGTERM"); } catch { /* already exited */ }
        if (this.killGraceMs > 0 && !hasExited()) await Promise.race([exitPromise, wait(this.killGraceMs)]);
      }
      if (!hasExited()) {
        try { proc.kill("SIGKILL"); } catch { /* already exited */ }
        if (this.killWaitMs > 0 && !hasExited()) await Promise.race([exitPromise, wait(this.killWaitMs)]);
      }
    }
    for (const session of [...this.attachSessions.values()]) {
      session.handleTransportClose();
    }
    this.attachSessions.clear();
    await this.terminateCurrentChild({ detachWaitMs: 0 });
    this.state = "closed";
  }

  private async terminateCurrentChild(options: { detachWaitMs?: number; killGraceMs?: number; killWaitMs?: number } = {}): Promise<void> {
    const proc = this.childProc;
    if (!proc) {
      this.disposeCurrentChild();
      return;
    }
    const detachWaitMs = Math.max(0, Math.floor(options.detachWaitMs ?? this.detachWaitMs));
    const killGraceMs = Math.max(0, Math.floor(options.killGraceMs ?? this.killGraceMs));
    const killWaitMs = Math.max(0, Math.floor(options.killWaitMs ?? this.killWaitMs));
    this.clearHandshakeTimer();
    if (proc.pid !== undefined && proc.exitCode === null && proc.signalCode === null) {
      let exited = false;
      const exitPromise = new Promise<void>(resolveExit => {
        const done = () => {
          exited = true;
          proc.removeListener("exit", done);
          proc.removeListener("error", done);
          resolveExit();
        };
        proc.once("exit", done);
        proc.once("error", done);
      });
      const wait = (ms: number) => new Promise<void>(resolveWait => {
        const timer = setTimeout(resolveWait, ms);
        timer.unref?.();
      });
      const hasExited = () => exited || proc.exitCode !== null || proc.signalCode !== null;
      if (detachWaitMs > 0 && !hasExited()) await Promise.race([exitPromise, wait(detachWaitMs)]);
      if (!hasExited()) {
        try { proc.kill("SIGTERM"); } catch { /* already exited */ }
        if (killGraceMs > 0 && !hasExited()) await Promise.race([exitPromise, wait(killGraceMs)]);
      }
      if (!hasExited()) {
        try { proc.kill("SIGKILL"); } catch { /* already exited */ }
        if (killWaitMs > 0 && !hasExited()) await Promise.race([exitPromise, wait(killWaitMs)]);
      }
    }
    this.disposeCurrentChild();
  }

  private disposeCurrentChild(): void {
    this.clearHandshakeTimer();
    const child = this.childProc;
    this.childProc = null;
    if (!child) return;
    if (this.stdoutListener) child.stdout?.removeListener("data", this.stdoutListener);
    if (this.stderrListener) child.stderr?.removeListener("data", this.stderrListener);
    child.removeListener("error", this.boundChildError);
    child.removeListener("exit", this.boundChildExit);
    this.stdoutListener = null;
    this.stderrListener = null;
    try { child.stdin?.destroy(); } catch { /* closed */ }
    try { child.stdout?.destroy(); } catch { /* closed */ }
    try { child.stderr?.destroy(); } catch { /* closed */ }
  }

  private readonly boundChildError = (error: Error): void => this.handleChildError(error);
  private readonly boundChildExit = (code: number | null, signal: NodeJS.Signals | null): void => this.handleChildExit(code, signal);

  private writeRaw(line: string): boolean {
    const stdin = this.childProc?.stdin;
    if (!stdin || stdin.destroyed || stdin.writableEnded || !stdin.writable) return false;
    try {
      stdin.write(line);
      return true;
    } catch {
      return false;
    }
  }

  writeFrame(channel: number, kind: number, payload: Buffer): boolean {
    const stdin = this.childProc?.stdin;
    if (!stdin || stdin.destroyed || stdin.writableEnded || !stdin.writable) return false;
    try {
      stdin.write(encodeHcFrame(channel, kind, payload));
      return true;
    } catch {
      return false;
    }
  }

  forgetAttachChannel(channel: number): void {
    this.attachSessions.delete(channel);
  }

  private armHandshakeTimer(timeoutMs: number, message: string): void {
    this.clearHandshakeTimer();
    this.handshakeTimer = setTimeout(() => {
      this.handshakeTimer = null;
      this.failHello(new Error(message));
    }, timeoutMs);
    this.handshakeTimer.unref?.();
  }

  private clearHandshakeTimer(): void {
    if (!this.handshakeTimer) return;
    clearTimeout(this.handshakeTimer);
    this.handshakeTimer = null;
  }

  private clearReconnectTimer(): void {
    if (!this.reconnectTimer) return;
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
  }

  private failHello(error: Error): void {
    const reject = this.helloReject;
    this.helloReject = null;
    this.helloResolve = null;
    this.clearHandshakeTimer();
    if (!reject) return;
    reject(error);
  }

  private resolveHello(): void {
    const resolve = this.helloResolve;
    this.helloReject = null;
    this.helloResolve = null;
    this.clearHandshakeTimer();
    resolve?.();
  }

  private failPending(error: Error): void {
    const rejected = error instanceof HcRequestError ? error : new HcRequestError(error.message, "unknown");
    for (const [id, entry] of [...this.pending]) {
      this.pending.delete(id);
      clearTimeout(entry.timer);
      entry.cleanup?.();
      entry.reject(rejected);
    }
  }

  private failConnectWaiters(error: Error): void {
    for (const waiter of [...this.connectWaiters]) waiter.reject(error);
    this.connectWaiters.clear();
  }

  private resolveConnectWaiters(): void {
    for (const waiter of [...this.connectWaiters]) waiter.resolve();
    this.connectWaiters.clear();
  }

  private failInitialSubscribe(error: Error): void {
    this.failPending(error);
    this.failConnectWaiters(error);
    this.disposeCurrentChild();
  }

  private handleChildError(error: Error): void {
    if (this.helloReject) {
      this.failHello(error);
      return;
    }
    if (this.stopped) return;
    if (!this.everSubscribed) {
      this.failInitialSubscribe(error);
      return;
    }
    this.handleDisconnect(error);
  }

  private handleChildExit(code: number | null, signal: NodeJS.Signals | null): void {
    if (this.helloReject) {
      const suffix = this.stderrTail.trim();
      const detail = code !== null ? ` (code ${code})` : signal ? ` (${signal})` : "";
      this.failHello(new Error(`hc connect exited before subscribe${detail}${suffix ? `: ${suffix}` : ""}`));
      return;
    }
    if (this.stopped) return;
    if (!this.everSubscribed) {
      const suffix = this.stderrTail.trim();
      const detail = code !== null ? ` (code ${code})` : signal ? ` (${signal})` : "";
      this.failInitialSubscribe(new Error(`hc connect exited before subscribe${detail}${suffix ? `: ${suffix}` : ""}`));
      return;
    }
    const detail = code !== null ? `code ${code}` : signal ? String(signal) : "closed";
    this.handleDisconnect(new Error(`hc connect exited (${detail})`));
  }

  private handleDisconnect(error: Error): void {
    if (this.state === "closed" || this.state === "reconnecting") return;
    this.framed = false;
    this.eventsChannel = null;
    this.abandonedAttachIds.clear();
    this.orphanedChannels.clear();
    this.state = "reconnecting";
    this.failPending(error);
    for (const session of [...this.attachSessions.values()]) {
      session.handleTransportClose(error);
    }
    this.attachSessions.clear();
    this.emit("disconnected", error);
    if (this.stopped) return;
    const schedule = () => {
      if (this.stopped || this.state !== "reconnecting") return;
      this.scheduleReconnect();
    };
    void this.terminateCurrentChild({ detachWaitMs: 0 }).then(schedule, schedule);
  }

  private scheduleReconnect(): void {
    if (this.stopped) return;
    this.clearReconnectTimer();
    const delay = Math.min(this.reconnectMaxMs, this.reconnectMinMs * (2 ** Math.min(this.reconnectAttempts, 10)));
    this.reconnectAttempts += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.attemptReconnect();
    }, delay);
    this.reconnectTimer.unref?.();
  }

  private async attemptReconnect(): Promise<void> {
    if (this.stopped || this.state !== "reconnecting") return;
    if (this.reconnectPromise) return this.reconnectPromise;
    this.state = "connecting";
    this.reconnectPromise = (async () => {
      try {
        await this.openConnection({});
        this.resolveConnectWaiters();
      } catch {
        await this.terminateCurrentChild({ detachWaitMs: 0 });
        if (this.stopped) return;
        this.state = "reconnecting";
        this.scheduleReconnect();
      } finally {
        this.reconnectPromise = null;
      }
    })();
    return this.reconnectPromise;
  }

  private handleStdout(chunk: Buffer): void {
    if (!this.framed) {
      this.lineBuffer = this.lineBuffer.length > 0 ? Buffer.concat([this.lineBuffer, chunk]) : Buffer.from(chunk);
      const newline = this.lineBuffer.indexOf(0x0a);
      if (newline < 0) return;
      const line = this.lineBuffer.subarray(0, newline).toString("utf8").trim();
      const rest = this.lineBuffer.subarray(newline + 1);
      this.lineBuffer = Buffer.alloc(0);
      if (!line) return;
      this.handleHelloLine(line);
      if (this.framed && rest.length > 0) this.handleFramedChunk(rest);
      return;
    }
    this.handleFramedChunk(chunk);
  }

  private handleHelloLine(line: string): void {
    let message: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(line);
      if (!isRecordValue(parsed)) throw new Error("expected an object");
      message = parsed;
    } catch {
      this.failHello(new Error("hc connect returned an invalid hello response"));
      return;
    }
    if (message.error !== undefined) {
      this.failHello(new Error(`hc connect hello failed: ${describeRpcError(message.error)}`));
      return;
    }
    const result = isRecordValue(message.result) ? message.result : null;
    if (!result || result.framed !== true) {
      this.failHello(new Error("hc connect did not confirm framed mode"));
      return;
    }
    const methods = Array.isArray(result.methods) ? result.methods.filter((entry): entry is string => typeof entry === "string") : [];
    if (!methods.includes("events.subscribe")) {
      this.failHello(new HcUnsupportedError("hc connect does not support events.subscribe"));
      return;
    }
    this.framed = true;
    this.resolveHello();
  }

  private handleFramedChunk(chunk: Buffer): void {
    for (const frame of this.decoder.push(chunk)) this.handleFrame(frame);
  }

  private handleFrame(frame: HcFrame): void {
    if (this.stopped || this.state === "reconnecting" || this.state === "closed") return;
    if (frame.channel >= 1 && this.orphanedChannels.has(frame.channel)) {
      if (frame.kind === HC_FRAME_DATA) {
        if (frame.payload.length > 0) {
          this.writeFrame(frame.channel, HC_FRAME_CREDIT, encodeCreditPayload(frame.payload.length));
        }
      } else if (frame.kind === HC_FRAME_CLOSE) {
        this.orphanedChannels.delete(frame.channel);
      }
      return;
    }
    if (frame.channel === 0 && frame.kind === HC_FRAME_DATA) {
      if (this.eventsChannel === 0 && frame.payload.length > 0) {
        this.writeFrame(0, HC_FRAME_CREDIT, encodeCreditPayload(frame.payload.length));
      }
      this.consumeJsonLines(frame.payload, "channelZeroText");
      return;
    }
    if (this.eventsChannel !== null && frame.channel === this.eventsChannel && frame.kind === HC_FRAME_DATA) {
      if (frame.payload.length > 0) {
        this.writeFrame(this.eventsChannel, HC_FRAME_CREDIT, encodeCreditPayload(frame.payload.length));
      }
      this.consumeJsonLines(frame.payload, "eventText");
      return;
    }
    const session = this.attachSessions.get(frame.channel);
    if (session) session.handleFrame(frame);
  }

  private consumeJsonLines(payload: Buffer, field: "channelZeroText" | "eventText"): void {
    if (field === "eventText") {
      this.eventText += this.eventDecoder.write(payload);
    } else {
      this.channelZeroText += this.channelZeroDecoder.write(payload);
    }
    this.drainJsonLines(field);
  }

  private drainJsonLines(field: "channelZeroText" | "eventText"): void {
    while (this[field].length > 0) {
      const newline = this[field].indexOf("\n");
      let candidate: string | null = null;
      if (newline >= 0) {
        candidate = this[field].slice(0, newline);
        this[field] = this[field].slice(newline + 1);
      } else {
        try {
          JSON.parse(this[field]);
          candidate = this[field];
          this[field] = "";
        } catch {
          break;
        }
      }
      if (candidate === null) continue;
      const trimmed = candidate.trim();
      if (!trimmed) continue;
      this.handleJsonMessage(trimmed);
    }
  }

  private handleJsonMessage(text: string): void {
    let message: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(text);
      if (!isRecordValue(parsed)) return;
      message = parsed;
    } catch {
      return;
    }
    if (typeof message.id === "number") {
      this.handleRpcResponse(message);
      return;
    }
    if (typeof message.method === "string") {
      this.handleNotification(message.method, message.params);
    }
  }

  private handleRpcResponse(message: Record<string, unknown>): void {
    const id = message.id as number;
    const entry = this.pending.get(id);
    if (!entry) {
      if (this.abandonedAttachIds.delete(id) && message.error === undefined && isRecordValue(message.result)) {
        const channel = message.result.channel;
        if (typeof channel === "number" && Number.isInteger(channel) && channel >= 1) {
          this.orphanedChannels.add(channel);
          this.writeFrame(channel, HC_FRAME_CLOSE, Buffer.alloc(0));
        }
      }
      return;
    }
    if (message.error !== undefined) {
      const error = message.error;
      const record = isRecordValue(error) ? error : {};
      const data = isRecordValue(record.data) ? record.data : null;
      const kind = data && typeof data.kind === "string" ? data.kind : null;
      const code = typeof record.code === "number" ? record.code : null;
      const messageText = typeof record.message === "string" ? record.message : describeRpcError(error);
      entry.reject(new HcRpcError(messageText, { code, kind, data }));
      return;
    }
    if (entry.onResult) {
      try {
        entry.onResult(message.result ?? null);
      } catch (error) {
        entry.reject(errorFromUnknown(error));
        return;
      }
    }
    entry.resolve(message.result ?? null);
  }

  private handleNotification(method: string, rawParams: unknown): void {
    const params = isRecordValue(rawParams) ? rawParams : {};
    if (method === "heartbeat") {
      this.emit("heartbeat", params);
      return;
    }
    if (method === "missed") {
      const snapshot = parseMissedSnapshot(params);
      if (snapshot) {
        this.lastSeq = snapshot.seq;
        this.emit("missed", snapshot);
      }
      return;
    }
    if (method === "event") {
      const type = typeof params.type === "string" ? params.type : "unknown";
      if (type === "missed") {
        const snapshot = parseMissedSnapshot(params.data ?? params);
        if (snapshot) {
          this.lastSeq = snapshot.seq;
          this.emit("missed", snapshot);
          return;
        }
      }
      const data = isRecordValue(params.data) ? params.data : {};
      const seq = typeof params.seq === "number" && Number.isFinite(params.seq) ? Math.floor(params.seq) : null;
      if (seq !== null && seq <= this.lastSeq) return;
      const terminal = typeof params.terminal === "string" ? params.terminal : (typeof data.address === "string" ? data.address : null);
      if (seq !== null) this.lastSeq = seq;
      this.emit("event", { type, terminal, data, seq } satisfies HcEventNotification);
      return;
    }
    this.emit("notification", { method, params });
  }
}
