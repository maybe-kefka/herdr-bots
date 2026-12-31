import type { TaskRecord } from "@herdr-bots/protocol/tasks";
import assert from "node:assert/strict";
import { mkdirSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { readTask } from "@herdr-bots/collab/storage";
import { callJson, localFixture, startServer, type LaunchCall } from "./support/task-handoff.ts";

test("HTTP handoff validates the requested cwd before launch and keeps it for followup and retry", async t => {
  const { root, home, second, fake } = localFixture(t);
  const project = join(root, "empty-workspace");
  const cwd = join(project, "component");
  mkdirSync(cwd, { recursive: true });
  const calls: LaunchCall[] = [];
  const { info } = await startServer(t, {
    home, env: fake.env({ ...process.env, FAKE_HC_CONNECT_FAIL: "1" }), launchExecutor(command) {
      calls.push(command);
      return { status: 0, stdout: JSON.stringify({ target: `t${8200 + calls.length}` }), stderr: "" };
    },
  });
  const post = (path: string, body: unknown) => callJson(info, path, { method: "POST", body });
  const registered = await post("/api/workspaces/register", { home: project });
  assert.equal(registered.status, 200, registered.text);
  const created = await post("/api/tasks", { title: "Borrow supervisor", handler: "router", workspace: home });
  assert.equal(created.status, 200, created.text);
  const task = created.task;
  const path = `/api/tasks/${task.id}`;
  const handoff = (cwd: unknown) => post(`${path}/handoff`, { handler: "supervisor", workspace: home, cwd });
  const file = join(project, "file");
  writeFileSync(file, "data");
  const outsideLink = join(project, "outside");
  symlinkSync(root, outsideLink, "junction");
  const invalid: [unknown, number][] = [
    [" ", 400], [true, 400], [file, 400], [join(project, "missing"), 400], [root, 403], [outsideLink, 403],
  ];
  for (const name of ["bots", "bots.local", "teams", "teams.local", "runtime"]) {
    const internal = join(second, ".herdr-bots", name, "private");
    mkdirSync(internal, { recursive: true });
    const alias = join(project, name);
    symlinkSync(internal, alias, "junction");
    invalid.push([internal, 400], [alias, 400]);
  }
  for (const [value, status] of invalid) {
    const result = await handoff(value);
    assert.equal(result.status, status, `${value}: ${result.text}`);
  }
  assert.equal(calls.length, 1);
  assert.deepEqual(readTask(home, task.id), task);
  const alias = join(project, "alias");
  symlinkSync(cwd, alias, "junction");
  const transferred = await handoff(alias);
  assert.equal(transferred.status, 200, transferred.text);
  assert.equal(transferred.task.cwd, realpathSync(cwd));
  assert.equal(readTask(home, task.id).cwd, realpathSync(cwd));
  for (const [action, body] of [["followup", { message: "Continue" }], ["retry", {}]] as const) {
    const resumed = await post(`${path}/${action}`, body);
    assert.equal(resumed.status, 200, resumed.text);
    assert.equal(resumed.task.cwd, realpathSync(cwd));
  }
  assert.equal(calls.length, 4);
  for (const launch of calls.slice(1)) {
    assert.equal(launch.home, home);
    assert.equal(launch.cwd, realpathSync(cwd));
    assert.equal(launch.args[launch.args.indexOf("--cwd") + 1], realpathSync(cwd));
  }
  const repeated = await handoff(null);
  assert.equal(repeated.status, 200, repeated.text);
  assert.equal(repeated.task.cwd, realpathSync(cwd));
});

test("packaged handoff --cwd resolves relative to the caller and rejects empty or unregistered paths", t => {
  const fx = localFixture(t);
  const created = fx.cli(["task", "create", "--home", fx.home, "--title", "Borrow", "--handler", "router", "--json"]);
  assert.equal(created.status, 0, created.stderr);
  const task = JSON.parse(created.stdout);
  const handoff = (cwd: string) => fx.cli([
    "task", "handoff", "supervisor", "--workspace", fx.home, "--cwd", cwd, "--json",
  ], fx.ownerEnv(task));
  for (const input of ["", "."]) {
    const invalid = handoff(input);
    assert.notEqual(invalid.status, 0);
    assert.match(invalid.stderr, /invalid task cwd|escapes registered workspaces/i);
    assert.deepEqual(readTask(fx.home, task.id), task);
  }
  const result = handoff("second");
  assert.equal(result.status, 0, result.stderr);
  const next = JSON.parse(result.stdout);
  const owner = fx.activeOwner(next);
  assert.equal(owner.workspace, fx.home);
  assert.equal(readTask(fx.home, task.id).cwd, realpathSync(fx.second));
  assert.equal(fx.fake.readState().terminals.find((entry: { address: string }) => entry.address === owner.terminalId).cwd, realpathSync(fx.second));
});

test("resident reuse follows the execution directory for borrowed tasks and handoffs", t => {
  const fx = localFixture(t);
  const create = (handler: string, cwd: string) => {
    const result = fx.cli(["task", "create", "--home", fx.home, "--handler", handler, "--cwd", cwd, "--title", "Test reuse", "--json"]);
    assert.equal(result.status, 0, result.stderr);
    const task = JSON.parse(result.stdout);
    assert.ok(fx.activeOwner(task).terminalId);
    return task;
  };
  const terminal = (task: TaskRecord) => fx.activeOwner(task).terminalId;
  const first = create("supervisor", fx.second);
  const native = create("supervisor", fx.home);
  assert.notEqual(terminal(native), terminal(first));
  const repeat = create("supervisor", fx.second);
  assert.notEqual(terminal(repeat), terminal(native));
  assert.equal(terminal(repeat), terminal(first));
  const original = create("router", fx.home);
  const result = fx.cli(["task", "handoff", "supervisor", "--cwd", fx.second, "--json"], fx.ownerEnv(original));
  assert.equal(result.status, 0, result.stderr);
  const handed = JSON.parse(result.stdout);
  assert.equal(terminal(handed), terminal(first));
  assert.equal(terminal(create("supervisor", fx.home)), terminal(native));
});

test("online handoff resolves --cwd at the caller and retry uses that directory after a Board restart", async t => {
  const fx = localFixture(t);
  writeFileSync(join(fx.home, ".herdr-bots", "config.local.jsonc"), JSON.stringify({ defaults: { board: true } }));
  const calls: LaunchCall[] = [];
  const options = {
    home: fx.home, env: fx.fake.env({ ...process.env, FAKE_HC_CONNECT_FAIL: "1" }),
    launchExecutor(command: LaunchCall) {
      calls.push(command);
      return { status: 0, stdout: JSON.stringify({ target: `t${8300 + calls.length}` }), stderr: "" };
    },
  };
  const board = await startServer(t, options);
  const created = await callJson(board.info, "/api/tasks", {
    method: "POST", body: { title: "Online", handler: "router", workspace: fx.home },
  });
  assert.equal(created.status, 200, created.text);
  const updated = await fx.cliOnline([
    "task", "handoff", "supervisor", "--workspace", fx.home, "--cwd", "second", "--json",
  ], { ...fx.ownerEnv(created.task), BOTS_BOARD_PORT: String(board.info.port) });
  assert.equal(updated.cwd, realpathSync(fx.second));
  assert.equal(calls.length, 2);
  assert.equal(calls[1].cwd, updated.cwd);
  await board.controller.stop();
  const restarted = await startServer(t, options);
  const retried = await callJson(restarted.info, `/api/tasks/${updated.id}/retry`, { method: "POST", body: {} });
  assert.equal(retried.status, 200, retried.text);
  assert.equal(calls.length, 3);
  assert.equal(calls[2].cwd, updated.cwd);
  assert.equal(calls[2].home, fx.home);
});
