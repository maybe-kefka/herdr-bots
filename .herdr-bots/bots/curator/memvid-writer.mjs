import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { closeSync, existsSync, mkdirSync, openSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { embed, hasEmbedding, MODEL, MODEL_TAG } from "./embeddings.mjs";
import { MAX_BODY_CHARS, memoryStores, memvidEnv, missingFrame } from "./memory-stores.mjs";

const kinds = {
  case: ["troubleshooting", "case"],
  decision: ["decisions", "decision"],
  evicted: ["evicted-l1", "rule"],
};
const WRITE_TIMEOUT_MS = 10_000;
const NUDGE_DELAY_MS = 500;
const CORRECTION_BOOST = "2.0";
const LOCK_TIMEOUT_MS = 2000;
const writeFlags = ["--lock-timeout", String(LOCK_TIMEOUT_MS)];

function bodyText(value) {
  const body = value.trim();
  if (!body || body.includes("\0") || [...body].length > MAX_BODY_CHARS) {
    throw new Error(`Expected 1 to ${MAX_BODY_CHARS} characters of text.`);
  }
  return body;
}

function isSafeSingleLine(value) {
  return value.trim().length > 0 && !/[\r\n\0]/.test(value) && !value.startsWith("-");
}

export function storeOperation(home, input) {
  if ((input.layer === "bot") !== (input.bot !== undefined)) throw new Error("Specify bot only for a private store.");
  const [store] = memoryStores(home, input);
  if (input.action === "verify") return { ...input, store };
  if (input.action === "correct") {
    if (!isSafeSingleLine(input.source) || (input.topics !== undefined && !isSafeSingleLine(input.topics))) {
      throw new Error("Invalid source or topics.");
    }
    return { ...input, store, body: bodyText(input.statement) };
  }
  if (input.action === "delete") {
    if (!/^mv2:\/\/[\w-]+(?:\/[\w-]+)+$/.test(input.uri)) throw new Error("Invalid URI for deletion.");
    return { ...input, store };
  }
  const match = /^mv2:\/\/(case|decision|evicted)\/[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.exec(input.uri);
  if (!match) throw new Error("Invalid case, decision or evicted rule URI.");
  const [track, kind] = kinds[match[1]];
  const { title, source, scope, confidence, verifiedAt } = input;
  if (![title, source, scope].every(isSafeSingleLine)) throw new Error("Invalid provenance or title.");
  if (!/^\d{4}-\d\d-\d\d$/.test(verifiedAt) || !Number.isFinite(Date.parse(verifiedAt)) ||
      new Date(verifiedAt).toISOString().slice(0, 10) !== verifiedAt) throw new Error("Expected a valid verification date.");
  const body = bodyText(input.body);
  const tags = { source, scope, confidence, verified_at: verifiedAt };
  if (store.bot) tags.bot = store.bot;
  return { ...input, store, body, tags, track, kind };
}

function memvid(file, action, { args = [], body, missingUri } = {}) {
  const json = action !== "create" && action !== "nudge";
  const result = spawnSync("memvid", [action, file, ...(json ? ["--json"] : []), ...args], {
    input: body, encoding: "utf8", timeout: WRITE_TIMEOUT_MS, env: memvidEnv(),
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    if (missingUri && missingFrame(result.stderr, missingUri)) return null;
    throw new Error(`memvid ${action} failed (exit ${result.status ?? result.signal}).`);
  }
  if (json) return JSON.parse(result.stdout);
}

function ingest({ file, body, args }, vector) {
  args.push("--no-auto-tag", "--no-extract-dates", "--no-extract-triplets", "--no-enrich", "--raw", "--dedup",
    "--update-existing", "--no-embedding", ...writeFlags);
  // memvid 2.0.140 can inherit the previous frame's vector on an update without one.
  args.push("--tag", `${MODEL_TAG}=${vector ? MODEL : "missing"}`);
  const path = join(dirname(file), `.embedding-${randomUUID()}.json`);
  const fd = vector ? openSync(path, "wx", 0o600) : null;
  try {
    if (fd !== null) {
      writeFileSync(fd, JSON.stringify(vector));
      args.push("--embedding-vec", path);
    }
    const result = memvid(file, "put", { args, body });
    if (result.ingested !== 1 || result.capacity_reached || (vector && result.embedded_documents !== 1)) {
      throw new Error("memvid put did not ingest the case or its embedding.");
    }
  } finally {
    if (fd !== null) {
      closeSync(fd);
      rmSync(path, { force: true });
    }
  }
}

function put({ store, uri, body, title, track, kind, tags }) {
  const file = store.file;
  const current = memvid(file, "view", { args: ["--uri", uri, "--page-size", String(MAX_BODY_CHARS)], missingUri: uri });
  const frame = current?.frame;
  const same = frame?.status === "active" && frame.uri === uri && frame.title === title && frame.track === track &&
    frame.kind === kind && current.content === body && Object.entries(tags).every(([k, v]) => frame.extra_metadata?.[k] === v);
  if (same && hasEmbedding(frame)) return { uri, unchanged: true };
  const vector = embed("document", body);
  if (same && !vector) return { uri, unchanged: true };
  const args = ["--uri", uri, "--title", title, "--track", track, "--kind", kind,
    ...Object.entries(tags).flatMap(([key, value]) => ["--tag", `${key}=${value}`])];
  ingest({ file, args, body }, vector);
  return { uri, unchanged: false };
}

function correct({ store, body, source, topics }) {
  const args = ["--source", source, "--boost", CORRECTION_BOOST, ...writeFlags];
  if (topics) args.push("--topics", topics);
  args.push("--", body);
  const result = memvid(store.file, "correct", { args });
  if (result.type !== "correction") throw new Error("memvid correct failed.");
  // 2.0.140 reports a sequence number as frame_id. Resolve the generated URI and verify ownership.
  const [recent] = memvid(store.file, "timeline", { args: ["--reverse", "--limit", "1"] });
  if (!recent?.uri?.startsWith("mv2://correction/")) throw new Error("Missing correction URI.");
  const { frame } = memvid(store.file, "view", { args: ["--uri", recent.uri] });
  if (frame.uri !== recent.uri || frame.extra_metadata?.["memvid.correction.source"] !== source ||
      !frame.search_text?.startsWith(body + "\ntitle: ")) throw new Error("Correction mismatch.");
  const vector = embed("document", body);
  if (vector) {
    // correct generates the URI but cannot take an external vector. Update that same
    // frame with the original correction metadata, including its boost and topics.
    // put accepts only key=value tags. Keep the free-form topics as searchable labels.
    const labels = new Set([...(frame.tags ?? []), ...(frame.labels ?? [])]);
    const fields = ["--uri", frame.uri, "--title", frame.title,
      ...Array.from(labels, label => `--label=${label}`),
      ...Object.entries(frame.extra_metadata).flatMap(([key, value]) => ["--tag", `${key}=${value}`])];
    ingest({ file: store.file, args: fields, body }, vector);
  }
  return { uri: recent.uri };
}

function remove({ store, uri }) {
  const result = memvid(store.file, "delete", { args: ["--uri", uri, "--yes", ...writeFlags] });
  if (result.status !== "deleted") throw new Error("memvid delete failed.");
  return { uri };
}

async function checkWriter(file) {
  let { locked } = memvid(file, "who");
  if (locked === true) {
    memvid(file, "nudge");
    await delay(NUDGE_DELAY_MS);
    locked = memvid(file, "who").locked;
  }
  if (locked !== false) throw new Error("Active memvid writer or unknown lock state.");
}

export async function writeStore(home, operation) {
  const { action } = operation;
  const [{ file, layer, bot }] = memoryStores(home, operation);
  if (!existsSync(file)) {
    if (action === "verify" || action === "delete") throw new Error("Memory store not initialized.");
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    memvid(file, "create", { args: ["--no-vector"] });
  }
  await checkWriter(file);
  // Revalidate after a possible nudge before opening the store for mutation.
  memoryStores(home, operation);
  let result;
  if (action === "put") result = put(operation);
  if (action === "correct") result = correct(operation);
  if (action === "delete") result = remove(operation);
  const verification = memvid(file, "verify");
  if (verification.overall_status !== "passed") throw new Error("memvid verify failed.");
  return { action, layer, bot, ...result, verified: true };
}
