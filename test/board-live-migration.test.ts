import assert from "node:assert/strict";
import { createTaskRecord } from "@herdr-bots/collab/tasks";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test, { type TestContext } from "node:test";
import { migrateBoard } from "@herdr-bots/collab/maintenance";
import { boardServicePaths } from "@herdr-bots/board/client/paths";
import { boardPaths, boardTaskFile } from "@herdr-bots/collab/paths";
import { listTasks, readTaskOrNull } from "@herdr-bots/collab/storage";
import { removeArtifact } from "@herdr-bots/collab/artifacts";
import { withBoardDatabase } from "./support/board-database.ts";
import { localFixture, startServer } from "./support/task-handoff.ts";

function put(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(value));
}

function liveLegacyBoard(t: TestContext) {
  const { home, second, cli } = localFixture(t);
  const paths = boardPaths(home);
  for (const suffix of ["", "-wal", "-shm"]) rmSync(paths.database + suffix, { force: true });
  const task = createTaskRecord({
    home: second, title: "Before cutover", workspace: home, cwd: home, source: "cli",
    owner: { name: "supervisor", workspace: home, session: "resident", terminalId: "t1000" },
  });
  put(boardPaths(home).workspacesFile, { workspaces: [second] });
  const file = boardTaskFile(home, task.id);
  const server = {
    home, pid: process.pid, host: "127.0.0.1", port: 12345, token: "fixture", startedAt: new Date().toISOString(),
  };
  put(file, task);
  put(boardServicePaths(home).serverFile, server);
  return { home, second, cli, task, file, paths, server };
}

test("ordinary reads reject legacy JSON with migration guidance without touching the directory", t => {
  const { home, task, file, paths } = liveLegacyBoard(t);
  const before = readdirSync(paths.dir, { recursive: true });
  const bytes = readFileSync(file);
  assert.throws(() => readTaskOrNull(home, task.id), /board migrate --dry-run --json.*board migrate --json/);
  assert.deepEqual(readdirSync(paths.dir, { recursive: true }), before);
  assert.deepEqual(readFileSync(file), bytes);
  assert.equal(existsSync(paths.database), false);
});

test("explicit migration allows read-only inventory, protects live JSON and imports the last revision", t => {
  const { home, cli, task, file, paths, server } = liveLegacyBoard(t);
  const args = ["migrate", "--json", "--home", home];
  const bytes = readFileSync(file);
  const dryRun = cli([...args, "--dry-run"]);
  assert.equal(dryRun.status, 0, dryRun.stderr);
  const report = JSON.parse(dryRun.stdout);
  assert.equal(report.counts.tasks, 1);
  assert.equal(report.from, 0);
  assert.equal(report.to, 3);
  assert.equal(report.imported, 0);
  assert.equal(report.archived, 0);
  assert.equal(existsSync(paths.database), false);
  assert.deepEqual(readFileSync(file), bytes);

  writeFileSync(paths.database, "");
  const blocked = cli(args);
  assert.equal(blocked.status, 1);
  assert.match(blocked.stderr, /stop.*Board.*migrat/i);
  assert.deepEqual(readFileSync(file), bytes);
  rmSync(paths.database, { force: true });

  const final = { ...task, summary: "Last update before shutdown" };
  put(file, final);
  const finalBytes = readFileSync(file);
  put(boardServicePaths(home).serverFile, { ...server, pid: 2147483647 });
  const migrated = cli(args);
  assert.equal(migrated.status, 0, migrated.stderr);
  const { backupDir } = JSON.parse(migrated.stdout);
  assert.deepEqual(readFileSync(join(backupDir, relative(paths.dir, file))), finalBytes);
  assert.equal(readTaskOrNull(home, task.id)?.summary, "Last update before shutdown");
  assert.equal(existsSync(file), false);
});

test("artifact removal opens the store before rejecting an invalid id", t => {
  const { home } = localFixture(t);
  const { workspacesFile } = boardPaths(home);
  assert.throws(() => removeArtifact(home, "../bad"), { message: "Artifact not found: ../bad", statusCode: 404 });
  assert.equal(existsSync(workspacesFile), false);
  withBoardDatabase(home, db => db.exec("PRAGMA user_version=99"));
  assert.throws(() => removeArtifact(home, "../bad"), /Unsupported Board database version 99/);
});

test("migration survives a competing writer during the switch to WAL", t => {
  const { home, paths, server, task } = liveLegacyBoard(t);
  put(boardServicePaths(home).serverFile, { ...server, pid: 2147483647 });
  const writer = new DatabaseSync(paths.database);
  writer.exec("BEGIN IMMEDIATE");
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
  migrateBoard(home);
  await startServer(t, { home, hcEnabled: false });
  const [report, tasks] = await Promise.all([
    cliOnline(["migrate", "--json", "--home", home], {}),
    cliOnline(["task", "ls", "--json", "--home", home], {}),
  ]);
  assert.equal(report.imported, 0);
  assert.deepEqual(tasks, []);
});
