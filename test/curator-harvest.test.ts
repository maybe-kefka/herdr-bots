import { withBoardDatabase } from "./support/board-database.ts";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  appendFileSync, cpSync, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, readdirSync,
  rmSync, symlinkSync, utimesSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test, { type TestContext } from "node:test";
import { boardPaths } from "@herdr-bots/collab/paths";
import { addUserFollowup } from "@herdr-bots/collab/tasks";
import { migrateBoard } from "@herdr-bots/collab/maintenance";
import { writeTask } from "@herdr-bots/collab/storage";
import { createTaskRecord } from "@herdr-bots/board/store";

const runtime = ".herdr-bots/runtime";
const packageRoot = join(import.meta.dirname, "..");
const cli = join(packageRoot, "skills/herdr-bots/scripts/bots.mjs");

function fixture(t: TestContext) {
  const home = mkdtempSync(join(tmpdir(), "hb-harvest-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const bot = ".herdr-bots/bots/curator";
  const mark = `${runtime}/memory/watermark.json`;
  const write = (path: string, text: string | Buffer) => {
    const file = join(home, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
    return file;
  };
  write(`${bot}/bot.jsonc`, JSON.stringify({ mode: "ro", description: "Test curator" }));
  write(`${bot}/AGENTS.md`, "Test curator");
  const tool = `${bot}/tools/harvest-records.mjs`;
  cpSync(join(packageRoot, tool), join(home, tool));
  for (const file of ["harvest-pi.mjs", "memory-access.mjs", "memory-paths.mjs"]) {
    cpSync(join(packageRoot, bot, file), join(home, bot, file));
  }
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(GIT_|BOTS_|HC_|HERDR_BOTS_HOME)/i.test(key)));
  const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.org",
    "-c", "commit.gpgsign=false", ...args], { cwd: home, env, encoding: "utf8", timeout: 10000 }).trim();
  const scan = (caller = "curator") => JSON.parse(execFileSync(process.execPath, [cli, "tools", "run", "harvest-records",
    "--bot", "curator", "--mode", "ro", "--home", home, "--json"], {
    cwd: home, env: { ...env, BOTS_CURRENT_BOT: caller }, encoding: "utf8", timeout: 10000,
  })).data;
  const commit = (result: { nextWatermark: unknown }) => write(mark, JSON.stringify(result.nextWatermark));
  return { home, git, write, scan, commit, watermark: join(home, mark) };
}

test("harvest-records proposes read-only scratch and Board cursors and resumes after the last timeline event", t => {
  const { write, scan, commit, watermark } = fixture(t);
  const retro = ".scratch/round/retro.md";
  const result = ".scratch/round/result.md";
  utimesSync(write(result, "older result"), 100, 100);
  write(retro, "newer retro");
  const task = { id: "task-a", title: "Review", status: "working", timeline: [{ id: "e1", kind: "reply", text: "initial diagnosis" }] };
  const save = () => write(`${runtime}/board/tasks/task-a/task.json`, JSON.stringify(task));
  save();
  const first = scan();
  assert.match(first.digest, /newer retro.*older result.*initial diagnosis/s);
  assert.equal(first.nextWatermark.version, 1);
  assert.equal(first.nextWatermark.scratchDocs[retro].size, 11);
  assert.equal(first.nextWatermark.tasks[task.id].lastEventId, "e1");
  assert.equal(existsSync(watermark), false);
  commit(first);
  task.status = "done";
  task.timeline.push({ id: "e2", kind: "done", text: "verified resolution" });
  save();
  const second = scan();
  assert.match(second.digest, /verified resolution/);
  assert.doesNotMatch(second.digest, /initial diagnosis|newer retro|older result/);
  assert.equal(JSON.parse(readFileSync(watermark, "utf8")).tasks[task.id].lastEventId, "e1");
  commit(second);
  assert.equal(scan().digest, "");
});

function reviewTask(home: string, workspace = home) {
  return createTaskRecord({
    home, title: "Review", prompt: "legacy diagnosis", workspace, cwd: workspace, source: "cli",
    owner: { name: "supervisor", workspace, session: "resident" },
  });
}

test("Board migration keeps the JSON source and event cursor without writing or rescanning legacy records", t => {
  const { home, write, scan, commit, watermark } = fixture(t);
  const task = reviewTask(fixture(t).home, home);
  const { dir, database } = boardPaths(home);
  const source = `${runtime}/board/tasks/${task.id}/task.json`;
  const legacy = write(source, JSON.stringify(task));
  const first = scan();
  assert.match(first.digest, /legacy diagnosis/);
  assert.equal(existsSync(database), false);
  commit(first);
  migrateBoard(home);
  assert.equal(existsSync(legacy), false);
  const followup = addUserFollowup(task, "verified resolution", { delivery: "delivered" });
  writeTask(home, followup.task);
  write(`${runtime}/board/tasks/leftover/task.json`, "invalid legacy record");
  const before = readdirSync(dir, { recursive: true });
  const bytes = readFileSync(database);
  const second = scan();
  assert.ok(second.digest.startsWith(`${source} Review`));
  assert.match(second.digest, /verified resolution/);
  assert.doesNotMatch(second.digest, /legacy diagnosis/);
  assert.equal(second.nextWatermark.tasks[task.id].lastEventId, followup.eventId);
  assert.deepEqual(JSON.parse(readFileSync(watermark, "utf8")), first.nextWatermark);
  assert.deepEqual(readFileSync(database), bytes);
  assert.deepEqual(readdirSync(dir, { recursive: true }), before);
  commit(second);
  assert.equal(scan().digest, "");
});

test("a live WAL timeline resumes across the digest limit with the same task source", t => {
  const { home, scan, commit } = fixture(t);
  let task = reviewTask(home);
  commit(scan());
  const db = new DatabaseSync(boardPaths(home).database);
  try {
    db.exec("BEGIN; SELECT id FROM tasks"); // Keep new commits in the WAL.
    for (let i = 0; i < 55; i++) {
      task = addUserFollowup(task, `update #${i} ` + "x".repeat(1000), { delivery: "delivered" }).task;
    }
    writeTask(home, task);
    const first = scan();
    assert.deepEqual(first.overflow, [`${runtime}/board/tasks/${task.id}/task.json`]);
    assert.ok(Buffer.byteLength(first.digest) <= 48000);
    commit(first);
    const second = scan();
    assert.deepEqual(second.overflow, []);
    assert.equal(second.nextWatermark.tasks[task.id].lastEventId, task.timeline.at(-1)?.id);
    assert.deepEqual((first.digest + second.digest).match(/update #\d+/g), Array.from({ length: 55 }, (_, i) => `update #${i}`));
  } finally { db.close(); }
});

test("Board rows cannot supply evidence under a different task's watermark", t => {
  const { home, scan } = fixture(t);
  reviewTask(home);
  withBoardDatabase(home, db => db.exec("UPDATE tasks SET id='different-task'"));
  assert.throws(() => scan(), { stdout: /Invalid Board task identity/ });
});

const session = "teams/iteration/worker/run.jsonl";
const log = `${runtime}/sessions/${session}`;
const msg = (role: string, content: unknown, fields = {}) => ({ type: "message", message: { role, content, ...fields } });
const lines = (...rows: unknown[]) => rows.map(row => JSON.stringify(row) + "\n").join("");
const call = (id: string) => msg("assistant", [{ type: "toolCall", name: "bash", id, arguments: { command: "npm run build" } }]);

test("Pi evidence retains retries, corrections, errors, compactions and final text with bounded excerpts", t => {
  const { write, scan } = fixture(t);
  write(`${runtime}/sessions/bot/noise.jsonl`, lines(msg("user", "trivial question"), msg("assistant", "small talk")));
  const rows = lines(
    { type: "session", id: "session-1", cwd: "project" }, { type: "model_change", modelId: "local-model" },
    msg("user", "Please diagnose"), msg("user", "stderr dump\n".repeat(1000)), msg("user", "不对，请先检查依赖"),
    msg("assistant", "old commentary"), call("a"), call("b"), call("c"),
    msg("toolResult", "build failure " + "x".repeat(400) + "error tail", { toolCallId: "c", isError: true }),
    msg("toolResult", "noisy read", { toolName: "read", isError: false }),
    { type: "compaction", summary: "missing dependency" },
    msg("assistant", [{ type: "thinking", thinking: "private thought" }, { type: "text", text: "resolved" }]),
    msg("assistant", "[RESULT] fixed " + "x".repeat(800) + "result tail", { usage: { cost: { total: 0.42 } } }),
  );
  write(log, rows);
  const { digest, nextWatermark } = scan();
  assert.match(digest, /session-1.*worker.*project.*local-model.*3.*0\.42/s);
  assert.match(digest, /不对，请先检查依赖.*retry.*bash.*npm run build.*error.*bash.*npm run build.*build failure/s);
  assert.match(digest, /missing dependency.*resolved.*\[RESULT\] fixed/s);
  assert.doesNotMatch(digest, /trivial question|small talk|stderr dump|old commentary|private thought|noisy read|error tail|result tail/);
  assert.equal(nextWatermark.sessions[session].byteOffset, Buffer.byteLength(rows));
});

test("resident Pi sessions resume at complete UTF-8 lines and restart after truncation", t => {
  const { write, scan, commit } = fixture(t);
  const start = lines({ type: "compaction", summary: "起点" }, call("a"), call("b"));
  const more = Buffer.from(lines(call("c"), msg("toolResult", "错误", { toolCallId: "c", isError: true })));
  const cut = more.indexOf("错") + 1;
  const path = write(log, Buffer.concat([Buffer.from(start), more.subarray(0, cut)]));
  const first = scan();
  assert.match(first.digest, /起点.*retry/s);
  assert.equal(first.nextWatermark.sessions[session].byteOffset, Buffer.byteLength(start + lines(call("c"))));
  commit(first);
  assert.equal(scan().digest, "");
  appendFileSync(path, more.subarray(cut));
  const second = scan();
  assert.match(second.digest, /error bash npm run build 错误/);
  assert.doesNotMatch(second.digest, /起点|retry|�/);
  assert.equal(second.nextWatermark.sessions[session].byteOffset, Buffer.byteLength(start) + more.length);
  commit(second);
  appendFileSync(path, lines(msg("user", "Correction: use the pinned version"), msg("assistant", "[RESULT] confirmed")));
  const third = scan();
  assert.match(third.digest, /pinned version.*confirmed/s);
  assert.doesNotMatch(third.digest, /错误/);
  commit(third);
  write(log, lines({ type: "compaction", summary: "rotated" }));
  assert.match(scan().digest, /rotated/);
});

test("Git evidence follows sessions and includes only changes after the saved workspace HEAD", t => {
  const { git, write, scan, commit } = fixture(t);
  git("init", "-q");
  write(log, lines({ type: "compaction", summary: "checkpoint" }));
  write("old.md", "initial\n");
  git("add", "old.md");
  git("commit", "-qm", "first change");
  const first = scan();
  assert.match(first.digest, /checkpoint.*first change.*old.md/s);
  assert.equal(first.nextWatermark.lastGitHead, git("rev-parse", "HEAD"));
  commit(first);
  git("mv", "old.md", "new.md");
  git("commit", "-qm", "fix stale path");
  const second = scan();
  assert.match(second.digest, /fix stale path.*old.md.*new.md/s);
  assert.doesNotMatch(second.digest, /checkpoint|first change/);
  commit(second);
  assert.equal(scan().digest, "");
});

test("a UTF-8 page stops at the budget and reports each unfinished source until drained", t => {
  const { write, scan, commit } = fixture(t);
  const retro = ".scratch/round/retro.md";
  const task = `${runtime}/board/tasks/bulk/task.json`;
  write(retro, "文🌱".repeat(8000) + "retro end");
  write(task, JSON.stringify({ title: "bulk task", status: "done", timeline: Array.from({ length: 100 }, (_, i) =>
    ({ kind: "reply", id: `e${i}`, text: `reply #${i} ` + "测".repeat(200) })) }));
  write(log, lines({ type: "compaction", summary: "checkpoint " + "好".repeat(20000) + "summary end" }));
  const pages: string[] = [];
  for (let i = 0; i < 8; i++) {
    const result = scan();
    const { digest, overflow, nextWatermark } = result;
    assert.ok(Buffer.byteLength(digest) <= 48000);
    assert.doesNotMatch(digest, /�/);
    if (i === 0) {
      assert.deepEqual(overflow, [retro, task, log]);
      assert.equal(nextWatermark.tasks.bulk, undefined);
      assert.equal(nextWatermark.sessions[session], undefined);
    }
    if (overflow.includes(log)) assert.notEqual(nextWatermark.sessions[session]?.byteOffset, nextWatermark.sessions[session]?.size ?? -1);
    commit(result);
    pages.push(digest);
    if (!overflow.length) break;
  }
  const all = pages.join("");
  assert.match(all, /retro end.*reply #0 .*reply #99 .*checkpoint.*summary end/s);
  assert.equal(all.match(/reply #/g)?.length, 100);
  assert.equal(all.match(/🌱/gu)?.length, 8000);
  assert.equal(all.match(/好/g)?.length, 20000);
  assert.equal(scan().digest, "");
});

test("Git pagination keeps the previous HEAD until the pinned range has been returned", t => {
  const { git, write, scan, commit } = fixture(t);
  git("init", "-q");
  git("commit", "--allow-empty", "-qm", "initial");
  const before = git("rev-parse", "HEAD");
  commit(scan());
  git("commit", "--allow-empty", "-qm", "older change");
  const message = write("message", "newest change " + "中".repeat(18000) + " end of long subject");
  git("commit", "--allow-empty", "-qF", message);
  const head = git("rev-parse", "HEAD");
  const first = scan();
  assert.deepEqual(first.overflow, ["git"]);
  assert.match(first.digest, /newest change/);
  assert.equal(first.nextWatermark.lastGitHead, before);
  commit(first);
  git("commit", "--allow-empty", "-qm", "later change");
  const second = scan();
  assert.match(second.digest, /end of long subject.*older change/s);
  assert.doesNotMatch(second.digest, /newest change|later change/);
  assert.equal(second.nextWatermark.lastGitHead, head);
  commit(second);
  const third = scan();
  assert.match(third.digest, /later change/);
  assert.deepEqual(third.overflow, []);
});

test("only the local curator can harvest workspace-wide evidence in a Bot session", t => {
  const { write, scan } = fixture(t);
  write(log, lines({ type: "compaction", summary: "private case" }));
  assert.throws(() => scan("reviewer"), { stdout: /Only curator/ });
  assert.throws(() => scan(" "), { stdout: /Bot/ });
  assert.match(scan("CuRaToR").digest, /private case/);
});

test("a linked runtime directory cannot redirect the scanner to another workspace", t => {
  const { home, scan } = fixture(t);
  const other = fixture(t);
  other.write(log, lines({ type: "compaction", summary: "foreign case" }));
  symlinkSync(join(other.home, runtime), join(home, runtime), "junction");
  assert.throws(() => scan(), { stdout: /Linked harvest source/ });
});

test("harvest-records rejects hard links to another workspace's records and watermark", t => {
  const { home, scan } = fixture(t);
  const other = fixture(t);
  for (const source of [".scratch/round/result.md", `${runtime}/board/tasks/a/task.json`, log, `${runtime}/memory/watermark.json`]) {
    const local = join(home, source);
    mkdirSync(dirname(local), { recursive: true });
    linkSync(other.write(source, '{"version":1,"timeline":[]}\n'), local);
    assert.throws(() => scan(), { stdout: /Linked harvest source/ }, source);
    rmSync(local);
  }
});

test("harvest-records rejects linked Board databases and SQLite sidecars before opening them", t => {
  const { home, scan } = fixture(t);
  const { database } = boardPaths(home);
  migrateBoard(home);
  const foreign = fixture(t).write("foreign", "private");
  for (const suffix of ["-wal", "-shm", "-journal", ""]) {
    if (!suffix) rmSync(database);
    linkSync(foreign, database + suffix);
    assert.throws(() => scan(), { stdout: /Linked harvest source/ }, database + suffix);
    rmSync(database + suffix);
  }
});

test("harvest-records leaves an orphan WAL for Board recovery without creating shared memory", t => {
  const { home, scan } = fixture(t);
  const { database } = boardPaths(home);
  migrateBoard(home);
  writeFileSync(`${database}-wal`, "incomplete");
  assert.throws(() => scan(), { stdout: /requires recovery/ });
  assert.equal(existsSync(`${database}-shm`), false);
});

test("a live Board timeline advances even if the filesystem stamp repeats", t => {
  const { write, scan, commit } = fixture(t);
  const save = (event: string) => {
    const path = write(`${runtime}/board/tasks/open/task.json`, JSON.stringify({
      title: "follow-up", status: "working", timeline: [{ kind: "message", id: event, text: event }],
    }));
    utimesSync(path, 100, 100);
  };
  save("first");
  commit(scan());
  save("later");
  assert.match(scan().digest, /later/);
});

test("short directives survive while pasted diffs and verbose test logs are excluded", t => {
  const { write, scan } = fixture(t);
  write(log, lines(msg("user", "wrong target " + "x".repeat(510) + "tail of directive"),
    msg("user", "diff --git a/large b/large\n" + "+ error: wrong value\n".repeat(100)),
    msg("user", "FAIL unit tests\n" + "AssertionError: wrong output\n".repeat(100))));
  const { digest } = scan();
  assert.match(digest, /wrong target/);
  assert.doesNotMatch(digest, /tail of directive|diff --git|FAIL unit/);
});
