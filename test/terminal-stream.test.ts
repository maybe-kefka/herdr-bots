import assert from "node:assert/strict";
import test from "node:test";
import {
  decodeBase64Bytes, EMPTY_MOUSE_TRACKING_STATE, encodeBytesBase64, encodeUtf8Base64,
  filterMouseTrackingBytes, filterMouseTrackingText, MOUSE_TRACKING_MODES, splitUtf8Text,
  type MouseTrackingFilterState,
} from "@herdr-bots/board-ui/shared/lib/terminal-stream";

function encode(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

function decode(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes);
}

function splitFilter(text: string, splits: number[]): { output: string; state: MouseTrackingFilterState } {
  const bytes = encode(text);
  let state = EMPTY_MOUSE_TRACKING_STATE;
  const chunks: Uint8Array[] = [];
  let start = 0;
  for (const split of [...splits, bytes.length]) {
    if (split < start) continue;
    const result = filterMouseTrackingBytes(state, bytes.subarray(start, split));
    state = result.state;
    chunks.push(result.bytes);
    start = split;
  }
  return { output: decode(Buffer.concat(chunks.map(chunk => Buffer.from(chunk)))), state };
}

test("mouse tracking enable sequences are stripped for each tracked mode", () => {
  for (const mode of MOUSE_TRACKING_MODES) {
    const input = `before\x1b[?${mode}h after`;
    const text = filterMouseTrackingText(EMPTY_MOUSE_TRACKING_STATE, input);
    assert.equal(text.text, "before after");
    assert.deepEqual(text.state.pending, []);
  }
  const plain = filterMouseTrackingText(EMPTY_MOUSE_TRACKING_STATE, "hello 世界\r\n");
  assert.equal(plain.text, "hello 世界\r\n");
});

test("combined DECSET parameters drop only mouse modes and keep other private modes", () => {
  const onlyMouse = filterMouseTrackingText(EMPTY_MOUSE_TRACKING_STATE, "\x1b[?1000;1002;1006hX");
  assert.equal(onlyMouse.text, "X");
  const mixed = filterMouseTrackingText(EMPTY_MOUSE_TRACKING_STATE, "\x1b[?1000;25;1006;1049hX");
  assert.equal(mixed.text, "\x1b[?25;1049hX");
  // Disable sequences stay intact, as do non-mouse enables and normal CSI sequences.
  const preserved = filterMouseTrackingText(EMPTY_MOUSE_TRACKING_STATE, "\x1b[?1000l\x1b[?25h\x1b[31m\x1b[>0c");
  assert.equal(preserved.text, "\x1b[?1000l\x1b[?25h\x1b[31m\x1b[>0c");
});

test("mouse tracking sequences split across arbitrary chunk boundaries are still filtered", () => {
  const raw = "A\x1b[?9h\x1b[?1000;1006hB\x1b[?1016hC\x1b[?25hD";
  for (let split = 1; split < raw.length; split += 1) {
    const result = splitFilter(raw, [split]);
    assert.equal(result.output, "ABC\x1b[?25hD", `split at byte ${split}`);
    assert.deepEqual(result.state.pending, [], `split at byte ${split} leaves no pending state`);
  }
  const byteByByte = splitFilter(raw, Array.from({ length: raw.length - 1 }, (_, index) => index + 1));
  assert.equal(byteByByte.output, "ABC\x1b[?25hD");
  assert.deepEqual(byteByByte.state.pending, []);

  // Hold incomplete prefixes until the next chunk resolves them.
  const openState = filterMouseTrackingText(EMPTY_MOUSE_TRACKING_STATE, "x\x1b[?10");
  assert.equal(openState.text, "x");
  assert.deepEqual(openState.state.pending, [0x1b, 0x5b, 0x3f, 0x31, 0x30]);
  const closed = filterMouseTrackingText(openState.state, "00;25hY");
  assert.equal(closed.text, "\x1b[?25hY");
  assert.deepEqual(closed.state.pending, []);
});

test("split UTF-8 bytes survive byte-level mouse filtering losslessly", () => {
  const bytes = encode("前\x1b[?1000h中文字符\x1b[0m后");
  let state = EMPTY_MOUSE_TRACKING_STATE;
  const out: Uint8Array[] = [];
  for (let index = 0; index < bytes.length; index += 1) {
    const result = filterMouseTrackingBytes(state, bytes.subarray(index, index + 1));
    state = result.state;
    out.push(result.bytes);
  }
  assert.equal(decode(Buffer.concat(out.map(chunk => Buffer.from(chunk)))), "前中文字符\x1b[0m后");
  assert.deepEqual(state.pending, []);
});

test("base64 helpers round-trip UTF-8 and binary payloads", () => {
  const text = "hello 世界 \x1b[A\n";
  const encoded = encodeUtf8Base64(text);
  assert.equal(Buffer.from(encoded, "base64").toString("utf8"), text);
  assert.equal(new TextDecoder().decode(decodeBase64Bytes(encoded)), text);
  const binary = Uint8Array.from([0, 1, 2, 0x1c, 0xfe, 0xff]);
  assert.deepEqual(decodeBase64Bytes(encodeBytesBase64(binary)), binary);
  const large = new Uint8Array(70_000).fill(0x61);
  assert.equal(decodeBase64Bytes(encodeBytesBase64(large)).length, 70_000);
});

test("oversized unterminated DECSET sequences flush instead of growing pending state without bound", () => {
  const huge = `\x1b[?${"1".repeat(600)}`;
  const result = filterMouseTrackingText(EMPTY_MOUSE_TRACKING_STATE, huge);
  assert.ok(result.state.pending.length <= 512, `pending must stay bounded, got ${result.state.pending.length}`);
  assert.equal(result.text, huge, "oversized abnormal prefix is passed through unchanged");
  assert.deepEqual(result.state.pending, []);
  // A normal sequence after an oversized flush still filters correctly.
  const next = filterMouseTrackingText(result.state, "\x1b[?1000;1006hok");
  assert.equal(next.text, "ok");
});

test("splitUtf8Text slices large text into <=64 KiB UTF-8 chunks without breaking characters", () => {
  const text = `${"a".repeat(40_000)}你好世界${"b".repeat(40_000)}\u{1f642}`;
  const chunks = splitUtf8Text(text);
  assert.ok(chunks.length >= 2);
  assert.equal(chunks.join(""), text);
  for (const chunk of chunks) {
    assert.ok(new TextEncoder().encode(chunk).length <= 64 * 1024);
  }
  const tiny = splitUtf8Text("aé你🙂b", 4);
  assert.equal(tiny.join(""), "aé你🙂b");
  for (const chunk of tiny) {
    const bytes = new TextEncoder().encode(chunk).length;
    assert.ok(bytes <= 4 || [...chunk].length === 1, `chunk ${JSON.stringify(chunk)} (${bytes} bytes)`);
  }
  assert.deepEqual(splitUtf8Text(""), []);
  assert.throws(() => splitUtf8Text("x", 2), RangeError);
});
