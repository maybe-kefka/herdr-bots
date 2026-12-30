import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { createBoardServer, type BoardServerController } from "../dist/board/server/index.js";
import { setupHome } from "../dist/runner/index.js";

const PNG_BYTES = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from("task-feed-png-body"),
]);
const PNG_B64 = PNG_BYTES.toString("base64");
const TEXT_BYTES = Buffer.from("# Notes\n\nAttachment body.\n", "utf8");
const TEXT_B64 = TEXT_BYTES.toString("base64");

function writeBot(home: string, name: string, spec: Record<string, unknown>) {
  const dir = join(home, ".herdr-bots", "bots", name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "bot.jsonc"), JSON.stringify({ mode: "rw", spawn: false, ...spec }, null, 2));
  writeFileSync(join(dir, "AGENTS.md"), `# ${name}\n`);
}

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "hb-task-feed-api-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, "home");
  const second = join(root, "second");
  const unregistered = join(root, "unregistered");
  setupHome({ homeDir: home });
  setupHome({ homeDir: second });
  mkdirSync(unregistered, { recursive: true });
  writeBot(home, "router", {
    description: "Default router",
    mode: "ro",
    taskHandler: { session: "per-task", capabilities: ["routing"] },
  });
  writeBot(home, "supervisor", {
    description: "Resident supervisor",
    taskHandler: { session: "resident", capabilities: ["software-dev", "release"] },
  });
  writeBot(second, "worker", {
    description: "Second workspace worker",
    taskHandler: { session: "per-task", capabilities: ["code-review"] },
  });
  return { root, home, second, unregistered };
}

async function startServer(t: TestContext, options: Parameters<typeof createBoardServer>[0]) {
  const controller: BoardServerController = createBoardServer({
    host: "127.0.0.1", port: 0, hcEnabled: false, ...options,
  });
  const info = await controller.start();
  t.after(async () => { await controller.stop(); });
  return { controller, info };
}

async function callJson(
  info: { url: string; token: string },
  path: string,
  init: { method?: string; body?: unknown } = {},
) {
  const headers: Record<string, string> = { Authorization: `Bearer ${info.token}` };
  let body: string | undefined;
  if (init.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(init.body);
  }
  const response = await fetch(`${info.url}${path}`, {
    method: init.method ?? "GET",
    headers,
    ...(body !== undefined ? { body } : {}),
  });
  const text = await response.text();
  let json: Record<string, any> = {};
  try { json = JSON.parse(text) as Record<string, any>; } catch { /* non-JSON error pages */ }
  return { status: response.status, json, text };
}

function taskDirs(home: string): string[] {
  const dir = join(home, ".herdr-bots", "runtime", "board", "tasks");
  return existsSync(dir) ? readdirSync(dir) : [];
}

test("task publish rejects unsafe attachments, illegal ids and unregistered workspaces before persisting", async t => {
  const { home, second, unregistered } = fixture(t);
  const launches: Array<{ args: readonly string[]; env: NodeJS.ProcessEnv }> = [];
  const { info } = await startServer(t, {
    home,
    env: { ...process.env },
    launchExecutor: command => {
      launches.push({ args: command.args, env: command.env });
      return { status: 0, stdout: JSON.stringify({ ok: true, target: "t-9001" }), stderr: "" };
    },
  });
  const registered = await callJson(info, "/api/workspaces/register", { method: "POST", body: { home: second } });
  assert.equal(registered.status, 200, registered.text);

  const beforeTasks = await callJson(info, "/api/tasks");
  assert.equal(beforeTasks.status, 200, beforeTasks.text);

  for (const fields of [{}, { handler: "   " }, { handler: null }, { bot: "router" }]) {
    const rejected = await callJson(info, "/api/tasks", {
      method: "POST", body: { title: "No handler", workspace: home, ...fields },
    });
    assert.equal(rejected.status, 400, rejected.text);
    assert.equal(rejected.json.error, "Missing task handler");
  }

  const invalidCases: Array<{ label: string; attachments: unknown; status: number }> = [
    { label: "parent traversal", attachments: [{ name: "../evil.txt", mime: "text/plain", data: TEXT_B64 }], status: 400 },
    { label: "nested path", attachments: [{ name: "nested/evil.txt", mime: "text/plain", data: TEXT_B64 }], status: 400 },
    { label: "windows traversal", attachments: [{ name: "..\\evil.txt", mime: "text/plain", data: TEXT_B64 }], status: 400 },
    { label: "absolute path", attachments: [{ name: "/etc/passwd", mime: "text/plain", data: TEXT_B64 }], status: 400 },
    { label: "nul byte", attachments: [{ name: "evil\0.txt", mime: "text/plain", data: TEXT_B64 }], status: 400 },
    { label: "hidden dot file", attachments: [{ name: ".env", mime: "text/plain", data: TEXT_B64 }], status: 400 },
    { label: "disallowed html", attachments: [{ name: "page.html", mime: "text/html", data: TEXT_B64 }], status: 415 },
    { label: "disallowed executable", attachments: [{ name: "run.exe", mime: "application/x-msdownload", data: TEXT_B64 }], status: 415 },
    { label: "spoofed png", attachments: [{ name: "fake.png", mime: "image/png", data: TEXT_B64 }], status: 415 },
    { label: "invalid base64", attachments: [{ name: "bad.txt", mime: "text/plain", data: "@@@@" }], status: 400 },
    { label: "missing fields", attachments: [{ name: "x.txt", mime: "text/plain" }], status: 400 },
    {
      label: "per-file size limit",
      attachments: [{ name: "huge.txt", mime: "text/plain", data: Buffer.alloc(5 * 1024 * 1024 + 1, 0x61).toString("base64") }],
      status: 413,
    },
    {
      label: "attachment count limit",
      attachments: Array.from({ length: 7 }, (_, index) => ({
        name: `note-${index}.txt`, mime: "text/plain", data: TEXT_B64,
      })),
      status: 400,
    },
    {
      label: "total size limit",
      attachments: [
        { name: "first.txt", mime: "text/plain", data: Buffer.alloc(4.2 * 1024 * 1024, 0x61).toString("base64") },
        { name: "second.txt", mime: "text/plain", data: Buffer.alloc(4.2 * 1024 * 1024, 0x62).toString("base64") },
      ],
      status: 413,
    },
  ];
  for (const entry of invalidCases) {
    const response = await callJson(info, "/api/tasks", {
      method: "POST",
      body: { title: `Rejected ${entry.label}`, prompt: "must not persist", handler: "supervisor", workspace: home, attachments: entry.attachments },
    });
    assert.equal(response.status, entry.status, `${entry.label}: ${response.text}`);
    assert.equal(typeof response.json.error, "string", `${entry.label} must explain the rejection`);
  }
  assert.equal(taskDirs(home).length, 0, "rejected attachments must not leave task directories behind");
  assert.equal(launches.length, 0, "rejected attachments must never launch a handler");

  const notArray = await callJson(info, "/api/tasks", {
    method: "POST", body: { title: "Bad attachment list", handler: "supervisor", attachments: { name: "a.txt" } },
  });
  assert.equal(notArray.status, 400, notArray.text);

  const unregisteredOrigin = await callJson(info, "/api/tasks", {
    method: "POST",
    body: { title: "Unregistered origin", handler: "supervisor", prompt: "x", originWorkspace: unregistered },
  });
  assert.equal(unregisteredOrigin.status, 403, unregisteredOrigin.text);

  const wrongWorkspace = await callJson(info, "/api/tasks", {
    method: "POST",
    body: { title: "Wrong handler workspace", prompt: "x", handler: "supervisor", workspace: second },
  });
  assert.equal(wrongWorkspace.status, 404, wrongWorkspace.text);

  const unknownHandler = await callJson(info, "/api/tasks", {
    method: "POST",
    body: { title: "Missing handler", prompt: "x", handler: "ghost" },
  });
  assert.equal(unknownHandler.status, 404, unknownHandler.text);

  const badId = await callJson(info, "/api/tasks/bad%2Fid");
  assert.equal(badId.status, 400, badId.text);
  const missing = await callJson(info, "/api/tasks/task-missing");
  assert.equal(missing.status, 404, missing.text);

  const after = await callJson(info, "/api/tasks");
  assert.equal(after.status, 200, after.text);
  assert.deepEqual(after.json.tasks, []);
  assert.equal(taskDirs(home).length, 0);
});

test("task publish writes validated attachments into the task directory before launch and serves only listed files", async t => {
  const { home, second } = fixture(t);
  const launches: Array<{ args: readonly string[]; env: NodeJS.ProcessEnv; sawAttachments: boolean }> = [];
  const { info } = await startServer(t, {
    home,
    env: { ...process.env },
    launchExecutor: command => {
      const taskDir = command.env.BOTS_TASK_DIR;
      const filesDir = taskDir ? join(taskDir, "files") : "";
      const sawAttachments = Boolean(
        filesDir
        && existsSync(join(filesDir, "att1-screen-shot.png"))
        && existsSync(join(filesDir, "att2-notes.md"))
        && existsSync(join(filesDir, "att3-big.txt")),
      );
      launches.push({ args: command.args, env: command.env, sawAttachments });
      return { status: 0, stdout: JSON.stringify({ ok: true, target: "t-9002" }), stderr: "" };
    },
  });
  assert.equal((await callJson(info, "/api/workspaces/register", { method: "POST", body: { home: second } })).status, 200);

  const bigText = "a".repeat(1_200_000);
  const created = await callJson(info, "/api/tasks", {
    method: "POST",
    body: {
      title: "Upload with screenshots",
      prompt: "Inspect the attachments",
      handler: "worker",
      workspace: second,
      attachments: [
        { name: "screen shot.png", mime: "image/png", data: PNG_B64 },
        { name: "notes.md", mime: "text/markdown", data: TEXT_B64 },
        { name: "big.txt", mime: "text/plain", data: Buffer.from(bigText, "utf8").toString("base64") },
      ],
    },
  });
  assert.equal(created.status, 200, created.text);
  const task = created.json;
  assert.deepEqual(task.files, ["att1-screen-shot.png", "att2-notes.md", "att3-big.txt"]);
  assert.equal(task.timeline.some((event: any) => event.kind === "created" && !("route" in event)), true);
  assert.equal(launches.length, 1);
  assert.equal(launches[0].env.BOTS_TASK_ID, task.id);
  assert.ok(launches[0].args[launches[0].args.indexOf("--task") + 1].includes(`event_id=${task.timeline[1].id} |`));
  assert.equal(launches[0].sawAttachments, true, "attachments must exist before the owner launches");
  assert.ok(launches[0].args.includes("--task-id"));
  assert.equal(launches[0].args.includes("router"), false, "direct handler skips router");

  const filesDir = join(home, ".herdr-bots", "runtime", "board", "tasks", String(task.id), "files");
  assert.deepEqual(readFileSync(join(filesDir, "att1-screen-shot.png")), PNG_BYTES);
  assert.deepEqual(readFileSync(join(filesDir, "att2-notes.md")), TEXT_BYTES);
  assert.equal(readFileSync(join(filesDir, "att3-big.txt"), "utf8"), bigText);

  const raw = await fetch(`${info.url}/api/tasks/${task.id}/files/att1-screen-shot.png`, {
    headers: { Authorization: `Bearer ${info.token}` },
  });
  assert.equal(raw.status, 200);
  assert.equal(raw.headers.get("content-type"), "image/png");
  assert.equal(raw.headers.get("x-content-type-options"), "nosniff");
  assert.deepEqual(Buffer.from(await raw.arrayBuffer()), PNG_BYTES);

  const mod = await fetch(`${info.url}/api/tasks/${task.id}/files/att2-notes.md`, {
    headers: { Authorization: `Bearer ${info.token}` },
  });
  assert.equal(mod.status, 200);
  assert.match(mod.headers.get("content-type") ?? "", /^text\/markdown/);
  assert.equal(await mod.text(), TEXT_BYTES.toString("utf8"));

  const unauthorized = await fetch(`${info.url}/api/tasks/${task.id}/files/att1-screen-shot.png`);
  assert.equal(unauthorized.status, 401);

  writeFileSync(join(filesDir, "att9-unlisted.txt"), "not in task record\n");
  const unlisted = await fetch(`${info.url}/api/tasks/${task.id}/files/att9-unlisted.txt`, {
    headers: { Authorization: `Bearer ${info.token}` },
  });
  assert.equal(unlisted.status, 404, "only files recorded on the task are served");

  const traversal = await callJson(info, `/api/tasks/${task.id}/files/${encodeURIComponent("../secret.txt")}`);
  assert.equal(traversal.status, 400, traversal.text);
  const backslash = await callJson(info, `/api/tasks/${task.id}/files/bad%5Cname.txt`);
  assert.equal(backslash.status, 400, backslash.text);
  const oddName = await callJson(info, `/api/tasks/${task.id}/files/secret.txt`);
  assert.equal(oddName.status, 400, oddName.text);
  const missingName = await callJson(info, `/api/tasks/${task.id}/files/att9-missing.txt`);
  assert.equal(missingName.status, 404, missingName.text);
  const badTask = await callJson(info, `/api/tasks/bad%2Fid/files/att1-screen-shot.png`);
  assert.equal(badTask.status, 400, badTask.text);

  const shown = await callJson(info, `/api/tasks/${task.id}`);
  assert.equal(shown.status, 200, shown.text);
  assert.deepEqual(shown.json.files, task.files);
  assert.equal(taskDirs(home).length, 1);
});

test("attachment-only follow-up reopens an offline task and delivers readable files before relaunch", async t => {
  const { home } = fixture(t);
  const launches: string[] = [];
  let uploaded = "";
  const { info } = await startServer(t, {
    home,
    launchExecutor: command => {
      launches.push(command.args[command.args.indexOf("--task") + 1]);
      if (launches.length === 1) return { status: 1, stdout: "", stderr: "offline" };
      const dir = join(command.env.BOTS_TASK_DIR!, "files");
      const name = readdirSync(dir).find(file => file !== "att1-notes.md");
      if (name) uploaded = readFileSync(join(dir, name), "utf8");
      return { status: 0, stdout: JSON.stringify({ target: "t-9003" }), stderr: "" };
    },
  });
  const initial = { name: "notes.md", mime: "text/markdown", data: TEXT_B64 };
  const created = await callJson(info, "/api/tasks", {
    method: "POST", body: { title: "Continue later", handler: "router", attachments: [initial] },
  });
  const path = `/api/tasks/${created.json.id}`;
  const closed = await callJson(info, `${path}/done`, { method: "POST", body: {} });
  assert.equal(closed.json.status, "done");
  const body = "x".repeat(1_200_000);
  const sent = await callJson(info, `${path}/followup`, {
    method: "POST", body: { attachments: [{ ...initial, name: "补充 notes.md", data: Buffer.from(body).toString("base64") }] },
  });
  assert.equal(sent.status, 200, sent.text);
  const { json: task } = await callJson(info, path);
  assert.equal(task.status, "working");
  assert.deepEqual(task.files, ["att1-notes.md"]);
  const message = task.timeline.find((event: any) => event.kind === "message");
  assert.equal(message.channel, "user");
  assert.equal(message.text, "");
  assert.equal(message.delivery, "resumed");
  const [file] = message.attachments;
  assert.equal(file.name, "补充 notes.md");
  assert.notEqual(file.storageName, "att1-notes.md");
  assert.equal(uploaded, body);
  assert.match(launches[1], /^\[TASK_FOLLOWUP\].*补充 notes.md/s);
  assert.ok(launches[1].includes(`event_id=${message.id} |`));
  assert.ok(launches[1].includes(join(home, ".herdr-bots", "runtime", "board", "tasks", task.id, "files", file.storageName)));
  assert.equal((await callJson(info, `${path}/files/att1-notes.md`)).text, TEXT_BYTES.toString());
  assert.equal((await callJson(info, `${path}/files/${file.storageName}`)).text, body);
});

test("follow-up rejects invalid uploads before reopening and never serves or writes through a linked files directory", async t => {
  const { home, root } = fixture(t);
  const { info } = await startServer(t, {
    home, launchExecutor: () => ({ status: 0, stdout: JSON.stringify({ target: "t-9004" }), stderr: "" }),
  });
  const created = await callJson(info, "/api/tasks", { method: "POST", body: { handler: "router", title: "Check" } });
  const path = `/api/tasks/${created.json.id}`;
  const post = (body: unknown) => callJson(info, `${path}/followup`, { method: "POST", body });
  const file = { name: "note.txt", mime: "text/plain", data: TEXT_B64 };
  const before = await callJson(info, `${path}/done`, { method: "POST", body: {} });
  const invalid: [unknown, number][] = [
    [{ message: "  ", attachments: [] }, 400],
    [{ message: "ok", attachments: {} }, 400],
    [{ attachments: [file, { ...file, name: "../bad.txt" }] }, 400],
    [{ attachments: [{ ...file, data: "bad" }] }, 400],
    [{ attachments: [{ ...file, mime: "image/png" }] }, 415],
    [{ attachments: Array(7).fill(file) }, 400],
    [{ attachments: [{ ...file, data: Buffer.alloc(5 * 1024 * 1024 + 1, 65).toString("base64") }] }, 413],
    [{ actor: { agent: true, hcTerminalId: "t-9004" }, attachments: [file] }, 403],
  ];
  for (const [input, expected] of invalid) {
    const rejected = await post(input);
    assert.equal(rejected.status, expected, rejected.text);
  }
  assert.deepEqual((await callJson(info, path)).json, before.json);
  const result = await callJson(info, "/api/tasks/followup", {
    method: "POST", body: { taskId: created.json.id, text: "Read this", attachments: [file] },
  });
  assert.equal(result.status, 200, result.text);
  const event = result.json.timeline.find((item: any) => item.kind === "message");
  assert.equal(event.delivery, "failed");
  const url = `${path}/files/${event.attachments[0].storageName}`;
  assert.equal((await callJson(info, url)).text, TEXT_BYTES.toString());
  assert.equal((await fetch(info.url + url)).status, 401);
  const dir = join(home, ".herdr-bots", "runtime", "board", "tasks", created.json.id, "files");
  const outside = join(root, "outside");
  renameSync(dir, outside);
  symlinkSync(outside, dir, "junction");
  assert.equal((await callJson(info, url)).status, 400);
  assert.equal((await post({ attachments: [file] })).status, 400);
  assert.deepEqual(readdirSync(outside), [event.attachments[0].storageName]);
});
