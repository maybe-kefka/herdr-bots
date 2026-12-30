import { EventEmitter } from "node:events";
import { HC_FRAME_CLOSE, HC_FRAME_CREDIT, HC_FRAME_DATA, HC_FRAME_RESIZE, decodeResizePayload, encodeCreditPayload, encodeResizePayload, type HcFrame } from "./codec.js";
import { errorFromUnknown } from "./errors.js";
import type { HcAttachClient, HcAttachResult, QueuedEvent } from "./types.js";

export class HcClientAttachSession extends EventEmitter {
  readonly channel: number;
  readonly cols: number;
  readonly rows: number;
  readonly resizeNotifications: boolean;
  readonly automaticInput: boolean;
  readonly terminal: Record<string, unknown> | null;
  private readonly client: HcAttachClient;
  private detached = false;
  private remoteClosed = false;
  private transportClosed = false;
  private readonly queued: QueuedEvent[] = [];
  private flushScheduled = false;

  constructor(client: HcAttachClient, channel: number, result: Omit<HcAttachResult, "channel">) {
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
