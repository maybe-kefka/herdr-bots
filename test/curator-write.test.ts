import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test, { type TestContext } from "node:test";

const root = join(import.meta.dirname, "..");
const cli = join(root, "skills/herdr-bots/scripts/bots.mjs");

function workspace(t: TestContext) {
  const home = mkdtempSync(join(tmpdir(), "hb-write-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const meta = join(home, ".herdr-bots");
  const memory = join(meta, "runtime/memory");
  const lock = join(memory, "curator.lock");
  const watermark = join(memory, "watermark.json");
  cpSync(join(root, ".herdr-bots/bots/curator"), join(meta, "bots/curator"), { recursive: true });
  function call(input: object, status = 0, overrides: NodeJS.ProcessEnv = {}) {
    const name = Object.hasOwn(input, "harvest") ? "harvest-records" : "memory-write";
    const result = spawnSync(process.execPath, [cli, "tools", "run", name, "--bot", "curator", "--home", home,
      "--input", "-", "--json"], {
      encoding: "utf8", cwd: home, input: JSON.stringify(name === "memory-write" ? input : {}), timeout: 15000,
      env: { PATH: home, HOME: home, HERDR_MEMORY_NO_EMBED: "1", BOTS_CURRENT_BOT: "curator", BOTS_CURRENT_MODE: "rw", ...overrides },
    });
    assert.equal(result.status, status, result.stderr + result.stdout);
    const output = JSON.parse(result.stdout);
    return status ? output.error : output.data;
  }
  return { home, meta, memory, lock, watermark, call, harvest: () => call({ harvest: true }) };
}

test("only a launched rw curator may commit harvested progress, and dry runs leave no files", t => {
  const { home, memory, lock, watermark, call, harvest } = workspace(t);
  const file = join(home, ".scratch/round/retro.md");
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, "Investigate cache path");
  const { digest, nextWatermark } = harvest();
  assert.match(digest, /Investigate cache/);
  for (const bot of ["reviewer", "peer:curator", undefined]) {
    assert.match(call({ nextWatermark }, 1, { BOTS_CURRENT_BOT: bot }), /only.*curator/i);
  }
  assert.match(call({ nextWatermark }, 1, { BOTS_CURRENT_MODE: "ro" }), /blocked in ro/);
  assert.equal(call({ nextWatermark, dryRun: true }).committed, false);
  assert.equal(existsSync(memory), false);
  assert.equal(call({ nextWatermark }).committed, true);
  assert.equal(existsSync(lock), false);
  assert.deepEqual(JSON.parse(readFileSync(watermark, "utf8")), nextWatermark);
  assert.equal(harvest().digest, "");
  const before = statSync(watermark);
  writeFileSync(file, "Resolve cache path");
  const page = harvest();
  assert.match(page.digest, /Resolve cache/);
  call({ nextWatermark: page.nextWatermark });
  assert.notEqual(statSync(watermark).ino, before.ino);
  assert.deepEqual(readdirSync(memory), ["watermark.json"]);
  assert.match(call({ nextWatermark }, 1), /stale/i);
  assert.deepEqual(JSON.parse(readFileSync(watermark, "utf8")), page.nextWatermark);
});

test("a contending curator leaves the owner's lock intact and unsafe watermark paths fail closed", t => {
  const { home, memory, lock, watermark, call, harvest } = workspace(t);
  const input = { nextWatermark: harvest().nextWatermark };
  mkdirSync(memory, { recursive: true });
  const owner = JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() });
  writeFileSync(lock, owner);
  assert.match(call(input, 1), /curator.lock/);
  assert.equal(readFileSync(lock, "utf8"), owner);
  assert.equal(existsSync(watermark), false);
  rmSync(lock);
  const other = join(home, "other");
  writeFileSync(other, "untouched");
  symlinkSync(other, watermark);
  assert.match(call(input, 1), /unsafe memory/i);
  assert.equal(existsSync(lock), false);
  assert.equal(readFileSync(other, "utf8"), "untouched");
  rmSync(watermark);
  assert.match(call({ nextWatermark: { version: 1 } }, 1), /nextWatermark/);
  assert.equal(existsSync(lock), false);
  call(input);
  assert.equal(existsSync(lock), false);
});

const uri = "mv2://case/example";
const put = {
  action: "put", layer: "repo", uri, title: "Example", body: "Resolution", source: ".scratch/round/retro.md",
  scope: "cli", confidence: "high", verifiedAt: "2026-12-29",
};

function withMemvid(t: TestContext) {
  const fixture = workspace(t);
  const { home, memory } = fixture;
  writeFileSync(join(home, "memvid"), `#!${process.execPath}
const fs = require("node:fs");
const [action, file, ...args] = process.argv.slice(2);
const { pid, startedAt } = JSON.parse(fs.readFileSync(".herdr-bots/runtime/memory/curator.lock", "utf8"));
if (pid !== process.ppid || !Date.parse(startedAt)) process.exit(3);
fs.appendFileSync("calls", JSON.stringify([action, file, ...args]) + "\\n");
const get = name => args[args.indexOf("--" + name) + 1];
const uri = get("uri");
const json = value => console.log(JSON.stringify(value));
const save = data => fs.writeFileSync(file, JSON.stringify(data));
const frames = action === "create" ? {} : JSON.parse(fs.readFileSync(file, "utf8"));
if (action === "create") {
  if (fs.existsSync(file) || !args.includes("--no-vector")) process.exit(2);
  save({});
  console.log("Created memory");
} else if (action === "who") {
  json({locked: fs.existsSync("busy") || fs.existsSync("release")});
} else if (action === "nudge") {
  fs.rmSync("release", { force: true });
  console.log("Requested release");
} else if (action === "view") {
  if (!frames[uri]) {
    console.error('ERROR Error while loading searcher after commit was detected. OpenReadError(FileDoesNotExist("meta.json"))');
    console.error("Frame with uri '" + uri + "' was not found");
    process.exit(1);
  }
  json(frames[uri]);
} else if (action === "put") {
  const tags = args.flatMap((arg, i) => arg === "--tag" ? [args[i+1].split("=")] : []);
  frames[uri] = {
    content: fs.readFileSync(0, "utf8").trim(),
    frame: { status: "active", title: get("title"), track: get("track"), kind: get("kind"), uri,
      extra_metadata: Object.fromEntries(tags) },
  };
  save(frames);
  json({ingested: 1, capacity_reached: false});
} else if (action === "delete") {
  if (!args.includes("--yes")) process.exit(3);
  frames[uri].frame.status = "deleted";
  save(frames);
  json({frame_id: 1, sequence: 4, status: "deleted"});
} else if (action === "correct") {
  const key = "mv2://correction/example-id";
  const statement = args.at(-1);
  frames[key] = { frame: { status: "active", uri: key, search_text: statement + "\\ntitle: Correction",
    extra_metadata: { "memvid.correction.source": get("source") } } };
  save(frames);
  json({frame_id: 8, type: "correction", source: get("source")});
} else if (action === "timeline") {
  json([{uri: "mv2://correction/example-id", frame_id: 2}]);
} else if (action === "verify") {
  if (fs.existsSync("swap")) {
    const source = ".herdr-bots/bots/curator/AGENTS.local.md";
    fs.unlinkSync(source);
    fs.symlinkSync(process.cwd() + "/swap", source);
  }
  json({ overall_status: fs.existsSync("fail") ? "failed" : "passed" });
} else process.exit(2);
`, { mode: 0o755 });
  function calls(): string[][] {
    const file = join(home, "calls");
    return existsSync(file) ? readFileSync(file, "utf8").trim().split("\n").map(line => JSON.parse(line)) : [];
  }
  function frames(name: string) { return JSON.parse(readFileSync(join(memory, name + ".mv2"), "utf8")); }
  return { ...fixture, calls, frames };
}

test("a verified batch upserts by URI and provenance independently in the shared and private stores", t => {
  const { call, harvest, calls, frames, memory, watermark } = withMemvid(t);
  const privatePut = { ...put, layer: "bot", bot: "AlPhA", body: "Private note" };
  const nextWatermark = harvest().nextWatermark;
  const input = { operations: [put, privatePut], nextWatermark };
  call({ ...input, dryRun: true });
  assert.deepEqual(calls(), []);
  assert.equal(existsSync(memory), false);
  const pass = call(input);
  assert.equal(pass.committed, true);
  assert.deepEqual(JSON.parse(readFileSync(watermark, "utf8")), nextWatermark);
  assert.deepEqual(pass.results.map(result => result.uri), [uri, uri]);
  assert.deepEqual(calls().filter(args => args[0] === "create").map(args => args[1]),
    [join(memory, "repo.mv2"), join(memory, "bots/alpha.mv2")]);
  assert.equal(calls().filter(args => args[0] === "verify").length, 2);
  const replay = call({ operations: [put, { ...put, body: "Updated" }, { ...put, body: "Updated", source: "new-ref" }] });
  assert.equal(replay.committed, false);
  assert.equal(replay.results[0].unchanged, true);
  const puts = calls().filter(args => args[0] === "put");
  assert.equal(puts.length, 4);
  for (const args of puts) {
    for (const flag of ["--raw", "--no-auto-tag", "--no-extract-dates", "--no-extract-triplets", "--no-enrich",
      "--dedup", "--update-existing", "--json"]) assert.ok(args.includes(flag), flag);
    assert.equal(args[args.indexOf("--lock-timeout") + 1], "2000");
    assert.ok(!args.includes("--force"));
  }
  assert.equal(frames("repo")[uri].content, "Updated");
  assert.equal(frames("bots/alpha")[uri].content, "Private note");
  assert.deepEqual(frames("bots/alpha")[uri].frame.extra_metadata, {
    bot: "alpha", source: put.source, scope: "cli", confidence: "high", verified_at: put.verifiedAt, "curator.model": "missing",
  });
  assert.equal(frames("repo")[uri].frame.extra_metadata.source, "new-ref");
});

test("nudge and recheck once, preserving the cursor after contention and integrity failures", t => {
  const { home, watermark, lock, memory, calls, call, harvest } = withMemvid(t);
  const initial = harvest().nextWatermark;
  call({ nextWatermark: initial, operations: [put] });
  const input = { operations: [{ ...put, body: "Revised" }], nextWatermark: harvest().nextWatermark };
  const busy = join(home, "busy");
  const fail = join(home, "fail");
  writeFileSync(busy, "");
  assert.match(call(input, 1), /active memvid writer/i);
  assert.deepEqual(calls().slice(-3).map(args => args[0]), ["who", "nudge", "who"]);
  assert.equal(existsSync(lock), false);
  assert.deepEqual(JSON.parse(readFileSync(watermark, "utf8")), initial);
  rmSync(busy);
  writeFileSync(join(home, "release"), "");
  writeFileSync(fail, "");
  assert.match(call(input, 1), /verify/);
  assert.ok(calls().map(args => args[0]).join(" ").endsWith("who nudge who view put verify"));
  assert.equal(existsSync(lock), false);
  assert.deepEqual(JSON.parse(readFileSync(watermark, "utf8")), initial);
  rmSync(fail);
  const count = calls().length;
  linkSync(join(memory, "repo.mv2"), join(memory, "alias"));
  assert.match(call(input, 1), /unsafe memory/i);
  rmSync(join(memory, "alias"));
  for (const invalid of [{ source: " " }, { body: "x".repeat(1501) }, { layer: "bot" },
    { bot: "private" }, { layer: "bot", bot: "../other" }, { uri: "file:///example" }]) {
    call({ ...input, operations: [put, { ...put, ...invalid }] }, 1);
  }
  assert.equal(calls().length, count);
  assert.deepEqual(JSON.parse(readFileSync(watermark, "utf8")), initial);
  assert.equal(call(input).committed, true);
});

test("corrections return their generated URI and deletion retires only the selected frame", t => {
  const { call, calls, frames, memory } = withMemvid(t);
  const target = { layer: "bot", bot: "alpha" };
  const correct = { ...target, action: "correct", statement: "--flag is supported", topics: "cli,flag", source: "cli.ts" };
  const remove = { ...target, action: "delete", uri };
  const verify = { ...target, action: "verify" };
  call({ operations: [verify] }, 1);
  assert.equal(existsSync(join(memory, "bots/alpha.mv2")), false);
  const { results } = call({ operations: [put, { ...put, ...target }, correct, remove, verify] });
  assert.equal(results[2].uri, "mv2://correction/example-id");
  assert.equal(results[3].uri, uri);
  assert.equal(results[4].verified, true);
  assert.equal(frames("repo")[uri].frame.status, "active");
  assert.equal(frames("bots/alpha")[uri].frame.status, "deleted");
  const correction = calls().find(args => args[0] === "correct")!;
  assert.equal(correction[correction.indexOf("--source") + 1], "cli.ts");
  assert.equal(correction[correction.indexOf("--topics") + 1], "cli,flag");
  assert.equal(correction[correction.indexOf("--boost") + 1], "2.0");
  assert.equal(correction.at(-1), correct.statement);
  for (const args of calls().filter(args => ["delete", "correct"].includes(args[0]))) {
    assert.equal(args[args.indexOf("--lock-timeout") + 1], "2000");
    assert.ok(args.includes("--json"));
    assert.ok(!args.includes("--force"));
  }
});

test("the last 20 L1 backups preserve approved local files and leave unrelated files intact", t => {
  const { call, home, memory } = workspace(t);
  const backups = join(memory, "backups");
  const dirs = ["bots/curator", "bots.local/a", "teams/a", "teams.local/b/roles/r", "repos/--example--"];
  const operations = dirs.map(dir => ({ action: "backup", path: ".herdr-bots/" + dir + "/AGENTS.local.md" }));
  operations.push({ action: "backup", path: ".herdr-bots/bots.local/a/memory.local.md" });
  for (const operation of operations) {
    const file = join(home, operation.path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, operation.path + "规则\r\n");
  }
  call({ operations, dryRun: true });
  assert.equal(existsSync(memory), false);
  const { results } = call({ operations });
  for (const { path, backup } of results) {
    assert.equal(dirname(join(home, backup)), backups);
    assert.equal(readFileSync(join(home, backup), "utf8"), path + "规则\r\n");
  }
  writeFileSync(join(backups, "operator.md"), "unrelated");
  for (let i = 0; i < 3; i++) call({ operations });
  assert.equal(readdirSync(backups).length, 21);
  assert.equal(readFileSync(join(backups, "operator.md"), "utf8"), "unrelated");
  assert.equal(readFileSync(join(home, operations[0].path), "utf8"), operations[0].path + "规则\r\n");
});

test("reject unrelated files, traversal, links and alias backup destinations before copying", t => {
  const { call, home, meta, memory, lock } = workspace(t);
  const source = join(meta, "bots/curator/AGENTS.local.md");
  const path = ".herdr-bots/bots/curator/AGENTS.local.md";
  const other = join(home, "AGENTS.local.md");
  writeFileSync(other, "private");
  assert.match(call({ operations: [{ action: "backup", path }], dryRun: true }, 1), /unsafe local memory/i);
  symlinkSync(other, source);
  symlinkSync(home, join(meta, "bots/link"), "dir");
  const reject = (path: string) => assert.match(call({ operations: [{ action: "backup", path }] }, 1), /unsafe|invalid/i);
  for (const file of [path, other, ".herdr-bots/bots/link/AGENTS.local.md", ".herdr-bots/bots/curator/AGENTS.md",
    ".herdr-bots/bots/curator/../../../AGENTS.local.md", ".herdr-bots/runtime/memory/AGENTS.local.md",
    ".herdr-bots/teams/a/memory.local.md", ".herdr-bots/bots/curator/private.local.md"]) reject(file);
  rmSync(source);
  linkSync(other, source);
  reject(path);
  rmSync(source);
  writeFileSync(source, "local");
  symlinkSync(home, join(memory, "backups"), "dir");
  reject(path);
  assert.equal(existsSync(lock), false);
  assert.deepEqual(readdirSync(home).sort(), [".herdr-bots", "AGENTS.local.md"]);
});

test("revalidate a pending backup after other operations in the batch", t => {
  const { home, call, harvest, memory, watermark, lock } = withMemvid(t);
  const path = ".herdr-bots/bots/curator/AGENTS.local.md";
  writeFileSync(join(home, path), "approved");
  writeFileSync(join(home, "swap"), "private");
  const operations = [put, { action: "backup", path }];
  assert.match(call({ operations, nextWatermark: harvest().nextWatermark }, 1), /unsafe local memory/i);
  assert.equal(existsSync(watermark), false);
  assert.equal(existsSync(lock), false);
  assert.equal(existsSync(join(memory, "backups")), false);
});
