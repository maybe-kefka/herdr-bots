import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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
  env.PATH = home;
  env.BOTS_BOARD_PORT = process.env.BOTS_BOARD_PORT ?? "0";
  env.HERDR_MEMORY_NO_EMBED = "1";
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
const frames = JSON.parse(fs.readFileSync(file, "utf8"));
const indexed = frame => frame.text + "\\ntitle: indexed\\nuri: " + frame.uri;
if (!args.includes("--json")) process.exit(2);
if (action === "find") {
  console.log(JSON.stringify({
    metadata: { engine: "tantivy", elapsed_ms: 1 },
    hits: frames.map(frame => ({ ...frame, text: indexed(frame) })),
  }));
} else if (action === "view") {
  const uri = args[args.indexOf("--uri") + 1];
  const frame = frames.find(f => f.uri === uri);
  if (!frame) {
    console.error("Frame with uri '" + uri + "' was not found");
    process.exit(1);
  }
  const size = args.includes("--page-size") ? Number(args[args.indexOf("--page-size") + 1]) : 1200;
  console.log(JSON.stringify({ frame: { uri, status: "active", search_text: indexed(frame) },
    content: frame.text.slice(0, size) }));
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
