import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { channel } from "node:diagnostics_channel";
import type { IncomingMessage } from "node:http";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { boardBridge } from "@herdr-bots/board/client/board-client";
import { discoverCommandBoard } from "@herdr-bots/board/client/command-board";
import { cleanEnv, fixture, onBoardCleanup, startController } from "./support/board-server.ts";
import { installFakeHc } from "./support/fake-hc.mjs";
import { writeBot } from "./support/task-handoff.ts";

const cli = fileURLToPath(new URL("../skills/herdr-bots/scripts/board.mjs", import.meta.url));

function workspace(t: TestContext) {
  const { home, root } = fixture(t);
  const fake = installFakeHc(root);
  const env = fake.env({ ...cleanEnv(), FAKE_HC_RUN_SKIP_EXEC: "1" });
  async function json(...args: string[]) {
    const { stdout, stderr } = await promisify(execFile)(process.execPath, [cli, ...args, "--json"], {
      cwd: home, env, timeout: 15000,
    });
    assert.equal(stderr, "");
    return JSON.parse(stdout);
  }
  function config(value: unknown) {
    writeFileSync(join(home, ".herdr-bots", "config.local.jsonc"), JSON.stringify(value));
  }
  return { home, env, fake, json, config };
}

test("command discovery checks the caller's policy before probing a borrowed task store", async t => {
  const { home, config } = workspace(t);
  const storeHome = fixture(t).home;
  const probes: string[] = [];
  const bridge = {
    ...boardBridge,
    async discover(target: string) {
      probes.push(target);
      return { running: false };
    },
  };
  config({ defaults: { board: false } });
  assert.equal((await discoverCommandBoard({ home, storeHome, bridge })).enabled, false);
  config({ defaults: { board: true } });
  assert.equal((await discoverCommandBoard({ home, storeHome, bridge, boardEnabled: false })).enabled, false);
  assert.deepEqual(probes, []);
  assert.equal((await discoverCommandBoard({ home, storeHome, bridge })).enabled, true);
  assert.deepEqual(probes, [storeHome]);
});

test("Ask skips discovery for --no-board, inherited opt-out and disabled workspace defaults", async t => {
  const { home, env, fake, json, config } = workspace(t);
  const ask = (...flags: string[]) => json("ask", "--title", "Question", ...flags);
  const disabled = await ask("--no-board");
  assert.equal(disabled.url, null);
  assert.match(disabled.guidance, /board inbox reply/);
  assert.doesNotMatch(disabled.guidance, /start/i);
  env.BOTS_NO_BOARD = "1";
  assert.equal((await ask()).boardRunning, false);
  delete env.BOTS_NO_BOARD;
  config({ defaults: { board: false } });
  assert.equal((await ask()).url, null);
  writeBot(home, "helper", { board: false });
  config({});
  env.BOTS_CURRENT_BOT = "helper";
  assert.equal((await ask()).url, null);
  assert.deepEqual(fake.logs(), []);
});

test("a terminal can still create a local Ask after its Bot definition disappears", async t => {
  const { env, json, fake } = workspace(t);
  env.BOTS_CURRENT_BOT = "retired";
  const ask = await json("ask", "--title", "Review");
  assert.equal(ask.url, null);
  assert.equal((await json("inbox", "show", ask.id)).status, "open");
  assert.ok(fake.logs().some(entry => entry.cmd === "ls"));
});

test("task --no-board keeps the Handler and linked Ask on the local store without probing", async t => {
  const { home, env, fake, json, config } = workspace(t);
  config({ defaults: { launch: { cli: "pi" }, board: true } });
  writeBot(home, "router", { taskHandler: { session: "per-task", capabilities: ["routing"] } });
  const task = await json("task", "create", "--handler", "router", "--title", "Local", "--no-board");
  const owner = task.roles.find(role => role.role === "owner");
  assert.ok(owner.terminalId, JSON.stringify(task.timeline));
  Object.assign(env, { HC_TERMINAL_ID: owner.terminalId, BOTS_CURRENT_BOT: "router", BOTS_TASK_ID: task.id });
  const ask = await json("ask", "--title", "Choose", "--field", "answer:text:Answer", "--no-board");
  assert.equal(ask.item.taskId, task.id);
  assert.equal(ask.url, null);
  const shown = await json("task", "show", "--no-board");
  assert.equal(shown.status, "waiting");
  assert.ok(shown.timeline.some(event => event.itemId === ask.id));
  assert.equal((await json("inbox", "ls", "--no-board"))[0].id, ask.id);
  assert.equal((await json("inbox", "show", ask.id, "--no-board")).status, "open");
  await json("inbox", "reply", ask.id, "--no-send", "--answer", "answer=yes", "--no-board");
  const answered = await json("task", "--no-board", "show");
  assert.ok(answered.timeline.some(event => event.itemId === ask.id && event.status === "answered"));
  assert.ok(!fake.logs().some(({ args }) => args.includes("kind=board") || args.includes("board_mode=foreground")));
});

test("a manually started Board receives workspace registrations and Inbox notifications only when enabled", async t => {
  const { home, env, fake, json, config } = workspace(t);
  const host = fixture(t).home;
  const { controller, info } = await startController(t, { home: host, env, hcEnabled: false });
  env.BOTS_BOARD_PORT = String(info.port);
  const requests: string[] = [];
  const http = channel("http.server.request.start");
  const record = (event: unknown) => {
    const { request } = event as { request: IncomingMessage };
    if (request.socket.localPort === info.port && request.url) requests.push(request.url);
  };
  http.subscribe(record);
  onBoardCleanup(t, () => { http.unsubscribe(record); });
  const add = (name: string, ...flags: string[]) =>
    json("artifact", "add", "https://example.org", "--name", name, ...flags);
  const ask = (artifactId: string) =>
    json("ask", "--title", "Preview", "--artifact", artifactId, "--field", "ok:text:OK");
  const reply = (id: string) => json("inbox", "reply", id, "--no-send", "--answer", "ok=yes");

  const localArtifact = await add("docs", "--no-board");
  assert.equal(localArtifact.url, null);
  assert.match(localArtifact.id, /^art-/);
  assert.equal(localArtifact.name, "docs");
  assert.equal(localArtifact.assetScope.kind, "workspace");
  const localList = await json("artifact", "ls", "--no-board");
  assert.equal(localList[0].id, localArtifact.id);
  assert.equal(localList[0].name, "docs");
  env.BOTS_NO_BOARD = "1";
  const local = await ask(localArtifact.id);
  assert.equal(local.url, null);
  delete env.BOTS_NO_BOARD;
  config({ defaults: { board: false } });
  assert.deepEqual(await json("task", "ls"), []);
  assert.equal((await reply(local.id)).status, "answered");
  await assert.rejects(json("artifact", "rm", localArtifact.id), /referenced by 0 task\(s\) and 1 ask\(s\)/);
  const localTemp = await add("temp-local", "--no-board");
  assert.equal((await json("artifact", "rm", localTemp.id)).boardRunning, false);
  assert.deepEqual(requests, []);
  assert.deepEqual(fake.logs(), []);
  assert.deepEqual(controller.workspaceSnapshot().workspaces, [host]);

  Object.assign(env, { BOTS_CURRENT_BOT: "helper", BOTS_CURRENT_TEAM: "crew", BOTS_CURRENT_ROLE: "member" });
  config({ defaults: { board: true }, bots: { helper: { board: false } } });
  assert.equal((await add("docs")).url, null);
  assert.deepEqual(requests, []);
  assert.deepEqual(fake.logs(), []);
  config({ defaults: { board: false }, bots: { helper: { board: false } }, roles: { "crew/member": { board: true } } });
  const artifact = await add("docs");
  assert.notEqual(artifact.id, localArtifact.id, "offline workspace store and host Board store keep independent records");
  assert.equal(artifact.name, "docs");
  const localListAfter = await json("artifact", "ls", "--no-board");
  assert.deepEqual(localListAfter.map((view: { id: string }) => view.id), [localArtifact.id]);
  assert.equal(localListAfter[0].name, "docs");
  const repeated = await add("docs");
  assert.equal(repeated.id, artifact.id, "same-name add stays idempotent within the host store");
  assert.equal(repeated.created, false);
  assert.equal(artifact.url, `${info.url}/?token=${info.token}#artifact=${artifact.id}`);
  assert.ok(controller.workspaceSnapshot().workspaces.includes(home));
  const online = await ask(artifact.id);
  assert.equal(online.url, `${info.url}/?token=${info.token}#item=${online.id}`);
  assert.equal((await json("inbox", "show", online.id)).artifacts[0], artifact.id);
  assert.equal((await reply(online.id)).status, "answered");
  assert.ok(requests.includes("/api/items/notify"));
  assert.equal((await json("task", "handlers")).defaultWorkspace, host);
  assert.ok(requests.includes("/api/task-handlers"));
  await assert.rejects(json("artifact", "rm", artifact.id), /referenced by 0 task\(s\) and 1 ask\(s\)/);
  const onlineTemp = await add("temp-online");
  assert.equal((await json("artifact", "rm", onlineTemp.id)).boardRunning, true);
  assert.ok(!fake.logs().some(entry => entry.cmd === "run"));
});

test("without a Board, collaboration stays on disk and never starts a terminal or server", async t => {
  const { home, json, fake } = workspace(t);
  assert.deepEqual(await json("task", "ls"), []);
  const artifact = await json("artifact", "add", "https://example.org", "--name", "docs");
  assert.equal(artifact.boardRunning, false);
  assert.equal(artifact.url, null);
  const ask = await json("ask", "--title", "Review", "--artifact", artifact.id, "--field", "ok:text:OK");
  assert.equal(ask.url, null);
  assert.equal((await json("inbox", "ls"))[0].id, ask.id);
  assert.equal((await json("inbox", "show", ask.id)).status, "open");
  assert.equal((await json("inbox", "reply", ask.id, "--answer", "ok=yes", "--no-send")).status, "answered");
  await assert.rejects(json("artifact", "rm", artifact.id), /referenced by 0 task\(s\) and 1 ask\(s\)/);
  const removable = await json("artifact", "add", "https://example.org/removable", "--name", "removable");
  assert.equal((await json("artifact", "rm", removable.id)).removed, true);
  assert.ok(fake.logs().some(entry => entry.cmd === "ls"));
  assert.ok(!fake.logs().some(entry => entry.cmd === "run"));
  assert.equal(existsSync(join(home, ".herdr-bots", "runtime", "board", "server.json")), false);
});

test("a Handler uses the Board task store while its own workspace controls connection", async t => {
  const { home, env, json, config } = workspace(t);
  const host = fixture(t).home;
  writeBot(home, "router", { taskHandler: { session: "per-task", capabilities: ["routing"] } });
  const { info } = await startController(t, {
    home: host, env, hcEnabled: false,
    launchExecutor: () => ({ status: 0, stdout: JSON.stringify({ target: "t8321" }), stderr: "" }),
  });
  env.BOTS_BOARD_PORT = String(info.port);
  const task = await json("task", "create", "--handler", "router", "--title", "Shared");
  assert.equal(task.roles.find(role => role.role === "owner").terminalId, "t8321");
  Object.assign(env, {
    HERDR_BOTS_HOME: home, BOTS_TASK_ID: task.id, HC_TERMINAL_ID: "t8321", BOTS_CURRENT_BOT: "router",
    BOTS_TASK_DIR: join(host, ".herdr-bots", "runtime", "board", "tasks", task.id),
  });
  const ask = await json("ask", "--title", "First");
  assert.equal(ask.boardRunning, true);
  assert.equal(ask.home, home);
  assert.equal(ask.item.taskId, task.id);
  assert.equal((await json("task", "show", "--no-board")).id, task.id);
  config({ defaults: { board: false } });
  const local = await json("ask", "--title", "Second");
  assert.equal(local.home, home);
  assert.equal(local.url, null);
  assert.ok((await json("task", "show")).timeline.some(event => event.itemId === local.id));
});
