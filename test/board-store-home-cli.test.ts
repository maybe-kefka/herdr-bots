import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { boardPaths } from "@herdr-bots/collab/paths";
import { PACKAGE_ROOT } from "@herdr-bots/bots/workspace";
import { WorkspaceRegistry } from "@herdr-bots/collab/registry";
import { createCollaboration } from "@herdr-bots/collab/scoped";
import { readArtifact } from "@herdr-bots/collab/artifacts";
import { readBoardItem } from "@herdr-bots/collab/asks";
import { readTask, readTaskOrNull } from "@herdr-bots/collab/storage";
import { createOfflineBoardTuiSource } from "@herdr-bots/board/tui/data";
import { boardBridge } from "@herdr-bots/board/client/board-client";
import { connectCommandBoard } from "@herdr-bots/board/client/command-board";
import { setupHome } from "@herdr-bots/board/runner";
import { localFixture } from "./support/task-handoff.ts";
import { cleanEnv, startController } from "./support/board-server.ts";
import { createLegacyDatabase } from "./support/board-database.ts";
import { treeDigest } from "./support/tree-snapshot.ts";

const BIN = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "board.mjs");

function spawnCliAsync(
  cwd: string, env: NodeJS.ProcessEnv, args: string[],
): Promise<{ status: number | null; stdout: string; stderr: string }> {
  return new Promise(resolvePromise => {
    const child = spawn(process.execPath, [BIN, ...args], { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "", stderr = "";
    child.stdout.on("data", chunk => { stdout += String(chunk); });
    child.stderr.on("data", chunk => { stderr += String(chunk); });
    child.on("close", status => resolvePromise({ status, stdout, stderr }));
  });
}

function parseCli(result: { status: number | null; stdout: string; stderr: string }, label: string) {
  assert.equal(result.status, 0, `${label}\n${result.stderr}`);
  return JSON.parse(result.stdout);
}

function workspaceId(home: string): string {
  return createCollaboration({ home }).workspace().scope.workspaceId;
}

test("offline --store-home routes workspace tasks, asks and artifacts to the host store", t => {
  const fx = localFixture(t);
  const offline = { BOTS_NO_BOARD: "1" };
  const storeHome = fx.home, callerHome = fx.second, callerId = workspaceId(callerHome);
  assert.equal(existsSync(boardPaths(callerHome).database), false);

  const taskCreate = fx.cli([
    "task", "create", "--handler", "worker-bot", "--title", "Cross-store",
    "--home", callerHome, "--store-home", storeHome, "--no-board", "--json",
  ], offline);
  const task = parseCli(taskCreate, "cross-store task create");
  assert.equal(realpathSync(task.workspace), realpathSync(callerHome));
  assert.ok(readTask(storeHome, task.id));
  assert.equal(readTaskOrNull(callerHome, task.id), null);
  assert.equal(existsSync(boardPaths(callerHome).database), false);

  const ask = parseCli(fx.cli([
    "ask", "--title", "Cross ask", "--field", "ok:text:OK",
    "--home", callerHome, "--store-home", storeHome, "--no-board", "--json",
  ], offline), "cross-store ask");
  assert.equal(ask.item.home, realpathSync(callerHome));
  assert.deepEqual(ask.item.assetScope, { kind: "workspace", workspaceId: callerId });
  assert.ok(readBoardItem(storeHome, ask.id));

  const file = join(fx.root, "doc.md");
  writeFileSync(file, "# Doc\n");
  const artifact = parseCli(fx.cli([
    "artifact", "add", file, "--name", "shared", "--home", callerHome, "--store-home", storeHome,
    "--no-board", "--json",
  ], offline), "cross-store artifact add");
  assert.deepEqual(artifact.assetScope, { kind: "workspace", workspaceId: callerId });
  assert.equal(readArtifact(storeHome, artifact.id).home, realpathSync(callerHome));
  assert.equal(existsSync(boardPaths(callerHome).database), false);

  const artifacts = parseCli(fx.cli([
    "artifact", "ls", "--home", callerHome, "--store-home", storeHome, "--no-board", "--json",
  ], offline), "cross-store artifact ls");
  assert.ok(artifacts.some((entry: { id: string }) => entry.id === artifact.id));
  const items = parseCli(fx.cli([
    "inbox", "ls", "--home", callerHome, "--store-home", storeHome, "--no-board", "--json",
  ], offline), "cross-store inbox ls");
  assert.ok(items.some((entry: { id: string }) => entry.id === ask.id));
  const tasks = parseCli(fx.cli([
    "task", "ls", "--home", callerHome, "--store-home", storeHome, "--no-board", "--json",
  ], offline), "cross-store task ls");
  assert.ok(tasks.some((entry: { id: string }) => entry.id === task.id));

  const taskArtifact = parseCli(fx.cli([
    "artifact", "add", file, "--name", "task-scoped", "--task-id", task.id,
    "--home", callerHome, "--store-home", storeHome, "--no-board", "--json",
  ], offline), "cross-store task artifact add");
  assert.deepEqual(taskArtifact.assetScope, { kind: "task", taskId: task.id });
  const linked = parseCli(fx.cli([
    "artifact", "link", artifact.id, "--task-id", task.id,
    "--home", callerHome, "--store-home", storeHome, "--no-board", "--json",
  ], offline), "cross-store artifact link");
  assert.equal(linked.linked, true);
  assert.ok(readTask(storeHome, task.id).artifacts.includes(artifact.id));
  const unlinked = parseCli(fx.cli([
    "artifact", "unlink", artifact.id, "--task-id", task.id,
    "--home", callerHome, "--store-home", storeHome, "--no-board", "--json",
  ], offline), "cross-store artifact unlink");
  assert.equal(unlinked.linked, false);
  assert.equal(readTask(storeHome, task.id).artifacts.includes(artifact.id), false);

  const local = parseCli(fx.cli([
    "artifact", "add", file, "--name", "local-default", "--home", callerHome, "--no-board", "--json",
  ], offline), "default store artifact add");
  assert.deepEqual(local.assetScope, { kind: "workspace", workspaceId: callerId });
  assert.equal(existsSync(boardPaths(callerHome).database), true);
  assert.equal(readArtifact(callerHome, local.id).home, realpathSync(callerHome));
  assert.throws(() => readArtifact(storeHome, local.id));
});

test("unregistered caller workspaces are rejected for offline workspace writes", t => {
  const fx = localFixture(t);
  const stranger = join(fx.root, "stranger");
  mkdirSync(stranger, { recursive: true });
  const offline = { BOTS_NO_BOARD: "1" };
  const file = join(fx.root, "note.md");
  writeFileSync(file, "# Note\n");

  const rejectedAsk = fx.cli([
    "ask", "--title", "Not registered", "--home", stranger, "--store-home", fx.home, "--no-board", "--json",
  ], offline);
  assert.notEqual(rejectedAsk.status, 0);
  assert.match(rejectedAsk.stderr, /not registered/i);
  const rejectedArtifact = fx.cli([
    "artifact", "add", file, "--name", "denied", "--home", stranger, "--store-home", fx.home,
    "--no-board", "--json",
  ], offline);
  assert.notEqual(rejectedArtifact.status, 0);
  assert.match(rejectedArtifact.stderr, /not registered/i);
  const rejectedTask = fx.cli([
    "task", "create", "--handler", "router", "--title", "Denied",
    "--home", stranger, "--store-home", fx.home, "--no-board", "--json",
  ], offline);
  assert.notEqual(rejectedTask.status, 0);
  assert.match(rejectedTask.stderr, /not registered/i);
  const rejectedList = fx.cli([
    "artifact", "ls", "--home", stranger, "--store-home", fx.home, "--no-board", "--json",
  ], offline);
  assert.notEqual(rejectedList.status, 0);
  assert.match(rejectedList.stderr, /not registered/i);
  assert.equal(existsSync(boardPaths(stranger).database), false);

  setupHome({ homeDir: stranger });
  new WorkspaceRegistry(fx.home).register(stranger);
  const accepted = parseCli(fx.cli([
    "ask", "--title", "Registered", "--home", stranger, "--store-home", fx.home, "--no-board", "--json",
  ], offline), "registered stranger ask");
  assert.equal(accepted.item.home, realpathSync(stranger));
  assert.equal(existsSync(boardPaths(stranger).database), false);
});

test("read-only enumeration of missing stores stays empty and never creates directories", t => {
  const fx = localFixture(t);
  const offline = { BOTS_NO_BOARD: "1" };
  const missing = join(fx.root, "missing-store");
  const empty = join(fx.root, "empty-store");
  mkdirSync(empty, { recursive: true });
  const bare = join(fx.root, "bare-store");
  mkdirSync(join(bare, ".herdr-bots"), { recursive: true });

  for (const target of [missing, empty, bare]) {
    const before = treeDigest(target);
    for (const args of [
      ["task", "ls"], ["inbox", "ls"], ["artifact", "ls"],
    ]) {
      const output = parseCli(fx.cli([
        ...args, "--home", fx.home, "--store-home", target, "--no-board", "--json",
      ], offline), `${args.join(" ")} ${target}`);
      assert.deepEqual(output, []);
    }
    assert.equal(treeDigest(target), before);
    assert.equal(existsSync(boardPaths(target).database), false);
  }
  assert.equal(existsSync(missing), false);
  assert.equal(existsSync(join(empty, ".herdr-bots")), false);

  for (const args of [
    ["task", "create", "--handler", "router", "--title", "Missing store"],
    ["ask", "--title", "Missing store"],
    ["artifact", "add", "https://example.org", "--name", "missing"],
    ["inbox", "reply", "q-missing", "--answer", "ok=yes"],
  ]) {
    const result = fx.cli([
      ...args, "--home", fx.home, "--store-home", missing, "--no-board", "--json",
    ], offline);
    assert.notEqual(result.status, 0, args.join(" "));
    assert.match(result.stderr, /Store home directory not found/);
  }
  assert.equal(existsSync(missing), false);
});

test("legacy and wrong-version stores still report migration errors without writes", t => {
  const fx = localFixture(t);
  const offline = { BOTS_NO_BOARD: "1" };
  const legacy = join(fx.root, "legacy-store");
  mkdirSync(join(legacy, ".herdr-bots", "runtime", "board", "items"), { recursive: true });
  writeFileSync(join(legacy, ".herdr-bots", "runtime", "board", "items", "q-legacy.json"),
    JSON.stringify({ id: "q-legacy" }));
  const legacyBefore = treeDigest(legacy);
  const wrong = join(fx.root, "wrong-store");
  mkdirSync(wrong, { recursive: true });
  createLegacyDatabase(wrong, 2, () => {});
  const wrongBefore = treeDigest(wrong);

  for (const [storeHome, pattern] of [
    [legacy, /board migrate --dry-run --json/],
    [wrong, /Unsupported Board database version 2/],
  ] as const) {
    for (const args of [["task", "ls"], ["inbox", "ls"], ["artifact", "ls"]]) {
      const result = fx.cli([
        ...args, "--home", fx.home, "--store-home", storeHome, "--no-board", "--json",
      ], offline);
      assert.notEqual(result.status, 0, `${args.join(" ")} ${storeHome}`);
      assert.match(result.stderr, pattern);
    }
  }
  assert.equal(treeDigest(legacy), legacyBefore);
  assert.equal(treeDigest(wrong), wrongBefore);
});

test("bound task sessions keep their task store across --home borrowing and validate attribution", t => {
  const fx = localFixture(t);
  const offline = { BOTS_NO_BOARD: "1" };
  const task = parseCli(fx.cli([
    "task", "create", "--handler", "router", "--title", "Bound task",
    "--home", fx.home, "--store-home", fx.home, "--no-board", "--json",
  ], offline), "bound task create");
  const owner = task.roles.find((role: { role: string; active?: boolean }) => role.role === "owner" && role.active);
  assert.ok(owner.terminalId);
  const taskDir = join(fx.home, ".herdr-bots", "runtime", "board", "tasks", task.id);
  const boundEnv = {
    ...offline,
    BOTS_TASK_ID: task.id,
    BOTS_TASK_DIR: taskDir,
    HERDR_BOTS_HOME: fx.home,
    HC_TERMINAL_ID: owner.terminalId,
    BOTS_CURRENT_BOT: owner.name,
    BOTS_CURRENT_MODE: "rw",
  };

  const ask = parseCli(fx.cli([
    "ask", "--title", "Bound ask", "--field", "ok:text:OK",
    "--home", fx.second, "--no-board", "--json",
  ], boundEnv), "bound ask borrowed home");
  assert.equal(ask.item.taskId, task.id);
  assert.equal(ask.item.home, realpathSync(fx.home));
  assert.ok(readBoardItem(fx.home, ask.id));
  assert.equal(existsSync(boardPaths(fx.second).database), false);

  const shown = parseCli(fx.cli([
    "task", "show", "--home", fx.second, "--no-board", "--json",
  ], boundEnv), "bound task show borrowed home");
  assert.equal(shown.id, task.id);
  const replied = parseCli(fx.cli([
    "inbox", "reply", ask.id, "--answer", "ok=yes", "--no-send",
    "--home", fx.second, "--no-board", "--json",
  ], boundEnv), "bound inbox reply borrowed home");
  assert.equal(replied.status, "answered");
  assert.equal(readBoardItem(fx.home, ask.id).status, "answered");
  assert.equal(existsSync(boardPaths(fx.second).database), false);

  const explicit = parseCli(fx.cli([
    "ask", "--title", "Explicit store", "--home", fx.second, "--store-home", fx.home,
    "--no-board", "--json",
  ], boundEnv), "bound ask explicit store");
  assert.equal(explicit.item.taskId, task.id);

  const wrongStore = fx.cli([
    "ask", "--title", "Wrong store", "--home", fx.second, "--store-home", fx.second,
    "--no-board", "--json",
  ], boundEnv);
  assert.notEqual(wrongStore.status, 0);
  assert.match(wrongStore.stderr, /Bound task store is .* not /);
  const wrongDirEnv = { ...boundEnv, BOTS_TASK_DIR: join(fx.home, ".herdr-bots", "runtime", "board", "tasks", "task-other") };
  const wrongDir = fx.cli(["task", "show", "--home", fx.second, "--no-board", "--json"], wrongDirEnv);
  assert.notEqual(wrongDir.status, 0);
  assert.match(wrongDir.stderr, /does not belong to store/);
  const missingTaskEnv = {
    ...boundEnv,
    BOTS_TASK_ID: "task-doesnotexist",
    BOTS_TASK_DIR: join(fx.home, ".herdr-bots", "runtime", "board", "tasks", "task-doesnotexist"),
  };
  const missingTask = fx.cli(["task", "show", "--home", fx.second, "--no-board", "--json"], missingTaskEnv);
  assert.notEqual(missingTask.status, 0);
  assert.match(missingTask.stderr, /not found in store/);

  const conflict = fx.cli([
    "artifact", "add", "https://example.org", "--name", "conflict", "--home", fx.second,
    "--task-id", task.id, "--no-task", "--no-board", "--json",
  ], boundEnv);
  assert.notEqual(conflict.status, 0);
  assert.match(conflict.stderr, /Choose either --no-task or --task-id/);
  const noTask = fx.cli([
    "artifact", "ls", "--no-task", "--home", fx.second, "--no-board", "--json",
  ], boundEnv);
  assert.notEqual(noTask.status, 0);
  assert.match(noTask.stderr, /--no-task cannot override a per-task Owner or Worker binding/);
});

test("bound task sessions pin board migrate target and reject mismatched --store-home", t => {
  const fx = localFixture(t);
  const offline = { BOTS_NO_BOARD: "1" };
  const task = parseCli(fx.cli([
    "task", "create", "--handler", "router", "--title", "Bound migrate",
    "--home", fx.home, "--store-home", fx.home, "--no-board", "--json",
  ], offline), "bound migrate task");
  const boundEnv = { ...offline, ...fx.ownerEnv(task) };
  const homeBefore = treeDigest(fx.home);
  const secondBefore = treeDigest(fx.second);

  const mismatch = fx.cli([
    "migrate", "--dry-run", "--json", "--store-home", fx.second,
  ], boundEnv);
  assert.notEqual(mismatch.status, 0);
  assert.match(mismatch.stderr, /Bound task store is .* not /);
  assert.equal(treeDigest(fx.home), homeBefore);
  assert.equal(treeDigest(fx.second), secondBefore);

  const borrowed = parseCli(fx.cli([
    "migrate", "--dry-run", "--json", "--home", fx.second,
  ], boundEnv), "bound migrate borrowed home") as { database: string };
  assert.equal(borrowed.database, boardPaths(fx.home).database);
  assert.equal(treeDigest(fx.home), homeBefore);
  assert.equal(treeDigest(fx.second), secondBefore);

  const wrongDirEnv = {
    ...boundEnv,
    BOTS_TASK_DIR: join(fx.home, ".herdr-bots", "runtime", "board", "tasks", "task-other"),
  };
  const wrongDir = fx.cli(["migrate", "--dry-run", "--json", "--home", fx.second], wrongDirEnv);
  assert.notEqual(wrongDir.status, 0);
  assert.match(wrongDir.stderr, /does not belong to store/);

  const missingTaskEnv = {
    ...boundEnv,
    BOTS_TASK_ID: "task-doesnotexist",
    BOTS_TASK_DIR: join(fx.home, ".herdr-bots", "runtime", "board", "tasks", "task-doesnotexist"),
  };
  const missingTask = fx.cli(["migrate", "--dry-run", "--json", "--home", fx.second], missingTaskEnv);
  assert.notEqual(missingTask.status, 0);
  assert.match(missingTask.stderr, /not found in store/);

  assert.equal(treeDigest(fx.home), homeBefore);
  assert.equal(treeDigest(fx.second), secondBefore);
});

test("migrate allows a missing explicit non-bound store-home while rejecting invalid targets", t => {
  const fx = localFixture(t);
  const offline = { BOTS_NO_BOARD: "1" };
  const missing = join(fx.root, "missing-migrate-target");
  assert.equal(existsSync(missing), false);
  const dry = parseCli(fx.cli([
    "migrate", "--dry-run", "--json", "--store-home", missing,
  ], offline), "migrate dry missing store") as { database: string };
  assert.equal(dry.database, boardPaths(missing).database);
  assert.equal(existsSync(missing), false);
  const executed = parseCli(fx.cli([
    "migrate", "--json", "--store-home", missing,
  ], offline), "migrate execute missing store") as { database: string };
  assert.equal(executed.database, boardPaths(missing).database);
  assert.equal(existsSync(boardPaths(missing).database), true);

  const file = join(fx.root, "store-file");
  writeFileSync(file, "not a dir");
  const nonDir = fx.cli(["migrate", "--dry-run", "--json", "--store-home", file], offline);
  assert.notEqual(nonDir.status, 0);
  assert.match(nonDir.stderr, /not a directory/i);
  const empty = fx.cli(["migrate", "--dry-run", "--json", "--store-home", ""], offline);
  assert.notEqual(empty.status, 0);
  const conflictingHome = fx.cli(["migrate", "--dry-run", "--json", "--home", fx.home, "-g"], offline);
  assert.notEqual(conflictingHome.status, 0);
  assert.match(conflictingHome.stderr, /Choose either --home or --global/);
});

test("online discovery targets the store home and registers the caller workspace", async t => {
  const fx = localFixture(t);
  const caller = join(fx.root, "caller");
  setupHome({ homeDir: caller });
  const probes: string[] = [];
  const registered: string[] = [];
  const probeBridge = {
    ...boardBridge,
    async discover(target: string) { probes.push(target); return { running: false }; },
    async register(_info: unknown, home: string) { registered.push(home); return true; },
  };
  assert.equal((await connectCommandBoard({
    home: caller, storeHome: fx.home, bridge: probeBridge, boardEnabled: true,
  })).enabled, true);
  assert.deepEqual(probes, [fx.home]);
  assert.deepEqual(registered, []);

  const env = fx.fake.env({ ...cleanEnv(), FAKE_HC_RUN_SKIP_EXEC: "1" });
  const { controller } = await startController(t, { home: fx.home, env, hcEnabled: false });
  const result = await spawnCliAsync(fx.root, env, [
    "task", "handlers", "--home", caller, "--store-home", fx.home, "--json",
  ]);
  const catalog = parseCli(result, "online handlers via store-home");
  assert.equal(realpathSync(catalog.defaultWorkspace), realpathSync(fx.home));
  assert.ok(controller.workspaceSnapshot().workspaces.some(path => realpathSync(path) === realpathSync(caller)));
  assert.ok(new WorkspaceRegistry(fx.home).findRegistered(caller));
  assert.equal(existsSync(boardPaths(caller).database), false);
});

test("--store-home parses before and after task, inbox and artifact subcommands", t => {
  const fx = localFixture(t);
  const offline = { BOTS_NO_BOARD: "1" };
  const file = join(fx.root, "placed.md");
  writeFileSync(file, "# Placed\n");
  const added = parseCli(fx.cli([
    "artifact", "--home", fx.second, "--store-home", fx.home,
    "add", file, "--name", "root-placement", "--no-board", "--json",
  ], offline), "artifact root options");
  assert.equal(readArtifact(fx.home, added.id).home, realpathSync(fx.second));
  for (const args of [
    ["task", "--home", fx.second, "--store-home", fx.home, "ls", "--no-board", "--json"],
    ["task", "ls", "--home", fx.second, "--store-home", fx.home, "--no-board", "--json"],
    ["inbox", "--home", fx.second, "--store-home", fx.home, "ls", "--no-board", "--json"],
    ["inbox", "ls", "--home", fx.second, "--store-home", fx.home, "--no-board", "--json"],
    ["artifact", "--home", fx.second, "--store-home", fx.home, "ls", "--no-board", "--json"],
    ["artifact", "ls", "--home", fx.second, "--store-home", fx.home, "--no-board", "--json"],
  ]) parseCli(fx.cli(args, offline), args.join(" "));
  assert.equal(existsSync(boardPaths(fx.second).database), false);
});

test("relative --store-home resolves from the caller cwd", t => {
  const fx = localFixture(t);
  const offline = { BOTS_NO_BOARD: "1" };
  const file = join(fx.root, "relative.md");
  writeFileSync(file, "# Relative\n");
  const added = parseCli(fx.cli([
    "artifact", "add", file, "--name", "relative", "--home", fx.second,
    "--store-home", "home", "--no-board", "--json",
  ], offline), "relative store-home");
  assert.equal(readArtifact(fx.home, added.id).home, realpathSync(fx.second));
  assert.equal(existsSync(boardPaths(fx.second).database), false);
  assert.equal(existsSync(join(fx.home, ".herdr-bots", "runtime", "board", "board.db")), true);
});

test("offline task run and team previews resolve an explicit store for taskDir and transport root", t => {
  const fx = localFixture(t);
  const offline = { BOTS_NO_BOARD: "1" };
  const storeHome = fx.home, callerHome = fx.second;
  const task = parseCli(fx.cli([
    "task", "create", "--handler", "worker-bot", "--title", "Preview task",
    "--home", callerHome, "--store-home", storeHome, "--no-board", "--json",
  ], offline), "cross-store task for preview");
  const expectedDir = join(storeHome, ".herdr-bots", "runtime", "board", "tasks", task.id);
  const teamDir = join(callerHome, ".herdr-bots", "teams", "crew");
  mkdirSync(teamDir, { recursive: true });
  writeFileSync(join(teamDir, "team.jsonc"), JSON.stringify({
    leader: "lead", roles: { lead: { bot: "worker-bot", spawn: [] } },
  }));

  for (const args of [
    ["task", "run", "worker-bot"],
    ["task", "team", "crew"],
  ]) {
    const plan = parseCli(fx.cli([
      ...args, "--preview", "--json", "--task-id", task.id,
      "--home", callerHome, "--store-home", storeHome, "--no-board",
    ], offline), args.join(" "));
    assert.equal(plan.taskId, task.id);
    assert.equal(plan.taskDir, expectedDir);
    assert.equal(plan.workerTaskHome, storeHome);
    assert.equal(plan.childEnvVars.BOTS_TASK_DIR, expectedDir);
    assert.equal(plan.childEnvVars.BOTS_TRANSPORT_ROOT, storeHome);
  }

  const owner = task.roles.find((role: { role: string; active?: boolean }) => role.role === "owner" && role.active);
  assert.ok(owner?.terminalId);
  const ownerEnv = {
    ...offline, HC_TERMINAL_ID: owner.terminalId, BOTS_CURRENT_BOT: owner.name, BOTS_CURRENT_MODE: "rw",
  };
  const launched = parseCli(fx.cli([
    "task", "run", "worker-bot", "--json", "--task-id", task.id, "--name", "cross-store-worker",
    "--home", callerHome, "--store-home", storeHome, "--no-board",
  ], ownerEnv), "cross-store task launch");
  assert.match(String(launched.target), /^t\d+$/);
  const terminal = fx.fake.readState().terminals.find(entry => entry.address === launched.target);
  assert.ok(terminal);
  assert.ok(terminal.argv.includes(`BOTS_TASK_DIR=${expectedDir}`), String(terminal.argv));
  assert.ok(terminal.argv.includes(`BOTS_TRANSPORT_ROOT=${storeHome}`), String(terminal.argv));

  const wrongStore = fx.cli([
    "task", "run", "worker-bot", "--preview", "--json", "--task-id", task.id,
    "--home", callerHome, "--store-home", callerHome, "--no-board",
  ], offline);
  assert.notEqual(wrongStore.status, 0);
  assert.match(wrongStore.stderr, new RegExp(`Task ${task.id} not found in store`));

  const localTask = parseCli(fx.cli([
    "task", "create", "--handler", "worker-bot", "--title", "Local task",
    "--home", callerHome, "--no-board", "--json",
  ], offline), "default-store task");
  const localPlan = parseCli(fx.cli([
    "task", "run", "worker-bot", "--preview", "--json", "--task-id", localTask.id,
    "--home", callerHome, "--no-board",
  ], offline), "default-store preview");
  assert.equal(localPlan.taskDir, join(callerHome, ".herdr-bots", "runtime", "board", "tasks", localTask.id));
  assert.equal(localPlan.workerTaskHome, callerHome);
  assert.equal(localPlan.childEnvVars.BOTS_TRANSPORT_ROOT, callerHome);
});

test("offline inbox lists, reads and replies only within the caller workspace", t => {
  const fx = localFixture(t);
  const offline = { BOTS_NO_BOARD: "1" };
  const storeHome = fx.home, second = fx.second;
  const hostAsk = parseCli(fx.cli([
    "ask", "--title", "Host ask", "--field", "ok:text:OK",
    "--home", storeHome, "--store-home", storeHome, "--no-board", "--json",
  ], offline), "host ask").item;
  const secondAsk = parseCli(fx.cli([
    "ask", "--title", "Second ask", "--field", "ok:text:OK",
    "--home", second, "--store-home", storeHome, "--no-board", "--json",
  ], offline), "second ask").item;
  const stranger = join(fx.root, "stranger-inbox");
  mkdirSync(stranger, { recursive: true });
  const strangerBefore = treeDigest(stranger);

  const visible = parseCli(fx.cli([
    "inbox", "ls", "--home", second, "--store-home", storeHome, "--no-board", "--json",
  ], offline), "second inbox ls");
  assert.deepEqual(visible.map((item: { id: string }) => item.id), [secondAsk.id]);
  const empty = parseCli(fx.cli([
    "inbox", "ls", "--home", stranger, "--store-home", storeHome, "--no-board", "--json",
  ], offline), "stranger inbox ls");
  assert.deepEqual(empty, []);
  assert.equal(treeDigest(stranger), strangerBefore);
  assert.equal(existsSync(boardPaths(stranger).database), false);

  const shown = parseCli(fx.cli([
    "inbox", "show", secondAsk.id, "--home", second, "--store-home", storeHome, "--no-board", "--json",
  ], offline), "second inbox show");
  assert.equal(shown.id, secondAsk.id);
  for (const [home, id, label] of [
    [second, hostAsk.id, "cross-workspace show"],
    [stranger, secondAsk.id, "unregistered show"],
    [second, "q-missing", "missing show"],
  ] as const) {
    const result = fx.cli([
      "inbox", "show", id, "--home", home, "--store-home", storeHome, "--no-board", "--json",
    ], offline);
    assert.notEqual(result.status, 0, label);
    assert.match(result.stderr, /Board item not found/);
  }

  const hostBefore = readBoardItem(storeHome, hostAsk.id);
  const strangerReply = fx.cli([
    "inbox", "reply", secondAsk.id, "--answer", "ok=yes", "--no-send",
    "--home", stranger, "--store-home", storeHome, "--no-board", "--json",
  ], offline);
  assert.notEqual(strangerReply.status, 0);
  assert.match(strangerReply.stderr, /not registered/i);
  const crossReply = fx.cli([
    "inbox", "reply", hostAsk.id, "--answer", "ok=yes", "--no-send",
    "--home", second, "--store-home", storeHome, "--no-board", "--json",
  ], offline);
  assert.notEqual(crossReply.status, 0);
  assert.match(crossReply.stderr, /Board item not found/);
  assert.deepEqual(readBoardItem(storeHome, hostAsk.id), hostBefore);
  assert.deepEqual(readBoardItem(storeHome, secondAsk.id).status, "open");
  assert.equal(treeDigest(stranger), strangerBefore);

  const replied = parseCli(fx.cli([
    "inbox", "reply", secondAsk.id, "--answer", "ok=yes", "--no-send",
    "--home", second, "--store-home", storeHome, "--no-board", "--json",
  ], offline), "second inbox reply");
  assert.equal(replied.status, "answered");
  assert.equal(readBoardItem(storeHome, secondAsk.id).status, "answered");
});

test("offline TUI source filters items and rejects writes outside its workspace", async t => {
  const fx = localFixture(t);
  const offline = { BOTS_NO_BOARD: "1" };
  const storeHome = fx.home, second = fx.second;
  const hostAsk = parseCli(fx.cli([
    "ask", "--title", "TUI host ask", "--field", "ok:text:OK",
    "--home", storeHome, "--store-home", storeHome, "--no-board", "--json",
  ], offline), "tui host ask").item;
  const secondAsk = parseCli(fx.cli([
    "ask", "--title", "TUI second ask", "--field", "ok:text:OK",
    "--home", second, "--store-home", storeHome, "--no-board", "--json",
  ], offline), "tui second ask").item;
  const stranger = join(fx.root, "stranger-tui");
  mkdirSync(stranger, { recursive: true });

  const source = createOfflineBoardTuiSource(storeHome, offline, { workspaceHome: second });
  const items = await source.fetchItems();
  assert.deepEqual(items.map(item => item.id), [secondAsk.id]);
  const hostBefore = readBoardItem(storeHome, hostAsk.id);
  await assert.rejects(() => source.submitAnswers({ ...hostBefore }, { ok: "no" }), /Board item not found/);
  assert.deepEqual(readBoardItem(storeHome, hostAsk.id), hostBefore);
  await assert.rejects(() => source.deliverItem({ ...hostBefore, status: "answered" }), /Board item not found/);

  const strangerSource = createOfflineBoardTuiSource(storeHome, offline, { workspaceHome: stranger });
  assert.deepEqual(await strangerSource.fetchItems(), []);
  await assert.rejects(() => strangerSource.submitAnswers({ ...readBoardItem(storeHome, secondAsk.id) }, { ok: "no" }),
    /not registered/i);
  assert.equal(readBoardItem(storeHome, secondAsk.id).status, "open");
  assert.equal(existsSync(boardPaths(stranger).database), false);

  const answered = await source.submitAnswers({ ...readBoardItem(storeHome, secondAsk.id) }, { ok: "yes" });
  assert.equal(answered.status, "answered");
});
