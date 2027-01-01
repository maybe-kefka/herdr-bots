import assert from "node:assert/strict";
import { channel } from "node:diagnostics_channel";
import { existsSync, mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test, { type TestContext } from "node:test";
import * as fc from "fast-check";
import { boardPaths } from "@herdr-bots/collab/paths";
import { addArtifact } from "@herdr-bots/collab/artifacts";
import { createBoardItem, saveBoardAnswers, writeBoardItem } from "@herdr-bots/collab/asks";
import { createCollaboration } from "@herdr-bots/collab/scoped";
import { createTaskRecord, finishTask } from "@herdr-bots/collab/tasks";
import { writeTask } from "@herdr-bots/collab/storage";
import { isRecord } from "@herdr-bots/protocol/types";
import { setupHome } from "@herdr-bots/board/runner";
import { callJson, cleanEnv, request, startController, temporaryRoot, waitFor } from "./support/board-server.ts";
import { withBoardDatabase } from "./support/board-database.ts";
import { snapshotTree } from "./support/tree-snapshot.ts";

interface Page<T> { items?: T[]; artifacts?: T[]; nextCursor: string | null; hasMore: boolean }
interface ItemView { id: string; home: string; status: string; createdAt: string; title: string }
interface ArtifactView { id: string; workspace: string; home: string; updatedAt: string; assetScope: { kind: string; taskId?: string; workspaceId?: string } }
interface SqlTrace { operation: string; sql: string }

const workspaceIdOf = (path: string): string => createCollaboration({ home: path }).workspace().scope.workspaceId;

function setTimes(table: "asks" | "artifacts", column: "created_at" | "updated_at", home: string, rows: Record<string, string>): void {
  withBoardDatabase(home, db => {
    const update = db.prepare(`UPDATE ${table} SET ${column}=? WHERE id=?`);
    for (const [id, at] of Object.entries(rows)) update.run(at, id);
  });
}

async function board(t: TestContext, home: string, extra: Record<string, unknown> = {}) {
  return startController(t, { home, hcEnabled: false, env: cleanEnv(), pollIntervalMs: 60_000, deliveryIntervalMs: 60_000, livenessEnabled: false, ...extra });
}

async function register(info: { url: string; token: string }, ...paths: string[]): Promise<void> {
  for (const path of paths) {
    const response = await callJson(info, "/api/workspaces/register", { method: "POST", body: { home: path } });
    assert.equal(response.status, 200, response.text);
  }
}
async function getJson<T>(info: { url: string; token: string }, path: string): Promise<T> {
  const response = await request(info, path), text = await response.text();
  assert.equal(response.status, 200, text);
  return JSON.parse(text) as T;
}

async function traceRequest<T>(info: { url: string; token: string }, path: string): Promise<{ body: T; sqls: SqlTrace[] }> {
  const sqls: SqlTrace[] = [];
  const sqlChannel = channel("herdr-bots:collab:sql");
  const listener = (message: unknown) => {
    if (isRecord(message) && typeof message.operation === "string" && typeof message.sql === "string") sqls.push({ operation: message.operation, sql: message.sql });
  };
  sqlChannel.subscribe(listener);
  try {
    const body = await getJson<T>(info, path);
    return { body, sqls };
  } finally {
    sqlChannel.unsubscribe(listener);
  }
}

function queryPlan(home: string, sql: string): string {
  const database = new DatabaseSync(boardPaths(home).database, { readOnly: true });
  try {
    const placeholders = Array.from({ length: sql.split("?").length - 1 }, () => null);
    const rows = database.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...placeholders);
    return rows.map(row => isRecord(row) && typeof row.detail === "string" ? row.detail : "").join("\n");
  } finally { database.close(); }
}

async function collectPages<T>(info: { url: string; token: string }, path: string, key: "items" | "artifacts", query: string): Promise<T[]> {
  const collected: T[] = [];
  let cursor: string | null = null;
  for (let guard = 0; guard < 100; guard++) {
    const page = await getJson<Page<T>>(info, `${path}?${query}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
    collected.push(...(page[key] ?? []));
    if (!page.hasMore) { assert.equal(page.nextCursor, null); return collected; }
    assert.ok(page.nextCursor);
    cursor = page.nextCursor;
  }
  throw new Error(`${path} pagination did not terminate`);
}
const collectItemPages = (info: { url: string; token: string }, query: string) =>
  collectPages<ItemView>(info, "/api/items", "items", query);
const collectArtifactPages = (info: { url: string; token: string }, query: string) =>
  collectPages<ArtifactView>(info, "/api/artifacts", "artifacts", query);

const sortedItems = (items: readonly ItemView[]): ItemView[] =>
  items.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
const sortedArtifacts = (artifacts: readonly ArtifactView[]): ArtifactView[] =>
  artifacts.slice().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id));

test("global items use single-store cursor pagination, filters and legacy full-list compatibility", async t => {
  const root = temporaryRoot(t, "hb-single-items-");
  const home = join(root, "home"), second = join(root, "second"), third = join(root, "third");
  for (const dir of [home, second, third]) mkdirSync(dir, { recursive: true });
  const { info } = await board(t, home);
  await register(info, second, third);
  const secondId = workspaceIdOf(second), thirdId = workspaceIdOf(third);
  const taskSecond = createTaskRecord({
    id: "task-single-items", home, title: "Second task", workspace: second, cwd: second, source: "board",
    owner: { name: "supervisor", workspace: second, session: "resident", terminalId: "t1000" },
  });
  writeTask(home, taskSecond);
  const seeded: ItemView[] = [];
  const add = (input: Parameters<typeof createBoardItem>[0]) => {
    const item = createBoardItem(input);
    seeded.push({ id: item.id, home: item.home, status: item.status, createdAt: item.createdAt, title: item.title });
    return item;
  };
  const hostAsk = add({ home, title: "Host ask" });
  const answeredSecond = add({ home, workspaceId: secondId, title: "Answered second" });
  saveBoardAnswers(home, answeredSecond.id, {}, { noSend: true });
  for (let index = 0; index < 8; index++) add({ home, workspaceId: secondId, title: `Second ${index}` });
  const taskAsk = add({
    home, taskId: taskSecond.id, askerRoleId: "owner-1", askedEpoch: 1, replyTo: "t1000", title: "Second task ask",
  });
  add({ home, workspaceId: thirdId, title: "Third ask" });
  const times: Record<string, string> = {};
  const stamps = ["2026-06-01T00:00:03.000Z", "2026-06-01T00:00:02.000Z", "2026-06-01T00:00:01.000Z"];
  seeded.forEach((item, index) => { times[item.id] = stamps[index % stamps.length]; });
  setTimes("asks", "created_at", home, times);
  const expected = sortedItems(seeded.map(item => ({ ...item, createdAt: times[item.id] })));
  assert.equal(new Set(expected.map(item => item.createdAt)).size, 3);
  const full = await getJson<Page<ItemView> & { items: ItemView[] }>(info, "/api/items");
  assert.deepEqual(full.items.map(item => item.id), expected.map(item => item.id));
  assert.equal(full.hasMore, false);
  assert.equal(full.nextCursor, null);
  const paged = await collectItemPages(info, "limit=3");
  assert.deepEqual(paged.map(item => item.id), expected.map(item => item.id));
  assert.equal(new Set(paged.map(item => item.id)).size, paged.length);
  for (let index = 1; index < paged.length; index++) {
    assert.ok(paged[index - 1].createdAt > paged[index].createdAt
      || (paged[index - 1].createdAt === paged[index].createdAt && paged[index - 1].id < paged[index].id));
  }
  const secondExpected = expected.filter(item => item.home === realpathSync(second));
  assert.deepEqual(secondExpected.map(item => item.id).sort(), [taskAsk.id, answeredSecond.id, ...seeded.filter(item =>
    item.title.startsWith("Second ") && item.id !== taskAsk.id).map(item => item.id)].sort());
  assert.deepEqual((await collectItemPages(info, `limit=2&workspaceId=${secondId}`)).map(item => item.id),
    secondExpected.map(item => item.id));
  assert.deepEqual((await collectItemPages(info, `limit=2&home=${encodeURIComponent(second)}`)).map(item => item.id),
    secondExpected.map(item => item.id));
  const open = await getJson<Page<ItemView> & { items: ItemView[] }>(info, "/api/items?status=open");
  assert.ok(open.items.every(item => item.status === "open"));
  const answered = await collectItemPages(info, `status=answered&workspaceId=${secondId}&limit=1`);
  assert.deepEqual(answered.map(item => item.id), [answeredSecond.id]);
  assert.deepEqual((await getJson<Page<ItemView> & { items: ItemView[] }>(info, `/api/items?id=${hostAsk.id}`)).items.map(item => item.id),
    [hostAsk.id]);
  const missing = await getJson<Page<ItemView> & { items: ItemView[] }>(info, "/api/items?id=missing&limit=5");
  assert.equal(missing.items.length, 0);
  assert.equal(missing.hasMore, false);
  assert.equal(missing.nextCursor, null);
  const firstPage = await getJson<Page<ItemView>>(info, "/api/items?limit=2");
  assert.equal(firstPage.hasMore, true);
  for (const bad of ["limit=0", "limit=201", "limit=abc", "limit=0x10", "limit=1.5", "limit=%201", "limit=2&cursor=bad!", "cursor=abc", "status=bad"]) {
    const response = await request(info, `/api/items?${bad}`);
    assert.equal(response.status, 400, bad);
    await response.text();
  }
  const mismatch = await request(info, `/api/items?status=open&limit=2&cursor=${encodeURIComponent(firstPage.nextCursor ?? "")}`);
  assert.equal(mismatch.status, 400);
  await mismatch.text();
  const unregistered = join(root, "unregistered");
  assert.equal((await getJson<Page<ItemView> & { items: ItemView[] }>(info, `/api/items?home=${encodeURIComponent(unregistered)}`)).items.length, 0);
});

test("global artifacts use single-store pagination, workspace and task filters, and one-query readToken lookup", async t => {
  const root = temporaryRoot(t, "hb-single-artifacts-");
  const home = join(root, "home"), second = join(root, "second"), third = join(root, "third");
  for (const dir of [home, second, third]) mkdirSync(dir, { recursive: true });
  const { info } = await board(t, home);
  await register(info, second, third);
  const secondId = workspaceIdOf(second), thirdId = workspaceIdOf(third);
  const taskSecond = createTaskRecord({
    id: "task-single-artifacts", home, title: "Artifact task", workspace: second, cwd: second, source: "board",
    owner: { name: "supervisor", workspace: second, session: "resident", terminalId: "t1000" },
  });
  writeTask(home, taskSecond);
  const localFile = join(root, "local.md");
  writeFileSync(localFile, "# Token document\n");
  const added = [
    addArtifact({ home, target: "https://example.org/host", name: "host" }).artifact,
    addArtifact({ home, target: localFile, name: "local", assetScope: { kind: "workspace", workspaceId: secondId } }).artifact,
    addArtifact({ home, target: "https://example.org/second", name: "second", assetScope: { kind: "workspace", workspaceId: secondId } }).artifact,
    addArtifact({ home, target: "https://example.org/task", name: "task", assetScope: { kind: "task", taskId: taskSecond.id } }).artifact,
    addArtifact({ home, target: "https://example.org/third", name: "third", assetScope: { kind: "workspace", workspaceId: thirdId } }).artifact,
  ];
  const times: Record<string, string> = {};
  const stamps = ["2026-07-01T00:00:03.000Z", "2026-07-01T00:00:02.000Z", "2026-07-01T00:00:01.000Z"];
  added.forEach((artifact, index) => { times[artifact.id] = stamps[index % stamps.length]; });
  setTimes("artifacts", "updated_at", home, times);
  const expected = sortedArtifacts(added.map(artifact => ({
    id: artifact.id, workspace: artifact.home, home: artifact.home, updatedAt: times[artifact.id], assetScope: artifact.assetScope,
  })));
  const full = await getJson<Page<ArtifactView> & { artifacts: ArtifactView[] }>(info, "/api/artifacts");
  assert.deepEqual(full.artifacts.map(item => item.id), expected.map(item => item.id));
  assert.equal(full.hasMore, false);
  assert.equal(full.nextCursor, null);
  const paged = await collectArtifactPages(info, "limit=2");
  assert.deepEqual(paged.map(item => item.id), expected.map(item => item.id));
  assert.ok(paged.every(item => item.assetScope.kind === "workspace" || item.assetScope.kind === "task"));
  const secondExpected = expected.filter(item => item.workspace === realpathSync(second));
  assert.deepEqual(secondExpected.map(item => item.id).sort(),
    [added[1].id, added[2].id, added[3].id].sort());
  assert.deepEqual((await collectArtifactPages(info, `limit=1&workspaceId=${secondId}`)).map(item => item.id),
    secondExpected.map(item => item.id));
  assert.deepEqual((await collectArtifactPages(info, `limit=1&home=${encodeURIComponent(second)}`)).map(item => item.id),
    secondExpected.map(item => item.id));
  assert.ok(secondExpected.every(item => item.workspace === realpathSync(second)));
  assert.deepEqual((await collectArtifactPages(info, `limit=1&taskId=${taskSecond.id}`)).map(item => item.id), [added[3].id]);
  assert.equal((await request(info, "/api/artifacts?taskId=task-missing")).status, 404);
  for (const bad of ["limit=0", "limit=201", "limit=abc", "limit=0x10", "limit=1.5", "limit=%201"]) {
    const response = await request(info, `/api/artifacts?${bad}`);
    assert.equal(response.status, 400, bad);
    await response.text();
  }
  assert.equal((await request(info, "/api/artifacts?limit=2&cursor=bad!")).status, 400);
  assert.equal((await request(info, "/api/artifacts?cursor=abc")).status, 400);
  const first = await getJson<Page<ArtifactView>>(info, "/api/artifacts?limit=2");
  const mismatch = await request(info, `/api/artifacts?workspaceId=${secondId}&limit=2&cursor=${encodeURIComponent(first.nextCursor ?? "")}`);
  assert.equal(mismatch.status, 400);
  await mismatch.text();
  const token = added[1].readToken ?? "";
  assert.ok(token.length > 0);
  const sqls: SqlTrace[] = [];
  const sqlChannel = channel("herdr-bots:collab:sql");
  const listener = (message: unknown) => {
    if (isRecord(message) && typeof message.operation === "string" && typeof message.sql === "string") sqls.push({ operation: message.operation, sql: message.sql });
  };
  sqlChannel.subscribe(listener);
  try {
    const served = await fetch(`${info.url}/a/${token}/local.md`);
    assert.equal(served.status, 200);
    assert.match(await served.text(), /Token document/);
    const wrong = await fetch(`${info.url}/a/${"A".repeat(32)}/`);
    assert.equal(wrong.status, 404);
    await wrong.text();
  } finally { sqlChannel.unsubscribe(listener); }
  const tokenSqls = sqls.filter(entry => entry.operation === "artifacts:token");
  assert.equal(tokenSqls.length, 2);
  assert.ok(tokenSqls.every(entry => entry.sql.includes("FROM artifacts")));
});

test("item and artifact page SQL counts and plans stay constant as registered workspaces grow", async t => {
  const root = temporaryRoot(t, "hb-single-plans-");
  const home = join(root, "home"), second = join(root, "second");
  for (const dir of [home, second]) mkdirSync(dir, { recursive: true });
  const { info, controller } = await board(t, home);
  await register(info, second);
  const hostId = workspaceIdOf(home), secondId = workspaceIdOf(second);
  const task = createTaskRecord({
    id: "task-single-plans", home, title: "Plan task", workspace: second, cwd: second, source: "board",
    owner: { name: "supervisor", workspace: second, session: "resident", terminalId: "t1000" },
  });
  writeTask(home, task);
  createBoardItem({ home, title: "Host item" });
  createBoardItem({ home, workspaceId: secondId, title: "Second item" });
  addArtifact({ home, target: "https://example.org/plan-host", name: "plan-host" });
  addArtifact({ home, target: "https://example.org/plan-task", name: "plan-task", assetScope: { kind: "task", taskId: task.id } });
  const counts: number[] = [];
  const plans: string[] = [];
  const measure = async (path: string, expected: string): Promise<void> => {
    const traced = await traceRequest<Record<string, unknown>>(info, path);
    const pageSqls = traced.sqls.filter(entry => entry.operation === "asks:page" || entry.operation === "artifacts:page");
    assert.equal(pageSqls.length, 1, `${path} issued ${JSON.stringify(traced.sqls)}`);
    counts.push(pageSqls.length);
    plans.push(queryPlan(home, pageSqls[0].sql));
    assert.match(plans.at(-1) ?? "", expected, path);
  };
  await measure("/api/items?status=open&limit=2", /asks_status/);
  await measure(`/api/items?workspaceId=${hostId}&limit=2`, /asks_scope[\s\S]*tasks_workspace|tasks_workspace[\s\S]*asks_scope/);
  await measure("/api/artifacts?limit=2", /artifacts_updated/);
  await measure(`/api/artifacts?workspaceId=${hostId}&limit=2`, /artifacts_scope[\s\S]*tasks_workspace|tasks_workspace[\s\S]*artifacts_scope/);
  await measure(`/api/artifacts?taskId=${task.id}&limit=2`, /artifacts_scope/);
  for (let index = 0; index < 4; index++) {
    const extra = join(root, `extra-${index}`);
    mkdirSync(extra);
    await register(info, extra);
  }
  await measure("/api/items?status=open&limit=2", /asks_status/);
  await measure(`/api/items?workspaceId=${hostId}&limit=2`, /asks_scope/);
  await measure(`/api/artifacts?workspaceId=${hostId}&limit=2`, /artifacts_scope/);
  assert.equal(counts.every(count => count === 1), true);
  assert.equal(controller.workspaceSnapshot().workspaces.length, 6);
});

test("active work, tasks and task activity read the host store regardless of registered workspaces", async t => {
  const root = temporaryRoot(t, "hb-single-activity-");
  const home = join(root, "home"), second = join(root, "second"), third = join(root, "third");
  for (const dir of [home, second, third]) mkdirSync(dir, { recursive: true });
  const { info } = await board(t, home, { sessionSweepIntervalMs: 20 });
  await new Promise(resolvePromise => setTimeout(resolvePromise, 10));
  const owner = (workspace: string) => ({ name: "supervisor", workspace, session: "resident" as const, terminalId: "t9911" });
  const working = createTaskRecord({ id: "task-single-working", home, title: "Working", workspace: second, cwd: second, source: "board", owner: owner(second) });
  const waiting = createTaskRecord({ id: "task-single-waiting", home, title: "Waiting", workspace: third, cwd: third, source: "board", owner: owner(third) });
  const done = createTaskRecord({ id: "task-single-done", home, title: "Done", workspace: home, cwd: home, source: "board", owner: owner(home) });
  writeTask(home, { ...waiting, status: "waiting" });
  writeTask(home, finishTask(done, { actorName: "supervisor" }));
  const delivering = createBoardItem({
    home, taskId: working.id, askerRoleId: "owner-1", askedEpoch: 1, replyTo: "t-busy", title: "Delivering",
  });
  writeBoardItem(home, { ...delivering, status: "answered", answers: {}, delivery: { status: "delivering", target: "t-busy", attempts: 1 } });
  const summarize = async () => {
    const health = await getJson<{ activeWork: { deliveringAsks: number; activeTasks: number } }>(info, "/api/health");
    const tasks = await getJson<{ tasks: Array<{ id: string; status: string }> }>(info, "/api/tasks");
    const activity = await getJson<Record<string, string>>(info, "/api/task-activity");
    return {
      work: health.activeWork,
      taskIds: tasks.tasks.map(task => task.id).sort(),
      activityIds: Object.keys(activity).sort(),
    };
  };
  await waitFor(summarize, value => value.work.deliveringAsks === 1 && value.work.activeTasks === 1);
  const before = await summarize();
  assert.deepEqual(before.work, { deliveringAsks: 1, activeTasks: 1 });
  assert.deepEqual(before.taskIds, [working.id, waiting.id, done.id].sort());
  assert.deepEqual(before.activityIds, [working.id, waiting.id].sort());
  await register(info, second, third);
  writeBoardItem(home, { ...delivering, status: "answered", answers: {}, delivery: { status: "delivering", target: "t-busy", attempts: 1 } });
  await waitFor(summarize, value => value.work.deliveringAsks === 1 && value.work.activeTasks === 1);
  const after = await summarize();
  assert.deepEqual(after, before);
  assert.equal(existsSync(join(second, ".herdr-bots")), false);
  assert.equal(existsSync(join(third, ".herdr-bots")), false);
  assert.equal(existsSync(boardPaths(second).database), false);
  assert.equal(existsSync(boardPaths(third).database), false);
});

test("borrowed workspace tasks, asks and artifacts write into the host store without opening the workspace database", async t => {
  const root = temporaryRoot(t, "hb-single-borrow-");
  const home = join(root, "home"), second = join(root, "second"), third = join(root, "third");
  setupHome({ homeDir: home });
  for (const dir of [second, third]) mkdirSync(dir, { recursive: true });
  writeFileSync(join(second, "keep.txt"), "keep\n");
  for (const bot of ["router", "supervisor"]) {
    const dir = join(home, ".herdr-bots", "bots", bot);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "bot.jsonc"), JSON.stringify({
      mode: "rw", spawn: false,
      taskHandler: { session: bot === "router" ? "per-task" : "resident", capabilities: ["routing"] },
    }));
    writeFileSync(join(dir, "AGENTS.md"), `# ${bot}\n`);
  }
  const { info } = await board(t, home, {
    launchExecutor: () => ({ status: 0, stdout: JSON.stringify({ ok: true, target: "t7200" }), stderr: "" }),
  });
  await register(info, second);
  const secondId = workspaceIdOf(second);
  const created = await callJson(info, "/api/tasks", {
    method: "POST", body: { title: "Borrowed task", handler: "supervisor", originWorkspace: second },
  });
  assert.equal(created.status, 200, created.text);
  const task = created.task;
  assert.equal(task.workspace, realpathSync(second));
  const owner = task.roles.find(role => role.role === "owner" && role.active);
  assert.ok(owner?.terminalId);
  const taskAsk = await callJson(info, `/api/tasks/${encodeURIComponent(task.id)}/asks`, {
    method: "POST", body: { title: "Borrowed task ask", actor: { agent: true, hcTerminalId: owner.terminalId } },
  });
  assert.equal(taskAsk.status, 200, taskAsk.text);
  assert.equal(taskAsk.item.home, realpathSync(second));
  const workspaceAsk = await callJson(info, "/api/items", { method: "POST", body: { home: second, title: "Borrowed workspace ask" } });
  assert.equal(workspaceAsk.status, 200, workspaceAsk.text);
  assert.equal(workspaceAsk.item.home, realpathSync(second));
  const workspaceArtifact = await callJson(info, "/api/artifacts", {
    method: "POST", body: { home: second, target: "https://example.org/borrowed", name: "borrowed", assetScope: { kind: "workspace", workspaceId: secondId } },
  });
  assert.equal(workspaceArtifact.status, 200, workspaceArtifact.text);
  assert.equal(workspaceArtifact.json.artifact.workspace, realpathSync(second));
  const taskArtifact = await callJson(info, "/api/artifacts", {
    method: "POST", body: { home: second, target: "https://example.org/borrowed-task", name: "borrowed-task", taskId: task.id, actor: { human: true } },
  });
  assert.equal(taskArtifact.status, 200, taskArtifact.text);
  assert.equal(taskArtifact.json.artifact.workspace, realpathSync(second));
  const globalItems = await getJson<Page<ItemView> & { items: ItemView[] }>(info, "/api/items");
  assert.deepEqual(globalItems.items.map(item => item.id).sort(), [taskAsk.item.id, workspaceAsk.item.id].sort());
  const tasks = await getJson<{ tasks: Array<{ id: string }> }>(info, "/api/tasks");
  assert.ok(tasks.tasks.some(entry => entry.id === task.id));
  assert.equal(existsSync(join(second, ".herdr-bots")), false, "the borrowed workspace directory is never opened as a store");
  assert.equal(existsSync(boardPaths(second).database), false);
  const unregistered = await callJson(info, "/api/tasks", {
    method: "POST", body: { title: "Rejected", handler: "router", originWorkspace: third },
  });
  assert.equal(unregistered.status, 403, unregistered.text);
  assert.equal(existsSync(join(third, ".herdr-bots")), false);
});

test("unregister keeps global reads and by-id access while target writes reject; empty and user dirs stay untouched", async t => {
  const root = temporaryRoot(t, "hb-single-retain-");
  const home = join(root, "home"), second = join(root, "second"), third = join(root, "third");
  setupHome({ homeDir: home });
  for (const dir of [second, third]) mkdirSync(dir, { recursive: true });
  writeFileSync(join(second, "keep.txt"), "second user file\n");
  writeFileSync(join(third, "keep.txt"), "third user file\n");
  const beforeSecond = snapshotTree(second), beforeThird = snapshotTree(third);
  const { info } = await board(t, home);
  await register(info, second, third);
  const secondId = workspaceIdOf(second);
  assert.equal((await callJson(info, "/api/workspaces/default", { method: "POST", body: { home: second } })).status, 200);
  assert.equal((await callJson(info, "/api/workspaces/default", { method: "POST", body: { home: home } })).status, 200);
  assert.equal((await getJson<Page<ItemView> & { items: ItemView[] }>(info, `/api/items?home=${encodeURIComponent(third)}`)).items.length, 0);
  assert.equal((await getJson<Page<ArtifactView> & { artifacts: ArtifactView[] }>(info, `/api/artifacts?home=${encodeURIComponent(third)}`)).artifacts.length, 0);
  assert.deepEqual(snapshotTree(second), beforeSecond);
  assert.deepEqual(snapshotTree(third), beforeThird);
  const task = createTaskRecord({
    id: "task-single-retain", home, title: "Retained task", workspace: second, cwd: second, source: "board",
    owner: { name: "supervisor", workspace: second, session: "resident", terminalId: "t1000" },
  });
  writeTask(home, task);
  const ask = createBoardItem({ home, title: "Retained ask", workspaceId: secondId });
  const taskAsk = createBoardItem({
    home, taskId: task.id, askerRoleId: "owner-1", askedEpoch: 1, replyTo: "t1000", title: "Retained task ask",
  });
  const artifact = addArtifact({
    home, target: "https://example.org/retained", name: "retained", assetScope: { kind: "workspace", workspaceId: secondId },
  }).artifact;
  const removed = await callJson(info, "/api/workspaces/remove", { method: "POST", body: { home: second } });
  assert.equal(removed.status, 200, removed.text);
  assert.deepEqual(snapshotTree(second), beforeSecond);
  const globalItems = await getJson<Page<ItemView> & { items: ItemView[] }>(info, "/api/items");
  assert.deepEqual(globalItems.items.map(item => item.id).sort(), [ask.id, taskAsk.id].sort());
  assert.ok(globalItems.items.every(item => item.home === realpathSync(second)));
  const byId = await getJson<Page<ItemView> & { items: ItemView[] }>(info, `/api/items?id=${taskAsk.id}`);
  assert.deepEqual(byId.items.map(item => item.id), [taskAsk.id]);
  const globalArtifacts = await getJson<Page<ArtifactView> & { artifacts: ArtifactView[] }>(info, "/api/artifacts");
  assert.ok(globalArtifacts.artifacts.some(item => item.id === artifact.id && item.workspace === realpathSync(second)));
  const taskRead = await getJson<Record<string, unknown>>(info, `/api/tasks/${task.id}`);
  assert.equal(taskRead.id, task.id);
  assert.ok((await getJson<{ tasks: Array<{ id: string }> }>(info, "/api/tasks")).tasks.some(entry => entry.id === task.id));
  assert.equal((await callJson(info, "/api/items", { method: "POST", body: { home: second, title: "Rejected" } })).status, 400);
  assert.equal((await callJson(info, "/api/items/submit", { method: "POST", body: { home: second, id: ask.id, answers: {} } })).status, 400);
  assert.equal((await callJson(info, "/api/artifacts", { method: "POST", body: { home: second, target: "https://example.org/rejected" } })).status, 400);
  assert.equal((await request(info, `/api/artifacts?home=${encodeURIComponent(second)}`)).status, 400);
  assert.equal((await request(info, `/api/workspace/catalog?home=${encodeURIComponent(second)}`)).status, 404);
  assert.equal((await request(info, `/api/fs/tree?home=${encodeURIComponent(second)}`)).status, 403);
  assert.equal((await getJson<Page<ItemView> & { items: ItemView[] }>(info, `/api/items?home=${encodeURIComponent(second)}`)).items.length, 0);
  assert.equal(existsSync(join(second, ".herdr-bots")), false);
  assert.equal(existsSync(boardPaths(second).database), false);
});
type FilterSpec = { status: "all" | "open" | "answered"; workspace: "all" | "host" | "second"; limit: number };
test("property: HTTP item pagination matches an independent model across filters and tied timestamps", async t => {
  const root = temporaryRoot(t, "hb-single-property-");
  const home = join(root, "home"), second = join(root, "second");
  for (const dir of [home, second]) mkdirSync(dir, { recursive: true });
  const { info } = await board(t, home);
  await register(info, second);
  const secondId = workspaceIdOf(second), homeId = workspaceIdOf(home);
  const task = createTaskRecord({
    id: "task-single-prop", home, title: "Property task", workspace: second, cwd: second, source: "board",
    owner: { name: "supervisor", workspace: second, session: "resident", terminalId: "t1000" },
  });
  writeTask(home, task);
  const stamps = ["2026-08-01T00:00:04.000Z", "2026-08-01T00:00:03.000Z", "2026-08-01T00:00:02.000Z"];
  const model: Array<{ id: string; createdAt: string; status: "open" | "answered"; workspace: "host" | "second" }> = [];
  const times: Record<string, string> = {};
  for (let index = 0; index < 14; index++) {
    const secondScope = index % 3 !== 0;
    const item = index % 4 === 0
      ? createBoardItem({ home, taskId: task.id, askerRoleId: "owner-1", askedEpoch: 1, replyTo: "t1000", title: `Task ${index}` })
      : createBoardItem({ home, title: `Item ${index}`, ...(secondScope ? { workspaceId: secondId } : {}) });
    const status = index % 3 === 0 ? "answered" : "open";
    if (status === "answered") saveBoardAnswers(home, item.id, {}, { noSend: true });
    const createdAt = stamps[index % stamps.length];
    times[item.id] = createdAt;
    model.push({
      id: item.id, createdAt, status,
      workspace: item.assetScope.kind === "task" || item.assetScope.workspaceId === secondId ? "second" : "host",
    });
  }
  setTimes("asks", "created_at", home, times);
  const specArb: fc.Arbitrary<FilterSpec> = fc.record({
    status: fc.constantFrom("all", "open", "answered"),
    workspace: fc.constantFrom("all", "host", "second"),
    limit: fc.integer({ min: 1, max: 5 }),
  });
  await fc.assert(fc.property(specArb, async spec => {
    const workspaceId = spec.workspace === "host" ? homeId : spec.workspace === "second" ? secondId : undefined;
    const params = new URLSearchParams({ limit: String(spec.limit) });
    if (spec.status !== "all") params.set("status", spec.status);
    if (workspaceId) params.set("workspaceId", workspaceId);
    const collected = await collectItemPages(info, params.toString());
    const expected = model
      .filter(item => (spec.status === "all" || item.status === spec.status)
        && (spec.workspace === "all" || item.workspace === spec.workspace))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
    assert.deepEqual(collected.map(item => item.id), expected.map(item => item.id));
    return true;
  }), { seed: 20260212, numRuns: 12 });
});
