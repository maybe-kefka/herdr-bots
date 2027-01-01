import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { boardTaskFilesDir } from "@herdr-bots/collab/paths";
import { createCollaboration } from "@herdr-bots/collab/scoped";
import { addUserFollowup } from "@herdr-bots/collab/tasks";
import { commitTask, readTask } from "@herdr-bots/collab/storage";
import { createTaskEntry, followupTaskEntry } from "@herdr-bots/collab/task-service";
import { withFollowupAttachments } from "@herdr-bots/collab/files";
import { boardTaskPorts } from "@herdr-bots/board/runner/task-ports";
import { withBoardDatabase } from "./support/board-database.ts";
import { localFixture } from "./support/task-handoff.ts";

function cleanEnv(base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base };
  const isolatedBoardPort = base.BOTS_BOARD_PORT;
  for (const key of Object.keys(env)) {
    if (/^BOTS_/i.test(key) || key === "HERDR_BOTS_HOME" || /^HC_/i.test(key)) delete env[key];
  }
  if (isolatedBoardPort) env.BOTS_BOARD_PORT = isolatedBoardPort;
  return env;
}

function taskFilesFixture(t: TestContext) {
  const fx = localFixture(t);
  const env = fx.fake.env({ ...cleanEnv(), FAKE_HC_CONNECT_FAIL: "1" });
  const context = {
    home: fx.home, env, catalog: { defaultWorkspace: fx.home, workspaces: [fx.home] },
    hcEnabled: true, ports: boardTaskPorts, source: "cli",
    executor: () => ({ status: 0, stdout: JSON.stringify({ target: "t9000" }), stderr: "" }),
  };
  return { ...fx, env, context };
}

const upload = (name: string, text: string) => ({
  name, mime: "text/plain", data: Buffer.from(text).toString("base64"),
});

test("creation and follow-up attachments keep independent event ids and readable bytes", async t => {
  const { home, root, context } = taskFilesFixture(t);
  const reference = join(root, "brief.md");
  writeFileSync(reference, "# Brief\n");
  const created = await createTaskEntry(context, {
    title: "Files task", handler: "router",
    files: [reference], attachments: [upload("brief.txt", "hello")],
  });
  assert.deepEqual(created.files, [reference, "att1-brief.txt"]);
  assert.equal(created.timeline.some(event => event.kind === "created" && "attachments" in event), false);
  withBoardDatabase(home, db => {
    const rows = db.prepare(
      "SELECT storage_name,kind,event_id,position FROM task_files WHERE task_id=? ORDER BY position",
    ).all(created.id).map(row => ({ ...row as Record<string, unknown> }));
    assert.deepEqual(rows, [
      { storage_name: reference, kind: "reference", event_id: null, position: 0 },
      { storage_name: "att1-brief.txt", kind: "upload", event_id: null, position: 1 },
    ]);
  });
  const files = createCollaboration({ home }).task(created.id, { kind: "human" }).files;
  assert.equal(files.read("att1-brief.txt").data.toString("utf8"), "hello");
  assert.throws(() => files.read(reference), { name: "TaskStoreError", statusCode: 404 });
  assert.throws(() => files.read("att9-unlisted.txt"), { name: "TaskStoreError", statusCode: 404 });

  const first = await followupTaskEntry(context, {
    taskId: created.id, message: "first", actor: { kind: "human" },
    attachments: [upload("one.txt", "one")],
  });
  const firstEventId = (first as typeof first & { followupEventId?: string }).followupEventId;
  assert.ok(firstEventId);
  const second = await followupTaskEntry(context, {
    taskId: created.id, message: "second", actor: { kind: "human" },
    attachments: [upload("two.txt", "two")],
  });
  const secondEventId = (second as typeof second & { followupEventId?: string }).followupEventId;
  assert.ok(secondEventId);
  assert.notEqual(firstEventId, secondEventId);
  const task = readTask(home, created.id);
  assert.deepEqual(task.files, [reference, "att1-brief.txt"]);
  const messages = task.timeline.filter(event => event.kind === "message" && event.channel === "user");
  assert.deepEqual(messages.map(event => event.id), [firstEventId, secondEventId]);
  const firstAttachment = messages[0].kind === "message" ? messages[0].attachments?.[0] : undefined;
  const secondAttachment = messages[1].kind === "message" ? messages[1].attachments?.[0] : undefined;
  assert.ok(firstAttachment && secondAttachment);
  assert.notEqual(firstAttachment.storageName, secondAttachment.storageName);
  withBoardDatabase(home, db => {
    const rows = db.prepare(
      "SELECT storage_name,event_id,kind FROM task_files WHERE task_id=? AND event_id IS NOT NULL ORDER BY position",
    ).all(created.id).map(row => ({ ...row as Record<string, unknown> }));
    assert.deepEqual(rows, [
      { storage_name: firstAttachment.storageName, event_id: firstEventId, kind: "upload" },
      { storage_name: secondAttachment.storageName, event_id: secondEventId, kind: "upload" },
    ]);
  });
  assert.equal(files.read(firstAttachment.storageName).data.toString("utf8"), "one");
  assert.equal(files.read(secondAttachment.storageName).data.toString("utf8"), "two");
});

test("failed creation and follow-up transactions clean only their own new attachments", async t => {
  const { home, context } = taskFilesFixture(t);
  const tasksDir = join(home, ".herdr-bots", "runtime", "board", "tasks");
  withBoardDatabase(home, db => db.exec(`
    CREATE TRIGGER fail_task_insert BEFORE INSERT ON tasks BEGIN
      SELECT RAISE(ABORT, 'task insert fault');
    END
  `));
  try {
    await assert.rejects(createTaskEntry(context, {
      title: "Fails", handler: "router", attachments: [upload("lost.txt", "lost")],
    }), /task insert fault/);
  } finally {
    withBoardDatabase(home, db => db.exec("DROP TRIGGER fail_task_insert"));
  }
  const remaining = existsSync(tasksDir) ? readdirSync(tasksDir) : [];
  assert.deepEqual(remaining, [], "failed creation removes its uncommitted files and task directory");
  const created = await createTaskEntry(context, {
    title: "Followup failure", handler: "router", attachments: [upload("kept.txt", "kept")],
  });
  assert.deepEqual(created.files, ["att1-kept.txt"]);
  const filesDir = boardTaskFilesDir(home, created.id);
  const before = readdirSync(filesDir);
  assert.deepEqual(before, ["att1-kept.txt"]);
  withBoardDatabase(home, db => db.exec(`
    CREATE TRIGGER fail_task_update BEFORE UPDATE ON tasks BEGIN
      SELECT RAISE(ABORT, 'task update fault');
    END
  `));
  try {
    await assert.rejects(followupTaskEntry(context, {
      taskId: created.id, message: "fails", actor: { kind: "human" },
      attachments: [upload("lost-followup.txt", "lost")],
    }), /task update fault/);
  } finally {
    withBoardDatabase(home, db => db.exec("DROP TRIGGER fail_task_update"));
  }
  assert.deepEqual(readdirSync(filesDir), before);
  assert.deepEqual(readTask(home, created.id).files, ["att1-kept.txt"]);
});

test("post-commit submit failures keep committed attachment files and their task_files rows", async t => {
  const { home, context } = taskFilesFixture(t);
  const created = await createTaskEntry(context, { title: "Retain committed", handler: "router" });
  const capabilities = createCollaboration({ home }).task(created.id, { kind: "human" });
  const prepared = capabilities.files.prepare([upload("note.txt", "kept")], "followup");
  assert.equal(prepared.length, 1);
  const eventId = "ev-post-commit";
  await assert.rejects(withFollowupAttachments(home, created.id, "message", prepared, async attachments => {
    commitTask(home, created.id, current =>
      addUserFollowup(current, "recorded", { delivery: "failed", error: "post", attachments, eventId }).task);
    throw new Error("post-commit failure");
  }), /post-commit failure/);
  const file = join(boardTaskFilesDir(home, created.id), prepared[0].storageName);
  assert.equal(existsSync(file), true);
  assert.equal(readFileSync(file, "utf8"), "kept");
  withBoardDatabase(home, db => {
    const row = db.prepare("SELECT event_id,kind FROM task_files WHERE task_id=? AND storage_name=?")
      .get(created.id, prepared[0].storageName) as Record<string, unknown> | undefined;
    assert.deepEqual({ ...row }, { event_id: eventId, kind: "upload" });
  });
  const task = readTask(home, created.id);
  const message = task.timeline.find(event => event.id === eventId);
  assert.ok(message && message.kind === "message");
  assert.equal(message.attachments?.[0]?.storageName, prepared[0].storageName);
  assert.equal(capabilities.files.read(prepared[0].storageName).data.toString("utf8"), "kept");
});
