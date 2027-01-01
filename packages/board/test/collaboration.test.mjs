import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { channel } from "node:diagnostics_channel";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { createBoardServer } from "@herdr-bots/board/server";

async function collaboration(t) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "board-commands-")));
  const home = join(root, "caller");
  const host = join(root, "host");
  for (const path of [home, host]) mkdirSync(join(path, ".herdr-bots"), { recursive: true });
  const env = { PATH: "" };
  const controller = createBoardServer({
    home: host, host: "127.0.0.1", port: 0, env, hcEnabled: false, livenessEnabled: false,
    launchExecutor: () => ({ status: 0, stdout: JSON.stringify({ target: "t8321" }), stderr: "" }),
  });
  t.after(async () => {
    await controller.stop();
    rmSync(root, { recursive: true, force: true });
  });
  const info = await controller.start();
  env.BOTS_BOARD_PORT = String(info.port);
  const requests = [];
  const http = channel("http.server.request.start");
  const record = ({ request, response }) => {
    if (request.socket.localPort !== info.port) return;
    const route = `${request.method} ${request.url.split("?")[0]}`;
    requests.push(route);
    // Simulate losing the response after the server has completed the operation.
    if (route !== drop.route) return;
    if (!drop.transform) {
      response.end = () => response.destroy();
      return;
    }
    const { writeHead, end } = response;
    response.writeHead = (status, headers) => {
      delete headers["Content-Length"];
      return writeHead.call(response, status, headers);
    };
    response.end = body => end.call(response, JSON.stringify(drop.transform(JSON.parse(body))));
  };
  const drop = {};
  http.subscribe(record);
  t.after(() => http.unsubscribe(record));
  async function json(...args) {
    const entry = join(import.meta.dirname, "../dist/entry.js");
    const { stdout } = await promisify(execFile)(process.execPath, [entry, ...args, "--json"], {
      cwd: home, env, timeout: 15000,
    });
    return JSON.parse(stdout);
  }
  return { home, host, info, env, requests, json, drop };
}

test("malformed artifact and Ask receipts fail after a single write and invalid lists fail closed", async t => {
  const { json, requests, drop } = await collaboration(t);
  drop.route = "POST /api/artifacts";
  drop.transform = data => ({ ...data, artifact: { ...data.artifact, title: undefined } });
  await assert.rejects(json("artifact", "add", "https://example.test"), /verify/i);
  assert.equal(requests.filter(route => route === drop.route).length, 1);
  drop.route = "GET /api/artifacts";
  drop.transform = ({ artifacts }) => ({ artifacts: [{ ...artifacts[0], kind: "unsupported" }] });
  await assert.rejects(json("artifact", "ls"), /invalid Board/i);
  drop.route = "POST /api/items";
  drop.transform = ({ item }) => ({ item: { ...item, delivery: { ...item.delivery, attempts: -1 } } });
  await assert.rejects(json("ask", "--title", "Review", "--field", "ok:boolean:Approve"), /verify/i);
  assert.equal(requests.filter(route => route === drop.route).length, 1);
  assert.equal((await json("inbox", "ls", "--no-board")).length, 1);
  drop.route = "GET /api/items";
  for (const invalid of [
    { summary: undefined }, { files: [1] }, { fields: [{ name: "ok", type: "boolean", label: "Ok", defaultValue: 3 }] },
    { delivery: { status: "pending", attempts: 0, target: null, outcome: "saved" } },
  ]) {
    drop.transform = ({ items }) => ({ items: [{ ...items[0], ...invalid }] });
    await assert.rejects(json("inbox", "ls"), /invalid Board/i);
  }
});

test("a lost Ask response leaves exactly one committed item and asks the caller to verify", async t => {
  const { home, json, requests, drop, env } = await collaboration(t);
  env.BOTS_CURRENT_BOT = "helper";
  writeFileSync(join(home, "note.md"), "Reference");
  drop.route = "POST /api/items";
  await assert.rejects(json("ask", "--title", "Review", "--file", "note.md"), /verify/i);
  assert.equal(requests.filter(route => route === drop.route).length, 1);
  const items = await json("inbox", "ls", "--no-board");
  assert.equal(items.length, 1);
  assert.equal(items[0].title, "Review");
  assert.equal(items[0].bot, "helper");
  assert.deepEqual(items[0].files, [join(home, "note.md")]);
});

test("online Inbox scopes reads and saves once with --no-send, even across a lost response", async t => {
  const { json, host, requests, drop } = await collaboration(t);
  await json("ask", "--home", host, "--title", "Another workspace");
  const ask = await json("ask", "--title", "Pick", "--field", "answer:text:Answer", "--reply-to", "t8321");
  assert.deepEqual((await json("inbox", "ls")).map(item => item.id), [ask.id]);
  assert.equal((await json("inbox", "show", ask.id)).status, "open");
  assert.equal(requests.filter(route => route === "GET /api/items").length, 2);
  drop.route = "POST /api/items/submit";
  const reply = value => json("inbox", "reply", ask.id, "--answer", "answer=" + value, "--no-send");
  await assert.rejects(reply("yes"), /verify/i);
  assert.equal(requests.filter(route => route === drop.route).length, 1);
  const saved = await json("inbox", "show", ask.id, "--no-board");
  assert.deepEqual(saved.answers, { answer: "yes" });
  assert.equal(saved.delivery.status, "pending");
  assert.equal(saved.delivery.attempts, 0);
  delete drop.route;
  await assert.rejects(reply("no"), /already answered/);
});

test("Artifact commands use the registered workspace and keep preview tokens across updates", async t => {
  const { json, requests, home, host, drop } = await collaboration(t);
  writeFileSync(join(home, "note.md"), "Review");
  await json("artifact", "add", "https://example.test", "--home", host, "--name", "other");
  const add = () => json("artifact", "add", "note.md", "--name", "preview");
  const first = await add();
  assert.ok(requests.includes("POST /api/artifacts"));
  assert.equal(first.source, join(home, "note.md"));
  assert.equal(first.created, true);
  assert.equal((await add()).sandboxPath, first.sandboxPath);
  const views = await json("artifact", "ls");
  assert.deepEqual(views.map(view => view.id), [first.id]);
  assert.equal(views[0].name, "preview");
  assert.equal(views[0].assetScope.kind, "workspace");
  assert.ok(requests.includes("GET /api/artifacts"));
  assert.equal(views[0].readToken, undefined);
  const ask = await json("ask", "--title", "Review", "--artifact", first.id);
  assert.deepEqual(ask.item.artifacts, [first.id]);
  drop.route = "NONE";
  await assert.rejects(json("artifact", "rm", first.id), /referenced by 0 task\(s\) and 1 ask\(s\)/);
  const removable = await json("artifact", "add", "https://example.test/removable", "--name", "removable");
  const removeCalls = requests.filter(route => route === "POST /api/artifacts/remove").length;
  drop.route = "POST /api/artifacts/remove";
  await assert.rejects(json("artifact", "rm", removable.id), /verify/i);
  assert.equal(requests.filter(route => route === drop.route).length, removeCalls + 1);
  assert.deepEqual((await json("artifact", "ls", "--no-board")).map(view => view.id), [first.id]);
  assert.equal((await json("artifact", "ls", "--home", host))[0].name, "other");
});

function residentHandler(home) {
  const bot = join(home, ".herdr-bots", "bots", "supervisor");
  mkdirSync(bot, { recursive: true });
  writeFileSync(join(bot, "bot.jsonc"), JSON.stringify({
    mode: "rw", spawn: true, taskHandler: { session: "resident", capabilities: ["coordination"] },
  }));
  writeFileSync(join(bot, "AGENTS.md"), "# Supervisor");
}

test("task commands validate online records, handler groups and resident unread events before JSON output", async t => {
  const { home, host, json, requests, drop, env } = await collaboration(t);
  residentHandler(home);
  const catalog = await json("task", "handlers");
  assert.ok(catalog.workspaces.some(group => group.ownHandlers.some(handler => handler.name === "supervisor")));
  drop.route = "GET /api/task-handlers";
  drop.transform = data => {
    data.workspaces.find(group => group.ownHandlers.length).ownHandlers[0].capabilities = [null];
    return data;
  };
  await assert.rejects(json("task", "handlers"), /invalid Board/i);
  drop.route = "POST /api/tasks";
  drop.transform = task => ({ ...task, roles: [] });
  await assert.rejects(json("task", "create", "--title", "Review", "--handler", "supervisor"), /verify/i);
  assert.equal(requests.filter(route => route === drop.route).length, 1);
  const tasks = await json("task", "ls");
  assert.equal(tasks.length, 1);
  assert.deepEqual(await json("task", "ls", "--home", host, "--no-board"), tasks);
  const [task] = tasks;
  drop.route = "GET /api/tasks";
  for (const invalid of [[], {}, { tasks: [task, {}] }]) {
    drop.transform = () => invalid;
    await assert.rejects(json("task", "ls"), /invalid Board/i);
  }
  drop.route = `GET /api/tasks/${task.id}`;
  drop.transform = data => ({ ...data, ownerEpoch: -1 });
  await assert.rejects(json("task", "show", task.id), /invalid Board/i);
  Object.assign(env, { BOTS_CURRENT_BOT: "supervisor", HC_TERMINAL_ID: "t8321" });
  drop.route = "POST /api/task-context";
  drop.transform = data => ({ ...data, unread: data.unread.map(event => ({ ...event, eventId: null })) });
  await assert.rejects(json("task", "use", task.id), /verify/i);
  assert.equal(requests.filter(route => route === drop.route).length, 1);
  for (const invalid of [{ unread: null }, { state: "other" }, { ownerEpoch: 0 }, { unread: [{ kind: "TASK" }] }]) {
    drop.transform = data => ({ ...data, ...invalid });
    await assert.rejects(json("task", "use"), /invalid Board/i);
  }
  drop.transform = data => ({ ...data, taskId: "task-other" });
  await assert.rejects(json("task", "use", task.id), /verify/i);
  drop.transform = data => ({ ...data, state: "stale" });
  assert.equal((await json("task", "use")).state, "stale");
  drop.route = `POST /api/tasks/${task.id}/reply`;
  drop.transform = data => ({ ...data, timeline: [null] });
  await assert.rejects(json("task", "reply", "--message", "Received"), /verify/i);
  assert.equal(requests.filter(route => route === drop.route).length, 1);
  assert.equal((await json("task", "show")).timeline.filter(event => event.text === "Received").length, 1);
  drop.route = `POST /api/tasks/${task.id}/done`;
  drop.transform = data => ({ ...data, id: "task-other" });
  await assert.rejects(json("task", "done", "--task-id", task.id), /verify/i);
  assert.equal(requests.filter(route => route === drop.route).length, 1);
  assert.equal((await json("task", "show", task.id)).status, "done");
});

test("online resident selection, implicit Ask and task replies use the Board's owner and epoch", async t => {
  const { home, host, env, requests, json, drop } = await collaboration(t);
  residentHandler(home);
  const task = await json("task", "create", "--title", "Review", "--handler", "supervisor");
  assert.equal(task.roles.find(role => role.role === "owner").terminalId, "t8321");
  Object.assign(env, { BOTS_CURRENT_BOT: "supervisor", HC_TERMINAL_ID: "t9999" });
  await assert.rejects(json("task", "use", task.id), /current resident Owner/);
  await assert.rejects(json("ask", "--task-id", task.id, "--title", "Denied"), /not the current task owner/);
  env.HC_TERMINAL_ID = "t8321";
  const use = await json("task", "use", task.id);
  assert.equal(use.state, "active");
  const eventId = use.unread.find(event => event.kind === "TASK").eventId;
  assert.ok(requests.includes("POST /api/task-context"));
  assert.equal((await json("task", "use")).taskId, task.id);
  assert.deepEqual((await json("task", "use", task.id)).unread, []);
  assert.equal((await json("task", "show")).id, task.id);
  const ask = await json("ask", "--title", "Choose", "--field", "note:text:Answer");
  assert.equal(ask.taskId, task.id);
  assert.equal(ask.home, host);
  assert.ok(requests.includes("POST /api/task-context/resolve"));
  assert.ok(requests.includes("POST /api/tasks/" + task.id + "/asks"));
  await json("inbox", "reply", ask.id, "--home", host, "--answer", "note=ready", "--no-send");
  drop.route = "POST /api/tasks/" + task.id + "/reply";
  await assert.rejects(json("task", "reply", "--message", "Received", "--ack", eventId), /verify/i);
  assert.equal(requests.filter(route => route === drop.route).length, 1);
  const { timeline } = await json("task", "show", task.id, "--home", host, "--no-board");
  assert.deepEqual(timeline.filter(event => event.text === "Received").map(event => event.ackEventIds), [[eventId]]);
  assert.equal(timeline.find(event => event.itemId === ask.id).status, "answered");
  assert.equal((await json("task", "use", "--clear")).state, "none");
  await assert.rejects(json("task", "show"), /Missing task id/);
});

test("online path references and resident context require a direct local Bearer request", async t => {
  const { home, host, info, json } = await collaboration(t);
  const bearer = { Authorization: "Bearer " + info.token };
  const post = async (path, headers, body) => {
    const response = await fetch(info.url + path, {
      method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body),
    });
    await response.text();
    return response.status;
  };
  const inputs = [
    ["/api/items", { home: host, title: "Review", files: [join(home, "note.md")] }],
    ["/api/items/submit", { home: host, id: "q-test", answers: {}, noSend: true }],
    ["/api/artifacts", { home: host, target: home, name: "preview" }],
    ["/api/task-context", { actor: { agent: true, hcTerminalId: "t8321" }, taskId: null }],
    ["/api/tasks", { title: "Review", files: [join(home, "note.md")] }],
  ];
  for (const [path, body] of inputs) {
    assert.equal(await post(path, {}, body), 401, path);
    for (const headers of [
      { Cookie: "bots_board_token=" + info.token }, { ...bearer, Origin: info.url },
      { ...bearer, "X-Forwarded-For": "192.0.2.1" }, { ...bearer, "X-Real-IP": "192.0.2.1" },
    ]) {
      assert.equal(await post(path, headers, body), 403, path);
    }
  }
  assert.equal(await post("/api/items", bearer, { home, title: "Unregistered" }), 400);
  assert.equal(await post("/api/artifacts", bearer, { home, target: "https://example.test" }), 400);
  assert.equal(await post("/api/items", bearer, { home: host, title: "Invalid", taskId: "task-test" }), 400);
  assert.deepEqual(await json("inbox", "ls", "--home", host, "--no-board"), []);
  assert.deepEqual(await json("artifact", "ls", "--home", host, "--no-board"), []);
});

test("online Inbox reports the delivery claim even if hc is unavailable", async t => {
  const { json, requests } = await collaboration(t);
  const ask = await json("ask", "--title", "Question", "--reply-to", "t8321");
  const reply = await json("inbox", "reply", ask.id, "--answers-json", "{}");
  assert.equal(reply.status, "answered");
  assert.equal(reply.delivery.status, "delivery_failed");
  assert.ok(reply.delivery.id);
  assert.equal(reply.delivery.attempts, 1);
  assert.deepEqual((await json("inbox", "show", ask.id)).delivery, reply.delivery);
  assert.equal(requests.filter(route => route === "POST /api/items/submit").length, 1);
});

test("explicit, inherited and configured offline commands never probe a running Board", async t => {
  const { home, env, json, requests } = await collaboration(t);
  const artifact = await json("artifact", "add", "https://example.test", "--no-board");
  assert.equal(artifact.url, null);
  env.BOTS_NO_BOARD = "1";
  const ask = await json("ask", "--title", "Review", "--artifact", artifact.id);
  assert.equal(ask.url, null);
  assert.equal((await json("inbox", "ls"))[0].id, ask.id);
  delete env.BOTS_NO_BOARD;
  writeFileSync(join(home, ".herdr-bots", "config.local.jsonc"), JSON.stringify({ defaults: { board: false } }));
  assert.deepEqual(await json("task", "ls"), []);
  assert.equal((await json("artifact", "ls"))[0].id, artifact.id);
  assert.equal((await json("inbox", "reply", ask.id, "--answers-json", "{}", "--no-send")).delivery.status, "pending");
  await assert.rejects(json("artifact", "rm", artifact.id), /referenced by 0 task\(s\) and 1 ask\(s\)/);
  const removable = await json("artifact", "add", "https://example.test/removable", "--name", "removable", "--no-board");
  assert.equal((await json("artifact", "rm", removable.id)).boardRunning, false);
  assert.deepEqual(requests, []);
});
