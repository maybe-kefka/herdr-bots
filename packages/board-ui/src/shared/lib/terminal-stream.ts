export const MOUSE_TRACKING_MODES: readonly number[] = [9, 1000, 1002, 1003, 1006, 1015, 1016];
const MOUSE_TRACKING_SET = new Set(MOUSE_TRACKING_MODES);

const ESC = 0x1b;
const LEFT_BRACKET = 0x5b;
const QUESTION = 0x3f;
const SEMICOLON = 0x3b;
const ENABLE = 0x68;
const MAX_PENDING = 512;

export interface MouseTrackingFilterState {
  readonly pending: readonly number[];
}

export const EMPTY_MOUSE_TRACKING_STATE: MouseTrackingFilterState = { pending: [] };

export interface FilteredBytes {
  state: MouseTrackingFilterState;
  bytes: Uint8Array;
}

export interface FilteredText {
  state: MouseTrackingFilterState;
  text: string;
}

function codesToText(codes: readonly number[]): string {
  let result = "";
  const chunkSize = 8192;
  for (let index = 0; index < codes.length; index += chunkSize) {
    result += String.fromCharCode(...codes.slice(index, index + chunkSize));
  }
  return result;
}

function textToCodes(text: string): number[] {
  const codes = new Array<number>(text.length);
  for (let index = 0; index < text.length; index += 1) codes[index] = text.charCodeAt(index);
  return codes;
}

function isDigit(code: number): boolean {
  return code >= 0x30 && code <= 0x39;
}

function scan(codes: readonly number[]): { output: number[]; pending: number[] } {
  const output: number[] = [];
  const length = codes.length;
  let index = 0;
  while (index < length) {
    const code = codes[index];
    if (code !== ESC) {
      output.push(code);
      index += 1;
      continue;
    }
    if (index + 1 >= length) return { output, pending: codes.slice(index) };
    if (codes[index + 1] !== LEFT_BRACKET) {
      output.push(code);
      index += 1;
      continue;
    }
    if (index + 2 >= length) return { output, pending: codes.slice(index) };
    if (codes[index + 2] !== QUESTION) {
      output.push(code);
      index += 1;
      continue;
    }
    let cursor = index + 3;
    let overflowed = false;
    while (cursor < length) {
      const current = codes[cursor];
      if (isDigit(current) || current === SEMICOLON) {
        cursor += 1;
        if (cursor - index > MAX_PENDING) {
          overflowed = true;
          break;
        }
        continue;
      }
      break;
    }
    if (overflowed) {
      for (let copy = index; copy < cursor; copy += 1) output.push(codes[copy]);
      index = cursor;
      continue;
    }
    if (cursor >= length) return { output, pending: codes.slice(index) };
    const final = codes[cursor];
    if (final === ENABLE) {
      const rawParams = codesToText(codes.slice(index + 3, cursor));
      const parts = rawParams.split(";");
      if (parts.length > 0 && parts.every(part => /^\d+$/.test(part))) {
        const numbers = parts.map(part => Number(part));
        const kept = numbers.filter(number => !MOUSE_TRACKING_SET.has(number));
        if (kept.length !== numbers.length) {
          if (kept.length > 0) {
            const rewritten = `${kept.join(";")}h`;
            output.push(ESC, LEFT_BRACKET, QUESTION);
            for (let charIndex = 0; charIndex < rewritten.length; charIndex += 1) {
              output.push(rewritten.charCodeAt(charIndex));
            }
          }
          index = cursor + 1;
          continue;
        }
      }
    }
    for (let copy = index; copy <= cursor; copy += 1) output.push(codes[copy]);
    index = cursor + 1;
  }
  return { output, pending: [] };
}

export function filterMouseTrackingBytes(state: MouseTrackingFilterState, input: Uint8Array): FilteredBytes {
  const combined = new Array<number>(state.pending.length + input.length);
  for (let index = 0; index < state.pending.length; index += 1) combined[index] = state.pending[index];
  for (let index = 0; index < input.length; index += 1) combined[state.pending.length + index] = input[index];
  const scanned = scan(combined);
  return {
    state: scanned.pending.length > 0 ? { pending: scanned.pending } : EMPTY_MOUSE_TRACKING_STATE,
    bytes: Uint8Array.from(scanned.output),
  };
}

export function filterMouseTrackingText(state: MouseTrackingFilterState, input: string): FilteredText {
  const combined = [...state.pending, ...textToCodes(input)];
  const scanned = scan(combined);
  return {
    state: scanned.pending.length > 0 ? { pending: scanned.pending } : EMPTY_MOUSE_TRACKING_STATE,
    text: codesToText(scanned.output),
  };
}

export function encodeBytesBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
  }
  return btoa(binary);
}

export function encodeUtf8Base64(text: string): string {
  return encodeBytesBase64(new TextEncoder().encode(text));
}

export function decodeBase64Bytes(data: string): Uint8Array {
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

export function splitUtf8Text(text: string, maxBytes = 64 * 1024): string[] {
  if (!text) return [];
  if (!Number.isInteger(maxBytes) || maxBytes < 4) throw new RangeError(`Invalid UTF-8 chunk size: ${String(maxBytes)}`);
  const encoder = new TextEncoder();
  const chunks: string[] = [];
  let current = "";
  let currentBytes = 0;
  for (const character of text) {
    const size = encoder.encode(character).length;
    if (size > maxBytes) {
      if (current) { chunks.push(current); current = ""; currentBytes = 0; }
      chunks.push(character);
      continue;
    }
    if (current && currentBytes + size > maxBytes) {
      chunks.push(current);
      current = "";
      currentBytes = 0;
    }
    current += character;
    currentBytes += size;
  }
  if (current) chunks.push(current);
  return chunks;
}
