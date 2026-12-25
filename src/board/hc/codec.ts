// hc connect 帧编解码与尺寸/额度负载。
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
