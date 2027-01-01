import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import * as fc from "fast-check";
import { migrateBoard } from "@herdr-bots/collab/maintenance";
import { addUserFollowup, answerTaskAsk, createTask, createTaskRecord, openTaskAsk } from "@herdr-bots/collab/tasks";
import { commitTask, readTask } from "@herdr-bots/collab/storage";
import { createBoardItem, readBoardItem } from "@herdr-bots/collab/asks";
import { WorkspaceRegistry } from "@herdr-bots/collab/registry";
import { listArtifacts } from "@herdr-bots/collab/artifacts";
import { listDeliveries } from "@herdr-bots/collab/queue";
import { boardPaths, boardTaskFile } from "@herdr-bots/collab/paths";
import { withBoardDatabase, createLegacyDatabase } from "./support/board-database.ts";
import { localFixture } from "./support/task-handoff.ts";

function put(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(value));
}

const NOW = "2026-01-01T00:00:00.000Z";

function legacyTask(home: string) {
  const base = createTask({
    id: "task-legacy", title: "Legacy task", workspace: home, cwd: home, source: "cli",
    owner: { name: "supervisor", workspace: home, session: "resident", terminalId: "t1000" },
    files: ["/tmp/brief.md", "att1-brief.md"], artifacts: ["art-doc"],
  });
  return addUserFollowup(base, "Read attachment", {
    delivery: "queued", deliveryId: "deliv-1", terminalId: "t1000", eventId: "ev-followup",
    attachments: [{ name: "note.txt", storageName: "att2-note.txt" }],
  }).task;
}

function legacyArtifact(home: string) {
  return {
    id: "art-doc", name: "art-doc", title: "Doc", scope: "tag", kind: "file", sourceType: "local",
    source: join(home, "doc.txt"), entry: null, readToken: "tok-doc", home,
    createdAt: NOW, updatedAt: NOW,
  };
}

function legacyItem(home: string, id: string, taskId?: string) {
  return {
    id, home, title: id, summary: "", scope: null, replyTo: "t1000",
    ...(taskId ? { taskId } : {}), bot: "supervisor", team: null, role: null, runId: null,
    status: "open", fields: [], files: [], artifacts: taskId ? ["art-doc"] : [],
    createdAt: NOW, delivery: { status: "pending", target: "t1000", attempts: 0 },
  };
}

function seedV2(home: string, options: { wal?: boolean } = {}) {
  const task = legacyTask(home);
  const artifact = legacyArtifact(home);
  rmSync(boardPaths(home).database, { force: true });
  rmSync(boardPaths(home).database + "-wal", { force: true });
  rmSync(boardPaths(home).database + "-shm", { force: true });
  const missing = join(home, "gone-workspace");
  createLegacyDatabase(home, 2, db => {
    db.prepare("INSERT INTO workspaces(id,data) VALUES ('registry',?)")
      .run(JSON.stringify({ workspaces: [home, missing], defaultWorkspace: home }));
    db.prepare("INSERT INTO tasks(id,data) VALUES (?,?)").run(task.id, JSON.stringify(task));
    db.prepare("INSERT INTO artifacts(id,data) VALUES (?,?)").run(artifact.id, JSON.stringify(artifact));
    db.prepare("INSERT INTO items(id,data) VALUES (?,?)").run("q-task", JSON.stringify(legacyItem(home, "q-task", task.id)));
    db.prepare("INSERT INTO items(id,data) VALUES (?,?)").run("q-ws", JSON.stringify(legacyItem(home, "q-ws")));
    db.prepare("INSERT INTO delivery_queue(id,data) VALUES (?,?)")
      .run("deliv-1", JSON.stringify({ target: "t1000", message: "Original", context: { eventId: "ev-followup" } }));
  }, options);
  return { task, artifact, missing };
}

test("v2-to-v3 migration reports compute, preserves relationships and records scope counts", t => {
  const { home } = localFixture(t);
  const { task } = seedV2(home);
  const dry = migrateBoard(home, true);
  assert.equal(dry.database, boardPaths(home).database);
  assert.equal(dry.dryRun, true);
  assert.equal(dry.from, 2);
  assert.equal(dry.to, 3);
  assert.equal(typeof dry.sourceFingerprint, "string");
  assert.deepEqual(dry.conflicts, []);
  assert.equal(dry.imported, 0);
  assert.equal(dry.archived, 0);
  assert.equal(dry.backupDir, "");
  assert.equal(dry.estimatedChanges.workspaces, 2);
  assert.equal(dry.estimatedChanges.registry, 1);
  assert.equal(dry.estimatedChanges.tasks, 1);
  assert.equal(dry.estimatedChanges.asks, 2);
  assert.equal(dry.estimatedChanges.artifacts, 1);
  assert.equal(dry.estimatedChanges.task_artifacts, 1);
  assert.equal(dry.estimatedChanges.ask_artifacts, 1);
  assert.equal(dry.estimatedChanges.task_files, 3);
  assert.equal(dry.estimatedChanges.delivery_queue, 0);
  assert.deepEqual(dry.scopeCounts, {
    workspace: { asks: 1, artifacts: 1 }, task: { asks: 1, artifacts: 0, files: 3 },
  });

  const report = migrateBoard(home, false, { fingerprint: dry.sourceFingerprint });
  assert.equal(report.from, 2);
  assert.equal(report.to, 3);
  assert.deepEqual(report.conflicts, []);
  assert.deepEqual(report.estimatedChanges, dry.estimatedChanges);
  assert.deepEqual(report.scopeCounts, dry.scopeCounts);
  assert.equal(report.archived, 0);

  const migrated = readTask(home, task.id);
  assert.deepEqual(migrated, task);
  assert.equal(migrated.revision, 1);
  const taskAsk = readBoardItem(home, "q-task");
  const workspaceAsk = readBoardItem(home, "q-ws");
  assert.deepEqual(taskAsk.assetScope, { kind: "task", taskId: task.id });
  assert.equal(taskAsk.taskId, task.id);
  assert.equal(workspaceAsk.assetScope.kind, "workspace");
  assert.equal("taskId" in workspaceAsk, false);
  assert.deepEqual(taskAsk.artifacts, ["art-doc"]);
  assert.equal(listArtifacts(home).length, 1);
  assert.deepEqual(listDeliveries(home).map(row => row.id), ["deliv-1"]);

  withBoardDatabase(home, db => {
    assert.equal(db.prepare("PRAGMA user_version").get()?.user_version, 3);
    assert.equal(db.prepare("PRAGMA foreign_key_check").all().length, 0);
    assert.equal(db.prepare("PRAGMA integrity_check").get()?.integrity_check, "ok");
    const files = db.prepare("SELECT storage_name,kind,event_id FROM task_files WHERE task_id=? ORDER BY position").all(task.id);
    assert.deepEqual(files.map(row => ({ ...row })), [
      { storage_name: "/tmp/brief.md", kind: "reference", event_id: null },
      { storage_name: "att1-brief.md", kind: "upload", event_id: null },
      { storage_name: "att2-note.txt", kind: "upload", event_id: "ev-followup" },
    ]);
    const storedTask = JSON.parse(String((db.prepare("SELECT data FROM tasks WHERE id=?").get(task.id) as { data: string }).data));
    assert.equal("files" in storedTask, false);
    assert.equal("artifacts" in storedTask, false);
    const missingRow = db.prepare("SELECT registered FROM workspaces WHERE canonical_path=?").get(join(home, "gone-workspace"));
    assert.equal(missingRow?.registered, 0);
    const plan = (sql: string) => db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all()
      .map(row => String((row as Record<string, unknown>).detail)).join(" ");
    assert.match(plan("SELECT id FROM asks WHERE scope_kind='workspace' AND scope_id='x' AND status='open' ORDER BY created_at DESC, id"),
      /asks_scope/);
    assert.match(plan("SELECT id FROM asks WHERE status='open' ORDER BY created_at DESC, id"), /asks_status/);
    assert.match(plan("SELECT id FROM artifacts WHERE scope_kind='workspace' AND scope_id='x' ORDER BY updated_at DESC, id"),
      /artifacts_scope/);
    assert.match(plan("SELECT id FROM tasks WHERE status='working'"), /tasks_status/);
  });
});

test("dry-run on a WAL database is a zero-side-effect read of main plus WAL frames", t => {
  const { home } = localFixture(t);
  const { task } = seedV2(home);
  const { database } = boardPaths(home);
  const writer = new DatabaseSync(database);
  try {
    const extra = createTask({
      id: "task-wal", title: "In WAL", workspace: home, cwd: home, source: "cli",
      owner: { name: "supervisor", workspace: home, session: "resident", terminalId: "t1000" },
    });
    writer.prepare("INSERT INTO tasks(id,data) VALUES (?,?)").run(extra.id, JSON.stringify(extra));
    assert.ok(statSync(database + "-wal").size > 0);
    const beforeMain = readFileSync(database);
    const beforeWal = readFileSync(database + "-wal");
    const beforeEntries = readdirSync(boardPaths(home).dir, { recursive: true });
    const mainMtime = statSync(database).mtimeMs;
    const walMtime = statSync(database + "-wal").mtimeMs;
    const dry = migrateBoard(home, true);
    assert.equal(dry.counts.tasks, 2);
    assert.equal(dry.estimatedChanges.tasks, 2);
    assert.deepEqual(dry.conflicts, []);
    assert.deepEqual(readFileSync(database), beforeMain);
    assert.deepEqual(readFileSync(database + "-wal"), beforeWal);
    assert.equal(statSync(database).mtimeMs, mainMtime);
    assert.equal(statSync(database + "-wal").mtimeMs, walMtime);
    assert.deepEqual(readdirSync(boardPaths(home).dir, { recursive: true }), beforeEntries);
    assert.equal(existsSync(join(boardPaths(home).dir, "legacy-json-backup-x")), false);
    const migrated = migrateBoard(home, false, { fingerprint: dry.sourceFingerprint });
    assert.equal(migrated.estimatedChanges.tasks, 2);
    assert.deepEqual(readTask(home, task.id), task);
    assert.equal(readTask(home, extra.id).title, "In WAL");
  } finally { writer.close(); }
});

test("fingerprint mismatch and conflicts block explicit migration with zero writes", t => {
  const { home } = localFixture(t);
  seedV2(home);
  const before = readdirSync(boardPaths(home).dir, { recursive: true })
    .map(name => [name, readFileSync(join(boardPaths(home).dir, name))] as const)
    .filter(([name]) => !name.endsWith("-wal") && !name.endsWith("-shm"));
  assert.throws(() => migrateBoard(home, false, { fingerprint: "deadbeef" }), /fingerprint mismatch/);
  assert.deepEqual(readdirSync(boardPaths(home).dir, { recursive: true })
    .map(name => [name, readFileSync(join(boardPaths(home).dir, name))] as const)
    .filter(([name]) => !name.endsWith("-wal") && !name.endsWith("-shm")), before);

  rmSync(boardPaths(home).database, { force: true });
  rmSync(boardPaths(home).database + "-wal", { force: true });
  rmSync(boardPaths(home).database + "-shm", { force: true });
  createLegacyDatabase(home, 2, db => {
    db.prepare("INSERT INTO items(id,data) VALUES (?,?)")
      .run("q-orphan", JSON.stringify(legacyItem(home, "q-orphan", "missing-task")));
  });
  const dry = migrateBoard(home, true);
  assert.ok(dry.conflicts.some(conflict => conflict.kind === "missing_task" && conflict.id === "q-orphan"));
  const dbBytes = readFileSync(boardPaths(home).database);
  assert.throws(() => migrateBoard(home), /blocked by 1 conflict/);
  assert.deepEqual(readFileSync(boardPaths(home).database), dbBytes);
});

test("wrong version, unknown table shapes and mid-transform failures roll back byte-for-byte", t => {
  const { home } = localFixture(t);
  seedV2(home);
  const { database } = boardPaths(home);
  withBoardDatabase(home, db => db.exec("PRAGMA user_version=99"));
  const badVersion = readFileSync(database);
  assert.ok(migrateBoard(home, true).conflicts.some(conflict => conflict.kind === "unsupported_version"));
  assert.throws(() => migrateBoard(home), /Unsupported Board database version 99/);
  assert.deepEqual(readFileSync(database), badVersion);

  rmSync(database, { force: true });
  rmSync(database + "-wal", { force: true });
  rmSync(database + "-shm", { force: true });
  createLegacyDatabase(home, 2, db => {
    db.exec("CREATE TABLE mystery(id TEXT) STRICT");
    db.exec("PRAGMA user_version=2");
  });
  const unknownBefore = readFileSync(database);
  assert.ok(migrateBoard(home, true).conflicts.some(conflict => conflict.kind === "unknown_schema"));
  assert.throws(() => migrateBoard(home), /Unrecognized table "mystery"/);
  assert.deepEqual(readFileSync(database), unknownBefore);

  rmSync(database, { force: true });
  rmSync(database + "-wal", { force: true });
  rmSync(database + "-shm", { force: true });
  createLegacyDatabase(home, 2, db => {
    const task = legacyTask(home);
    db.prepare("INSERT INTO tasks(id,data) VALUES (?,?)").run(task.id, JSON.stringify(task));
    db.exec("CREATE INDEX asks_scope ON items(data)");
  });
  const taskFile = boardTaskFile(home, "task-legacy");
  put(taskFile, legacyTask(home));
  const legacyBytes = readFileSync(taskFile);
  const failureBefore = readFileSync(database);
  assert.throws(() => migrateBoard(home), /asks_scope/);
  assert.deepEqual(readFileSync(database), failureBefore);
  assert.deepEqual(readFileSync(taskFile), legacyBytes);
  withBoardDatabase(home, db => {
    assert.equal(db.prepare("PRAGMA user_version").get()?.user_version, 2);
    assert.equal(db.prepare("SELECT count(*) AS n FROM tasks").get()?.n, 1);
  });
});

test("archive interruption after commit resumes on rerun without duplicate import", t => {
  const { home } = localFixture(t);
  for (const suffix of ["", "-wal", "-shm"]) rmSync(boardPaths(home).database + suffix, { force: true });
  const task = createTask({
    id: "task-archive", title: "Archive", workspace: home, cwd: home, source: "cli",
    owner: { name: "supervisor", workspace: home, session: "resident", terminalId: "t1000" },
  });
  const file = boardTaskFile(home, task.id);
  put(file, task);
  const restricted = process.platform !== "win32" && process.getuid?.() !== 0;
  if (restricted) chmodSync(dirname(file), 0o500);
  let first;
  try { first = migrateBoard(home); }
  finally { if (restricted) chmodSync(dirname(file), 0o700); }
  assert.equal(first.imported, 1);
  if (restricted) {
    assert.ok(existsSync(file));
    assert.match(first.warnings.join(" "), /task\.json/);
  }
  const rerun = migrateBoard(home);
  assert.equal(rerun.imported, 0);
  assert.equal(rerun.archived, restricted ? 1 : 0);
  assert.equal(existsSync(file), false);
  assert.deepEqual(readTask(home, task.id), task);
  assert.equal(migrateBoard(home).imported, 0);
});

test("migrate CLI supports --fingerprint and reports structured fields", t => {
  const { home, root, cli } = localFixture(t);
  for (const suffix of ["", "-wal", "-shm"]) rmSync(boardPaths(home).database + suffix, { force: true });
  const task = createTask({
    id: "task-cli", title: "CLI", workspace: home, cwd: home, source: "cli",
    owner: { name: "supervisor", workspace: home, session: "resident", terminalId: "t1000" },
  });
  put(boardTaskFile(home, task.id), task);
  const dryRun = cli(["migrate", "--dry-run", "--json", "--home", home]);
  assert.equal(dryRun.status, 0, dryRun.stderr);
  const dry = JSON.parse(dryRun.stdout);
  assert.equal(dry.from, 0);
  assert.equal(dry.to, 3);
  assert.equal(dry.dryRun, true);
  assert.equal(dry.counts.tasks, 1);
  assert.ok(dry.sourceFingerprint);
  const mismatch = cli(["migrate", "--json", "--home", home, "--fingerprint", "bad-hash"]);
  assert.equal(mismatch.status, 1);
  assert.match(mismatch.stderr, /fingerprint mismatch/i);
  assert.equal(existsSync(boardPaths(home).database), false);
  const run = cli(["migrate", "--json", "--home", home, "--fingerprint", dry.sourceFingerprint]);
  assert.equal(run.status, 0, run.stderr);
  const report = JSON.parse(run.stdout);
  assert.equal(report.imported, 1);
  assert.equal(report.archived, 1);
  assert.ok(report.backupDir.startsWith(join(boardPaths(home).dir, "legacy-json-backup-")));
  assert.deepEqual(readTask(home, task.id), task);
  void root;
});

test("property: source fingerprints are deterministic and migration reruns are idempotent", () => {
  fc.assert(fc.property(
    fc.tuple(fc.stringMatching(/^[a-z0-9]{1,8}$/), fc.integer({ min: 0, max: 9999 })),
    ([slug, value]) => {
      const root = mkdtempSync(join(tmpdir(), "hb-v3-prop-"));
      try {
        const home = join(root, "home");
        const item = { ...legacyItem(home, `q-${slug}`), title: `${slug}-${value}` };
        put(join(boardPaths(home).dir, "items", `${item.id}.json`), item);
        const before = migrateBoard(home, true);
        const again = migrateBoard(home, true);
        if (before.sourceFingerprint !== again.sourceFingerprint) return false;
        if (before.estimatedChanges.asks !== 1) return false;
        const report = migrateBoard(home, false, { fingerprint: before.sourceFingerprint });
        if (report.imported !== 1 || report.archived !== 1) return false;
        const rerun = migrateBoard(home);
        if (rerun.imported !== 0 || rerun.archived !== 0) return false;
        if (readBoardItem(home, item.id).title !== `${slug}-${value}`) return false;
        const changed = { ...item, title: `${slug}-${value}-changed` };
        put(join(boardPaths(home).dir, "items", `${item.id}.json`), changed);
        return migrateBoard(home, true).sourceFingerprint !== before.sourceFingerprint;
      } finally { rmSync(root, { recursive: true, force: true }); }
    },
  ), { seed: 42, numRuns: 8 });
});

test("task revisions increment on aggregate writes and stay stable on no-op commits", t => {
  const { home } = localFixture(t);
  const task = createTaskRecord({
    home, title: "Revision", workspace: home, cwd: home, source: "cli",
    owner: { name: "supervisor", workspace: home, session: "resident", terminalId: "t1000" },
  });
  assert.equal(task.revision, 1);
  commitTask(home, task.id, current => current);
  assert.equal(readTask(home, task.id).revision, 1);
  commitTask(home, task.id, current => ({ ...current, summary: "changed" }));
  assert.equal(readTask(home, task.id).revision, 2);
  const item = createBoardItem({ home, title: "Ask", taskId: task.id, askerRoleId: "owner-1", askedEpoch: 1 });
  commitTask(home, task.id, current => openTaskAsk(current, item.id, { home, askerId: "owner-1" }));
  assert.equal(readTask(home, task.id).revision, 3);
  commitTask(home, task.id, current => answerTaskAsk(current, item.id));
  assert.equal(readTask(home, task.id).revision, 4);
  withBoardDatabase(home, db => {
    assert.equal(db.prepare("SELECT revision FROM tasks WHERE id=?").get(task.id)?.revision, 4);
  });
});

test("workspace identities stay stable across default switches, unregister and re-register", t => {
  const { home, second, root } = localFixture(t);
  const third = join(root, "third");
  mkdirSync(third, { recursive: true });
  const registry = new WorkspaceRegistry(home);
  const rows = () => {
    let value: Array<{ id: string; canonical_path: string; registered: number }> = [];
    withBoardDatabase(home, db => {
      value = db.prepare("SELECT id,canonical_path,registered FROM workspaces ORDER BY rowid").all() as typeof value;
    });
    return value;
  };
  const hostId = rows().find(row => row.canonical_path === home)?.id;
  assert.ok(hostId);
  assert.equal(rows().find(row => row.canonical_path === home)?.registered, 1);
  registry.register(third);
  const thirdId = rows().find(row => row.canonical_path === third)?.id;
  assert.ok(thirdId);
  assert.equal(registry.setDefault(third), third);
  withBoardDatabase(home, db => {
    assert.equal(db.prepare("SELECT default_id FROM registry").get()?.default_id, thirdId);
  });
  const removed = registry.remove(third);
  assert.equal(removed.defaultReset, true);
  assert.equal(rows().find(row => row.id === thirdId)?.registered, 0);
  assert.deepEqual(registry.snapshot().workspaces, [home, second]);
  withBoardDatabase(home, db => {
    assert.equal(db.prepare("SELECT default_id FROM registry").get()?.default_id, null);
  });
  assert.equal(registry.register(third).added, true);
  assert.equal(rows().find(row => row.id === thirdId)?.registered, 1);
  assert.throws(() => registry.remove(home), /host workspace cannot be removed/);
  const symlink = join(root, "third-alias");
  symlinkSync(third, symlink);
  assert.equal(new WorkspaceRegistry(home).register(symlink).added, false);
});

test("dry-run reports orphan attachments and unknown legacy files without deleting them", t => {
  const { home } = localFixture(t);
  for (const suffix of ["", "-wal", "-shm"]) rmSync(boardPaths(home).database + suffix, { force: true });
  const { dir } = boardPaths(home);
  put(join(dir, "tasks", "task-orphan", "files", "att1-lost.txt"), "bytes");
  put(join(dir, "notes.json"), { note: true });
  const dry = migrateBoard(home, true);
  const kinds = dry.orphans.map(orphan => orphan.kind).sort();
  assert.deepEqual(kinds, ["orphan_attachment", "unknown_legacy_file"]);
  assert.ok(existsSync(join(dir, "tasks", "task-orphan", "files", "att1-lost.txt")));
  assert.ok(existsSync(join(dir, "notes.json")));
  const report = migrateBoard(home);
  assert.deepEqual(report.conflicts, []);
  assert.deepEqual(report.orphans.map(orphan => orphan.kind).sort(), kinds);
  assert.ok(existsSync(join(dir, "tasks", "task-orphan", "files", "att1-lost.txt")));
  assert.ok(existsSync(join(dir, "notes.json")));
});

test("corrupt database headers fail dry-run and execution without modification", t => {
  const { home } = localFixture(t);
  const { database } = boardPaths(home);
  for (const suffix of ["", "-wal", "-shm"]) rmSync(database + suffix, { force: true });
  writeFileSync(database, "definitely not sqlite");
  const dry = migrateBoard(home, true);
  assert.ok(dry.conflicts.some(conflict => conflict.kind === "corrupt_database"));
  assert.throws(() => migrateBoard(home), /not a readable SQLite/);
  assert.equal(readFileSync(database, "utf8"), "definitely not sqlite");
});
