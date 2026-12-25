import type { HcFrame } from "./codec.js";
import { HC_FRAME_CLOSE, HC_FRAME_CREDIT, HC_FRAME_DATA, encodeCreditPayload } from "./codec.js";
import { StringDecoder } from "node:string_decoder";
import { HcRequestError, HcRpcError, describeRpcError, errorFromUnknown } from "./errors.js";
import { isRecordValue, parseAttachBroadcast, parseMissedSnapshot, parseSubscribeSnapshot } from "./client-parse.js";
import { HcClientAttachSession } from "./client-attach.js";
import { HcFramedClientConnection } from "./client-connection.js";
import type { HcAttachClient, HcAttachRequest, HcClientAttachOptions, HcEventNotification, HcEventSnapshot, PendingRpc } from "./types.js";

// hc framed JSON-RPC 客户端：事件订阅、RPC 请求与终端 attach 会话。
export class HcFramedClient extends HcFramedClientConnection implements HcAttachClient {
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

  protected handleFrame(frame: HcFrame): void {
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

  protected handleRpcResponse(message: Record<string, unknown>): void {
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

  protected handleNotification(method: string, rawParams: unknown): void {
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
