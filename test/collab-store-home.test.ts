import assert from "node:assert/strict";
import { channel } from "node:diagnostics_channel";
import { existsSync, mkdirSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test, { type TestContext } from "node:test";
import * as fc from "fast-check";
import { isRecord } from "@herdr-bots/protocol/types";
import type { TaskRecord } from "@herdr-bots/protocol/tasks";
import { WorkspaceRegistry } from "@herdr-bots/collab/registry";
import { boardPaths } from "@herdr-bots/collab/paths";
import { createCollaboration } from "@herdr-bots/collab/scoped";
import { resolveTaskActor } from "@herdr-bots/collab/permissions";
import { createTaskRecord, finishTask } from "@herdr-bots/collab/tasks";
import { listTasks, readTask, readTaskOrNull } from "@herdr-bots/collab/storage";
import { readTaskContext } from "@herdr-bots/collab/task-context";
import { collectActiveWork } from "@herdr-bots/collab/active-work";
import { listDeliveries } from "@herdr-bots/collab/queue";
import {
  createBoardItem, listBoardItems, queryBoardItems, readBoardItem, saveBoardAnswers, writeBoardItem, type BoardItemQuery,
} from "@herdr-bots/collab/asks";
import {
  artifactToView, findArtifactByToken, listArtifacts, queryArtifacts, readArtifact, readArtifactOrNull, removeArtifact,
} from "@herdr-bots/collab/artifacts";
import { createLegacyDatabase, withBoardDatabase } from "./support/board-database.ts";
import { temporaryRoot } from "./support/board-server.ts";
import { withTempRoot } from "./support/temp-root.ts";
import { snapshotTree } from "./support/tree-snapshot.ts";
function ownerActor(task: TaskRecord) { return resolveTaskActor(task, { hcTerminalId: "t1000" }); }
function taskIn(home: string, workspace: string, title: string): TaskRecord {
  return createTaskRecord({ home, title, workspace, cwd: workspace, source: "cli",
    owner: { name: "supervisor", workspace, session: "resident", terminalId: "t1000" } });
}
function storeFixture(t: TestContext, options: { registerSecond?: boolean } = {}) {
  const root = temporaryRoot(t, "hb-collab-store-");
  const home = join(root, "home"), second = join(root, "second"), third = join(root, "third");
  for (const dir of [home, second, third]) mkdirSync(dir, { recursive: true });
  withBoardDatabase(home, () => {});
  if (options.registerSecond !== false) new WorkspaceRegistry(home).register(second);
  return { root, home, second, third };
}
function workspaceIdForPath(home: string, path: string): string {
  let id = "";
  withBoardDatabase(home, db => {
    const row = db.prepare("SELECT id FROM workspaces WHERE canonical_path=?").get(realpathSync(path));
    if (isRecord(row) && typeof row.id === "string") id = row.id;
  });
  assert.ok(id, `missing workspace identity for ${path}`);
  return id;
}
function witnessReads(home: string) {
  return {
    items: listBoardItems(home), artifacts: listArtifacts(home), artifact: readArtifactOrNull(home, "art-missing"),
    tasks: listTasks(home), task: readTaskOrNull(home, "task-missing"),
    itemsPage: queryBoardItems(home, { limit: 5 }), artifactsPage: queryArtifacts(home, { limit: 5 }),
    token: findArtifactByToken(home, "token"), active: collectActiveWork(home), deliveries: listDeliveries(home),
    context: readTaskContext(home, "t1"), registry: new WorkspaceRegistry(home).snapshot(),
  };
}
interface ScopeSeed { readonly kind: "workspace" | "task"; readonly id: string }
interface AskSeed { readonly id: string; readonly scope: ScopeSeed; readonly status: "open" | "answered"; readonly createdAt: string }
interface ArtifactSeed { readonly id: string; readonly scope: ScopeSeed; readonly updatedAt: string }
function insertAsks(home: string, seeds: readonly AskSeed[]): void {
  withBoardDatabase(home, db => {
    const stmt = db.prepare(`INSERT INTO asks(id,scope_kind,scope_id,status,asker_role_id,asked_epoch,reply_to,
      created_at,answered_at,updated_at,fields,answers,delivery,data) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
    for (const seed of seeds) {
      const task = seed.scope.kind === "task";
      const data = JSON.stringify({ id: seed.id, home: "/stale/data/home", title: seed.id, summary: "", scope: null,
        replyTo: null, bot: null, team: null, role: null, runId: null, status: seed.status, files: [], createdAt: seed.createdAt });
      stmt.run(seed.id, seed.scope.kind, seed.scope.id, seed.status, task ? "owner-1" : null, task ? 1 : null,
        null, seed.createdAt, seed.status === "answered" ? seed.createdAt : null, null, "[]",
        seed.status === "answered" ? "{}" : null, JSON.stringify({ status: "pending", target: null, attempts: 0 }), data);
    }
  });
}
function insertArtifacts(home: string, seeds: readonly ArtifactSeed[]): void {
  withBoardDatabase(home, db => {
    const stmt = db.prepare(`INSERT INTO artifacts(id,scope_kind,scope_id,name,title,scope,kind,source_type,
      source,entry,read_token,home,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
    for (const seed of seeds) {
      stmt.run(seed.id, seed.scope.kind, seed.scope.id, null, seed.id, null, "url", "url",
        `https://example.test/${seed.id}`, null, null, "/stale/artifact/home", seed.updatedAt, seed.updatedAt);
    }
  });
}
function collectItemPages(home: string, query: BoardItemQuery): ReturnType<typeof listBoardItems> {
  const items: ReturnType<typeof listBoardItems> = [];
  let cursor: string | undefined;
  for (let guard = 0; guard < 1000; guard++) {
    const page = queryBoardItems(home, { ...query, ...(cursor ? { cursor } : {}) });
    items.push(...page.items);
    if (!page.hasMore) { assert.equal(page.nextCursor, null); return items; }
    assert.ok(page.nextCursor);
    cursor = page.nextCursor;
  }
  throw new Error("pagination did not terminate");
}
function sqlTrace<T>(operation: () => T): { readonly value: T; readonly sqls: string[] } {
  const seen: string[] = [];
  const sqlChannel = channel("herdr-bots:collab:sql");
  const listener = (message: unknown) => {
    if (isRecord(message) && typeof message.sql === "string") seen.push(message.sql);
  };
  sqlChannel.subscribe(listener);
  try { return { value: operation(), sqls: seen }; } finally { sqlChannel.unsubscribe(listener); }
}
test("single store serves multiple workspaces with canonical homes and isolated scopes", t => {
  const { home, second, third } = storeFixture(t);
  const secondId = workspaceIdForPath(home, second);
  const hostTask = taskIn(home, home, "Host task"), secondTask = taskIn(home, second, "Second task");
  const thirdTask = taskIn(home, third, "Third task");
  const thirdId = workspaceIdForPath(home, third);
  const collab = createCollaboration({ home }), host = collab.workspace(), secondScope = collab.workspace(secondId);
  const hostAsk = host.asks.create({ title: "Host workspace ask" });
  const secondAsk = secondScope.asks.create({ title: "Second workspace ask" });
  const hostTaskAsk = collab.task(hostTask.id, ownerActor(hostTask)).asks.create({ title: "Host task ask", replyTo: "t1000" }).item;
  const secondTaskAsk = collab.task(secondTask.id, ownerActor(secondTask)).asks.create({ title: "Second task ask", replyTo: "t1000" }).item;
  const thirdTaskAsk = collab.task(thirdTask.id, ownerActor(thirdTask)).asks.create({ title: "Third task ask", replyTo: "t1000" }).item;
  const secondArtifact = secondScope.artifacts.add({ target: "https://example.org/second", name: "shared" }).artifact;
  const secondTaskArtifact = collab.task(secondTask.id, ownerActor(secondTask)).artifacts.add({
    target: "https://example.org/second-task", name: "shared" }).artifact;
  const thirdTaskArtifact = collab.task(thirdTask.id, ownerActor(thirdTask)).artifacts.add({
    target: "https://example.org/third-task", name: "shared" }).artifact;
  const hostArtifact = host.artifacts.add({ target: "https://example.org/host", name: "shared" }).artifact;
  assert.equal(secondArtifact.home, realpathSync(second));
  assert.equal(thirdTaskArtifact.home, realpathSync(third));
  withBoardDatabase(home, db => {
    db.prepare("UPDATE asks SET data=json_set(data, '$.home', ?) WHERE id=?").run("/stale/ask/home", secondAsk.id);
    db.prepare("UPDATE artifacts SET home=? WHERE id=?").run("/stale/artifact/home", secondArtifact.id);
  });
  assert.deepEqual(listBoardItems(home).map(item => item.id).sort(),
    [hostAsk.id, secondAsk.id, hostTaskAsk.id, secondTaskAsk.id, thirdTaskAsk.id].sort());
  assert.equal(readBoardItem(home, secondAsk.id).home, realpathSync(second));
  assert.equal(readBoardItem(home, thirdTaskAsk.id).home, realpathSync(third));
  assert.equal(readBoardItem(home, hostTaskAsk.id).home, realpathSync(home));
  const secondItems = queryBoardItems(home, { workspaceId: secondId }).items;
  assert.deepEqual(secondItems.map(item => item.id).sort(), [secondAsk.id, secondTaskAsk.id].sort());
  assert.ok(secondItems.every(item => item.home === realpathSync(second)));
  assert.deepEqual(queryBoardItems(home, { workspaceId: thirdId }).items.map(item => item.id), [thirdTaskAsk.id]);
  assert.deepEqual(secondScope.asks.list().map(item => item.id), [secondAsk.id]);
  assert.deepEqual(collab.task(secondTask.id, ownerActor(secondTask)).asks.list().map(item => item.id), [secondTaskAsk.id]);
  assert.deepEqual(secondScope.artifacts.list().map(item => item.id), [secondArtifact.id]);
  assert.equal(readArtifact(home, secondArtifact.id).home, realpathSync(second));
  assert.equal(artifactToView(readArtifact(home, secondArtifact.id)).workspace, realpathSync(second));
  const secondArtifacts = queryArtifacts(home, { workspaceId: secondId }).artifacts;
  assert.deepEqual(secondArtifacts.map(item => item.id).sort(), [secondArtifact.id, secondTaskArtifact.id].sort());
  assert.ok(secondArtifacts.every(item => item.home === realpathSync(second)));
  assert.deepEqual(queryArtifacts(home, { taskId: secondTask.id }).artifacts.map(item => item.id), [secondTaskArtifact.id]);
  assert.deepEqual(queryArtifacts(home, { workspaceId: thirdId }).artifacts.map(item => item.id), [thirdTaskArtifact.id]);
  assert.deepEqual(listArtifacts(home).map(item => item.id).sort(),
    [secondArtifact.id, secondTaskArtifact.id, thirdTaskArtifact.id, hostArtifact.id].sort());
  assert.equal(readTask(home, secondTask.id).workspace, second);
  assert.equal(readTaskOrNull(home, thirdTask.id)?.workspace, third);
});
test("ask pagination is stable across ties, filters, empty pages and invalid cursors", t => {
  const { home, second } = storeFixture(t);
  const secondId = workspaceIdForPath(home, second);
  const secondTask = taskIn(home, second, "Second task");
  const created: string[] = [];
  for (let index = 0; index < 220; index++) {
    const workspaceId = index % 2 === 0 ? undefined : secondId;
    const item = createBoardItem({ home, title: `Ask ${index}`, ...(workspaceId ? { workspaceId } : {}) });
    created.push(item.id);
    if (index % 5 === 0) saveBoardAnswers(home, item.id, {}, { noSend: true });
  }
  created.push(createBoardItem({ home, title: "Task ask", taskId: secondTask.id, askerRoleId: "owner-1", askedEpoch: 1,
    replyTo: "t1000" }).id);
  const times = ["2026-01-01T00:00:03.000Z", "2026-01-01T00:00:01.000Z", "2026-01-01T00:00:02.000Z"];
  withBoardDatabase(home, db => {
    const update = db.prepare("UPDATE asks SET created_at=? WHERE id=?");
    created.forEach((id, index) => update.run(times[index % times.length], id));
  });
  const all = collectItemPages(home, { limit: 17 });
  assert.equal(all.length, created.length);
  assert.equal(new Set(all.map(item => item.id)).size, all.length);
  for (let index = 1; index < all.length; index++) {
    const previous = all[index - 1], current = all[index];
    assert.ok(previous.createdAt > current.createdAt || (previous.createdAt === current.createdAt && previous.id < current.id));
  }
  assert.deepEqual(listBoardItems(home).map(item => item.id), all.map(item => item.id));
  const openAll = queryBoardItems(home, { status: "open" });
  assert.ok(openAll.items.every(item => item.status === "open"));
  assert.equal(openAll.nextCursor, null);
  const answered = collectItemPages(home, { status: "answered", workspaceId: secondId, limit: 3 });
  assert.ok(answered.length > 0 && answered.every(item => item.status === "answered" && item.home === realpathSync(second)));
  assert.deepEqual(queryBoardItems(home, { id: created[7] }).items.map(item => item.id), [created[7]]);
  assert.deepEqual(queryBoardItems(home, { id: "missing", limit: 5 }), { items: [], nextCursor: null, hasMore: false });
  const firstPage = queryBoardItems(home, { limit: 5 });
  assert.equal(firstPage.items.length, 5);
  assert.equal(firstPage.hasMore, true);
  for (const limit of [0, -1, 201, 1.5]) assert.throws(() => queryBoardItems(home, { limit }),
    { statusCode: 400, code: "invalid_limit" });
  assert.throws(() => queryBoardItems(home, { limit: 5, cursor: "bad!" }), { statusCode: 400, code: "invalid_cursor" });
  assert.throws(() => queryBoardItems(home, { cursor: firstPage.nextCursor ?? "" }), { statusCode: 400, code: "invalid_cursor" });
  assert.throws(() => queryBoardItems(home, { status: "answered", limit: 5, cursor: firstPage.nextCursor ?? "" }),
    { statusCode: 400, code: "cursor_filter_mismatch" });
});
test("artifact pagination and readToken lookup use canonical paths and one store", t => {
  const { root, home, second } = storeFixture(t);
  const secondId = workspaceIdForPath(home, second), task = taskIn(home, second, "Artifact task");
  const localFile = join(root, "local.md");
  writeFileSync(localFile, "# doc\n");
  const local = createCollaboration({ home }).workspace(secondId).artifacts.add({ target: localFile, name: "local" }).artifact;
  assert.ok(local.readToken);
  withBoardDatabase(home, db => db.prepare("UPDATE artifacts SET home=? WHERE id=?").run("/stale", local.id));
  const traced = sqlTrace(() => findArtifactByToken(home, local.readToken ?? ""));
  assert.equal(traced.sqls.length, 1);
  assert.equal(traced.value?.id, local.id);
  assert.equal(traced.value?.home, realpathSync(second));
  assert.equal(findArtifactByToken(home, "not-a-token"), null);
  const seeds: ArtifactSeed[] = Array.from({ length: 120 }, (_, index) => ({
    id: `art-seed-${String(index).padStart(3, "0")}`,
    scope: index % 3 === 0 ? { kind: "workspace", id: secondId }
      : index % 3 === 1 ? { kind: "task", id: task.id } : { kind: "workspace", id: workspaceIdForPath(home, home) },
    updatedAt: ["2026-02-01T00:00:02.000Z", "2026-02-01T00:00:01.000Z"][index % 2],
  }));
  insertArtifacts(home, seeds);
  const collected: string[] = [], listed: ReturnType<typeof queryArtifacts>["artifacts"] = [];
  let cursor: string | undefined, rounds = 0;
  for (;;) {
    const page = queryArtifacts(home, { limit: 23, ...(cursor ? { cursor } : {}) });
    collected.push(...page.artifacts.map(item => item.id));
    listed.push(...page.artifacts);
    rounds++;
    if (!page.hasMore) { assert.equal(page.nextCursor, null); break; }
    assert.ok(page.nextCursor);
    cursor = page.nextCursor;
  }
  assert.equal(collected.length, seeds.length + 1);
  assert.equal(new Set(collected).size, collected.length);
  assert.equal(rounds, Math.ceil(collected.length / 23));
  for (let index = 1; index < listed.length; index++) {
    assert.ok(listed[index - 1].updatedAt > listed[index].updatedAt
      || (listed[index - 1].updatedAt === listed[index].updatedAt && listed[index - 1].id < listed[index].id));
  }
  const secondArtifacts = queryArtifacts(home, { workspaceId: secondId }).artifacts;
  assert.equal(secondArtifacts.length, 1 + seeds.filter(seed => seed.scope.id === secondId || seed.scope.id === task.id).length);
  assert.ok(secondArtifacts.every(item => item.home === realpathSync(second)));
  assert.ok(queryArtifacts(home, { taskId: task.id }).artifacts.every(item => item.assetScope.kind === "task" && item.assetScope.taskId === task.id));
  assert.deepEqual(queryArtifacts(home, { taskId: "task-missing", limit: 5 }), { artifacts: [], nextCursor: null, hasMore: false });
  assert.throws(() => queryArtifacts(home, { limit: 0 }), { statusCode: 400, code: "invalid_limit" });
  assert.throws(() => queryArtifacts(home, { limit: 5, cursor: "%%%" }), { statusCode: 400, code: "invalid_cursor" });
});
test("read APIs never create or modify missing, legacy, wrong-version or v3 stores", t => {
  const root = temporaryRoot(t, "hb-collab-readonly-");
  const empty = join(root, "empty");
  mkdirSync(empty);
  const emptyBefore = snapshotTree(empty);
  assert.deepEqual(witnessReads(empty).items, []);
  assert.deepEqual(witnessReads(empty).registry.workspaces, [empty]);
  assert.deepEqual(snapshotTree(empty), emptyBefore);
  assert.equal(existsSync(join(empty, ".herdr-bots")), false);
  const bare = join(root, "bare");
  mkdirSync(join(bare, ".herdr-bots"), { recursive: true });
  const bareBefore = snapshotTree(bare);
  assert.deepEqual(witnessReads(bare).tasks, []);
  assert.deepEqual(snapshotTree(bare), bareBefore);
  assert.equal(existsSync(boardPaths(bare).database), false);
  const legacy = join(root, "legacy"), legacyDir = join(boardPaths(legacy).itemsDir);
  mkdirSync(legacyDir, { recursive: true });
  writeFileSync(join(legacyDir, "q-legacy.json"), JSON.stringify({ id: "q-legacy" }));
  const legacyBefore = snapshotTree(legacy);
  for (const read of [() => listBoardItems(legacy), () => queryBoardItems(legacy, { limit: 2 }),
    () => queryArtifacts(legacy, { limit: 2 }), () => listTasks(legacy), () => collectActiveWork(legacy),
    () => new WorkspaceRegistry(legacy).snapshot()]) assert.throws(read, /board migrate --dry-run --json/);
  assert.deepEqual(snapshotTree(legacy), legacyBefore);
  const wrong = join(root, "wrong");
  mkdirSync(wrong);
  createLegacyDatabase(wrong, 2, () => {});
  const wrongBefore = snapshotTree(wrong);
  for (const read of [() => listBoardItems(wrong), () => queryBoardItems(wrong, { limit: 2 }), () => listTasks(wrong),
    () => queryArtifacts(wrong, { limit: 2 }), () => collectActiveWork(wrong)]) {
    assert.throws(read, /Unsupported Board database version 2/);
  }
  assert.deepEqual(snapshotTree(wrong), wrongBefore);
  const v3 = join(root, "v3");
  mkdirSync(v3);
  createBoardItem({ home: v3, title: "Persisted" });
  const v3Before = snapshotTree(v3);
  witnessReads(v3);
  assert.deepEqual(snapshotTree(v3), v3Before);
  const removed = join(root, "removed");
  mkdirSync(removed);
  createBoardItem({ home: removed, title: "Then gone" });
  withBoardDatabase(removed, () => {});
  for (const suffix of ["", "-wal", "-shm", "-journal"]) rmSync(boardPaths(removed).database + suffix, { force: true });
  const removedBefore = snapshotTree(removed);
  assert.deepEqual(witnessReads(removed).items, []);
  assert.deepEqual(snapshotTree(removed), removedBefore);
  const writePath = join(root, "write");
  mkdirSync(writePath);
  createBoardItem({ home: writePath, title: "Create database" });
  assert.equal(existsSync(boardPaths(writePath).database), true);
  withBoardDatabase(writePath, db => {
    assert.equal(Number((db.prepare("PRAGMA user_version").get() as { user_version?: unknown }).user_version), 3);
  });
});
test("concurrent WAL readers do not modify source files", t => {
  const { home } = storeFixture(t);
  createBoardItem({ home, title: "Seed" });
  const { database } = boardPaths(home), workspaceId = workspaceIdForPath(home, home);
  const writer = new DatabaseSync(database);
  try {
    const now = "2026-03-01T00:00:00.000Z";
    writer.exec("PRAGMA journal_mode=WAL");
    writer.prepare(`INSERT INTO asks(id,scope_kind,scope_id,status,asker_role_id,asked_epoch,reply_to,created_at,
      answered_at,updated_at,fields,answers,delivery,data) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      "q-wal", "workspace", workspaceId, "open", null, null, null, now, null, null, "[]", null,
      JSON.stringify({ status: "pending", target: null, attempts: 0 }),
      JSON.stringify({ id: "q-wal", home: "/stale", title: "WAL", summary: "", scope: null, replyTo: null,
        bot: null, team: null, role: null, runId: null, status: "open", files: [], createdAt: now }));
    assert.ok(statSync(`${database}-wal`).size > 0);
    const before = snapshotTree(join(home, ".herdr-bots"));
    assert.ok(listBoardItems(home).some(item => item.id === "q-wal"));
    assert.deepEqual(snapshotTree(join(home, ".herdr-bots")), before);
  } finally { writer.close(); }
});
test("workspace register and remove touch only host relations and preserve data", t => {
  const { home, second: target } = storeFixture(t, { registerSecond: false });
  const beforeRegister = snapshotTree(target), registry = new WorkspaceRegistry(home);
  registry.load();
  assert.equal(registry.register(target).added, true);
  assert.deepEqual(snapshotTree(target), beforeRegister);
  const targetId = workspaceIdForPath(home, target), task = taskIn(home, target, "Target task");
  const item = createBoardItem({ home, workspaceId: targetId, title: "Target ask" });
  const artifact = createCollaboration({ home }).workspace(targetId).artifacts.add({
    target: "https://example.org/target", name: "target" }).artifact;
  assert.equal(registry.remove(target).removed, realpathSync(target));
  assert.deepEqual(snapshotTree(target), beforeRegister);
  withBoardDatabase(home, db => {
    const row = db.prepare("SELECT id,registered FROM workspaces WHERE id=?").get(targetId);
    assert.equal(isRecord(row) && Number(row.registered), 0);
    assert.equal(isRecord(row) && row.id, targetId);
  });
  assert.equal(readTask(home, task.id).workspace, target);
  assert.equal(readBoardItem(home, item.id).home, realpathSync(target));
  assert.equal(readArtifact(home, artifact.id).home, realpathSync(target));
  assert.ok(listBoardItems(home).some(entry => entry.id === item.id));
  assert.ok(listArtifacts(home).some(entry => entry.id === artifact.id));
  assert.throws(() => createBoardItem({ home, workspaceId: targetId, title: "Rejected ask" }),
    { statusCode: 403, code: "workspace_not_registered" });
  assert.throws(() => createCollaboration({ home }).workspace(targetId).artifacts.add({
    target: "https://example.org/rejected", name: "rejected" }), { statusCode: 403, code: "workspace_not_registered" });
  assert.throws(() => removeArtifact(home, artifact.id), { statusCode: 403, code: "workspace_not_registered" });
  assert.throws(() => saveBoardAnswers(home, item.id, {}, { noSend: true }), { statusCode: 403, code: "workspace_not_registered" });
  assert.equal(readBoardItem(home, item.id).status, "open");
  assert.equal(createCollaboration({ home }).task(task.id, ownerActor(task)).asks.create({
    title: "Task ask still allowed" }).item.home, realpathSync(target));
  assert.equal(registry.register(target).added, true);
  assert.equal(workspaceIdForPath(home, target), targetId);
  assert.deepEqual(snapshotTree(target), beforeRegister);
  assert.throws(() => registry.remove(home), { statusCode: 400 });
});
test("collectActiveWork counts the single store and retains the host task feed", t => {
  const { root, home, second, third } = storeFixture(t);
  const secondId = workspaceIdForPath(home, second);
  const hostTask = taskIn(home, home, "Host working"), secondTask = taskIn(home, second, "Second working");
  const thirdTask = taskIn(home, third, "Third waiting"), doneTask = taskIn(home, home, "Done");
  withBoardDatabase(home, db => {
    db.prepare("UPDATE tasks SET data=json_set(data, '$.status', 'waiting') WHERE id=?").run(thirdTask.id);
  });
  const finished = finishTask(doneTask, { actorName: "supervisor" }), collab = createCollaboration({ home });
  const delivering = { status: "answered" as const, answers: {}, delivery: { status: "delivering" as const, target: "t-busy", attempts: 1 } };
  writeBoardItem(home, { ...collab.workspace().asks.create({ title: "Host delivering" }), ...delivering });
  writeBoardItem(home, { ...collab.workspace(secondId).asks.create({ title: "Second delivering" }), ...delivering });
  const taskCreated = collab.task(secondTask.id, ownerActor(secondTask)).asks.create({ title: "Task delivering", replyTo: "t-busy" });
  writeBoardItem(home, { ...taskCreated.item, ...delivering });
  collab.workspace().asks.create({ title: "Open ask" });
  const { work, hostTasks } = collectActiveWork(home);
  assert.deepEqual(work, { deliveringAsks: 3, activeTasks: 2 });
  assert.deepEqual(hostTasks.map(task => task.id).sort(), [hostTask.id, secondTask.id, thirdTask.id, finished.id].sort());
  const empty = join(root, "empty-home");
  mkdirSync(empty);
  assert.deepEqual(collectActiveWork(empty), { work: { deliveringAsks: 0, activeTasks: 0 }, hostTasks: [] });
  assert.equal(existsSync(join(empty, ".herdr-bots")), false);
});
function explainPlan(home: string, sql: string): string {
  const db = new DatabaseSync(boardPaths(home).database, { readOnly: true });
  try {
    const params = Array.from({ length: sql.split("?").length - 1 }, () => null);
    return db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...params)
      .map(row => isRecord(row) && typeof row.detail === "string" ? row.detail : "").join("\n");
  } finally { db.close(); }
}
test("page SQL count is constant across workspace growth and plans use target indexes", t => {
  const { root, home, second } = storeFixture(t);
  const task = taskIn(home, second, "Indexed task");
  const secondId = workspaceIdForPath(home, second), hostId = workspaceIdForPath(home, home);
  createBoardItem({ home, title: "Host ask" });
  insertArtifacts(home, [{ id: "art-plan", scope: { kind: "task", id: task.id }, updatedAt: "2026-04-01T00:00:00.000Z" }]);
  const counts: number[] = [];
  const traced = sqlTrace(() => queryBoardItems(home, { status: "open", workspaceId: hostId, limit: 2 }));
  assert.equal(traced.sqls.length, 1);
  counts.push(traced.sqls.length ? 1 : 0);
  for (let index = 0; index < 4; index++) {
    const extra = join(root, `ws-${index}`);
    mkdirSync(extra);
    new WorkspaceRegistry(home).register(extra);
    createBoardItem({ home, workspaceId: workspaceIdForPath(home, extra), title: `Extra ${index}` });
    if (index === 0 || index === 2) {
      const again = sqlTrace(() => queryBoardItems(home, { status: "open", workspaceId: hostId, limit: 2 }));
      assert.equal(again.sqls.length, 1);
      counts.push(again.sqls.length ? 1 : 0);
    }
  }
  assert.deepEqual(counts, [1, 1, 1]);
  assert.match(explainPlan(home, sqlTrace(() => queryBoardItems(home, { status: "open", limit: 2 })).sqls[0] ?? ""), /asks_status/);
  const askPlan = explainPlan(home, sqlTrace(() => queryBoardItems(home, { workspaceId: hostId, limit: 2 })).sqls[0] ?? "");
  assert.match(askPlan, /asks_scope/);
  assert.match(askPlan, /tasks_workspace/);
  assert.match(explainPlan(home, sqlTrace(() => queryArtifacts(home, { limit: 2 })).sqls[0] ?? ""), /artifacts_updated/);
  const artifactPlan = explainPlan(home, sqlTrace(() => queryArtifacts(home, { workspaceId: hostId, limit: 2 })).sqls[0] ?? "");
  assert.match(artifactPlan, /artifacts_scope/);
  assert.match(artifactPlan, /tasks_workspace/);
  assert.match(explainPlan(home, sqlTrace(() => queryArtifacts(home, { taskId: task.id, limit: 2 })).sqls[0] ?? ""), /artifacts_scope/);
  assert.ok(secondId.length > 0);
});
interface PropertySpec { readonly idSeed: number; readonly scope: "hw" | "sw" | "ht" | "st"; readonly timeIndex: number; readonly status: "open" | "answered" }
interface ExpectedAsk { readonly id: string; readonly createdAt: string; readonly scope: PropertySpec["scope"]; readonly home: string }
function verifyPropertyPagination(home: string, specs: readonly PropertySpec[], expectedAll: readonly ExpectedAsk[], secondId: string) {
  const limit = 1 + (specs.length % 5), collected = collectItemPages(home, { limit });
  assert.deepEqual(collected.map(item => item.id), expectedAll.map(entry => entry.id));
  for (const item of collected) {
    const source = expectedAll.find(entry => entry.id === item.id);
    assert.ok(source && item.createdAt === source.createdAt && item.home === source.home);
  }
  const secondExpected = expectedAll.filter(entry => entry.scope === "sw" || entry.scope === "st");
  const secondCollected = collectItemPages(home, { workspaceId: secondId, limit });
  assert.deepEqual(secondCollected.map(item => item.id).sort(), secondExpected.map(entry => entry.id).sort());
  const openCollected = collectItemPages(home, { status: "open", limit });
  assert.equal(openCollected.length, specs.filter(spec => spec.status === "open").length);
  assert.ok(openCollected.every(item => item.status === "open"));
}
test("property: paginated traversal is stable across mixed scopes, timestamps and ids", async () => {
  const specArb: fc.Arbitrary<PropertySpec> = fc.record({
    idSeed: fc.integer({ min: 0, max: 999999 }), scope: fc.constantFrom("hw", "sw", "ht", "st"),
    timeIndex: fc.integer({ min: 0, max: 4 }), status: fc.constantFrom("open", "answered"),
  });
  // fast-check callbacks have no TestContext; withTempRoot removes each root after the run.
  await fc.assert(fc.property(fc.array(specArb, { minLength: 1, maxLength: 24 }), specs => withTempRoot("hb-collab-prop-", root => {
    const home = join(root, "home"), second = join(root, "second");
    mkdirSync(home);
    mkdirSync(second);
    withBoardDatabase(home, db => {
      const hostRow = db.prepare("SELECT id FROM workspaces WHERE canonical_path=?").get(realpathSync(home));
      assert.ok(isRecord(hostRow) && typeof hostRow.id === "string");
      const hostId = hostRow.id, secondId = "ws-prop-second", now = "2026-05-01T00:00:00.000Z";
      db.prepare(`INSERT INTO workspaces(id,canonical_path,registered,created_at,updated_at) VALUES (?,?,1,?,?)`)
        .run(secondId, realpathSync(second), now, now);
      const insertTask = db.prepare(`INSERT INTO tasks(id,workspace_id,data,revision) VALUES (?,?,?,1)`);
      const taskData = JSON.stringify({ status: "working", ownerEpoch: 1, updatedAt: now });
      insertTask.run("task-prop-host", hostId, taskData);
      insertTask.run("task-prop-second", secondId, taskData);
    });
    const hostId = workspaceIdForPath(home, home), secondId = workspaceIdForPath(home, second);
    const scopeIds: Record<PropertySpec["scope"], ScopeSeed> = {
      hw: { kind: "workspace", id: hostId }, sw: { kind: "workspace", id: secondId },
      ht: { kind: "task", id: "task-prop-host" }, st: { kind: "task", id: "task-prop-second" },
    };
    const times = ["2026-05-01T00:00:05.000Z", "2026-05-01T00:00:04.000Z", "2026-05-01T00:00:03.000Z",
      "2026-05-01T00:00:02.000Z", "2026-05-01T00:00:01.000Z"];
    const seeds: AskSeed[] = specs.map((spec, index) => ({
      id: `q-${String(spec.idSeed).padStart(6, "0")}-${index}`, scope: scopeIds[spec.scope],
      status: spec.status, createdAt: times[spec.timeIndex] ?? times[0],
    }));
    insertAsks(home, seeds);
    const homes = { hw: realpathSync(home), sw: realpathSync(second), ht: realpathSync(home), st: realpathSync(second) };
    const expectedAll: ExpectedAsk[] = specs.map((spec, index) => ({
      id: seeds[index].id, createdAt: seeds[index].createdAt, scope: spec.scope, home: homes[spec.scope],
    })).sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
    verifyPropertyPagination(home, specs, expectedAll, secondId);
    return true;
  })), { seed: 20260211, numRuns: 20 });
});
