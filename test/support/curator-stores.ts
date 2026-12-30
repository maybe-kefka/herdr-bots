import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TestContext } from "node:test";

const root = join(import.meta.dirname, "../..");
const scripts = join(root, "skills/herdr-bots/scripts");
const preload = new URL("./curator-processes.mjs", import.meta.url).href;

// Windows can require elevated privileges for file symlinks. Both link types must be rejected.
export function aliasFile(target: string, path: string) {
  try {
    symlinkSync(target, path);
  } catch (error) {
    if (process.platform !== "win32" || !(error instanceof Error) || !("code" in error) || error.code !== "EPERM") throw error;
    linkSync(target, path);
  }
}

export function workspace(t: TestContext) {
  const home = mkdtempSync(join(tmpdir(), "hb curator-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const meta = join(home, ".herdr-bots");
  mkdirSync(meta);
  cpSync(join(root, ".herdr-bots/bots/curator"), join(meta, "bots/curator"), { recursive: true });
  const env = {
    SystemRoot: process.env.SystemRoot,
    HOME: home, USERPROFILE: home, PATH: home, CURATOR_TEST_BIN: home,
    BOTS_BOARD_PORT: process.env.BOTS_BOARD_PORT ?? "0",
    HERDR_MEMORY_NO_EMBED: "1",
    // Verify that even an online parent cannot enable memvid telemetry or model downloads.
    MEMVID_OFFLINE: "0", MEMVID_TELEMETRY: "1",
  };
  type Invocation = { overrides: NodeJS.ProcessEnv, status: number, input?: string };
  function invoke(args: string[], { overrides, status, input }: Invocation) {
    const cli = join(scripts, args[0] === "task" ? "board.mjs" : "bots.mjs");
    const result = spawnSync(process.execPath, ["--import", preload, cli, ...args, "--home", home, "--json"], {
      encoding: "utf8", cwd: home, timeout: 15_000, input, env: { ...env, ...overrides },
    });
    assert.equal(result.status, status, result.stderr + result.stdout);
    return JSON.parse(result.stdout);
  }
  function json(args: string[], overrides: NodeJS.ProcessEnv = {}, status = 0) {
    return invoke(args, { overrides, status });
  }
  function run(input: object, overrides: NodeJS.ProcessEnv = {}, status = 0) {
    return json(["tools", "run", "memory-search", "--bot", "curator", "--mode", "ro",
      "--input", JSON.stringify(input)], overrides, status);
  }
  return { home, meta, json, invoke, memory: join(meta, "runtime/memory"), run };
}

export const uri = "mv2://case/shared-address";

export function stores(t: TestContext) {
  const fixture = workspace(t);
  const { home, memory } = fixture;
  mkdirSync(join(memory, "bots"), { recursive: true });
  function seed(name: string, frames: object[]) {
    writeFileSync(join(memory, name + ".mv2"), JSON.stringify(frames));
  }
  seed("repo", [{ uri, text: "shared", score: 1, timestamp: 200 }]);
  seed("bots/alpha", [{ uri, text: "private alpha", score: 2, timestamp: 100 }]);
  seed("bots/beta", [{ uri, text: "private beta", score: 3, timestamp: 300 }]);

  // Model the memvid 2.0.140 CLI at the process boundary. Keep PATH local to the fixture.
  writeFileSync(join(home, "memvid.cjs"), `const fs = require("node:fs");
const [action, file, ...args] = process.argv.slice(2);
fs.appendFileSync("calls", JSON.stringify([action, file, ...args]) + "\\n");
if (process.env.MEMVID_OFFLINE !== "1" || process.env.MEMVID_TELEMETRY !== "0") process.exit(4);
const frames = JSON.parse(fs.readFileSync(file, "utf8"));
const indexed = frame => frame.text + "\\ntitle: indexed\\nuri: " + frame.uri;
if (!args.includes("--json")) process.exit(2);
const get = name => args[args.indexOf("--" + name) + 1];
if (action === "find") {
  if (get("mode") !== "lex") process.exit(3);
  console.log(JSON.stringify({
    metadata: { engine: "tantivy", elapsed_ms: 1 },
    hits: frames.filter(frame => frame.score).map(frame => ({ ...frame, text: indexed(frame) })),
  }));
} else if (action === "vec-search") {
  if (process.env.BROKEN_INDEX) process.exit(1);
  const query = args.find(a => a.startsWith("--vector=")).slice(9).split(",").map(Number);
  const hits = frames.flatMap(({ vector }, frame_id) => vector ? [{ frame_id,
    distance: Math.hypot(...vector.map((n, i) => n - query[i])), preview: "truncated preview" }] : []);
  console.log(JSON.stringify(hits.sort((a,b) => a.distance - b.distance).slice(0, Number(get("limit")))));
} else if (action === "view") {
  const uri = get("uri");
  const frame = args.includes("--frame-id") ? frames[Number(get("frame-id"))] : frames.find(f => f.uri === uri);
  if (!frame) {
    if (process.env.VIEW_ERROR) {
      console.error(process.env.VIEW_ERROR);
      process.exit(1);
    }
    console.error('ERROR Error while loading searcher after commit was detected. OpenReadError(FileDoesNotExist("meta.json"))');
    console.error("Frame with uri '" + uri + "' was not found");
    if (uri.endsWith("/broken")) console.error("Unreadable index");
    process.exit(1);
  }
  const size = args.includes("--page-size") ? Number(args[args.indexOf("--page-size") + 1]) : 1200;
  console.log(JSON.stringify({ frame: { id: frames.indexOf(frame), uri: frame.uri, status: frame.status ?? "active",
    title: frame.title, timestamp: frame.timestamp, kind: frame.kind, track: frame.track, tags: frame.topics, labels: frame.labels,
    extra_metadata: frame.tags, search_text: indexed(frame) },
    content: frame.text.slice(0, size) }));
} else if (action === "who") {
  console.log(JSON.stringify({ locked: false }));
} else if (action === "verify") {
  console.log(JSON.stringify({ overall_status: "passed" }));
} else if (action === "put") {
  const uri = get("uri");
  const tags = Object.fromEntries(args.flatMap((a,i) => a === "--tag" ? [args[i+1].split("=")] : []));
  const old = frames.findIndex(f => f.uri === uri);
  if (args.some(a => a.startsWith("--tag=") && !a.slice(6).includes("="))) process.exit(2);
  const labels = args.filter(a => a.startsWith("--label=")).map(a => a.slice(8));
  const frame = { uri, tags, labels, text: fs.readFileSync(0, "utf8"), title: get("title"),
    track: get("track"), kind: get("kind"), vector: frames[old]?.vector };
  if (args.includes("--embedding-vec")) {
    const path = get("embedding-vec");
    if (process.platform !== "win32" && (fs.statSync(path).mode & 0o077) !== 0) process.exit(2);
    if (process.env.FAIL_INGEST) process.exit(2);
    frame.vector = JSON.parse(fs.readFileSync(path, "utf8"));
    tags["memvid.embedding.dimension"] = String(frame.vector.length);
  }
  frames[old < 0 ? frames.length : old] = frame;
  fs.writeFileSync(file, JSON.stringify(frames));
  console.log(JSON.stringify({ ingested: 1, embedded_documents: Number(args.includes("--embedding-vec")) }));
} else if (action === "correct") {
  const uri = "mv2://correction/one";
  const text = args.at(-1);
  frames.push({ uri, text, title: "Correction: " + text, topics: get("topics").split(","), labels: ["correction"],
    tags: { "memvid.correction": "true",
    "memvid.correction.source": get("source"), "memvid.correction.boost": "2" } });
  fs.writeFileSync(file, JSON.stringify(frames));
  console.log(JSON.stringify({ type: "correction" }));
} else if (action === "delete") {
  frames.find(f => f.uri === get("uri")).status = "deleted";
  fs.writeFileSync(file, JSON.stringify(frames));
  console.log(JSON.stringify({ status: "deleted" }));
} else if (action === "timeline") {
  console.log(JSON.stringify(frames.map((frame, frame_id) => ({
    uri: frame.uri, timestamp: frame.timestamp, frame_id, preview: indexed(frame).slice(0, 120),
  }))));
} else process.exit(2);
`);
  function calls(): string[][] {
    const log = join(home, "calls");
    return existsSync(log) ? readFileSync(log, "utf8").trim().split("\n").map(line => JSON.parse(line)) : [];
  }
  return { ...fixture, seed, calls };
}
