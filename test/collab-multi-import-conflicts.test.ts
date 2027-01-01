import assert from "node:assert/strict";
import { existsSync, mkdirSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { WorkspaceRegistry } from "@herdr-bots/collab/registry";
import { addArtifact } from "@herdr-bots/collab/artifacts";
import { createTaskRecord } from "@herdr-bots/collab/tasks";
import { commitTask } from "@herdr-bots/collab/storage";
import { boardPaths } from "@herdr-bots/collab/paths";
import {
  executeBoardImport, previewBoardImport, readBoardImportManifest, BoardImportBlockedError,
} from "@herdr-bots/collab/maintenance";
import {
  initHome, put, removeAttachment, seedBasicSource, withDb, workspaceIdAt, writeFreezeLock,
} from "./support/collab-multi-import-kit.ts";
import { snapshotTree } from "./support/tree-snapshot.ts";
import { temporaryRoot } from "./support/board-server.ts";

test("artifact name collisions across sources block with mappings and zero writes", t => {
  const root = temporaryRoot(t, "hb-multi-name-");
  const common = join(root, "common");
  mkdirSync(common, { recursive: true });
  const sources = ["a", "b"].map(name => {
    const home = join(root, name);
    initHome(home);
    new WorkspaceRegistry(home).register(common);
    const workspaceId = workspaceIdAt(home, common);
    const artifact = addArtifact({
      home, name: "shared", target: `https://example.org/${name}`,
      assetScope: { kind: "workspace", workspaceId },
    }).artifact;
    return { home, artifact };
  });
  const target = join(root, "target");
  mkdirSync(target, { recursive: true });
  const before = sources.map(source => snapshotTree(source.home));
  const targetBefore = snapshotTree(target);
  const preview = previewBoardImport(target, { importFrom: sources.map(source => source.home) });
  assert.equal(preview.blocked, true);
  const conflict = preview.conflicts.find(item => item.kind === "artifact_name_conflict");
  assert.ok(conflict);
  assert.equal(conflict.name, "shared");
  assert.equal(conflict.scope?.kind, "workspace");
  assert.ok(conflict.scope?.id);
  assert.ok(conflict.existing && conflict.incoming);
  assert.notEqual(conflict.existing.id, conflict.incoming.id);
  assert.match(conflict.suggestion ?? "", /rename/i);
  assert.throws(() => executeBoardImport(target, { importFrom: sources.map(source => source.home) }),
    error => error instanceof BoardImportBlockedError && /blocked/.test(error.message));
  sources.forEach((source, index) => assert.deepEqual(snapshotTree(source.home), before[index]));
  assert.deepEqual(snapshotTree(target), targetBefore);
});

test("target and cross-source ID conflicts block with zero writes", t => {
  const root = temporaryRoot(t, "hb-multi-id-");
  const target = join(root, "target");
  initHome(target);
  createTaskRecord({
    home: target, id: "task-dup", title: "Target task", workspace: target, cwd: target, source: "cli",
    owner: { name: "supervisor", workspace: target, session: "resident", terminalId: "t1000" },
  });
  const targetBefore = snapshotTree(target);
  const a = join(root, "a"), b = join(root, "b");
  initHome(a);
  initHome(b);
  createTaskRecord({
    home: a, id: "task-dup", title: "Source task", workspace: a, cwd: a, source: "cli",
    owner: { name: "supervisor", workspace: a, session: "resident", terminalId: "t1000" },
  });
  const aBefore = snapshotTree(a);
  const previewTarget = previewBoardImport(target, { importFrom: [a] });
  assert.equal(previewTarget.blocked, true);
  assert.ok(previewTarget.conflicts.some(item => item.kind === "id_conflict" && item.table === "tasks"));
  assert.throws(() => executeBoardImport(target, { importFrom: [a] }), BoardImportBlockedError);
  assert.deepEqual(snapshotTree(target), targetBefore);
  assert.deepEqual(snapshotTree(a), aBefore);

  seedBasicSource(a, { prefix: "same" });
  createTaskRecord({
    home: b, id: "task-same", title: "Different title", workspace: b, cwd: b, source: "cli",
    owner: { name: "supervisor", workspace: b, session: "resident", terminalId: "t1000" },
  });
  const freshTarget = join(root, "fresh-target");
  mkdirSync(freshTarget, { recursive: true });
  const previewSources = previewBoardImport(freshTarget, { importFrom: [a, b] });
  assert.equal(previewSources.blocked, true);
  assert.ok(previewSources.conflicts.some(item => item.kind === "source_conflict" && item.table === "tasks"));
  const freshBefore = snapshotTree(freshTarget);
  assert.throws(() => executeBoardImport(freshTarget, { importFrom: [a, b] }), BoardImportBlockedError);
  assert.deepEqual(snapshotTree(freshTarget), freshBefore);
});

test("dangling references and missing attachments block with zero writes", t => {
  const root = temporaryRoot(t, "hb-multi-dangling-");
  const source = seedBasicSource(join(root, "source"));
  withDb(source.home, db => {
    db.exec("PRAGMA foreign_keys=OFF");
    db.prepare("INSERT INTO task_artifacts(task_id,artifact_id) VALUES (?,?)")
      .run(source.task.id, "art-missing");
  }, { foreignKeys: false });
  const target = join(root, "target");
  mkdirSync(target, { recursive: true });
  const sourceBefore = snapshotTree(source.home);
  const targetBefore = snapshotTree(target);
  const preview = previewBoardImport(target, { importFrom: [source.home] });
  assert.equal(preview.blocked, true);
  assert.ok(preview.conflicts.some(item => item.kind === "dangling_reference" && item.table === "task_artifacts"));
  assert.throws(() => executeBoardImport(target, { importFrom: [source.home] }), BoardImportBlockedError);
  assert.deepEqual(snapshotTree(source.home), sourceBefore);
  assert.deepEqual(snapshotTree(target), targetBefore);

  const missing = seedBasicSource(join(root, "missing"));
  removeAttachment(missing.home, missing.task.id, "att1-brief.txt");
  const missingTarget = join(root, "missing-target");
  mkdirSync(missingTarget, { recursive: true });
  const missingPreview = previewBoardImport(missingTarget, { importFrom: [missing.home] });
  assert.equal(missingPreview.blocked, true);
  assert.ok(missingPreview.conflicts.some(item => item.kind === "missing_attachment"));
  assert.equal(missingPreview.sources[0].taskFiles.missing.length, 1);
  assert.throws(() => executeBoardImport(missingTarget, { importFrom: [missing.home] }), BoardImportBlockedError);
  assert.equal(existsSync(boardPaths(missingTarget).dir), false);
});

test("target attachment conflicts block before changing target or source files", t => {
  const root = temporaryRoot(t, "hb-multi-attach-");
  const source = seedBasicSource(join(root, "source"));
  const target = join(root, "target");
  initHome(target);
  put(join(boardPaths(target).tasksDir, source.task.id, "files", "att1-brief.txt"), "other");
  const sourceBefore = snapshotTree(source.home);
  const targetBefore = snapshotTree(target);
  const preview = previewBoardImport(target, { importFrom: [source.home] });
  assert.equal(preview.blocked, true);
  assert.ok(preview.conflicts.some(item => item.kind === "attachment_conflict"));
  assert.throws(() => executeBoardImport(target, { importFrom: [source.home] }), BoardImportBlockedError);
  assert.deepEqual(snapshotTree(source.home), sourceBefore);
  assert.deepEqual(snapshotTree(target), targetBefore);
});

test("inflight queue, delivering asks and unknown deliveries block", t => {
  const root = temporaryRoot(t, "hb-multi-inflight-");
  const source = seedBasicSource(join(root, "source"));
  withDb(source.home, db => {
    const insert = db.prepare("INSERT INTO delivery_queue(id,data,status) VALUES (?,?,?)");
    insert.run("deliv-queued", JSON.stringify({ target: "t1000", message: "queued" }), "queued");
    insert.run("deliv-delivering", JSON.stringify({ target: "t1000", message: "delivering" }), "delivering");
    insert.run("deliv-unknown", JSON.stringify({ target: "t1000", message: "unknown" }), "unknown");
    db.prepare("UPDATE asks SET delivery=json_set(delivery, '$.status', 'delivering', '$.id', 'ask-deliv') WHERE id=?")
      .run(source.workspaceAsk.id);
  });
  const target = join(root, "target");
  mkdirSync(target, { recursive: true });
  const sourceBefore = snapshotTree(source.home);
  const preview = previewBoardImport(target, { importFrom: [source.home] });
  assert.equal(preview.blocked, true);
  assert.ok(preview.sources[0].inflightQueue.some(item => item.kind === "delivery_queue" && item.id === "deliv-queued"));
  assert.ok(preview.sources[0].inflightQueue.some(item => item.kind === "ask" && item.id === source.workspaceAsk.id));
  assert.ok(preview.sources[0].unknownDeliveries.some(item => item.kind === "delivery_queue" && item.id === "deliv-unknown"));
  assert.ok(preview.blockedReasons.some(reason => reason.startsWith("inflight_queue:")));
  assert.ok(preview.blockedReasons.some(reason => reason.startsWith("unknown_delivery:")));
  assert.throws(() => executeBoardImport(target, { importFrom: [source.home] }), BoardImportBlockedError);
  assert.deepEqual(snapshotTree(source.home), sourceBefore);
  assert.equal(existsSync(boardPaths(target).dir), false);
});

test("active board, delivery holder, locks and running workers block with zero writes", t => {
  const root = temporaryRoot(t, "hb-multi-active-");
  const variants: Array<{ name: string; activate: (source: ReturnType<typeof seedBasicSource>) => void; reason: string }> = [
    { name: "board", reason: "active_board:", activate: source => {
      put(join(boardPaths(source.home).dir, "server.json"), { home: source.home, pid: process.pid, port: 4317 });
    } },
    { name: "holder", reason: "active_delivery_holder:", activate: source => {
      put(join(boardPaths(source.home).dir, "..", "deliveries", "holder-1", "state.json"),
        { pid: process.pid, target: "t1000", sending: true });
    } },
    { name: "lock", reason: "active_lock:", activate: source => {
      put(join(boardPaths(source.home).tasksDir, source.task.id, "task.json.commit.lock"), { pid: process.pid });
    } },
    { name: "nonjson-lock", reason: "active_lock:", activate: source => {
      const { dir } = boardPaths(source.home);
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "start.lock"), "held");
    } },
    { name: "worker", reason: "active_worker:", activate: source => {
      commitTask(source.home, source.task, current => ({
        ...current,
        roles: [...current.roles, {
          id: "worker-1", role: "worker", kind: "bot", name: "helper", workspace: source.home,
          terminalId: "t2000", ownerEpoch: current.ownerEpoch, status: "running",
          reportToTerminalId: "t1000", assignedAt: "2026-01-01T00:00:00.000Z",
        }],
      }));
    } },
  ];
  for (const variant of variants) {
    const source = seedBasicSource(join(root, variant.name));
    variant.activate(source);
    const target = join(root, `${variant.name}-target`);
    mkdirSync(target, { recursive: true });
    const sourceBefore = snapshotTree(source.home);
    const preview = previewBoardImport(target, { importFrom: [source.home] });
    assert.equal(preview.blocked, true, variant.name);
    assert.ok(preview.blockedReasons.some(reason => reason.includes(variant.reason)), variant.name);
    assert.throws(() => executeBoardImport(target, { importFrom: [source.home] }), BoardImportBlockedError, variant.name);
    assert.deepEqual(snapshotTree(source.home), sourceBefore, variant.name);
    assert.equal(existsSync(boardPaths(target).dir), false, variant.name);
  }
});

test("missing, empty, corrupt, wrong-version and unknown-shape databases report conflicts without writing", t => {
  const root = temporaryRoot(t, "hb-multi-bad-");
  interface BadCase { name: string; kind: string; prepare: (home: string) => void }
  const cases: BadCase[] = [
    { name: "missing", kind: "missing_database", prepare: home => mkdirSync(home, { recursive: true }) },
    { name: "empty", kind: "empty_database", prepare: home => {
      initHome(home);
      for (const suffix of ["", "-wal", "-shm"]) rmSync(boardPaths(home).database + suffix, { force: true });
      writeFileSync(boardPaths(home).database, "");
    } },
    { name: "corrupt", kind: "corrupt_database", prepare: home => {
      initHome(home);
      for (const suffix of ["", "-wal", "-shm"]) rmSync(boardPaths(home).database + suffix, { force: true });
      writeFileSync(boardPaths(home).database, "not a sqlite database");
    } },
    { name: "version", kind: "unsupported_version", prepare: home => {
      initHome(home);
      withDb(home, db => db.exec("PRAGMA user_version=99"));
    } },
    { name: "shape", kind: "unknown_schema", prepare: home => {
      initHome(home);
      withDb(home, db => db.exec("CREATE TABLE mystery(x TEXT)"));
    } },
  ];
  for (const item of cases) {
    const source = join(root, item.name);
    item.prepare(source);
    const target = join(root, `${item.name}-target`);
    mkdirSync(target, { recursive: true });
    const sourceBefore = snapshotTree(source);
    const targetBefore = snapshotTree(target);
    const preview = previewBoardImport(target, { importFrom: [source] });
    assert.equal(preview.blocked, true, item.name);
    assert.ok(preview.conflicts.some(conflict => conflict.kind === item.kind), `${item.name}: ${JSON.stringify(preview.conflicts)}`);
    assert.deepEqual(snapshotTree(source), sourceBefore, item.name);
    assert.throws(() => executeBoardImport(target, { importFrom: [source] }), BoardImportBlockedError, item.name);
    assert.deepEqual(snapshotTree(source), sourceBefore, item.name);
    assert.deepEqual(snapshotTree(target), targetBefore, item.name);
  }
});

test("fingerprint mismatches, manifest validation and active freeze locks reject with zero writes", t => {
  const root = temporaryRoot(t, "hb-multi-fp-");
  const source = seedBasicSource(join(root, "source"));
  const target = join(root, "target");
  mkdirSync(target, { recursive: true });
  const base = previewBoardImport(target, { importFrom: [source.home] });
  const sourceBefore = snapshotTree(source.home);
  const targetBefore = snapshotTree(target);
  const mismatch = previewBoardImport(target, { importFrom: [source.home], fingerprint: "bad-hash" });
  assert.equal(mismatch.blocked, true);
  assert.ok(mismatch.conflicts.some(conflict => conflict.kind === "fingerprint_mismatch"));
  assert.throws(() => executeBoardImport(target, { importFrom: [source.home], fingerprint: "bad-hash" }),
    /fingerprint mismatch/i);
  assert.deepEqual(snapshotTree(source.home), sourceBefore);
  assert.deepEqual(snapshotTree(target), targetBefore);

  const manifestFile = join(root, "manifest.json");
  put(manifestFile, { sources: [source.home, source.home], fingerprint: base.fingerprint });
  const manifest = readBoardImportManifest(manifestFile);
  assert.equal(manifest.sources.length, 2);
  assert.equal(manifest.fingerprint, base.fingerprint);
  const deduped = previewBoardImport(target, { importFrom: [source.home], manifest: manifestFile });
  assert.equal(deduped.sources.length, 1);
  assert.equal(deduped.blocked, false);
  put(manifestFile, { sources: [source.home], extra: true });
  assert.throws(() => readBoardImportManifest(manifestFile), /Unknown import manifest property "extra"/);
  put(manifestFile, { sources: [] });
  assert.throws(() => readBoardImportManifest(manifestFile), /non-empty sources array/);
  put(manifestFile, { sources: [42] });
  assert.throws(() => readBoardImportManifest(manifestFile), /non-empty path strings/);
  put(manifestFile, { sources: [source.home], fingerprint: 42 });
  assert.throws(() => readBoardImportManifest(manifestFile), /fingerprint must be a non-empty string/);
  put(manifestFile, { sources: [source.home], fingerprint: "wrong" });
  const manifestMismatch = previewBoardImport(target, { manifest: manifestFile });
  assert.equal(manifestMismatch.blocked, true);
  assert.ok(manifestMismatch.blockedReasons.some(reason => reason.includes("manifest fingerprint")));

  writeFreezeLock(source.home, {
    pid: process.pid, token: "other-import", sourceId: base.sources[0].sourceId, fingerprint: base.fingerprint,
  });
  const lockedPreview = previewBoardImport(target, { importFrom: [source.home] });
  assert.equal(lockedPreview.blocked, true);
  assert.ok(lockedPreview.blockedReasons.some(reason => reason.startsWith("active_freeze_lock:")));
  const lockedBefore = snapshotTree(source.home);
  assert.throws(() => executeBoardImport(target, { importFrom: [source.home] }), BoardImportBlockedError);
  assert.deepEqual(snapshotTree(source.home), lockedBefore);
  unlinkSync(join(boardPaths(source.home).dir, "import.lock"));
});

test("tasks row ids must be valid and match data.id", t => {
  const root = temporaryRoot(t, "hb-multi-taskid-");
  const mismatched = join(root, "mismatched");
  initHome(mismatched);
  createTaskRecord({
    home: mismatched, id: "task-a", title: "Mismatched task", workspace: mismatched, cwd: mismatched, source: "cli",
    owner: { name: "supervisor", workspace: mismatched, session: "resident", terminalId: "t1000" },
  });
  withDb(mismatched, db => {
    db.prepare("UPDATE tasks SET id=? WHERE id=?").run("task-x", "task-a");
  }, { foreignKeys: false });
  const target = join(root, "target");
  mkdirSync(target, { recursive: true });
  const sourceBefore = snapshotTree(mismatched);
  const targetBefore = snapshotTree(target);
  const preview = previewBoardImport(target, { importFrom: [mismatched] });
  assert.equal(preview.blocked, true);
  assert.ok(preview.conflicts.some(item => item.table === "tasks" && item.id === "task-x"
    && /does not match data\.id task-a/.test(item.detail)));
  assert.throws(() => executeBoardImport(target, { importFrom: [mismatched] }), BoardImportBlockedError);
  assert.deepEqual(snapshotTree(mismatched), sourceBefore);
  assert.deepEqual(snapshotTree(target), targetBefore);
  assert.equal(existsSync(boardPaths(target).dir), false);

  const invalid = join(root, "invalid-id");
  initHome(invalid);
  createTaskRecord({
    home: invalid, id: "task-b", title: "Invalid id task", workspace: invalid, cwd: invalid, source: "cli",
    owner: { name: "supervisor", workspace: invalid, session: "resident", terminalId: "t1000" },
  });
  withDb(invalid, db => {
    db.prepare("UPDATE tasks SET id=? WHERE id=?").run("bad id", "task-b");
  }, { foreignKeys: false });
  const invalidTarget = join(root, "invalid-target");
  mkdirSync(invalidTarget, { recursive: true });
  const invalidSourceBefore = snapshotTree(invalid);
  const invalidTargetBefore = snapshotTree(invalidTarget);
  const invalidPreview = previewBoardImport(invalidTarget, { importFrom: [invalid] });
  assert.equal(invalidPreview.blocked, true);
  assert.ok(invalidPreview.conflicts.some(item => item.kind === "invalid_record" && item.table === "tasks"));
  assert.throws(() => executeBoardImport(invalidTarget, { importFrom: [invalid] }), BoardImportBlockedError);
  assert.deepEqual(snapshotTree(invalid), invalidSourceBefore);
  assert.deepEqual(snapshotTree(invalidTarget), invalidTargetBefore);
  assert.equal(existsSync(boardPaths(invalidTarget).dir), false);

  const valid = seedBasicSource(join(root, "valid"));
  const validPreview = previewBoardImport(join(root, "valid-target"), { importFrom: [valid.home] });
  assert.equal(validPreview.blocked, false);
});

test("workspace identity, receipt and archive merge conflicts block with zero writes", t => {
  const root = temporaryRoot(t, "hb-multi-misc-conflicts-");
  const identitySource = join(root, "identity-source");
  initHome(identitySource);
  withDb(identitySource, db => {
    const row = db.prepare("SELECT canonical_path FROM workspaces").get() as { canonical_path?: unknown } | undefined;
    db.prepare("UPDATE workspaces SET id=? WHERE canonical_path=?").run("ws-wrong", String(row?.canonical_path));
  }, { foreignKeys: false });
  const identityTarget = join(root, "identity-target");
  mkdirSync(identityTarget, { recursive: true });
  const identityBefore = snapshotTree(identitySource);
  const identityTargetBefore = snapshotTree(identityTarget);
  const identityPreview = previewBoardImport(identityTarget, { importFrom: [identitySource] });
  assert.equal(identityPreview.blocked, true);
  assert.ok(identityPreview.conflicts.some(item => item.kind === "workspace_identity_conflict" && item.table === "workspaces"));
  assert.throws(() => executeBoardImport(identityTarget, { importFrom: [identitySource] }), BoardImportBlockedError);
  assert.deepEqual(snapshotTree(identitySource), identityBefore);
  assert.deepEqual(snapshotTree(identityTarget), identityTargetBefore);

  const receiptSource = seedBasicSource(join(root, "receipt-source"));
  const receiptTarget = join(root, "receipt-target");
  initHome(receiptTarget);
  const base = previewBoardImport(receiptTarget, { importFrom: [receiptSource.home] });
  const sourceId = base.sources[0]?.sourceId;
  assert.ok(sourceId);
  withDb(receiptTarget, db => {
    db.prepare("INSERT INTO legacy_imports(table_name,id,hash) VALUES (?,?,?)")
      .run(`import:${sourceId}:task`, receiptSource.task.id, "wrong-hash");
  });
  const receiptSourceBefore = snapshotTree(receiptSource.home);
  const receiptTargetBefore = snapshotTree(receiptTarget);
  const receiptPreview = previewBoardImport(receiptTarget, { importFrom: [receiptSource.home] });
  assert.equal(receiptPreview.blocked, true);
  assert.ok(receiptPreview.conflicts.some(item => item.kind === "receipt_mismatch"
    && item.table === "tasks" && item.id === receiptSource.task.id));
  assert.throws(() => executeBoardImport(receiptTarget, { importFrom: [receiptSource.home] }), BoardImportBlockedError);
  assert.deepEqual(snapshotTree(receiptSource.home), receiptSourceBefore);
  assert.deepEqual(snapshotTree(receiptTarget), receiptTargetBefore);

  const archiveSource = seedBasicSource(join(root, "archive-source"));
  const archiveTarget = join(root, "archive-target");
  mkdirSync(archiveTarget, { recursive: true });
  const archiveBase = previewBoardImport(archiveTarget, { importFrom: [archiveSource.home] });
  const archiveDir = join(root, "conflicting-archive");
  mkdirSync(archiveDir, { recursive: true });
  writeFileSync(join(archiveDir, "board.db"), "different archived bytes");
  put(join(boardPaths(archiveSource.home).dir, "import.archive.json"), {
    sourceId: archiveBase.sources[0]?.sourceId, fingerprint: archiveBase.fingerprint, archiveDir,
  });
  const archiveSourceBefore = snapshotTree(archiveSource.home);
  const archiveTargetBefore = snapshotTree(archiveTarget);
  const archivePreview = previewBoardImport(archiveTarget, { importFrom: [archiveSource.home] });
  assert.equal(archivePreview.blocked, true);
  assert.ok(archivePreview.conflicts.some(item => item.kind === "archive_conflict"));
  assert.throws(() => executeBoardImport(archiveTarget, { importFrom: [archiveSource.home] }), BoardImportBlockedError);
  assert.deepEqual(snapshotTree(archiveSource.home), archiveSourceBefore);
  assert.deepEqual(snapshotTree(archiveTarget), archiveTargetBefore);
});
