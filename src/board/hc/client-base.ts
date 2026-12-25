import { EventEmitter } from "node:events";
import type { ChildProcess } from "node:child_process";
import { StringDecoder } from "node:string_decoder";
import { createHcFrameDecoder, encodeHcFrame, type HcFrame } from "./codec.js";
import { HcRequestError, HcRpcError, HcUnsupportedError, describeRpcError, errorFromUnknown } from "./errors.js";
import { isRecordValue } from "./client-parse.js";
import type { HcClientAttachSession } from "./client-attach.js";
import type { ConnectWaiter, HcEventSnapshot, HcFramedClientOptions, PendingRpc } from "./types.js";

// hc connect 客户端的连接状态、帧解析与低层传输。
export abstract class HcFramedClientBase extends EventEmitter {
  protected readonly env: NodeJS.ProcessEnv;
  protected readonly command: string;
  protected readonly handshakeTimeoutMs: number;
  protected readonly requestTimeoutMs: number;
  protected readonly reconnectMinMs: number;
  protected readonly reconnectMaxMs: number;
  protected readonly detachWaitMs: number;
  protected readonly killGraceMs: number;
  protected readonly killWaitMs: number;
  protected state: "idle" | "connecting" | "subscribed" | "reconnecting" | "closed" = "idle";
  protected stopped = false;
  protected everSubscribed = false;
  protected childProc: ChildProcess | null = null;
  protected decoder = createHcFrameDecoder();
  protected lineBuffer = Buffer.alloc(0);
  protected stderrTail = "";
  protected framed = false;
  protected channelZeroText = "";
  protected channelZeroDecoder = new StringDecoder("utf8");
  protected eventText = "";
  protected eventDecoder = new StringDecoder("utf8");
  protected eventsChannel: number | null = null;
  protected lastSeq = 0;
  protected nextId = 1;
  protected helloId = 0;
  protected helloReject: ((error: Error) => void) | null = null;
  protected helloResolve: (() => void) | null = null;
  protected handshakeTimer: NodeJS.Timeout | null = null;
  protected readonly pending = new Map<number, PendingRpc>();
  protected readonly abandonedAttachIds = new Set<number>();
  protected readonly orphanedChannels = new Set<number>();
  protected readonly attachSessions = new Map<number, HcClientAttachSession>();
  protected readonly connectWaiters = new Set<ConnectWaiter>();
  protected reconnectTimer: NodeJS.Timeout | null = null;
  protected reconnectAttempts = 0;
  protected reconnectPromise: Promise<void> | null = null;
  protected closePromise: Promise<void> | null = null;
  protected stdoutListener: ((chunk: Buffer) => void) | null = null;
  protected stderrListener: ((chunk: Buffer) => void) | null = null;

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

  protected abstract handleFrame(frame: HcFrame): void;
  protected abstract handleRpcResponse(message: Record<string, unknown>): void;
  protected abstract handleNotification(method: string, rawParams: unknown): void;
  protected abstract handleChildError(error: Error): void;
  protected abstract handleChildExit(code: number | null, signal: NodeJS.Signals | null): void;
  protected abstract disposeCurrentChild(): void;

  protected readonly boundChildError = (error: Error): void => this.handleChildError(error);
  protected readonly boundChildExit = (code: number | null, signal: NodeJS.Signals | null): void => this.handleChildExit(code, signal);

  protected writeRaw(line: string): boolean {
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

  protected armHandshakeTimer(timeoutMs: number, message: string): void {
    this.clearHandshakeTimer();
    this.handshakeTimer = setTimeout(() => {
      this.handshakeTimer = null;
      this.failHello(new Error(message));
    }, timeoutMs);
    this.handshakeTimer.unref?.();
  }

  protected clearHandshakeTimer(): void {
    if (!this.handshakeTimer) return;
    clearTimeout(this.handshakeTimer);
    this.handshakeTimer = null;
  }

  protected clearReconnectTimer(): void {
    if (!this.reconnectTimer) return;
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
  }

  protected failHello(error: Error): void {
    const reject = this.helloReject;
    this.helloReject = null;
    this.helloResolve = null;
    this.clearHandshakeTimer();
    if (!reject) return;
    reject(error);
  }

  protected resolveHello(): void {
    const resolve = this.helloResolve;
    this.helloReject = null;
    this.helloResolve = null;
    this.clearHandshakeTimer();
    resolve?.();
  }

  protected failPending(error: Error): void {
    const rejected = error instanceof HcRequestError ? error : new HcRequestError(error.message, "unknown");
    for (const [id, entry] of [...this.pending]) {
      this.pending.delete(id);
      clearTimeout(entry.timer);
      entry.cleanup?.();
      entry.reject(rejected);
    }
  }

  protected failConnectWaiters(error: Error): void {
    for (const waiter of [...this.connectWaiters]) waiter.reject(error);
    this.connectWaiters.clear();
  }

  protected resolveConnectWaiters(): void {
    for (const waiter of [...this.connectWaiters]) waiter.resolve();
    this.connectWaiters.clear();
  }

  protected failInitialSubscribe(error: Error): void {
    this.failPending(error);
    this.failConnectWaiters(error);
    this.disposeCurrentChild();
  }

  protected handleStdout(chunk: Buffer): void {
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

  protected handleHelloLine(line: string): void {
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

  protected handleFramedChunk(chunk: Buffer): void {
    for (const frame of this.decoder.push(chunk)) this.handleFrame(frame);
  }

  protected consumeJsonLines(payload: Buffer, field: "channelZeroText" | "eventText"): void {
    if (field === "eventText") {
      this.eventText += this.eventDecoder.write(payload);
    } else {
      this.channelZeroText += this.channelZeroDecoder.write(payload);
    }
    this.drainJsonLines(field);
  }

  protected drainJsonLines(field: "channelZeroText" | "eventText"): void {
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

  protected handleJsonMessage(text: string): void {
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
}
