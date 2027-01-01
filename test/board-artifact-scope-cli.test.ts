import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { type TestContext } from "node:test";
import { callJson, cleanEnv, request, startController, temporaryRoot } from "./support/board-server.ts";
import { writeBot } from "./support/task-handoff.ts";
import { createTaskRecord } from "@herdr-bots/collab/tasks";
import { readTask } from "@herdr-bots/collab/storage";
import { invalidateTaskContext, useTaskContext } from "@herdr-bots/collab/task-context";
import { setupHome } from "@herdr-bots/board/runner";
import { PACKAGE_ROOT } from "@herdr-bots/bots/workspace";

const BIN = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "board.mjs");

function fixture(t: TestContext) {
  const root = temporaryRoot(t, "hb-artifact-scope-");
  const home = join(root, "home");
  setupHome({ homeDir: home });
  writeBot(home, "router", { taskHandler: { session: "per-task", capabilities: ["routing"] } });
  writeBot(home, "supervisor", { taskHandler: { session: "resident", capabilities: ["software-dev"] } });
  const baseEnv: NodeJS.ProcessEnv = { ...cleanEnv(), PATH: dirname(process.execPath) };
  function runCli(args: string[], extra: Record<string, string> = {}) {
    return new Promise<{ status: number | null; stdout: string; stderr: string }>(resolvePromise => {
      const child = spawn(process.execPath, [BIN, ...args], {
        cwd: home, env: { ...baseEnv, ...extra }, stdio: ["ignore", "pipe", "pipe"],
      });
      let stdout = "";
      let stderr = "";
      child.stdout.on("data", chunk => { stdout += String(chunk); });
      child.stderr.on("data", chunk => { stderr += String(chunk); });
      child.on("close", status => resolvePromise({ status, stdout, stderr }));
    });
  }
  async function json(args: string[], extra: Record<string, string> = {}) {
    const result = await runCli([...args, "--home", home, "--json"], extra);
    assert.equal(result.status, 0, `${args.join(" ")}\n${result.stderr}`);
    return JSON.parse(result.stdout);
  }
  return { root, home, baseEnv, runCli, json };
}

function taskIn(home: string, id: string, title: string, terminalId = "t1000") {
  return createTaskRecord({
    id, home, title, workspace: home, cwd: home, source: "cli",
    owner: { name: "router", workspace: home, session: "per-task", terminalId },
  });
}

test("artifact add/ls/rm and link/unlink resolve task scope online with 409 reference counts", async t => {
  const { root, home, baseEnv, json, runCli } = fixture(t);
  const taskA = taskIn(home, "task-a", "Task A", "t1000");
  const taskB = taskIn(home, "task-b", "Task B", "t2000");
  const resident = createTaskRecord({
    id: "task-resident", home, title: "Resident", workspace: home, cwd: home, source: "cli",
    owner: { name: "supervisor", workspace: home, session: "resident", terminalId: "t-owner" },
  });
  const file = join(root, "doc.md");
  writeFileSync(file, "# Doc\n");
  const secondFile = join(root, "other.md");
  writeFileSync(secondFile, "# Other\n");
  const removableFile = join(root, "temp.md");
  writeFileSync(removableFile, "# Temp\n");
  const { controller, info } = await startController(t, {
    home, hcEnabled: false, env: baseEnv,
    launchExecutor: () => ({ status: 0, stdout: JSON.stringify({ target: "t8321" }), stderr: "" }),
  });
  const env = (extra: Record<string, string> = {}) => ({ ...baseEnv, BOTS_BOARD_PORT: String(info.port), ...extra });

  const workspaceArtifact = await json(["artifact", "add", file, "--name", "shared", "--scope", "review"], env());
  assert.match(workspaceArtifact.id, /^art-/);
  assert.equal(workspaceArtifact.name, "shared");
  assert.equal(workspaceArtifact.assetScope.kind, "workspace");
  assert.match(workspaceArtifact.assetScope.workspaceId, /^ws-/);
  const taskArtifact = await json(
    ["artifact", "add", secondFile, "--name", "shared", "--scope", "review", "--task-id", taskA.id],
    env({ HC_TERMINAL_ID: "t1000", BOTS_CURRENT_BOT: "router" }),
  );
  assert.notEqual(taskArtifact.id, workspaceArtifact.id, "same name in another scope gets a separate id");
  assert.equal(taskArtifact.name, "shared");
  assert.deepEqual(taskArtifact.assetScope, { kind: "task", taskId: taskA.id });
  assert.equal(taskArtifact.taskId, taskA.id);
  const taskBArtifact = await json(
    ["artifact", "add", removableFile, "--name", "private", "--task-id", taskB.id],
    env(),
  );

  const taskList = await json(["artifact", "ls", "--task-id", taskA.id], env());
  assert.deepEqual(taskList.map((view: { id: string }) => view.id), [taskArtifact.id]);
  assert.equal(taskList[0].name, "shared");
  assert.deepEqual(taskList[0].assetScope, { kind: "task", taskId: taskA.id });
  const workspaceList = await json(["artifact", "ls", "--no-task"], env());
  assert.deepEqual(workspaceList.map((view: { id: string }) => view.id), [workspaceArtifact.id]);
  assert.equal(workspaceList[0].assetScope.kind, "workspace");
  assert.ok(!workspaceList.some((view: { id: string }) => view.id === taskArtifact.id));
  const workspaceScoped = await json(["artifact", "ls", "--no-task", "--scope", "review"], env());
  assert.deepEqual(workspaceScoped.map((view: { id: string }) => view.id), [workspaceArtifact.id]);
  assert.deepEqual(await json(["artifact", "ls", "--no-task", "--scope", "other"], env()), []);
  const taskScoped = await json(["artifact", "ls", "--task-id", taskA.id, "--scope", "review"], env());
  assert.deepEqual(taskScoped.map((view: { id: string }) => view.id), [taskArtifact.id]);
  assert.deepEqual(await json(["artifact", "ls", "--task-id", taskA.id, "--scope", "other"], env()), []);

  const conflict = await runCli(
    ["artifact", "add", file, "--name", "conflict", "--task-id", taskA.id, "--no-task", "--home", home, "--json"],
    env(),
  );
  assert.notEqual(conflict.status, 0);
  assert.match(conflict.stderr, /Choose either --no-task or --task-id/);
  const boundNoTask = await runCli(
    ["artifact", "add", file, "--name", "bound", "--no-task", "--home", home, "--json"],
    env({
      HC_TERMINAL_ID: "t1000", BOTS_CURRENT_BOT: "router", BOTS_TASK_ID: taskA.id,
      BOTS_TASK_DIR: join(home, ".herdr-bots", "runtime", "board", "tasks", taskA.id),
      HERDR_BOTS_HOME: home,
    }),
  );
  assert.notEqual(boundNoTask.status, 0);
  assert.match(boundNoTask.stderr, /--no-task cannot override a per-task Owner or Worker binding/);

  await useTaskContext(home, "t-owner", resident.id);
  const contextArtifact = await json(["artifact", "add", file, "--name", "from-context"], env({
    HC_TERMINAL_ID: "t-owner", BOTS_CURRENT_BOT: "supervisor",
  }));
  assert.deepEqual(contextArtifact.assetScope, { kind: "task", taskId: resident.id });
  invalidateTaskContext(home, "t-owner", null);
  const staleEnv = env({ HC_TERMINAL_ID: "t-owner", BOTS_CURRENT_BOT: "supervisor" });
  const beforeCount = (await json(["artifact", "ls", "--no-task"], env())).length;
  const stale = await runCli(["artifact", "add", file, "--name", "stale", "--home", home, "--json"], staleEnv);
  assert.notEqual(stale.status, 0);
  assert.match(stale.stderr, /Stale task context.*--task-id/);
  assert.equal((await json(["artifact", "ls", "--no-task"], env())).length, beforeCount);

  const link = await json(["artifact", "link", workspaceArtifact.id, "--task-id", taskA.id], env());
  assert.equal(link.taskId, taskA.id);
  assert.equal(link.artifactId, workspaceArtifact.id);
  assert.deepEqual(link.assetScope, workspaceArtifact.assetScope);
  assert.equal(link.linked, true);
  assert.ok(link.task.artifacts.includes(workspaceArtifact.id));
  assert.ok(link.task.revision > taskA.revision);
  const rejected = await runCli(
    ["artifact", "link", taskBArtifact.id, "--task-id", taskA.id, "--home", home, "--json"], env(),
  );
  assert.notEqual(rejected.status, 0);
  assert.match(rejected.stderr, /not visible to this task/);

  const blockedCli = await runCli(
    ["artifact", "rm", workspaceArtifact.id, "--no-task", "--home", home, "--json"], env(),
  );
  assert.notEqual(blockedCli.status, 0);
  assert.match(blockedCli.stderr, /referenced by 1 task\(s\) and 0 ask\(s\)/);
  const blockedHttp = await callJson(info, "/api/artifacts/remove", {
    method: "POST", body: { home, id: workspaceArtifact.id, noTask: true },
  });
  assert.equal(blockedHttp.status, 409, blockedHttp.text);
  assert.equal(blockedHttp.json.code, "artifact_referenced");
  assert.deepEqual(blockedHttp.json.references, { tasks: 1, asks: 0, total: 1 });
  const blockedDelete = await request(info, `/api/artifacts/${encodeURIComponent(workspaceArtifact.id)}?home=${encodeURIComponent(home)}&noTask=1`, {
    method: "DELETE",
  });
  assert.equal(blockedDelete.status, 409);

  const taskAsk = await json(
    ["ask", "--title", "Task review", "--artifact", workspaceArtifact.id, "--artifact", taskArtifact.id, "--task-id", taskA.id],
    env({ HC_TERMINAL_ID: "t1000", BOTS_CURRENT_BOT: "router" }),
  );
  assert.equal(taskAsk.item.taskId, taskA.id);
  assert.deepEqual(taskAsk.item.artifacts, [workspaceArtifact.id, taskArtifact.id]);
  assert.deepEqual(taskAsk.item.assetScope, { kind: "task", taskId: taskA.id });
  const revisionAfterAsk = readTask(home, taskA.id).revision;
  const workspaceAsk = await json(["ask", "--title", "Workspace review", "--artifact", workspaceArtifact.id], env());
  assert.equal(workspaceAsk.item.assetScope.kind, "workspace");
  assert.equal("taskId" in workspaceAsk.item, false);
  assert.equal(readTask(home, taskA.id).revision, revisionAfterAsk, "workspace asks do not touch task state");
  assert.equal(readTask(home, resident.id).revision, 1);
  const leakAsk = await runCli(
    ["ask", "--title", "Leak", "--artifact", taskBArtifact.id, "--home", home, "--json"], env(),
  );
  assert.notEqual(leakAsk.status, 0);
  assert.match(leakAsk.stderr, /not visible in this scope/);
  const taskLeak = await runCli(
    ["ask", "--title", "Leak", "--artifact", taskBArtifact.id, "--task-id", taskA.id, "--home", home, "--json"],
    env({ HC_TERMINAL_ID: "t1000", BOTS_CURRENT_BOT: "router" }),
  );
  assert.notEqual(taskLeak.status, 0);
  assert.match(taskLeak.stderr, /not visible in this scope/);

  const unlink = await json(["artifact", "unlink", workspaceArtifact.id, "--task-id", taskA.id], env());
  assert.equal(unlink.linked, false);
  assert.equal(unlink.task.artifacts.includes(workspaceArtifact.id), false);
  const stillBlocked = await runCli(
    ["artifact", "rm", workspaceArtifact.id, "--no-task", "--home", home, "--json"], env(),
  );
  assert.notEqual(stillBlocked.status, 0);
  assert.match(stillBlocked.stderr, /referenced by 0 task\(s\) and 2 ask\(s\)/);

  const linkable = await json(["artifact", "add", removableFile, "--name", "linkable"], env());
  await json(["artifact", "link", linkable.id, "--task-id", taskA.id], env());
  const linkedBlock = await runCli(
    ["artifact", "rm", linkable.id, "--no-task", "--home", home, "--json"], env(),
  );
  assert.notEqual(linkedBlock.status, 0);
  assert.match(linkedBlock.stderr, /referenced by 1 task\(s\)/);
  await json(["artifact", "unlink", linkable.id, "--task-id", taskA.id], env());
  const removed = await json(["artifact", "rm", linkable.id, "--no-task"], env());
  assert.equal(removed.removed, true);
  assert.equal(existsSync(removableFile), true, "removing metadata keeps source files");

  const taskTemp = await json(
    ["artifact", "add", file, "--name", "task-temp", "--task-id", taskA.id],
    env({ HC_TERMINAL_ID: "t1000", BOTS_CURRENT_BOT: "router" }),
  );
  const taskRemove = await json(["artifact", "rm", taskTemp.id, "--task-id", taskA.id], env());
  assert.equal(taskRemove.removed, true);
  const views = await json(["artifact", "ls", "--task-id", taskA.id], env());
  assert.deepEqual(views.map((view: { id: string }) => view.id), [taskArtifact.id]);

  const created = await callJson(info, "/api/tasks", {
    method: "POST",
    body: { title: "Created with artifact", handler: "router", workspace: home, originWorkspace: home, artifacts: [workspaceArtifact.id] },
  });
  assert.equal(created.status, 200, created.text);
  assert.deepEqual(created.task.artifacts, [workspaceArtifact.id]);
  assert.ok(Number.isSafeInteger(created.task.revision) && created.task.revision >= 1);
  const shownCreated = await callJson(info, `/api/tasks/${created.task.id}`);
  assert.equal(shownCreated.task.revision, created.task.revision);
  assert.deepEqual(shownCreated.task.artifacts, [workspaceArtifact.id]);
  const createdWithPrivate = await callJson(info, "/api/tasks", {
    method: "POST",
    body: { title: "Bad", handler: "router", workspace: home, originWorkspace: home, artifacts: [taskBArtifact.id] },
  });
  assert.equal(createdWithPrivate.status, 403, createdWithPrivate.text);
  const cliCreated = await json(
    ["task", "create", "--handler", "router", "--title", "CLI linked", "--artifact", workspaceArtifact.id], env(),
  );
  assert.deepEqual(cliCreated.artifacts, [workspaceArtifact.id]);
  const scopedHttp = await callJson(info, "/api/artifacts", {
    method: "POST",
    body: {
      home, target: file, name: "http-scoped", assetScope: { kind: "task", taskId: taskB.id }, actor: { human: true },
    },
  });
  assert.equal(scopedHttp.status, 200, scopedHttp.text);
  assert.deepEqual(scopedHttp.json.artifact.assetScope, { kind: "task", taskId: taskB.id });
  const conflictHttp = await callJson(info, "/api/artifacts", {
    method: "POST", body: { home, target: file, taskId: taskB.id, noTask: true },
  });
  assert.equal(conflictHttp.status, 400, conflictHttp.text);
  const httpRemoved = await callJson(info, "/api/artifacts/remove", {
    method: "POST", body: { home, id: scopedHttp.json.artifact.id, taskId: taskB.id, actor: { human: true } },
  });
  assert.equal(httpRemoved.status, 200, httpRemoved.text);
  const taskViews = await callJson(info, `/api/artifacts?home=${encodeURIComponent(home)}&taskId=${taskA.id}`);
  assert.equal(taskViews.status, 200);
  assert.ok(Array.isArray(taskViews.json.artifacts));

  await controller.stop();
  const offlineTaskList = await json(["artifact", "ls", "--task-id", taskA.id], env());
  assert.deepEqual(offlineTaskList.map((view: { id: string }) => view.id), [taskArtifact.id]);
  const offlineTaskScoped = await json(["artifact", "ls", "--task-id", taskA.id, "--scope", "review"], env());
  assert.deepEqual(offlineTaskScoped.map((view: { id: string }) => view.id), [taskArtifact.id]);
  assert.deepEqual(await json(["artifact", "ls", "--task-id", taskA.id, "--scope", "other"], env()), []);
  const offlineWorkspace = await json(["artifact", "ls", "--no-task"], env());
  assert.deepEqual(offlineWorkspace.map((view: { id: string }) => view.id), [workspaceArtifact.id]);
  assert.equal(offlineWorkspace[0].assetScope.kind, "workspace");
  const offlineWorkspaceScoped = await json(["artifact", "ls", "--no-task", "--scope", "review"], env());
  assert.deepEqual(offlineWorkspaceScoped.map((view: { id: string }) => view.id), [workspaceArtifact.id]);
  assert.deepEqual(await json(["artifact", "ls", "--no-task", "--scope", "other"], env()), []);
  const offlineAdd = await json(["artifact", "add", file, "--name", "offline-task", "--task-id", taskA.id], env());
  assert.deepEqual(offlineAdd.assetScope, { kind: "task", taskId: taskA.id });
  const offlineRemoved = await json(["artifact", "rm", offlineAdd.id, "--task-id", taskA.id], env());
  assert.equal(offlineRemoved.removed, true);
  const offlineRejected = await runCli([
    "task", "create", "--handler", "router", "--title", "Offline bad",
    "--artifact", taskBArtifact.id, "--home", home, "--json",
  ], env());
  assert.notEqual(offlineRejected.status, 0);
  assert.match(offlineRejected.stderr, /not visible to this task workspace/);
});
