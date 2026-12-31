import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import test, { type TestContext } from "node:test";
import { boardServicePaths } from "@herdr-bots/board/client/paths";
import { boardPaths, boardTaskFile } from "@herdr-bots/collab/paths";
import { atomicWriteJson, createTaskRecord, readTaskOrNull } from "@herdr-bots/board/store";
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
