import assert from "node:assert/strict";
import { createTaskRecord } from "@herdr-bots/collab/tasks";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test, { type TestContext } from "node:test";
import { migrateBoard } from "@herdr-bots/collab/maintenance";
import { boardServicePaths } from "@herdr-bots/board/client/paths";
import { boardPaths, boardTaskFile } from "@herdr-bots/collab/paths";
import { listTasks, readTaskOrNull } from "@herdr-bots/collab/storage";
import { atomicWriteJson } from "@herdr-bots/board/client/io";
import { removeArtifact } from "@herdr-bots/collab/artifacts";
import { withBoardDatabase } from "./support/board-database.ts";
import { localFixture, startServer } from "./support/task-handoff.ts";

function liveLegacyBoard(t: TestContext) {
  const { home, second, cli } = localFixture(t);
  const task = createTaskRecord({
    home: second, title: "Before cutover", workspace: home, cwd: home, source: "cli",
    owner: { name: "supervisor", workspace: home, session: "resident", terminalId: "t1000" },
  });
  const file = boardTaskFile(home, task.id);
  const paths = boardPaths(home);
  const server = {
    home, pid: process.pid, host: "127.0.0.1", port: 12345, token: "fixture", startedAt: new Date().toISOString(),
  };
  atomicWriteJson(file, task);
  atomicWriteJson(boardServicePaths(home).serverFile, server);
  return { home, second, cli, task, file, paths, server };
}

test("first task read waits for the legacy Board to stop and imports its last revision", t => {
  const { home, task, file, paths, server } = liveLegacyBoard(t);
  const before = readdirSync(paths.dir, { recursive: true });
  const bytes = readFileSync(file);
  assert.throws(() => readTaskOrNull(home, task.id), /stop.*Board.*migrat/i);
  assert.deepEqual(readdirSync(paths.dir, { recursive: true }), before);
  assert.deepEqual(readFileSync(file), bytes);

  const final = { ...task, summary: "Last update before shutdown" };
  atomicWriteJson(file, final);
  atomicWriteJson(boardServicePaths(home).serverFile, { ...server, pid: 2147483647 });
  assert.deepEqual(readTaskOrNull(home, task.id), final);
  assert.equal(existsSync(file), false);
});

test("migrate allows inventory but protects live JSON even after interrupted database creation", t => {
  const { home, second, cli, task, file, paths, server } = liveLegacyBoard(t);
  const args = ["migrate", "--json", "--home", home];
  const bytes = readFileSync(file);
  const dryRun = cli([...args, "--dry-run"]);
  assert.equal(dryRun.status, 0, dryRun.stderr);
  assert.equal(JSON.parse(dryRun.stdout).counts.tasks, 1);
  assert.equal(existsSync(paths.database), false);

  writeFileSync(paths.database, "");
  const blocked = cli(args);
  assert.equal(blocked.status, 1);
  assert.match(blocked.stderr, /stop.*Board.*migrat/i);
  assert.deepEqual(readFileSync(file), bytes);

  atomicWriteJson(boardServicePaths(home).serverFile, { ...server, home: second });
  const migrated = cli(args);
  assert.equal(migrated.status, 0, migrated.stderr);
  const { backupDir } = JSON.parse(migrated.stdout);
  assert.deepEqual(readFileSync(join(backupDir, relative(paths.dir, file))), bytes);
  assert.deepEqual(readTaskOrNull(home, task.id), task);
});

test("artifact removal opens the store before rejecting an invalid id", t => {
  const { home } = localFixture(t);
  const { workspacesFile } = boardPaths(home);
  assert.throws(() => removeArtifact(home, "../bad"), { message: "Artifact not found: ../bad", statusCode: 404 });
  assert.equal(existsSync(workspacesFile), false);
  withBoardDatabase(home, db => db.exec("PRAGMA user_version=99"));
  assert.throws(() => removeArtifact(home, "../bad"), /Unsupported Board database version 99/);
});

test("first migration survives a competing writer during the switch to WAL", t => {
  const { home, task, paths, server } = liveLegacyBoard(t);
  atomicWriteJson(boardServicePaths(home).serverFile, { ...server, pid: 2147483647 });
  const writer = new DatabaseSync(paths.database);
  writer.exec("BEGIN IMMEDIATE");
  // Release the real writer only once SQLite has reported contention to the first opener.
  const exec = DatabaseSync.prototype.exec;
  t.mock.method(DatabaseSync.prototype, "exec", function(this: DatabaseSync, sql: string) {
    try { exec.call(this, sql); }
    catch (error) {
      if (error instanceof Error && "errcode" in error && error.errcode === 5) exec.call(writer, "ROLLBACK");
      throw error;
    }
  });
  try { assert.equal(migrateBoard(home).counts.tasks, 1); }
  finally { writer.close(); }
  assert.deepEqual(readTaskOrNull(home, task.id), task);
  assert.equal(migrateBoard(home).imported, 0);
});

test("an initialized workspace reopens while another connection recovers the WAL", t => {
  const { home } = localFixture(t);
  migrateBoard(home);
  // Replay SQLITE_BUSY_RECOVERY from a competing opener, then use the real WAL.
  const busy = Object.assign(new Error("database is locked"), { code: "ERR_SQLITE_ERROR", errcode: 261 });
  t.mock.method(DatabaseSync.prototype, "exec", () => { throw busy; }, { times: 1 });
  assert.deepEqual(listTasks(home), []);
});

test("a running SQLite Board shares its initialized workspace with concurrent CLI calls", async t => {
  const { home, cliOnline } = localFixture(t);
  await startServer(t, { home, hcEnabled: false });
  const [report, tasks] = await Promise.all([
    cliOnline(["migrate", "--json", "--home", home], {}),
    cliOnline(["task", "ls", "--json", "--home", home], {}),
  ]);
  assert.equal(report.imported, 0);
  assert.deepEqual(tasks, []);
});
