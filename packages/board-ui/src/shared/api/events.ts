import { isRecord } from "@herdr-bots/protocol/types";

export interface BoardHandshakeFields {
  readonly protocolMajor?: unknown;
  readonly capabilities?: unknown;
}

// Health responses and SSE ready frames carry the same protocol handshake fields.
export function readBoardHandshake(data: unknown): BoardHandshakeFields {
  if (!isRecord(data)) return {};
  return {
    ...(data.protocolMajor !== undefined ? { protocolMajor: data.protocolMajor } : {}),
    ...(data.capabilities !== undefined ? { capabilities: data.capabilities } : {}),
  };
}

// One parser per connection. Discard an incomplete frame if the connection ends.
function eventParser(emit: (name: string, data: string) => void) {
  const decoder = new TextDecoder();
  let pending = "";
  let trailingCR = false;
  let name = "";
  let data: string[] = [];

  function line(text: string) {
    if (!text) {
      if (data.length) emit(name || "message", data.join("\n"));
      name = "";
      data = [];
      return;
    }
    const colon = text.indexOf(":");
    const field = colon < 0 ? text : text.slice(0, colon);
    const value = colon < 0 ? "" : text.slice(colon + 1).replace(/^ /, "");
    if (field === "event") name = value;
    if (field === "data") data.push(value);
  }

  return (bytes: Uint8Array) => {
    let chunk = decoder.decode(bytes, { stream: true });
    if (!chunk) return;
    if (trailingCR && chunk.startsWith("\n")) chunk = chunk.slice(1);
    trailingCR = chunk.endsWith("\r");
    const lines = (pending + chunk).split(/\r\n|\r|\n/);
    pending = lines.pop() ?? "";
    for (const text of lines) line(text);
  };
}

export class FetchEvents {
  readonly url: string;
  readyState = 0;
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  private readonly listeners = new Map<string, Set<(event: Event) => void>>();
  private readonly controller = new AbortController();
  private reconnect?: ReturnType<typeof setTimeout>;
  private reader?: ReadableStreamDefaultReader<Uint8Array>;

  constructor(url: string, open: (signal: AbortSignal) => Promise<Response>) {
    this.url = url;
    void this.connect(open);
  }

  addEventListener(type: string, listener: (event: Event) => void) {
    const listeners = this.listeners.get(type) ?? new Set();
    listeners.add(listener);
    this.listeners.set(type, listeners);
  }

  close() {
    this.readyState = 2;
    clearTimeout(this.reconnect);
    this.controller.abort();
    void this.reader?.cancel().catch(() => {});
    this.listeners.clear();
    this.onopen = this.onerror = null;
  }

  private async connect(open: (signal: AbortSignal) => Promise<Response>) {
    const { signal } = this.controller;
    let retry = true;
    try {
      const response = await open(signal);
      if (signal.aborted || !response.ok || !response.body ||
          response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "text/event-stream") {
        retry = response.status === 429 || response.status >= 500;
        await response.body?.cancel();
        return;
      }
      this.reader = response.body.getReader();
      const feed = eventParser((name, data) => {
        const event = Object.assign(new Event(name), { data });
        for (const listener of this.listeners.get(name) ?? []) listener(event);
      });
      this.readyState = 1;
      this.onopen?.();
      while (!signal.aborted) {
        const { done, value } = await this.reader.read();
        if (done) break;
        feed(value);
      }
    } catch {
      // A failed fetch and a dropped connection both report through onerror.
    } finally {
      this.reader?.releaseLock();
      this.reader = undefined;
      if (!signal.aborted) {
        this.readyState = retry ? 0 : 2;
        if (retry) this.reconnect = setTimeout(() => void this.connect(open), 3000);
        this.onerror?.();
      }
    }
  }
}
