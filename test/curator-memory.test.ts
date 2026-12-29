import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test, { type TestContext } from "node:test";

const root = join(import.meta.dirname, "..");
const cli = join(root, "skills/herdr-bots/scripts/bots.mjs");

function workspace(t: TestContext) {
  const home = mkdtempSync(join(tmpdir(), "hb-curator-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const meta = join(home, ".herdr-bots");
  mkdirSync(meta);
  cpSync(join(root, ".herdr-bots/bots/curator"), join(meta, "bots/curator"), { recursive: true });
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (/^(BOTS_|HC_|HERDR_)/i.test(key)) delete env[key];
  }
  env.HOME = home;
  env.PATH = home;
  env.BOTS_BOARD_PORT = process.env.BOTS_BOARD_PORT ?? "0";
  env.HERDR_MEMORY_NO_EMBED = "1";
  // Verify that even an online parent cannot enable memvid telemetry or model downloads.
  env.MEMVID_OFFLINE = "0";
  env.MEMVID_TELEMETRY = "1";
  function json(args: string[], overrides: NodeJS.ProcessEnv = {}, status = 0) {
    const result = spawnSync(process.execPath, [cli, ...args, "--home", home, "--json"], {
      encoding: "utf8", cwd: home, timeout: 15_000, env: { ...env, ...overrides },
    });
    assert.equal(result.status, status, result.stderr + result.stdout);
    return JSON.parse(result.stdout);
  }
  function run(input: object, overrides: NodeJS.ProcessEnv = {}, status = 0) {
    return json(["tools", "run", "memory-search", "--bot", "curator", "--mode", "ro",
      "--input", JSON.stringify(input)], overrides, status);
  }
  return { home, meta, json, memory: join(meta, "runtime/memory"), run };
}

test("curator is a per-task memory and retro handler", t => {
  const { home, json } = workspace(t);
  const catalog = json(["task", "handlers"]);
  assert.equal(catalog.defaultWorkspace, home);
  const [handler] = catalog.workspaces[0].ownHandlers;
  assert.equal(handler.name, "curator");
  assert.equal(handler.session, "per-task");
  assert.deepEqual(handler.capabilities, ["memory-curation", "retro-audit"]);
});

test("ro discovery and empty search leave memory uninitialized", t => {
  const { json, memory, run } = workspace(t);
  const shown = json(["tools", "show", "memory-search", "--bot", "curator", "--mode", "ro"]);
  assert.equal(shown.mode, "ro");
  assert.equal(existsSync(memory), false);
  const result = run({ query: "needle" });
  assert.equal(result.mode, "ro");
  assert.equal(result.data.ok, true);
  assert.equal(result.data.empty, true);
  assert.deepEqual(result.data.hits, []);
  assert.equal(existsSync(memory), false);
});

const uri = "mv2://case/shared-address";
const caller = { BOTS_CURRENT_BOT: "AlPhA", BOTS_CURRENT_MODE: "ro" };

function stores(t: TestContext) {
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
  writeFileSync(join(home, "memvid"), `#!${process.execPath}
const fs = require("node:fs");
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
    if ((fs.statSync(path).mode & 0o077) !== 0 || process.env.FAIL_INGEST) process.exit(2);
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
`, { mode: 0o755 });
  function calls(): string[][] {
    const log = join(home, "calls");
    return existsSync(log) ? readFileSync(log, "utf8").trim().split("\n").map(line => JSON.parse(line)) : [];
  }
  return { ...fixture, seed, calls };
}

const model = "Qwen/Qwen3-Embedding-0.6B";
const tags = { "curator.model": model, "memvid.embedding.dimension": "1024" };
const vector = (x: number, y: number) => [x, y, ...Array(1022).fill(0)];

function hybrid(t: TestContext) {
  const fixture = stores(t);
  const { home, meta } = fixture;
  // Inject a deterministic local embedder via PATH, with no Python or model dependency.
  writeFileSync(join(home, "uv"), `#!${process.execPath}
const fs = require("node:fs");
const args = process.argv.slice(2);
const { kind, text } = JSON.parse(fs.readFileSync(0, "utf8"));
fs.appendFileSync("embeddings", JSON.stringify({ args, kind, text }) + "\\n");
if (process.env.NO_MODEL) process.exit(1);
const vector = [ -1, ...Array(1023).fill(0) ];
if (process.env.INVALID_VECTOR) vector[0] = 0;
console.log(JSON.stringify({ model: "${model}", dimension: 1024, vector }));
`, { mode: 0o755 });
  const enabled = { ...caller, HERDR_MEMORY_NO_EMBED: "0" };
  const embeddings = () => readFileSync(join(home, "embeddings"), "utf8").trim().split("\n").map(line => JSON.parse(line));
  const tool = (name: string, input = {}, overrides = {}) => fixture.json(["tools", "run", name, "--bot", "curator",
    "--input", JSON.stringify(input)], { ...enabled, BOTS_CURRENT_BOT: "curator", BOTS_CURRENT_MODE: "rw", ...overrides }).data;
  return { ...fixture, enabled, embeddings, script: join(meta, "bots/curator/scripts/embed.py"), tool };
}

const put = { action: "put", layer: "repo", uri, body: "Restore backup", title: "Recovery", source: ".scratch/pass/retro.md",
  scope: "cli", confidence: "high", verifiedAt: "2026-12-29" };

const tantivy = 'ERROR Error while loading searcher after commit was detected. ' +
  'LockFailure(IoError(Os { code: 2, kind: NotFound, message: "No such file or directory" }), None)';
const missing = `Frame with uri '${uri}' was not found`;

test("view continues to the private store when Tantivy logs after a missing URI", t => {
  const { run, seed } = stores(t);
  seed("repo", []);
  const view = (stderr: string) => run({ action: "view", uri }, { ...caller, VIEW_ERROR: stderr }).data;
  const result = view(`${missing}\n${tantivy}`);
  assert.equal(result.ok, true, result.error);
  assert.equal(result.frame.content, "private alpha");
  for (const error of [`${tantivy}\nFrame with uri '${uri}-other' was not found`, `Unreadable index\n${missing}`]) {
    assert.equal(view(error).error, error);
  }
});

test("put requires the exact missing URI even with concurrent Tantivy diagnostics", t => {
  const { run, tool, seed, calls, json } = hybrid(t);
  seed("repo", []);
  const input = { operations: [put] };
  for (const error of [`Frame with uri '${uri}-other' was not found`, `${missing}\nUnreadable index`]) {
    const result = json(["tools", "run", "memory-write", "--bot", "curator", "--input", JSON.stringify(input)],
      { BOTS_CURRENT_BOT: "curator", BOTS_CURRENT_MODE: "rw", VIEW_ERROR: error }, 1);
    assert.match(result.error, /memvid view failed/);
  }
  assert.ok(calls().every(args => args[0] !== "put"));
  const result = tool("memory-write", input, { VIEW_ERROR: `${missing}\r\n${tantivy}` });
  assert.equal(result.results[0].verified, true);
  assert.equal(run({ action: "view", layer: "repo", uri }, caller).data.frame.content, put.body);
});

test("curator harvests, audits, embeds and commits a case for a read-only business Bot", t => {
  const { home, meta, memory, json, tool, enabled, seed, calls, embeddings } = hybrid(t);
  seed("repo", []);
  mkdirSync(join(home, ".scratch/pass"), { recursive: true });
  writeFileSync(join(home, put.source), put.body);
  writeFileSync(join(meta, "bots/curator/AGENTS.local.md"), "bots coord");
  cpSync(join(root, ".herdr-bots/bots/reviewer"), join(meta, "bots/reviewer"), { recursive: true });
  const { nextWatermark, digest } = tool("harvest-records");
  assert.match(digest, /Restore backup/);
  assert.equal(tool("audit-l1").files[0].findings[0].reference, "bots coord");
  const result = tool("memory-write", { operations: [put], nextWatermark });
  assert.equal(result.committed, true);
  assert.equal(tool("harvest-records").digest, "");
  const query = "恢复";
  const { data } = json(["tools", "run", "memory-search", "--bot", "reviewer", "--mode", "ro", "--arg", "query=" + query],
    { ...enabled, BOTS_CURRENT_BOT: "reviewer" });
  assert.deepEqual(data.hits.map(h => [h.uri, h.snippet]), [[uri, put.body]]);
  const replay = tool("memory-write", { operations: [put] });
  assert.equal(replay.results[0].unchanged, true);
  assert.deepEqual(embeddings().map(e => [e.kind, e.text]), [["document", put.body], ["query", query]]);
  const writes = calls().filter(a => a[0] === "put");
  assert.equal(writes.length, 1);
  const path = writes[0][writes[0].indexOf("--embedding-vec") + 1];
  assert.equal(dirname(path), memory);
  assert.equal(existsSync(path), false);
});

test("a rejected vector write cleans up its private file and preserves harvest progress", t => {
  const { memory, json, calls, tool, enabled } = hybrid(t);
  const nextWatermark = tool("harvest-records").nextWatermark;
  const input = { operations: [{ ...put, layer: "bot", bot: "alpha" }], nextWatermark };
  const result = json(["tools", "run", "memory-write", "--bot", "curator", "--input", JSON.stringify(input)],
    { ...enabled, BOTS_CURRENT_BOT: "curator", BOTS_CURRENT_MODE: "rw", FAIL_INGEST: "1" }, 1);
  assert.match(result.error, /memvid put failed/);
  const write = calls().find(args => args[0] === "put");
  assert.ok(write);
  const path = write[write.indexOf("--embedding-vec") + 1];
  assert.equal(dirname(path), join(memory, "bots"));
  assert.equal(existsSync(path), false);
  assert.equal(existsSync(join(memory, "watermark.json")), false);
});

test("failed and disabled updates exclude inherited vectors until a successful replay, including deletion", t => {
  const { run, enabled, tool, seed } = hybrid(t);
  seed("repo", []);
  const search = () => run({ query: "恢复", layer: "repo" }, enabled).data.hits.map(h => h.snippet);
  const write = (body: string, env = {}) => tool("memory-write", { operations: [{ ...put, body }] }, env);
  write(put.body);
  assert.deepEqual(search(), [put.body]);
  for (const [body, env] of Object.entries({ disabled: { HERDR_MEMORY_NO_EMBED: "1" }, failed: { NO_MODEL: "1" } })) {
    write(body, env);
    assert.deepEqual(search(), []);
    assert.equal(run({ action: "view", uri }, enabled).data.frame.content, body);
    write(body);
    assert.deepEqual(search(), [body]);
  }
  tool("memory-write", { operations: [{ action: "delete", layer: "repo", uri }] });
  assert.deepEqual(search(), []);
});

test("a correction keeps its generated URI, boost and source when indexed for semantic search", t => {
  const { run, enabled, seed, tool } = hybrid(t);
  seed("bots/alpha", []);
  const correct = { action: "correct", layer: "bot", bot: "alpha", statement: "Use the archive", source: "cli.ts", topics: "cli,restore" };
  const [record] = tool("memory-write", { operations: [correct] }).results;
  const { data } = run({ query: "纠正", layer: "bot" }, enabled);
  assert.deepEqual(data.hits.map(h => [h.uri, h.snippet]), [[record.uri, correct.statement]]);
  const { extraMetadata, labels } = run({ action: "view", uri: record.uri, layer: "bot" }, enabled).data.frame;
  assert.deepEqual(labels.sort(), ["cli", "correction", "restore"]);
  assert.equal(extraMetadata["memvid.correction"], "true");
  assert.equal(extraMetadata["memvid.correction.boost"], "2");
  assert.equal(extraMetadata["memvid.correction.source"], correct.source);
});

test("hybrid ranks BM25 and cosine lists by RRF across authorized stores, including semantic-only frame zero", t => {
  const { run, enabled, seed, calls, embeddings, script } = hybrid(t);
  const query = "恢复";
  const scope = "mv2://case/";
  seed("repo", [
    { uri, text: "Restore backup", timestamp: 0, vector: vector(-1, 0), tags },
    { uri: scope + "lex", text: "lexical first", score: 100 },
  ]);
  seed("bots/alpha", [{ uri, text: "private match", score: 1, vector: vector(-0.6, 0.8), tags }]);
  seed("bots/beta", [{ uri, text: "hidden", vector: vector(-1, 0), tags }]);
  const { data } = run({ query, scope }, enabled);
  assert.equal(data.engine, "hybrid");
  assert.equal(data.hits[2].createdAt, "1970-01-01T00:00:00.000Z");
  assert.deepEqual(data.hits.map(h => [h.rank, h.snippet, h.bot, h.score]), [
    [1, "private match", "alpha", 2 / 62], [2, "lexical first", null, 1 / 61], [3, "Restore backup", null, 1 / 61],
  ]);
  assert.deepEqual(embeddings(), [{ args: ["run", "--offline", "--no-config", "--no-project", "--no-python-downloads",
    "--script", script], kind: "query", text: query }]);
  assert.equal(calls().filter(args => args[0] === "vec-search").length, 2);
  assert.ok(calls().every(args => !args[1].endsWith("beta.mv2")));
  assert.match(run({ query, bot: "beta" }, enabled, 1).error, /bot/i);
  assert.equal(embeddings().length, 1);
});

test("semantic scope and topK count only current frames from the selected layer and model", t => {
  const { run, enabled, seed, calls } = hybrid(t);
  const candidate = { uri, text: "ignored", vector: vector(-1, 0), tags };
  seed("bots/alpha", [
    { ...candidate, uri: "mv2://decision/excluded" },
    { ...candidate, status: "deleted" },
    { ...candidate, tags: { ...tags, "curator.model": "missing" } },
    { ...candidate, tags: { ...tags, "memvid.embedding.dimension": "3" } },
    { ...candidate, uri: "mv2://case/current", vector: vector(0, 1), text: "x".repeat(200) },
  ]);
  const { data } = run({ query: "恢复", layer: "bot", scope: "mv2://case/", topK: 1, snippetChars: 120 }, enabled);
  assert.deepEqual(data.hits.map(h => [h.uri, h.snippet, h.createdAt]), [["mv2://case/current", "x".repeat(120), null]]);
  assert.ok(calls().every(args => args[1].endsWith("alpha.mv2")));
});

test("offline BM25 keeps one hit per store and URI when memvid also matches a metadata chunk", t => {
  const { run, seed } = stores(t);
  seed("repo", [
    { uri, score: 3, text: "Bake a chocolate cake in the oven." },
    { uri, score: 3, text: "source: retro.md\nmetadata: cake" },
  ]);
  const { data } = run({ query: "cake" }, caller);
  assert.deepEqual(data.hits.map(h => h.snippet), ["Bake a chocolate cake in the oven.", "private alpha"]);
});

test("no embedder, invalid output and missing indexes preserve offline BM25 results", t => {
  const { run, calls, home, enabled, seed } = hybrid(t);
  const input = { query: "restore" };
  seed("repo", [{ uri, text: "semantic", vector: vector(-1, 0), tags }]);
  const lex = run(input, caller).data;
  assert.equal(lex.engine, "tantivy");
  assert.deepEqual(lex.hits.map(h => h.snippet), ["private alpha"]);
  assert.equal(existsSync(join(home, "embeddings")), false);
  for (const key of ["NO_MODEL", "INVALID_VECTOR"]) {
    assert.deepEqual(run(input, { ...enabled, [key]: "1" }).data, lex);
  }
  assert.ok(calls().every(args => args[0] === "find" && args[args.indexOf("--mode") + 1] === "lex"));
  assert.deepEqual(run(input, { ...enabled, BROKEN_INDEX: "1" }).data, lex);
  rmSync(join(home, "uv"));
  assert.deepEqual(run(input, enabled).data, lex);
  assert.equal(existsSync(join(home, ".memvid")), false);
});

test("ro search merges shared and caller cases by score, preserving duplicate URIs and forcing lex", t => {
  const { run, calls, memory } = stores(t);
  const { data } = run({ query: "needle" }, caller);
  assert.equal(data.engine, "tantivy");
  assert.deepEqual(data.hits.map(({ uri, layer, bot, snippet, rank }) => [uri, layer, bot, snippet, rank]), [
    [uri, "bot", "alpha", "private alpha", 1],
    [uri, "repo", null, "shared", 2],
  ]);
  assert.deepEqual(calls().map(args => args[1]).sort(), [join(memory, "bots/alpha.mv2"), join(memory, "repo.mv2")]);
  for (const args of calls()) {
    assert.equal(args[0], "find");
    assert.equal(args[args.indexOf("--mode") + 1], "lex");
    assert.equal(args[args.indexOf("--query") + 1], "needle");
    assert.equal(args[args.indexOf("--top-k") + 1], "5");
    assert.equal(args[args.indexOf("--snippet-chars") + 1], "480");
  }
});

test("layer and bot select physical stores within the calling identity", t => {
  const { run, calls } = stores(t);
  const query = "needle";
  const privateBeta = { query, layer: "bot", bot: "BeTa" };
  const snippets = (input: object, env?: NodeJS.ProcessEnv) =>
    run(input, env).data.hits.map(hit => hit.snippet);
  assert.deepEqual(snippets({ query, layer: "repo" }, caller), ["shared"]);
  assert.deepEqual(snippets({ query, layer: "bot", bot: "ALPHA" }, caller), ["private alpha"]);
  assert.deepEqual(snippets({ query }), ["shared"]);
  assert.deepEqual(snippets(privateBeta), ["private beta"]);
  assert.deepEqual(snippets({ query, layer: "all", bot: "beta" }, { BOTS_CURRENT_BOT: "CuRATOR" }),
    ["private beta", "shared"]);

  const prior = calls();
  for (const env of [caller, { BOTS_CURRENT_BOT: "peer:curator" }, { BOTS_CURRENT_BOT: "" },
    { BOTS_CURRENT_BOT: " " }, { BOTS_CURRENT_BOT: "../beta" }, { BOTS_CURRENT_BOT: " curator " }]) {
    assert.match(run(privateBeta, env, 1).error, /bot|identity/i);
  }
  assert.match(run({ query, bot: "../repo" }, {}, 1).error, /bot/i);
  assert.match(run({ query, layer: "bot" }, {}, 1).error, /bot/i);
  assert.deepEqual(calls(), prior);
});

test("aliases to other stores are rejected before opening any store", t => {
  const { run, memory, calls } = stores(t);
  const alpha = join(memory, "bots/alpha.mv2");
  const beta = join(memory, "bots/beta.mv2");
  const deny = () => assert.match(run({ query: "needle" }, caller, 1).error, /unsafe memory/i);
  rmSync(alpha);
  symlinkSync(beta, alpha);
  deny();
  rmSync(alpha);
  linkSync(beta, alpha);
  deny();
  renameSync(join(memory, "bots"), join(memory, "alternate"));
  symlinkSync(join(memory, "alternate"), join(memory, "bots"), "dir");
  deny();
  renameSync(memory, memory + "-other");
  symlinkSync(memory + "-other", memory, "dir");
  deny();
  assert.deepEqual(calls(), []);
});

test("search enforces URI prefix, argument bounds and global result limits", t => {
  const { run, seed, calls } = stores(t);
  const query = "needle";
  const scope = "mv2://case/";
  seed("repo", [
    { uri: "mv2://other/skip", score: 50, text: "skip" },
    ...Array.from({ length: 19 }, (_, i) => ({ uri: scope + i, score: 20 - i, text: "记".repeat(1500) })),
  ]);
  const many = run({ query, scope, topK: 20, snippetChars: 2000 }, caller).data;
  assert.equal(many.totalHits, 15);
  assert.equal(many.hits.length, 15);
  assert.equal(many.hits[0].uri, scope + "0");
  assert.equal(many.hits[0].snippet, "记".repeat(1200));
  const small = run({ query, scope, topK: 0, snippetChars: 1 }, caller).data;
  assert.equal(small.hits.length, 1);
  assert.equal(small.hits[0].snippet, "记".repeat(120));
  assert.deepEqual(calls().map(args => [args[args.indexOf("--scope") + 1],
    args[args.indexOf("--top-k") + 1], args[args.indexOf("--snippet-chars") + 1]]), [
    [scope, "15", "1200"], [scope, "15", "1200"], [scope, "1", "120"], [scope, "1", "120"],
  ]);
  assert.match(run({ query: " " }, caller, 1).error, /query/i);
});

test("view resolves exact URIs within each authorized store and reads the full case", t => {
  const { run, seed, calls } = stores(t);
  const input = { action: "view", uri };
  const result = run(input, caller).data;
  assert.deepEqual(result.frames.map(frame => [frame.layer, frame.content]), [
    ["repo", "shared"], ["bot", "private alpha"],
  ]);
  const body = "a".repeat(1499) + "!";
  seed("bots/alpha", [{ uri: "mv2://case/long", text: body }]);
  const single = run({ ...input, uri: "mv2://case/long" }, caller).data;
  assert.equal(single.frame.content, body);
  assert.equal(single.frame.bot, "alpha");
  assert.equal(run({ ...input, layer: "bot", bot: "beta" }).data.frame.content, "private beta");
  assert.equal(run({ ...input, uri: "mv2://case/missing" }, caller).data.frame, null);
  assert.match(run({ ...input, uri: "mv2://case/broken" }, caller).data.error, /Unreadable index/);
  const prior = calls();
  assert.match(run({ ...input, bot: "beta" }, caller, 1).error, /bot/i);
  assert.match(run({ action: "view" }, caller, 1).error, /uri/i);
  assert.deepEqual(calls(), prior);
});

test("timeline combines visible stores newest first with a single limit and clean previews", t => {
  const { run, calls } = stores(t);
  const input = { action: "timeline" };
  const entries = run(input, caller).data.entries;
  assert.deepEqual(entries.map(e => [e.uri, e.bot, e.preview]), [
    [uri, null, "shared"], [uri, "alpha", "private alpha"],
  ]);
  const newest = run({ ...input, topK: 1, bot: "beta" }, { BOTS_CURRENT_BOT: "curator" }).data.entries;
  assert.deepEqual(newest.map(e => e.preview), ["private beta"]);
  assert.equal(calls().every(args => args.includes("--reverse") && args.includes("--limit")), true);
  assert.match(run({ ...input, bot: "beta" }, caller, 1).error, /bot/i);
});

test("metadata discovery never invokes memvid and missing CLI is distinct from an empty store", t => {
  const { json, calls, run, home } = stores(t);
  json(["tools", "ls", "--bot", "curator", "--mode", "ro"]);
  json(["tools", "show", "memory-search", "--bot", "curator"]);
  assert.deepEqual(calls(), []);
  rmSync(join(home, "memvid"));
  const { data } = run({ query: "needle" }, caller);
  assert.equal(data.ok, false);
  assert.equal(data.unavailable, true);
  assert.match(data.note, /memvid.*PATH/);
});
