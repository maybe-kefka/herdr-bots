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
