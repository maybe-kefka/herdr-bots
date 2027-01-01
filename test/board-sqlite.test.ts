import { withBoardDatabase } from "./support/board-database.ts";
import { invalidateTaskContext, readTaskContext, useTaskContext } from "@herdr-bots/collab/task-context";
import { commitDelivery, deliveryStatus, enqueueDelivery, listDeliveries } from "@herdr-bots/collab/queue";
import { listTasks, readTask, withTaskLocks } from "@herdr-bots/collab/storage";
import { migrateBoard } from "@herdr-bots/collab/maintenance";
import { WorkspaceRegistry } from "@herdr-bots/collab/registry";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { boardItemFile, boardPaths, boardTaskFile, boardTaskFilesDir, contextPath } from "@herdr-bots/collab/paths";
import { addUserFollowup, createTaskRecord } from "@herdr-bots/collab/tasks";
import { createBoardItem, listBoardItems, readBoardItem, saveBoardAnswers } from "@herdr-bots/collab/asks";
import { addArtifact, listArtifacts, removeArtifact } from "@herdr-bots/collab/artifacts";
import { record } from "./support/board-server.ts";
import { localFixture } from "./support/task-handoff.ts";

function create(home: string, title = "Durable") {
  return createTaskRecord({
    home, title, workspace: home, cwd: home, source: "cli",
    owner: { name: "supervisor", workspace: home, session: "resident", terminalId: "t1000" },
  });
}

test("a failed task transition rolls back the linked Ask as well", async t => {
  const { home } = localFixture(t);
  const task = create(home);
  await assert.rejects(withTaskLocks(home, task.id, () => {
    createBoardItem({ home, title: "Decide", taskId: task.id });
    assert.equal(listBoardItems(home).length, 1);
    throw new Error("reject task");
  }), /reject task/);
  assert.deepEqual(listBoardItems(home), []);
});

test("context changes and artifact metadata follow the outer transaction", async t => {
  const { home } = localFixture(t);
  const task = create(home);
  await useTaskContext(home, "t1000", task.id);
  await assert.rejects(withTaskLocks(home, task.id, () => {
    invalidateTaskContext(home, "t1000", null);
    addArtifact({ home, name: "notes", target: "https://example.org" });
    throw new Error("abort");
  }), /abort/);
  assert.equal(readTaskContext(home, "t1000").state, "active");
  assert.deepEqual(listArtifacts(home), []);
});

test("independent workspace registries see concurrent additions and the current default", t => {
  const { home, second, root } = localFixture(t);
  const open = () => new WorkspaceRegistry(home);
  const a = open(), b = open();
  a.load();
  b.load();
  a.register(root);
  b.register(second);
  b.setDefault(second);
  assert.deepEqual(a.snapshot().workspaces.sort(), [home, second, root].sort());
  assert.equal(a.snapshot().defaultWorkspace, second);
});

function put(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(value));
}

// Run the same assertions against the packaged CLI and the store built in Stryker's sandbox.
function migrationTest(name: string, check: (home: string, second: string, migrate: (args: string[]) => Record<string, unknown>) => void) {
  test(name, t => {
    const { home, second, cli } = localFixture(t);
    check(home, second, args => {
      const run = cli(args);
      assert.equal(run.status, 0, run.stderr);
      return record(JSON.parse(run.stdout));
    });
  });
  test(`store migration: ${name}`, t => {
    const { home, second } = localFixture(t);
    check(home, second, args => migrateBoard(home, args.includes("--dry-run")));
  });
}

migrationTest("migrate --dry-run on an initialized workspace inventories legacy JSON without writing", (home, second, migrate) => {
  const { dir, itemsDir, database } = boardPaths(home);
  const task = create(second);
  put(boardTaskFile(home, task.id), task);
  put(join(itemsDir, "broken.json"), { id: "broken" });
  writeFileSync(join(itemsDir, "truncated.json"), "{");
  const before = readdirSync(dir, { recursive: true });
  const report = migrate(["migrate", "--dry-run", "--json", "--home", home]);
  const counts = record(report.counts);
  assert.equal(report.dryRun, true);
  assert.equal(report.from, 3);
  assert.equal(report.to, 3);
  assert.equal(typeof report.sourceFingerprint, "string");
  assert.equal(counts.tasks, 0);
  assert.equal(counts.workspaces, 2);
  assert.equal(counts.items, 0);
  assert.equal(record(report.estimatedChanges as Record<string, unknown>).asks, 0);
  assert.equal(record(report.estimatedChanges as Record<string, unknown>).tasks, 1);
  assert.ok(Array.isArray(report.skipped));
  assert.ok(Array.isArray(report.warnings));
  assert.ok(Array.isArray(report.conflicts));
  assert.ok(Array.isArray(report.orphans));
  assert.equal(report.imported, 0);
  assert.equal(report.archived, 0);
  assert.equal(report.backupDir, "");
  assert.equal(report.skipped.length, 2);
  assert.match(report.warnings.join(" "), /truncated.json/);
  assert.deepEqual(readdirSync(dir, { recursive: true }), before);
  assert.equal(existsSync(database), true);
  assert.equal(readdirSync(dir).some(name => name.startsWith("legacy-json-backup-")), false);
  assert.equal(readFileSync(join(itemsDir, "truncated.json"), "utf8"), "{");
});

migrationTest("first open verifies and archives only migrated files, retaining attachments and partial collections", (home, second, migrate) => {
  const { dir, workspacesFile } = boardPaths(home);
  const tasks = [create(second), create(second, "Other")];
  const [task] = tasks;
  for (const entry of tasks) put(boardTaskFile(home, entry.id), entry);
  const file = join(boardTaskFilesDir(home, task.id), "evidence.bin");
  put(file, "bytes");
  const lock = boardTaskFile(home, task.id) + ".commit.lock";
  put(lock, { pid: 2147483647 });
  const live = join(dir, "start.lock");
  put(live, { pid: process.pid });
  const selection = { state: "active", taskId: task.id, ownerEpoch: 1 };
  put(contextPath(home, "t1000"), { selection, read: {} });
  const ask = createBoardItem({ home: second, title: "Open" });
  const other = createBoardItem({ home: second, title: "Answered" });
  const answered = saveBoardAnswers(second, other.id, {}, { noSend: true });
  for (const item of [ask, answered]) put(boardItemFile(home, item.id), { ...item, home });
  const artifact = addArtifact({ home: second, name: "link", target: "https://example.org" }).artifact;
  const artifactFile = join(boardPaths(home).artifactsDir, artifact.id + ".json");
  put(artifactFile, artifact);
  const collection = join(dir, "artifacts.json");
  put(collection, [artifact, { ...artifact, id: "also", name: "also" }, { id: "damaged" }]);
  const invalid = boardTaskFile(home, "wrong-id");
  put(invalid, task);
  put(workspacesFile, { workspaces: [home, second], defaultWorkspace: second });
  migrateBoard(home);
  assert.equal(listTasks(home).length, 2);
  assert.equal(readBoardItem(home, answered.id).delivery.status, "pending");
  assert.equal(readBoardItem(home, ask.id).status, "open");
  assert.deepEqual(listDeliveries(home), []);
  assert.equal(listArtifacts(home).length, 2);
  assert.deepEqual(readTaskContext(home, "t1000"), selection);
  assert.equal(new WorkspaceRegistry(home).snapshot().defaultWorkspace, second);
  const backups = () => readdirSync(dir).filter(name => name.startsWith("legacy-json-backup-"));
  assert.equal(backups().length, 1);
  for (const path of [workspacesFile, lock, boardTaskFile(home, task.id), boardItemFile(home, ask.id),
    artifactFile, contextPath(home, "t1000")]) {
    assert.equal(existsSync(path), false);
    assert.ok(existsSync(join(dir, backups()[0], relative(dir, path))));
  }
  for (const path of [file, live, invalid, collection]) assert.ok(existsSync(path));
  const again = migrate(["--home", home, "migrate", "--json"]);
  assert.equal(again.imported, 0);
  assert.equal(backups().length, 1);
  assert.equal(listArtifacts(home).length, 2);
});

migrationTest("legacy delivery journals preserve original IDs, requests and uncertain send boundaries", (home, second, migrate) => {
  const { database, dir } = boardPaths(home);
  const original = create(second);
  let task = original;
  const deliveries = join(dir, "..", "deliveries");
  for (const id of ["waiting", "sending", "missing", "mixed"]) {
    const eventId = "ev-" + id;
    task = addUserFollowup(task, "Text " + id, { delivery: "queued", deliveryId: id, terminalId: "t1000", eventId }).task;
    if (id === "missing") continue;
    put(join(deliveries, id, "state.json"), { target: "t1000", sending: id === "sending", pid: 2147483647 });
    put(join(deliveries, id, id === "sending" ? "claimed.json" : "request.json"), {
      target: "t1000", message: "Raw " + id, context: { ownerTaskId: task.id, ownerEpoch: 1, eventId: id === "mixed" ? "unrelated" : eventId, target: "t1000" },
    });
  }
  put(boardTaskFile(home, task.id), task);
  const ask = createBoardItem({ home: second, title: "Send", replyTo: "t1000" });
  const answered = saveBoardAnswers(second, ask.id, {});
  put(boardItemFile(home, ask.id), { ...answered, home, delivery: { ...answered.delivery, id: "ask-send" } });
  put(join(deliveries, "ask-send", "state.json"), { target: "t1000", sending: false });
  put(join(deliveries, "ask-send", "request.json"), { message: "Ask", target: "t1000", context: { askId: ask.id } });
  put(join(deliveries, "other", "request.json"), { target: "t1000", context: { kind: "collab" } });
  for (const imported of [7, 0]) {
    const report = migrate(["migrate", "--home", home, "--json"]);
    assert.equal(report.imported, imported);
  }
  const db = new DatabaseSync(database, { readOnly: true });
  try {
    const rows = db.prepare("SELECT id,status,data FROM delivery_queue ORDER BY id").all();
    assert.deepEqual(rows.map(row => [row.id, row.status]), [
      ["ask-send", "queued"], ["missing", "unknown"], ["mixed", "unknown"], ["sending", "unknown"], ["waiting", "queued"],
    ]);
    assert.match(String(rows[4].data), /Raw waiting/);
    assert.match(String(rows[1].data), /ev-missing/);
    assert.ok(existsSync(join(deliveries, "other", "request.json")));
  } finally { db.close(); }
});

migrationTest("legacy FIFO resumes only matching, unheld requests before the send boundary", (home, second, migrate) => {
  const root = join(boardPaths(home).dir, "..", "deliveries");
  const target = "t1000";
  const queue = join(root, `.queue-${createHash("sha256").update(target).digest("hex")}.json`);
  let task = create(second);
  const context = { ownerTaskId: task.id, ownerEpoch: task.ownerEpoch, target };
  const state = { target, sending: false, pid: 2147483647 };
  const cases = [
    { id: "waiting" }, { id: "claimed" },
    { id: "live", state: { pid: process.pid } },
    { id: "state-target", state: { target: "t2000" } },
    { id: "request-target", request: { target: "t2000" } },
    { id: "no-body", request: { message: null } },
    { id: "context-target", context: { target: "t2000" } },
    { id: "other-task", context: { ownerTaskId: create(second).id } },
    { id: "other-epoch", context: { ownerEpoch: 2 } },
    { id: "mixed-ask", context: { askId: "another" } },
    { id: "mixed-kind", context: { kind: "collab" } },
    { id: "uncertain" },
  ];
  for (const entry of cases) {
    const { id } = entry;
    const eventId = `ev-${id}`;
    task = addUserFollowup(task, id, {
      delivery: id === "uncertain" ? "unknown" : "queued", deliveryId: id, terminalId: target, eventId,
    }).task;
    put(join(root, id, "state.json"), { ...state, ...entry.state });
    put(join(root, id, id === "claimed" ? "claimed.json" : "request.json"), {
      target, message: `Original ${id}`, ...entry.request, context: { ...context, eventId, ...entry.context },
    });
  }
  put(boardTaskFile(home, task.id), task);
  const fifo = ["claimed", "waiting", "claimed"];
  put(queue, fifo);
  const report = migrate(["migrate", "--home", home, "--json"]);
  assert.deepEqual(listDeliveries(home, "queued").map(row => [row.id, record(row.data).request]), [
    ["claimed", { target, message: "Original claimed", context: { ...context, eventId: "ev-claimed" } }],
    ["waiting", { target, message: "Original waiting", context: { ...context, eventId: "ev-waiting" } }],
  ]);
  const uncertain = cases.slice(2).map(entry => entry.id);
  assert.deepEqual(listDeliveries(home, "unknown").map(row => row.id), uncertain);
  assert.ok(Array.isArray(report.warnings));
  assert.equal(report.warnings.length, uncertain.length);
  for (const id of uncertain) assert.ok(report.warnings.some(warning => warning.includes(`Uncertain legacy delivery ${id},`)));
  assert.equal(readFileSync(queue, "utf8"), JSON.stringify(fifo));
  assert.ok(existsSync(join(root, "live", "request.json")));
  assert.ok(existsSync(join(root, "claimed", "claimed.json")));
});

migrationTest("legacy Ask identity and receipts fence retries and preserve uncertain outcomes", (home, second, migrate) => {
  const root = join(boardPaths(home).dir, "..", "deliveries");
  const target = "t1000";
  const task = create(second);
  const cases = [
    { id: "pending", delivery: { status: "pending", target: null } },
    { id: "wrong-ask", context: { askId: "another" } },
    { id: "mixed-task", context: { ownerTaskId: task.id } },
    { id: "mixed-kind", context: { kind: "collab" } },
    { id: "confirmed", receipt: {} },
    { id: "wrong-target", receipt: { target: "t2000" } },
    { id: "wrong-id", receipt: { id: "confirmed" } },
    { id: "retryable", receipt: { status: "retryable" } },
    { id: "unknown", delivery: { status: "delivery_failed", outcome: "unknown" } },
    { id: "disputed", delivery: { outcome: "unknown" }, receipt: {} },
  ];
  for (const { id, delivery, context, receipt } of cases) {
    const ask = createBoardItem({ home: second, title: id, replyTo: target });
    const answered = saveBoardAnswers(second, ask.id, {});
    put(boardItemFile(home, ask.id), { ...answered, home, delivery: { ...answered.delivery, id, ...delivery } });
    put(join(root, id, "state.json"), { target, sending: false });
    put(join(root, id, "request.json"), { target, message: id, context: { askId: ask.id, ...context } });
    if (receipt) put(join(root, id, "receipt.json"), { id, target, status: "delivered", ...receipt });
  }
  migrate(["migrate", "--home", home, "--json"]);
  assert.deepEqual(listDeliveries(home, "queued").map(row => row.id), ["pending"]);
  const delivered = listDeliveries(home, "delivered");
  assert.deepEqual(delivered.map(row => row.id), ["confirmed"]);
  assert.deepEqual(record(delivered[0].data).receipt, { id: "confirmed", target, status: "delivered" });
  assert.deepEqual(listDeliveries(home, "unknown").map(row => row.id).sort(), [
    "disputed", "mixed-kind", "mixed-task", "retryable", "unknown", "wrong-ask", "wrong-id", "wrong-target",
  ]);
});

test("store migration: shared journals separate Worker reports, orphaned Board requests and ordinary messages", t => {
  const { home, second } = localFixture(t);
  const taskId = create(second).id;
  const root = join(boardPaths(home).dir, "..", "deliveries");
  const target = "t1000";
  const collab = { kind: "collab", from: "t2000", inbox: 1, progress: 0, targetInbox: 0 };
  const requests = {
    worker: { ...collab, report: { worker: { taskId } } },
    ordinary: collab,
    task: { ownerTaskId: taskId, ownerEpoch: 1, eventId: "ev-missing", target },
    ask: { askId: "missing" },
  };
  for (const [id, context] of Object.entries(requests)) {
    put(join(root, id, "state.json"), { target, sending: false });
    put(join(root, id, "request.json"), { target, message: id, context });
  }
  migrateBoard(home);
  assert.deepEqual(listDeliveries(home, "queued").map(row => [row.id, row.target]), [["worker", target]]);
  assert.deepEqual(listDeliveries(home, "unknown").map(row => row.id).sort(), ["ask", "task"]);
  for (const id of Object.keys(requests)) assert.ok(existsSync(join(root, id, "request.json")));
});

test("independent migration processes reconcile the same first open and archive each original once", async t => {
  const { home, second, cliOnline } = localFixture(t);
  for (let i = 0; i < 12; i++) {
    const task = create(second, "Parallel " + i);
    put(boardTaskFile(home, task.id), task);
  }
  const reports = await Promise.all(Array.from({ length: 5 }, () => cliOnline(["migrate", "--json", "--home", home], {})));
  assert.equal(reports.reduce((n, report) => n + report.imported, 0), 12);
  assert.equal(listTasks(home).length, 12);
  assert.deepEqual(reports.flatMap(report => report.warnings), []);
  assert.deepEqual(migrateBoard(home).warnings, []);
  assert.equal(readdirSync(boardPaths(home).dir).filter(name => name.startsWith("legacy-json-backup-")).length, 1);
});

test("first open after archive interruption resumes verified files without reimport", t => {
  const { home, second } = localFixture(t);
  const task = create(second);
  const file = boardTaskFile(home, task.id);
  put(file, task);
  const restricted = process.platform !== "win32" && process.getuid?.() !== 0;
  if (restricted) chmodSync(dirname(file), 0o500);
  try {
    const result = migrateBoard(home);
    assert.equal(result.imported, 1);
    if (restricted) {
      assert.ok(existsSync(file));
      assert.match(result.warnings.join(" "), /task.json/);
    }
  } finally {
    if (restricted) chmodSync(dirname(file), 0o700);
  }
  assert.deepEqual(readTask(home, task.id), task);
  createBoardItem({ home, title: "Resume archive" });
  assert.equal(existsSync(file), false);
  assert.equal(migrateBoard(home).imported, 0);
});

test("store migration: an unsafe archive directory keeps the source pending until repaired", t => {
  const { home } = localFixture(t);
  const { dir } = boardPaths(home);
  const source = join(dir, "old.lock");
  withBoardDatabase(home, db => db.exec(`
    CREATE TRIGGER misdirect AFTER INSERT ON legacy_archive BEGIN
      UPDATE legacy_archive SET backup='../outside' WHERE source=new.source;
    END
  `));
  put(source, {});
  const report = migrateBoard(home);
  assert.equal(report.archived, 0);
  assert.deepEqual(report.skipped, ["old.lock"]);
  assert.deepEqual(report.warnings, ["old.lock: Unsafe backup path"]);
  const warn = t.mock.method(console, "warn", () => {});
  createBoardItem({ home, title: "Archive probe" });
  assert.deepEqual(warn.mock.calls[0].arguments, ["Board migration: old.lock: Error: Unsafe backup path"]);
  assert.equal(readFileSync(source, "utf8"), "{}");
  assert.equal(existsSync(join(dir, "..", "outside")), false);
  withBoardDatabase(home, db => db.exec("UPDATE legacy_archive SET backup='recovered'"));
  createBoardItem({ home, title: "Archive probe second" });
  assert.equal(warn.mock.callCount(), 1);
  assert.equal(existsSync(source), false);
  assert.equal(readFileSync(join(dir, "recovered", "old.lock"), "utf8"), "{}");
});

test("store migration: interrupted archival protects changed sources and conflicting or damaged backups", t => {
  const { home, second } = localFixture(t);
  const { dir } = boardPaths(home);
  // Keep the committed manifest as it would be after a crash between rename and commit.
  withBoardDatabase(home, db => db.exec(`
    CREATE TRIGGER interrupt BEFORE DELETE ON legacy_archive BEGIN SELECT RAISE(IGNORE); END
  `));
  const tasks = [create(second, "Edited"), create(second, "Collision"), create(second, "Moved")];
  const files = tasks.map(task => boardTaskFile(home, task.id));
  tasks.forEach((task, index) => put(files[index], task));
  const first = migrateBoard(home);
  assert.equal(first.imported, 3);
  assert.equal(first.archived, 3);
  assert.equal(dirname(first.backupDir), dir);
  const backups = files.map(path => join(first.backupDir, relative(dir, path)));
  withBoardDatabase(home, db => db.exec("DROP TRIGGER interrupt"));
  // The first two renames had not happened at restart. Only formatting changed in the first source.
  renameSync(backups[0], files[0]);
  const edited = JSON.stringify(tasks[0], null, 2);
  writeFileSync(files[0], edited);
  renameSync(backups[1], files[1]);
  writeFileSync(backups[1], "other backup");
  writeFileSync(backups[2], "truncated");
  const retry = migrateBoard(home);
  assert.equal(retry.imported, 0);
  assert.equal(retry.archived, 0);
  assert.deepEqual(retry.skipped.sort(), files.map(file => relative(dir, file)).sort());
  for (const file of files.slice(0, 2)) {
    assert.ok(retry.warnings.includes(`${relative(dir, file)}: Legacy file changed or backup already exists`));
  }
  assert.match(retry.warnings.join(" "), /Missing or changed backup/);
  assert.equal(readFileSync(files[0], "utf8"), edited);
  assert.equal(existsSync(backups[0]), false);
  assert.equal(readFileSync(files[1], "utf8"), JSON.stringify(tasks[1]));
  assert.equal(readFileSync(backups[1], "utf8"), "other backup");
  assert.equal(readFileSync(backups[2], "utf8"), "truncated");
  put(files[0], tasks[0]);
  renameSync(backups[1], backups[1] + ".conflict");
  put(backups[2], tasks[2]);
  const recovered = migrateBoard(home);
  assert.deepEqual(recovered.warnings, []);
  assert.equal(recovered.imported, 0);
  assert.equal(recovered.archived, 2);
  assert.equal(recovered.backupDir, first.backupDir);
  tasks.forEach((task, index) => {
    assert.equal(existsSync(files[index]), false);
    assert.equal(readFileSync(backups[index], "utf8"), JSON.stringify(task));
    assert.deepEqual(readTask(home, task.id), task);
  });
  renameSync(first.backupDir, first.backupDir + "-offline");
  assert.deepEqual(migrateBoard(home).warnings, []);
});

test("verification failure rolls back the entire import and never archives partial writes", t => {
  const { home, second } = localFixture(t);
  const task = create(second);
  const item = createBoardItem({ home: second, title: "Decide" });
  withBoardDatabase(home, db => db.exec(`
    CREATE TRIGGER fault AFTER INSERT ON asks BEGIN DELETE FROM asks WHERE id=new.id; END
  `));
  const file = boardTaskFile(home, task.id);
  put(file, task);
  put(boardItemFile(home, item.id), item);
  assert.throws(() => migrateBoard(home), /count check for asks|verification/);
  assert.ok(existsSync(file));
  assert.deepEqual(listTasks(home), []);
  withBoardDatabase(home, db => db.exec("DROP TRIGGER fault"));
  assert.equal(migrateBoard(home).imported, 2);
  assert.deepEqual(readTask(home, task.id), task);
  assert.equal(existsSync(file), false);
});

test("store migration: a count mismatch rolls back even when the imported row verifies", t => {
  const { home, second } = localFixture(t);
  const existing = create(home);
  const incoming = create(second);
  const file = boardTaskFile(home, incoming.id);
  put(file, incoming);
  withBoardDatabase(home, db => db.exec(`
    CREATE TRIGGER lose_previous AFTER INSERT ON tasks BEGIN DELETE FROM tasks WHERE id <> new.id; END
  `));
  assert.throws(() => migrateBoard(home), /count check for tasks/);
  assert.deepEqual(listTasks(home), [existing]);
  assert.equal(readFileSync(file, "utf8"), JSON.stringify(incoming));
  withBoardDatabase(home, db => db.exec("DROP TRIGGER lose_previous"));
  // A task and an unrelated delivery can share an ID when the import is retried.
  enqueueDelivery(home, incoming.id, { target: "t1000", message: "Unrelated" });
  assert.equal(migrateBoard(home).imported, 1);
  assert.deepEqual(readTask(home, incoming.id), incoming);
  assert.equal(deliveryStatus(home, incoming.id), "queued");
});

migrationTest("repairing a partial collection preserves deletions and archives only verified identities", (home, second, migrate) => {
  const file = join(boardPaths(home).dir, "artifacts.json");
  const old = addArtifact({ home: second, name: "old", target: "https://example.org/old" }).artifact;
  const next = addArtifact({ home: second, name: "next", target: "https://example.org/next" }).artifact;
  const run = () => migrate(["migrate", "--home", home, "--json"]);
  const partial = { artifacts: { [old.id]: old, mismatch: next } };
  put(file, partial);
  const initial = run();
  assert.deepEqual(initial.skipped, ["artifacts.json"]);
  assert.equal(readFileSync(file, "utf8"), JSON.stringify(partial));
  assert.deepEqual(listArtifacts(home), [old]);
  removeArtifact(home, old.id);
  const changed = { artifacts: { [old.id]: { ...old, title: "Changed" }, [next.id]: next } };
  put(file, changed);
  const retry = run();
  assert.equal(retry.imported, 1);
  assert.deepEqual(retry.skipped, ["artifacts.json"]);
  assert.deepEqual(retry.warnings, [`artifacts.json: Changed legacy artifacts id ${old.id}`]);
  assert.equal(readFileSync(file, "utf8"), JSON.stringify(changed));
  assert.deepEqual(listArtifacts(home), [next]);
  const repaired = { artifacts: { [old.id]: old, [next.id]: next } };
  put(file, repaired);
  const final = run();
  assert.equal(final.imported, 0);
  assert.equal(final.archived, 1);
  assert.deepEqual(final.warnings, []);
  assert.equal(existsSync(file), false);
  assert.ok(typeof final.backupDir === "string");
  assert.equal(readFileSync(join(final.backupDir, "artifacts.json"), "utf8"), JSON.stringify(repaired));
  assert.deepEqual(listArtifacts(home), [next]);
});

migrationTest("a matching SQLite artifact earns a receipt that preserves a later deletion on replay", (home, _second, migrate) => {
  const artifact = addArtifact({ home, name: "existing", target: "https://example.org" }).artifact;
  const file = join(boardPaths(home).dir, "artifacts.json");
  put(file, [artifact]);
  function archive() {
    const report = migrate(["migrate", "--home", home, "--json"]);
    assert.equal(report.imported, 0);
    assert.equal(report.archived, 1);
    assert.deepEqual(report.warnings, []);
    assert.equal(existsSync(file), false);
    assert.ok(typeof report.backupDir === "string");
    return join(report.backupDir, "artifacts.json");
  }
  const backup = archive();
  assert.deepEqual(listArtifacts(home), [artifact]);
  removeArtifact(home, artifact.id);
  renameSync(backup, file);
  assert.equal(readFileSync(archive(), "utf8"), JSON.stringify([artifact]));
  assert.deepEqual(listArtifacts(home), []);
});

test("changed metadata with the same identity conflicts and stays unarchived", t => {
  const { home } = localFixture(t);
  const artifact = addArtifact({ home, name: "stable", target: "https://example.org" }).artifact;
  const different = { ...artifact, title: "Conflict" };
  const file = join(boardPaths(home).artifactsDir, artifact.id + ".json");
  const collection = join(boardPaths(home).dir, "artifacts.json");
  put(file, different);
  put(collection, [different]);
  const dry = migrateBoard(home, true);
  assert.equal(dry.conflicts.length, 1);
  assert.equal(dry.conflicts[0]?.kind, "content_mismatch");
  assert.throws(() => migrateBoard(home), /blocked by 1 conflict/);
  for (const path of [file, collection]) {
    assert.ok(existsSync(path));
    assert.ok(dry.warnings.includes(`${relative(boardPaths(home).dir, path)}: Conflicting artifacts id ${artifact.id}`));
  }
  assert.deepEqual(listArtifacts(home), [artifact]);
});

test("raw delivery inserts join business transactions and nested rollbacks preserve their order", t => {
  const { home } = localFixture(t);
  const first = { target: "t1000", message: "first", context: { eventId: "ev-one" } };
  const second = { ...first, message: "second" };
  commitDelivery(home, () => {
    enqueueDelivery(home, "z", first);
    assert.throws(() => commitDelivery(home, () => {
      create(home, "Abort");
      enqueueDelivery(home, "a", second);
      throw new Error("rolled back");
    }), /rolled back/);
    assert.deepEqual(listTasks(home), []);
    enqueueDelivery(home, "a", second);
  });
  assert.throws(() => enqueueDelivery(home, "z", second), /UNIQUE/);
  const rows = listDeliveries(home, "queued");
  assert.deepEqual(rows.map(row => [row.id, row.data]), [["z", first], ["a", second]]);
  assert.deepEqual(listDeliveries(home, "unknown"), []);
});

test("new tasks use the versioned WAL database and expose indexed state", t => {
  const { home } = localFixture(t);
  const task = create(home);
  assert.equal(existsSync(boardTaskFile(home, task.id)), false);
  const db = new DatabaseSync(join(boardPaths(home).dir, "board.db"), { readOnly: true });
  try {
    assert.equal(db.prepare("PRAGMA journal_mode").get()?.journal_mode, "wal");
    assert.equal(db.prepare("PRAGMA user_version").get()?.user_version, 3);
    assert.deepEqual({ ...db.prepare("SELECT id, status, owner_epoch, updated_at, revision FROM tasks").get() }, {
      id: task.id, status: "working", owner_epoch: 1, updated_at: task.updatedAt, revision: 1,
    });
    assert.deepEqual(db.prepare("SELECT storage_name, kind FROM task_files WHERE task_id=?").all(task.id), []);
    assert.deepEqual(db.prepare("SELECT artifact_id FROM task_artifacts WHERE task_id=?").all(task.id), []);
    const storedTask = db.prepare("SELECT data FROM tasks WHERE id=?").get(task.id);
    const stored = JSON.parse(String(storedTask?.data)) as Record<string, unknown>;
    assert.equal("files" in stored, false);
    assert.equal("artifacts" in stored, false);
  } finally { db.close(); }
  assert.deepEqual(readTask(home, task.id), task);
});
