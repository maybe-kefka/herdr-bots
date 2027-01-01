import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { WorkspaceRegistry } from "@herdr-bots/collab/registry";
import { createTask, createTaskRecord } from "@herdr-bots/collab/tasks";
import { createBoardItem, listBoardItems } from "@herdr-bots/collab/asks";
import { addArtifact, listArtifacts, readArtifact } from "@herdr-bots/collab/artifacts";
import { listTasks, readTask } from "@herdr-bots/collab/storage";
import { boardPaths, boardTaskFilesDir } from "@herdr-bots/collab/paths";
import { previewBoardImport, executeBoardImport, BoardImportBlockedError } from "@herdr-bots/collab/maintenance";
import {
  initHome, seedBasicSource, withDb, workspaceIdAt, writeFreezeLock,
} from "./support/collab-multi-import-kit.ts";
import { snapshotTree } from "./support/tree-snapshot.ts";
import { temporaryRoot } from "./support/board-server.ts";


function walCloneSource(root: string, name: string) {
  const original = seedBasicSource(join(root, name));
  const { database } = boardPaths(original.home);
  const writer = new DatabaseSync(database);
  try {
    writer.exec("PRAGMA journal_mode=WAL; PRAGMA wal_autocheckpoint=0");
    const hostRow = writer.prepare("SELECT id FROM workspaces WHERE canonical_path=?").get(original.home) as { id?: unknown } | undefined;
    assert.equal(typeof hostRow?.id, "string");
    const extra = createTask({
      id: "task-wal", title: "In WAL", workspace: original.home, cwd: original.home, source: "cli",
      owner: { name: "supervisor", workspace: original.home, session: "resident", terminalId: "t1000" },
    });
    const { files: _files, artifacts: _artifacts, revision: _revision, ...stored } = extra;
    writer.prepare("INSERT INTO tasks(id,workspace_id,data,revision) VALUES (?,?,?,?)")
      .run(extra.id, String(hostRow?.id), JSON.stringify(stored), extra.revision);
    const wal = `${database}-wal`;
    assert.ok(existsSync(wal) && statSync(wal).size > 0);
    const clone = join(root, `${name}-wal-clone`);
    cpSync(original.home, clone, { recursive: true });
    assert.ok(statSync(`${boardPaths(clone).database}-wal`).size > 0);
    return { ...original, home: clone, extraId: extra.id };
  } finally {
    writer.close();
  }
}

function readDb(home: string, inspect: (db: DatabaseSync) => void): void {
  withDb(home, inspect);
}

test("preview and execute import a complete source database into a new host", t => {
  const root = temporaryRoot(t, "hb-multi-import-");
  const source = seedBasicSource(join(root, "source"));
  const target = join(root, "target");
  mkdirSync(target, { recursive: true });
  const sourceDir = boardPaths(source.home).dir;
  const beforeSource = snapshotTree(source.home);
  const beforeBytes = readFileSync(boardPaths(source.home).database);

  const preview = previewBoardImport(target, { importFrom: [source.home] });
  assert.equal(preview.kind, "board-multi-import");
  assert.equal(preview.dryRun, true);
  assert.equal(preview.blocked, false);
  assert.deepEqual(preview.conflicts, []);
  assert.equal(preview.sources.length, 1);
  const sourceReport = preview.sources[0];
  assert.equal(sourceReport.status, "ready");
  assert.equal(sourceReport.counts.tasks, 1);
  assert.equal(sourceReport.counts.asks, 2);
  assert.equal(sourceReport.counts.artifacts, 2);
  assert.equal(sourceReport.counts.task_files, 1);
  assert.equal(sourceReport.taskFiles.total, 1);
  assert.equal(sourceReport.taskFiles.upload, 1);
  assert.deepEqual(sourceReport.taskFiles.missing, []);
  assert.equal(preview.target.exists, false);
  assert.equal(preview.target.willCreate, true);
  assert.equal(preview.globalInboxScopeImpact.workspaces.length, 1);
  assert.match(preview.globalInboxScopeImpact.note, /global inbox/i);
  assert.ok(preview.planned.inserted > 0);
  assert.deepEqual(snapshotTree(source.home), beforeSource);
  assert.deepEqual(readFileSync(boardPaths(source.home).database), beforeBytes);
  assert.equal(existsSync(boardPaths(target).dir), false);

  const report = executeBoardImport(target, { importFrom: [source.home], fingerprint: preview.fingerprint });
  assert.equal(report.executed, true);
  assert.equal(report.dryRun, false);
  assert.equal(report.blocked, false);
  assert.equal(report.imported, preview.planned.inserted);
  assert.equal(report.skipped, preview.planned.skipped);
  assert.equal(report.archived, 1);
  assert.equal(report.resumed, false);
  assert.equal(report.sources[0].archived, true);
  assert.ok(report.sources[0].backupDir.includes("import-archive"));
  assert.equal(existsSync(boardPaths(source.home).database), false);
  assert.equal(existsSync(join(boardPaths(source.home).dir, "import.lock")), false);
  assert.equal(existsSync(join(boardPaths(source.home).dir, "import.archive.json")), false);
  assert.equal(existsSync(join(report.sources[0].backupDir, "board.db")), true);
  assert.equal(existsSync(join(report.sources[0].backupDir, "manifest.json")), true);
  const archivedManifest = JSON.parse(readFileSync(join(report.sources[0].backupDir, "manifest.json"), "utf8")) as {
    receipts?: { count?: unknown; hash?: unknown };
  };
  assert.ok(typeof archivedManifest.receipts?.count === "number" && archivedManifest.receipts.count > 0);
  assert.match(String(archivedManifest.receipts?.hash), /^[0-9a-f]{64}$/);
  assert.equal(existsSync(join(sourceDir, "board.db")), false);
  assert.equal(existsSync(join(sourceDir, "import.lock")), false);
  assert.equal(existsSync(join(sourceDir, "import.archive.json")), false);
  assert.equal(readFileSync(join(boardTaskFilesDir(source.home, source.task.id), "att1-brief.txt"), "utf8"),
    "src attachment bytes");

  assert.deepEqual(readTask(target, source.task.id), source.task);
  assert.deepEqual(listTasks(target).map(task => task.id), [source.task.id]);
  assert.deepEqual(listBoardItems(target).map(item => item.id).sort(),
    [source.workspaceAsk.id, source.taskAsk.id].sort());
  assert.deepEqual(listArtifacts(target).map(artifact => artifact.id).sort(),
    [source.workspaceArtifact.id, source.taskArtifact.id].sort());
  const targetFile = join(boardTaskFilesDir(target, source.task.id), "att1-brief.txt");
  assert.equal(readFileSync(targetFile, "utf8"), "src attachment bytes");

  readDb(target, db => {
    assert.equal(db.prepare("PRAGMA user_version").get()?.user_version, 3);
    assert.equal(db.prepare("PRAGMA foreign_key_check").all().length, 0);
    assert.equal(db.prepare("PRAGMA integrity_check").get()?.integrity_check, "ok");
    assert.equal(db.prepare("SELECT registered FROM workspaces WHERE canonical_path=?").get(target)?.registered, 1);
    assert.equal(db.prepare("SELECT registered FROM workspaces WHERE canonical_path=?").get(source.home)?.registered, 0);
    const receipts = db.prepare("SELECT table_name,id FROM legacy_imports WHERE table_name LIKE 'import:%' ORDER BY table_name,id").all();
    assert.ok(receipts.some(row => String(row.table_name).endsWith(":task") && row.id === source.task.id));
    assert.ok(receipts.some(row => String(row.table_name).endsWith(":ask")));
    assert.ok(receipts.some(row => String(row.table_name).endsWith(":artifact")));
    const archive = db.prepare("SELECT source,hash,backup FROM legacy_archive WHERE source LIKE 'import:%'").all();
    assert.equal(archive.length, 1);
    assert.equal(archive[0].backup, report.sources[0].backupDir);
  });

  const afterPreview = previewBoardImport(target, { importFrom: [source.home] });
  assert.equal(afterPreview.blocked, false);
  assert.equal(afterPreview.sources[0].status, "archived");
  const rerun = executeBoardImport(target, { importFrom: [source.home], fingerprint: afterPreview.fingerprint });
  assert.equal(rerun.executed, true);
  assert.equal(rerun.imported, 0);
  assert.equal(rerun.archived, 0);
  assert.equal(rerun.resumed, true);
  assert.equal(rerun.sources[0].archived, true);
  assert.equal(listTasks(target).length, 1);
  assert.equal(listBoardItems(target).length, 2);
});

test("multiple sources merge identities, preserve registrations and child ordering", t => {
  const root = temporaryRoot(t, "hb-multi-merge-");
  const common = join(root, "common"), unregistered = join(root, "unregistered");
  mkdirSync(common, { recursive: true });
  const target = join(root, "target");
  initHome(target);
  new WorkspaceRegistry(target).register(common);
  const targetCommonId = workspaceIdAt(target, common);
  const artifactFile = join(root, "artifact.txt");
  writeFileSync(artifactFile, "artifact content");
  const a = join(root, "a");
  seedBasicSource(a, { prefix: "a" });
  new WorkspaceRegistry(a).register(common);
  const commonIdA = workspaceIdAt(a, common);
  const parent = createTaskRecord({
    home: a, id: "task-parent", title: "Parent", workspace: common, cwd: common, source: "cli",
    owner: { name: "supervisor", workspace: common, session: "resident", terminalId: "t1000" },
  });
  const child = createTaskRecord({
    home: a, id: "task-child", title: "Child", workspace: common, cwd: common, source: "cli",
    parentTaskId: parent.id,
    owner: { name: "supervisor", workspace: common, session: "resident", terminalId: "t1000" },
  });
  const unregTask = createTaskRecord({
    home: a, id: "task-unreg", title: "Unregistered", workspace: unregistered, cwd: unregistered, source: "cli",
    owner: { name: "supervisor", workspace: unregistered, session: "resident", terminalId: "t1000" },
  });
  const unregisteredId = workspaceIdAt(a, unregistered);
  const localArtifact = addArtifact({
    home: a, name: "local-art", target: artifactFile, cwd: root,
    assetScope: { kind: "workspace", workspaceId: commonIdA },
  }).artifact;
  const sourceLocal = readArtifact(a, localArtifact.id);
  const commonAsk = createBoardItem({ home: a, workspaceId: commonIdA, title: "Common ask", replyTo: "t1000" });
  const b = join(root, "b");
  seedBasicSource(b, { prefix: "b" });
  new WorkspaceRegistry(b).register(common);
  const report = executeBoardImport(target, { importFrom: [a, b] });
  assert.equal(report.blocked, false);
  assert.equal(report.archived, 2);
  assert.equal(listTasks(target).length, 5);
  readDb(target, db => {
    const commonRows = db.prepare("SELECT id,registered FROM workspaces WHERE canonical_path=?").all(common);
    assert.equal(commonRows.length, 1);
    assert.equal(commonRows[0].id, targetCommonId);
    assert.equal(commonRows[0].registered, 1);
    const unregRow = db.prepare("SELECT id,registered FROM workspaces WHERE canonical_path=?").get(unregistered);
    assert.ok(unregRow);
    assert.equal(unregRow.registered, 0);
    assert.equal(unregRow.id, unregisteredId);
    const order = db.prepare("SELECT id FROM tasks ORDER BY rowid").all().map(row => String(row.id));
    assert.ok(order.indexOf(parent.id) < order.indexOf(child.id));
    const unregWorkspace = db.prepare("SELECT workspace_id FROM tasks WHERE id=?").get(unregTask.id);
    assert.equal(unregWorkspace?.workspace_id, unregRow.id);
  });
  assert.deepEqual(readTask(target, child.id), child);
  assert.deepEqual(readTask(target, unregTask.id), unregTask);
  const targetArtifact = readArtifact(target, sourceLocal.id);
  assert.deepEqual(targetArtifact, { ...sourceLocal, home: common });
  assert.ok(targetArtifact.readToken);
  assert.equal(readBoardItemSafe(target, commonAsk.id)?.home, common);
});

function readBoardItemSafe(target: string, id: string): ReturnType<typeof listBoardItems>[number] | undefined {
  return listBoardItems(target).find(item => item.id === id);
}

test("dry-run keeps source WAL and target bytes and mtimes unchanged while reading WAL frames", t => {
  const root = temporaryRoot(t, "hb-multi-wal-");
  const source = seedBasicSource(join(root, "source"));
  const { database } = boardPaths(source.home);
  const writer = new DatabaseSync(database);
  try {
    writer.exec("PRAGMA journal_mode=WAL; PRAGMA wal_autocheckpoint=0");
    const hostRow = writer.prepare("SELECT id FROM workspaces WHERE canonical_path=?").get(source.home) as { id?: unknown } | undefined;
    assert.equal(typeof hostRow?.id, "string");
    const extra = createTask({
      id: "task-wal", title: "In WAL", workspace: source.home, cwd: source.home, source: "cli",
      owner: { name: "supervisor", workspace: source.home, session: "resident", terminalId: "t1000" },
    });
    const { files: _files, artifacts: _artifacts, revision: _revision, ...stored } = extra;
    writer.prepare("INSERT INTO tasks(id,workspace_id,data,revision) VALUES (?,?,?,?)")
      .run(extra.id, String(hostRow?.id), JSON.stringify(stored), extra.revision);
    const wal = `${database}-wal`;
    assert.ok(existsSync(wal) && readFileSync(wal).length > 0);
    const target = join(root, "target");
    initHome(target);
    createBoardItem({ home: target, title: "Target ask" });
    const sourceBefore = snapshotTree(source.home);
    const targetBefore = snapshotTree(target);
    const preview = previewBoardImport(target, { importFrom: [source.home] });
    assert.equal(preview.blocked, false);
    assert.equal(preview.sources[0].counts.tasks, 2);
    assert.equal(preview.target.counts.asks, 1);
    assert.deepEqual(snapshotTree(source.home), sourceBefore);
    assert.deepEqual(snapshotTree(target), targetBefore);
    writer.close();
    const afterClose = previewBoardImport(target, { importFrom: [source.home] });
    assert.equal(afterClose.blocked, false);
    assert.equal(afterClose.sources[0].counts.tasks, 2);
    const report = executeBoardImport(target, { importFrom: [source.home], fingerprint: afterClose.fingerprint });
    assert.equal(report.blocked, false);
    assert.equal(listTasks(target).length, 2);
    assert.ok(listTasks(target).some(task => task.id === "task-wal"));
  } finally {
    try { writer.close(); } catch { /* closed above */ }
  }
});

test("stale freeze locks recover on rerun while mismatched stale locks block", t => {
  const root = temporaryRoot(t, "hb-multi-stale-");
  const source = seedBasicSource(join(root, "source"));
  const target = join(root, "target");
  mkdirSync(target, { recursive: true });
  const base = previewBoardImport(target, { importFrom: [source.home] });
  writeFreezeLock(source.home, {
    pid: 2147483647, token: "stale-token", sourceId: base.sources[0].sourceId, fingerprint: base.sources[0].fingerprint,
  });
  const preview = previewBoardImport(target, { importFrom: [source.home] });
  assert.equal(preview.blocked, false);
  assert.equal(preview.sources[0].staleLock, true);
  const report = executeBoardImport(target, { importFrom: [source.home], fingerprint: base.fingerprint });
  assert.equal(report.archived, 1);
  assert.equal(report.resumed, true);
  assert.equal(existsSync(join(boardPaths(source.home).dir, "import.lock")), false);
  assert.equal(listTasks(target).length, 1);

  const other = seedBasicSource(join(root, "other"));
  const otherTarget = join(root, "other-target");
  mkdirSync(otherTarget, { recursive: true });
  const otherBase = previewBoardImport(otherTarget, { importFrom: [other.home] });
  writeFreezeLock(other.home, {
    pid: 2147483647, token: "stale-token", sourceId: otherBase.sources[0].sourceId, fingerprint: "wrong-fingerprint",
  });
  const before = snapshotTree(other.home);
  const mismatch = previewBoardImport(otherTarget, { importFrom: [other.home] });
  assert.equal(mismatch.blocked, true);
  assert.ok(mismatch.blockedReasons.some(reason => reason.startsWith("source_changed_since_lock:")));
  assert.throws(() => executeBoardImport(otherTarget, { importFrom: [other.home] }), BoardImportBlockedError);
  assert.deepEqual(snapshotTree(other.home), before);
  assert.equal(existsSync(boardPaths(otherTarget).database), false);
});

test("resume reuses prepared attachments and a failed database transaction cleans up new files", t => {
  const root = temporaryRoot(t, "hb-multi-resume-");
  const source = seedBasicSource(join(root, "prepared"));
  const target = join(root, "prepared-target");
  initHome(target);
  const targetAttachment = join(boardTaskFilesDir(target, source.task.id), "att1-brief.txt");
  mkdirSync(join(boardTaskFilesDir(target, source.task.id)), { recursive: true });
  writeFileSync(targetAttachment, "src attachment bytes");
  const preview = previewBoardImport(target, { importFrom: [source.home] });
  assert.equal(preview.blocked, false);
  assert.equal(preview.attachments.reused, 1);
  const report = executeBoardImport(target, { importFrom: [source.home], fingerprint: preview.fingerprint });
  assert.equal(report.attachments.prepared, 0);
  assert.equal(report.attachments.reused, 1);
  assert.equal(report.resumed, true);
  assert.equal(readFileSync(targetAttachment, "utf8"), "src attachment bytes");
  assert.equal(listTasks(target).length, 1);

  const failing = seedBasicSource(join(root, "failing"));
  const failingTarget = join(root, "failing-target");
  initHome(failingTarget);
  withDb(failingTarget, db => db.exec(`
    CREATE TRIGGER fail_task_insert BEFORE INSERT ON tasks BEGIN SELECT RAISE(ABORT, 'task insert fault'); END
  `));
  const failingPreview = previewBoardImport(failingTarget, { importFrom: [failing.home] });
  assert.equal(failingPreview.blocked, false);
  assert.throws(() => executeBoardImport(failingTarget, { importFrom: [failing.home], fingerprint: failingPreview.fingerprint }),
    /task insert fault/);
  assert.equal(existsSync(boardTaskFilesDir(failingTarget, failing.task.id)), false);
  assert.equal(existsSync(boardPaths(failing.home).database), true);
  assert.equal(existsSync(join(boardPaths(failing.home).dir, "import.lock")), false);
  assert.equal(existsSync(join(boardPaths(failing.home).dir, "import.archive.json")), false);
  withDb(failingTarget, db => {
    assert.equal(db.prepare("SELECT count(*) AS n FROM tasks").get()?.n, 0);
    assert.equal(db.prepare("SELECT count(*) AS n FROM workspaces WHERE canonical_path=?").get(failing.home)?.n, 0);
    db.exec("DROP TRIGGER fail_task_insert");
  });
  const rerun = executeBoardImport(failingTarget, { importFrom: [failing.home] });
  assert.equal(rerun.imported, failingPreview.planned.inserted);
  assert.equal(rerun.archived, 1);
  assert.equal(listTasks(failingTarget).length, 1);
});

test("archive failure after commit resumes through a partial archive without duplicate import or archive", t => {
  const root = temporaryRoot(t, "hb-multi-archive-");
  const source = seedBasicSource(join(root, "source"));
  const target = join(root, "target");
  mkdirSync(target, { recursive: true });
  const base = previewBoardImport(target, { importFrom: [source.home] });
  const archiveRoot = join(boardPaths(source.home).dir, "import-archive");
  writeFileSync(archiveRoot, "not a directory");
  const first = executeBoardImport(target, { importFrom: [source.home], fingerprint: base.fingerprint });
  assert.equal(first.imported, base.planned.inserted);
  assert.equal(first.archived, 0);
  assert.equal(first.sources[0].archived, false);
  assert.equal(first.sources[0].pendingArchive, true);
  assert.match(first.warnings.join(" "), /Archive failed/);
  assert.equal(existsSync(boardPaths(source.home).database), true);
  assert.equal(listTasks(target).length, 1);
  const marker = JSON.parse(readFileSync(join(boardPaths(source.home).dir, "import.archive.json"), "utf8")) as { archiveDir: string };
  rmSync(archiveRoot, { force: true });
  mkdirSync(marker.archiveDir, { recursive: true });
  const { database } = boardPaths(source.home);
  for (const suffix of ["", "-wal", "-shm", "-journal"]) {
    const live = database + suffix;
    if (existsSync(live)) renameSync(live, join(marker.archiveDir, `board.db${suffix}`));
  }
  assert.equal(existsSync(database), false);
  assert.equal(existsSync(join(marker.archiveDir, "board.db")), true);
  const partialPreview = previewBoardImport(target, { importFrom: [source.home] });
  assert.equal(partialPreview.blocked, false);
  assert.equal(partialPreview.sources[0].status, "pending_archive");
  assert.equal(partialPreview.fingerprint, base.fingerprint);
  const resumed = executeBoardImport(target, { importFrom: [source.home], fingerprint: base.fingerprint });
  assert.equal(resumed.imported, 0);
  assert.equal(resumed.archived, 1);
  assert.equal(resumed.resumed, true);
  assert.equal(resumed.sources[0].archived, true);
  assert.equal(resumed.sources[0].backupDir, marker.archiveDir);
  assert.equal(existsSync(join(marker.archiveDir, "manifest.json")), true);
  assert.equal(existsSync(join(boardPaths(source.home).dir, "import.lock")), false);
  assert.equal(existsSync(join(boardPaths(source.home).dir, "import.archive.json")), false);
  assert.equal(listTasks(target).length, 1);
  assert.equal(listBoardItems(target).length, 2);
  readDb(target, db => {
    assert.equal(db.prepare("SELECT count(*) AS n FROM tasks").get()?.n, 1);
    assert.equal(db.prepare("SELECT backup FROM legacy_archive WHERE source LIKE 'import:%'").get()?.backup, marker.archiveDir);
  });
  const noop = executeBoardImport(target, { importFrom: [source.home] });
  assert.equal(noop.imported, 0);
  assert.equal(noop.archived, 0);
  assert.equal(noop.resumed, true);
  assert.equal(readdirSync(join(boardPaths(source.home).dir, "import-archive")).length, 1);
});

test("completed delivery history rows and batches import in sequence without blocking", t => {
  const root = temporaryRoot(t, "hb-multi-history-");
  const source = seedBasicSource(join(root, "source"));
  withDb(source.home, db => {
    const insert = db.prepare("INSERT INTO delivery_queue(id,data,status) VALUES (?,?,?)");
    insert.run("hist-1", JSON.stringify({ target: "t1000", message: "first" }), "delivered");
    insert.run("hist-2", JSON.stringify({ target: "t1000", message: "second" }), "delivery_failed");
    db.prepare(`INSERT INTO delivery_batches(head_id,digest,task_id,owner_epoch,target,members)
      VALUES (?,?,?,?,?,?)`).run("hist-1", "digest-1", source.task.id, 1, "t1000", JSON.stringify(["hist-1", "hist-2"]));
  });
  const target = join(root, "target");
  mkdirSync(target, { recursive: true });
  const preview = previewBoardImport(target, { importFrom: [source.home] });
  assert.equal(preview.blocked, false);
  assert.ok(preview.planned.byTable.delivery_queue.insert >= 2);
  assert.equal(preview.planned.byTable.delivery_batch.insert, 1);
  const report = executeBoardImport(target, { importFrom: [source.home], fingerprint: preview.fingerprint });
  assert.equal(report.blocked, false);
  assert.equal(report.archived, 1);
  readDb(target, db => {
    const rows = db.prepare("SELECT id,status FROM delivery_queue ORDER BY seq").all();
    assert.deepEqual(rows.map(row => [row.id, row.status]), [["hist-1", "delivered"], ["hist-2", "delivery_failed"]]);
    const batch = db.prepare("SELECT head_id,digest,target FROM delivery_batches").get();
    assert.equal(batch?.head_id, "hist-1");
    assert.equal(batch?.digest, "digest-1");
  });
});

test("working tasks and active contexts are reported for confirmation without blocking", t => {
  const root = temporaryRoot(t, "hb-multi-context-");
  const source = seedBasicSource(join(root, "source"));
  const contextId = "a".repeat(64);
  withDb(source.home, db => {
    db.prepare("INSERT INTO active_task_contexts(id,data) VALUES (?,?)").run(contextId, JSON.stringify({
      selection: { state: "active", taskId: source.task.id, ownerEpoch: 1 }, read: {},
    }));
  });
  const target = join(root, "target");
  mkdirSync(target, { recursive: true });
  const preview = previewBoardImport(target, { importFrom: [source.home] });
  assert.equal(preview.blocked, false);
  assert.ok(preview.sources[0].activeTerminals.some(entry => entry.kind === "task" && entry.taskId === source.task.id));
  assert.ok(preview.sources[0].activeTaskContexts.some(entry => entry.id === contextId));
  const report = executeBoardImport(target, { importFrom: [source.home], fingerprint: preview.fingerprint });
  assert.equal(report.archived, 1);
  readDb(target, db => {
    const row = db.prepare("SELECT data FROM active_task_contexts WHERE id=?").get(contextId);
    assert.ok(row);
    assert.equal(JSON.parse(String(row.data)).selection.taskId, source.task.id);
  });
});

test("partial archive with non-empty WAL resumes from merged live and archive files", t => {
  const root = temporaryRoot(t, "hb-partial-wal-");
  const source = walCloneSource(root, "wal-partial");
  const target = join(root, "target");
  mkdirSync(target, { recursive: true });
  const { dir: liveDir, database } = boardPaths(source.home);
  const archiveRoot = join(liveDir, "import-archive");
  writeFileSync(archiveRoot, "not a directory");
  const base = previewBoardImport(target, { importFrom: [source.home] });
  assert.equal(base.blocked, false);
  assert.equal(base.sources[0].counts.tasks, 2);
  const first = executeBoardImport(target, { importFrom: [source.home], fingerprint: base.fingerprint });
  assert.equal(first.archived, 0);
  assert.equal(first.imported, base.planned.inserted);
  assert.equal(first.sources[0].pendingArchive, true);
  const marker = JSON.parse(readFileSync(join(liveDir, "import.archive.json"), "utf8")) as {
    archiveDir: string; fingerprint: string; sourceId: string;
  };
  assert.equal(marker.fingerprint, base.sources[0].fingerprint);
  rmSync(archiveRoot, { force: true });
  mkdirSync(marker.archiveDir, { recursive: true });
  renameSync(database, join(marker.archiveDir, "board.db"));
  assert.equal(existsSync(database), false);
  assert.ok(existsSync(`${database}-wal`) && statSync(`${database}-wal`).size > 0);
  assert.equal(existsSync(join(marker.archiveDir, "board.db-wal")), false);
  writeFreezeLock(source.home, {
    pid: 2147483647, token: "dead-import", sourceId: marker.sourceId,
    fingerprint: marker.fingerprint, archiveDir: marker.archiveDir,
  });

  const beforePreview = snapshotTree(source.home);
  const partial = previewBoardImport(target, { importFrom: [source.home] });
  assert.equal(partial.blocked, false);
  assert.deepEqual(partial.conflicts, []);
  assert.equal(partial.sources[0].status, "pending_archive");
  assert.equal(partial.sources[0].pendingArchive, true);
  assert.equal(partial.sources[0].staleLock, true);
  assert.equal(partial.sources[0].counts.tasks, 2);
  assert.equal(partial.fingerprint, base.fingerprint);
  assert.deepEqual(snapshotTree(source.home), beforePreview);

  const resumed = executeBoardImport(target, { importFrom: [source.home], fingerprint: base.fingerprint });
  assert.equal(resumed.imported, 0);
  assert.equal(resumed.archived, 1);
  assert.equal(resumed.resumed, true);
  assert.equal(resumed.sources[0].archived, true);
  assert.equal(resumed.sources[0].backupDir, marker.archiveDir);
  for (const file of ["board.db", "board.db-wal", "import.lock", "import.archive.json"]) {
    assert.equal(existsSync(join(liveDir, file)), false, file);
  }
  assert.ok(existsSync(join(marker.archiveDir, "board.db")));
  assert.ok(existsSync(join(marker.archiveDir, "board.db-wal")));
  const manifest = JSON.parse(readFileSync(join(marker.archiveDir, "manifest.json"), "utf8")) as {
    files: Array<{ name: string }>;
  };
  assert.ok(manifest.files.some(file => file.name === "board.db"));
  assert.ok(manifest.files.some(file => file.name === "board.db-wal"));
  assert.deepEqual(listTasks(target).map(task => task.id).sort(), [source.task.id, source.extraId].sort());
  readDb(target, db => {
    assert.equal(db.prepare("SELECT count(*) AS n FROM tasks").get()?.n, 2);
    assert.equal(db.prepare("PRAGMA foreign_key_check").all().length, 0);
    assert.equal(db.prepare("PRAGMA integrity_check").get()?.integrity_check, "ok");
    assert.equal(db.prepare("SELECT count(*) AS n FROM legacy_archive WHERE source LIKE 'import:%'").get()?.n, 1);
  });
  const noop = executeBoardImport(target, { importFrom: [source.home] });
  assert.equal(noop.imported, 0);
  assert.equal(noop.archived, 0);
  assert.equal(noop.resumed, true);
  assert.equal(listTasks(target).length, 2);
  assert.equal(readdirSync(join(liveDir, "import-archive")).length, 1);
});

test("partial archive with all files moved before manifest and receipt resumes to completion", t => {
  const root = temporaryRoot(t, "hb-partial-moved-");
  const source = walCloneSource(root, "wal-moved");
  const target = join(root, "target");
  mkdirSync(target, { recursive: true });
  const { dir: liveDir, database } = boardPaths(source.home);
  const archiveRoot = join(liveDir, "import-archive");
  writeFileSync(archiveRoot, "not a directory");
  const base = previewBoardImport(target, { importFrom: [source.home] });
  assert.equal(base.blocked, false);
  const first = executeBoardImport(target, { importFrom: [source.home], fingerprint: base.fingerprint });
  assert.equal(first.archived, 0);
  const marker = JSON.parse(readFileSync(join(liveDir, "import.archive.json"), "utf8")) as {
    archiveDir: string; fingerprint: string;
  };
  rmSync(archiveRoot, { force: true });
  mkdirSync(marker.archiveDir, { recursive: true });
  for (const suffix of ["", "-wal", "-shm", "-journal"]) {
    const live = database + suffix;
    if (existsSync(live)) renameSync(live, join(marker.archiveDir, `board.db${suffix}`));
  }
  assert.equal(existsSync(join(marker.archiveDir, "board.db")), true);
  assert.equal(existsSync(join(marker.archiveDir, "board.db-wal")), true);
  assert.equal(existsSync(join(marker.archiveDir, "manifest.json")), false);

  const partial = previewBoardImport(target, { importFrom: [source.home] });
  assert.equal(partial.blocked, false);
  assert.equal(partial.sources[0].status, "pending_archive");
  assert.equal(partial.fingerprint, base.fingerprint);
  const receiptRows = withDb(target, db => db.prepare(
    "SELECT table_name, id, hash FROM legacy_imports WHERE table_name LIKE ? ORDER BY table_name, id",
  ).all(`import:${base.sources[0].sourceId}:%`)) as Array<{ table_name?: unknown; id?: unknown; hash?: unknown }>;
  const expectedReceipts = {
    count: receiptRows.length,
    hash: createHash("sha256").update(JSON.stringify(receiptRows.map(row =>
      [String(row.table_name), String(row.id), String(row.hash)]))).digest("hex"),
  };
  assert.ok(expectedReceipts.count > 0);
  const resumed = executeBoardImport(target, { importFrom: [source.home], fingerprint: base.fingerprint });
  assert.equal(resumed.imported, 0);
  assert.equal(resumed.archived, 1);
  assert.equal(resumed.resumed, true);
  assert.equal(resumed.sources[0].archived, true);
  assert.ok(existsSync(join(marker.archiveDir, "manifest.json")));
  const resumedManifest = JSON.parse(readFileSync(join(marker.archiveDir, "manifest.json"), "utf8")) as {
    receipts?: { count?: unknown; hash?: unknown };
  };
  assert.deepEqual(resumedManifest.receipts, expectedReceipts);
  assert.equal(existsSync(join(liveDir, "import.archive.json")), false);
  assert.equal(existsSync(join(liveDir, "import.lock")), false);
  assert.deepEqual(listTasks(target).map(task => task.id).sort(), [source.task.id, source.extraId].sort());
  readDb(target, db => {
    assert.equal(db.prepare("PRAGMA foreign_key_check").all().length, 0);
    assert.equal(db.prepare("PRAGMA integrity_check").get()?.integrity_check, "ok");
    const archive = db.prepare("SELECT backup FROM legacy_archive WHERE source LIKE 'import:%'").all();
    assert.equal(archive.length, 1);
    assert.equal(archive[0]?.backup, marker.archiveDir);
  });
  const noop = executeBoardImport(target, { importFrom: [source.home] });
  assert.equal(noop.imported, 0);
  assert.equal(noop.archived, 0);
  assert.equal(noop.resumed, true);
});
