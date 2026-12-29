import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { createBoardServer, type BoardServerController, type CreateBoardServerOptions } from "../dist/board/server/index.js";
import { createTaskRecord, readTask, writeTask } from "../dist/board/store/index.js";
import {
  buildLaunchCliArgs, buildLaunchEnv, parseLaunchPreview, parseLaunchReceipt, parseQuickLaunchBody,
} from "../dist/board/server/launch-service.js";
import { PACKAGE_ROOT } from "../dist/workspace/paths.js";
import { initBot, setupHome } from "../dist/runner/index.js";
import { installFakeHc } from "./support/fake-hc.mjs";

interface LaunchCommand {
  entry: string;
  args: string[];
  home: string;
  cwd: string;
  env: NodeJS.ProcessEnv;
  timeoutMs: number;
}

const BOTS_SOURCE = join(PACKAGE_ROOT, "src", "board", "server");

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "hb-launch-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, "home");
  setupHome({ homeDir: home });
  return { root, home };
}

function writeTeam(home: string, name: string, spec: Record<string, unknown>) {
  const dir = join(home, ".herdr-bots", "teams", name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "team.jsonc"), JSON.stringify(spec, null, 2));
}

function writeLaunches(home: string, local: Record<string, unknown>) {
  writeFileSync(join(home, ".herdr-bots", "config.local.jsonc"), JSON.stringify(local, null, 2));
}

function catalogExecutor(bots: Array<Record<string, unknown>>, teams: Array<Record<string, unknown>>) {
  return (command: { args: readonly string[] }) => {
    if (command.args[0] === "ls") return { status: 0, stderr: "", stdout: JSON.stringify(bots) };
    return { status: 0, stderr: "", stdout: JSON.stringify(teams) };
  };
}

function planOutput(args: readonly string[]): string {
  const isTeam = args[0] === "team";
  const target = isTeam ? args[2] : args[1];
  const value = (flag: string) => {
    const index = args.indexOf(flag);
    return index >= 0 ? args[index + 1] : undefined;
  };
  const launchName = value("--launch");
  const task = value("--task");
  const expectedMode = value("--mode") ?? (target === "alpha" || target === "readers" ? "ro" : "rw");
  return JSON.stringify({
    home: value("--home"),
    cwd: value("--cwd"),
    mode: expectedMode,
    terminalName: value("--name") ?? `auto-${target}`,
    ...(value("--scope") ? { scope: value("--scope") } : {}),
    ...(value("--task-id") ? { taskId: value("--task-id") } : {}),
    ...(task ? { taskEnvelope: `[TASK] ${task}` } : {}),
    bot: {
      name: isTeam ? "beta" : target,
      role: isTeam ? "lead" : "",
      dir: "/secret/bot/dir",
      configFile: "/secret/bot.jsonc",
    },
    ...(isTeam ? { team: { team: target, role: "lead", bot: "beta", runId: "run-abc", spawn: ["worker"] } } : {}),
    launch: {
      cli: "pi",
      provider: "pi-provider",
      model: "model-x",
      thinking: "high",
      matchedBy: launchName ? "name" : "default",
      ...(launchName ? { name: launchName } : {}),
      sourceFile: "/secret/config.local.jsonc",
      envKeys: ["API_TOKEN"],
      envSource: { file: "/secret/config.local.jsonc", path: ["launches", launchName, "env"] },
    },
    cliCommand: {
      cmd: "/secret/bin/pi",
      args: ["--secret-arg"],
      trust: { requested: "always", effective: "always", supported: true, warning: "secret warning" },
      context: { promptFiles: [{ path: "/secret/prompt" }] },
    },
    childEnvVars: { BOTS_LAUNCH_ENV: "API_TOKEN", API_TOKEN: "secret-value-xx" },
  });
}

function receiptOutput(args: readonly string[], receipt: { target: string; watcher: string | null; runId?: string; team?: string }) {
  const value = (flag: string) => {
    const index = args.indexOf(flag);
    return index >= 0 ? args[index + 1] : undefined;
  };
  const isTeam = args[0] === "team";
  const targetRef = isTeam ? args[2] : args[1];
  const mode = value("--mode") ?? (targetRef === "alpha" || targetRef === "readers" ? "ro" : "rw");
  return JSON.stringify({
    ok: true,
    target: receipt.target,
    watcher: receipt.watcher,
    name: value("--name") ?? "auto-name",
    mode,
    cwd: value("--cwd"),
    bot: isTeam ? "beta" : args[1],
    role: isTeam ? "lead" : null,
    trust: "always",
    launch: { cli: "pi", provider: null, model: "model-x", thinking: null },
    board: { enabled: true, url: "http://127.0.0.1:1" },
    team: isTeam ? receipt.team ?? "crew" : null,
    runId: receipt.runId ?? null,
    scope: value("--scope") ?? null,
    delivery: value("--task") ? "pending" : undefined,
    files: value("--task") ? [] : undefined,
    queuedAt: "2026-01-01T00:00:00.000Z",
  });
}

async function startServer(t: TestContext, options: CreateBoardServerOptions) {
  const controller = createBoardServer({ host: "127.0.0.1", port: 0, hcEnabled: false, ...options });
  const info = await controller.start();
  t.after(async () => { await controller.stop(); });
  const originalRefresh = controller.refreshTerminals.bind(controller);
  const refreshes: Array<string | undefined> = [];
  controller.refreshTerminals = (reason?: string) => {
    refreshes.push(reason);
    return originalRefresh(reason);
  };
  return { controller, info, refreshes };
}

function postLaunch(
  info: { url: string; token: string },
  path: string,
  body: unknown,
  headers: Record<string, string> = {},
) {
  return fetch(`${info.url}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${info.token}`,
      "Content-Type": "application/json",
      ...headers,
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function standardCatalog() {
  return catalogExecutor(
    [
      { name: "alpha", description: "Alpha reader", mode: "ro", source: "shared", spawn: "forbidden" },
      { name: "beta", description: "Beta writer", mode: "rw", source: "shared", spawn: "allowed" },
    ],
    [
      {
        name: "crew",
        description: "Crew team",
        leader: "lead",
        roles: { lead: { bot: "beta", mode: "rw", spawn: ["worker"] }, worker: { bot: "alpha", mode: "ro", spawn: [] } },
      },
      {
        name: "readers",
        description: "Read-only team",
        leader: "lead",
        roles: { lead: { bot: "alpha", mode: "ro", spawn: [] } },
      },
    ],
  );
}

test("launch routes require auth and CSRF protection and reject non-whitelisted bodies", async t => {
  const { home } = fixture(t);
  writeLaunches(home, { launches: { nightly: { cli: "pi" } } });
  const calls: LaunchCommand[] = [];
  const { info } = await startServer(t, {
    home,
    catalogExecutor: standardCatalog(),
    launchExecutor: command => { calls.push({ ...command, args: [...command.args] }); return { status: 0, stdout: "{}", stderr: "" }; },
  });
  const cwd = realpathSync(home);

  const unauth = await fetch(`${info.url}/api/launch/preview`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kind: "bot", home, cwd, bot: "alpha" }),
  });
  assert.equal(unauth.status, 401);
  const unauthRun = await fetch(`${info.url}/api/launch`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kind: "bot", home, cwd, bot: "alpha" }),
  });
  assert.equal(unauthRun.status, 401);

  for (const path of ["/api/launch/preview", "/api/launch"]) {
    assert.equal((await postLaunch(info, path, { kind: "bot", home, cwd, bot: "alpha" }, { Origin: "http://evil.example" })).status, 403);
    assert.equal((await postLaunch(info, path, { kind: "bot", home, cwd, bot: "alpha" }, { "Sec-Fetch-Site": "cross-site" })).status, 403);
    assert.equal((await fetch(`${info.url}${path}`, { method: "GET", headers: { Authorization: `Bearer ${info.token}` } })).status, 405);
  }
  const sameOrigin = await postLaunch(info, "/api/launch/preview", { kind: "bot", home, cwd, bot: "alpha" }, {
    Origin: info.url,
    "Sec-Fetch-Site": "same-origin",
  });
  assert.equal(sameOrigin.status, 502, "same-origin request reaches the executor and reports its stub failure");

  const base = { kind: "bot", home, cwd, bot: "alpha" } as Record<string, unknown>;
  const rejected: Array<Record<string, unknown>> = [
    { ...base, args: ["--dangerously-skip-permissions"] },
    { ...base, cli: "pi" },
    { ...base, command: "rm -rf /" },
    { ...base, env: { A: "B" } },
    { ...base, passthrough: ["--model", "x"] },
    { kind: "team", home, cwd, bot: "alpha" },
    { kind: "bot", home, cwd, team: "crew" },
    { kind: "bot", home, cwd, bot: "alpha", team: "crew" },
    { ...base, kind: "shell" },
    { home, cwd, bot: "alpha" },
    { ...base, bot: "Bad Name" },
    { ...base, bot: "--mode" },
    { ...base, bot: "../alpha" },
    { ...base, mode: "admin" },
    { ...base, launch: "missing" },
    { ...base, launch: "--cli" },
    { ...base, task: "   " },
    { ...base, task: "-x" },
    { ...base, scope: "bad scope" },
    { ...base, name: "t123" },
    { ...base, name: "Bad Name" },
    { ...base, taskId: "" },
    { ...base, taskId: "task bad" },
    { ...base, taskId: "../escape" },
    { ...base, taskId: "task-带着中文" },
    { ...base, taskId: 42 },
    { kind: "bot", home, cwd, bot: "alpha", unknown: true },
  ];
  for (const body of rejected) {
    for (const path of ["/api/launch/preview", "/api/launch"]) {
      const response = await postLaunch(info, path, body);
      const text = await response.text();
      assert.equal(response.status, 400, `${path} ${JSON.stringify(body)} -> ${response.status} ${text}`);
    }
  }
  assert.equal((await postLaunch(info, "/api/launch/preview", "{bad json")).status, 400);
  assert.equal((await postLaunch(info, "/api/launch/preview", "[]")).status, 400);
  assert.ok(calls.every(call => call.args.length > 0));
  assert.equal(calls.length, 1, "only the same-origin probe may reach the executor");
});

test("launch endpoints validate workspace, cwd containment, declared targets, presets and read-only widening", async t => {
  const { root, home } = fixture(t);
  const other = join(root, "outside");
  mkdirSync(other, { recursive: true });
  mkdirSync(join(home, ".worktrees", "feature-a"), { recursive: true });
  symlinkSync(other, join(home, ".worktrees", "escape"));
  writeFileSync(join(home, "file.txt"), "x");
  writeLaunches(home, { launches: { nightly: { cli: "pi" } } });
  const calls: LaunchCommand[] = [];
  const { controller, info } = await startServer(t, {
    home,
    env: { PATH: process.env.PATH, KEEP_ME: "visible" },
    catalogExecutor: standardCatalog(),
    launchExecutor: command => { calls.push({ ...command, args: [...command.args] }); return { status: 0, stdout: "{}", stderr: "" }; },
  });
  const canonicalHome = realpathSync(home);
  const worktree = join(canonicalHome, ".worktrees", "feature-a");
  const preview = (body: Record<string, unknown>) => postLaunch(info, "/api/launch/preview", body);

  const unregistered = join(root, "not-registered");
  mkdirSync(unregistered, { recursive: true });
  assert.equal((await preview({ kind: "bot", home: unregistered, cwd: unregistered, bot: "alpha" })).status, 404);
  assert.equal((await preview({ kind: "bot", home: join(root, "missing"), cwd: home, bot: "alpha" })).status, 404);
  assert.equal((await preview({ kind: "bot", home: "/", cwd: other, bot: "alpha" })).status, 404);

  const cwdCases: Array<[string, number]> = [
    [other, 403],
    [`${canonicalHome}/../outside`, 403],
    [join(canonicalHome, ".worktrees", "escape"), 403],
    [join(canonicalHome, "missing-dir"), 404],
    [join(canonicalHome, "file.txt"), 400],
    ["relative/path", 400],
    [`${canonicalHome}\0`, 400],
    [join(canonicalHome, "file.txt", "child"), 403],
  ];
  for (const [cwd, expected] of cwdCases) {
    const response = await preview({ kind: "bot", home, cwd, bot: "alpha" });
    const text = await response.text();
    const acceptable = expected === 403 ? [400, 403] : expected === 404 ? [400, 403, 404] : [400, 403];
    assert.ok(acceptable.includes(response.status), `cwd ${JSON.stringify(cwd)} -> ${response.status} ${text}`);
  }

  for (const body of [
    { kind: "bot", home, cwd: home, bot: "ghost" },
    { kind: "team", home, cwd: home, team: "ghost" },
    { kind: "bot", home, cwd: home, bot: "alpha", launch: "missing" },
    { kind: "bot", home, cwd: home, bot: "alpha", mode: "rw" },
    { kind: "team", home, cwd: home, team: "readers", mode: "rw" },
  ]) {
    const response = await preview(body);
    const text = await response.text();
    assert.ok([400, 403].includes(response.status), `${JSON.stringify(body)} -> ${response.status} ${text}`);
  }
  assert.equal((await preview({ kind: "bot", home, cwd: home, bot: "alpha", mode: "rw" })).status, 403);
  assert.equal((await preview({ kind: "team", home, cwd: home, team: "readers", mode: "rw" })).status, 403);
  assert.equal(calls.length, 0, "validation failures must not invoke the CLI executor");
  assert.equal(controller.clientCount(), 0);

  const allowed = await preview({ kind: "bot", home, cwd: worktree, bot: "alpha", mode: "ro", launch: "nightly" });
  assert.equal(allowed.status, 502, "valid worktree + narrowing reaches the stub executor");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].cwd, worktree);
});

test("preview and launch produce exact CLI argv, sanitized env and isolated bot/team task variants", async t => {
  const { home } = fixture(t);
  mkdirSync(join(home, ".worktrees", "feature-b"), { recursive: true });
  writeLaunches(home, { launches: { nightly: { cli: "pi", env: { API_TOKEN: "cfg-secret-qq" } } } });
  const commands: LaunchCommand[] = [];
  const { info, refreshes } = await startServer(t, {
    home,
    env: {
      PATH: process.env.PATH,
      KEEP_ME: "visible",
      BOTS_BOARD_URL: "http://evil.example",
      BOTS_BOARD_TOKEN: "board-secret-zz",
      HC_TERMINAL_ID: "t-parent",
      HC_SCOPE: "scope-secret",
      HERDR_BOTS_HOME: "/somewhere/else",
    },
    catalogExecutor: standardCatalog(),
    launchExecutor: command => {
      const recorded = { ...command, args: [...command.args] };
      commands.push(recorded);
      const isRun = command.args[0] === "run" || command.args[1] === "run";
      if (!isRun) return { status: 0, stderr: "", stdout: planOutput(command.args) };
      const hasTask = command.args.includes("--task");
      const isTeam = command.args[0] === "team";
      return {
        status: 0,
        stderr: "",
        stdout: receiptOutput(command.args, {
          target: isTeam ? "t9911" : "t9901",
          watcher: hasTask ? (isTeam ? "t9912" : "t9902") : null,
          ...(isTeam ? { team: "crew", runId: "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d" } : {}),
        }),
      };
    },
  });
  const canonicalHome = realpathSync(home);
  const worktree = join(canonicalHome, ".worktrees", "feature-b");

  const combos = [
    { kind: "bot", targetKey: "bot", target: "alpha", cwd: canonicalHome, task: false },
    { kind: "bot", targetKey: "bot", target: "beta", cwd: worktree, task: true },
    { kind: "team", targetKey: "team", target: "crew", cwd: canonicalHome, task: false },
    { kind: "team", targetKey: "team", target: "crew", cwd: worktree, task: true },
  ] as const;

  for (const combo of combos) {
    const baseArgs = combo.kind === "bot"
      ? ["--home", canonicalHome, "--cwd", combo.cwd, "--bg"]
      : ["--home", canonicalHome, "--cwd", combo.cwd, "--bg"];
    const body = {
      kind: combo.kind,
      home,
      cwd: combo.cwd,
      [combo.targetKey]: combo.target,
      ...(combo.task ? { task: "check receipt" } : {}),
    };
    const preview = await postLaunch(info, "/api/launch/preview", body);
    const previewText = await preview.text();
    assert.equal(preview.status, 200, previewText);
    for (const secret of ["secret-value-xx", "API_TOKEN", "/secret", "secret warning"]) {
      assert.equal(previewText.includes(secret), false, `preview must not echo ${secret}`);
    }
    const summary = JSON.parse(previewText) as Record<string, unknown>;
    assert.equal(summary.ok, true);
    assert.equal(summary.cli, "pi");
    assert.equal(summary.model, "model-x");
    assert.equal(summary.mode, combo.target === "alpha" ? "ro" : "rw");
    assert.equal(summary.trust, "always");
    assert.equal(summary.cwd, combo.cwd);
    assert.equal(summary.kind, combo.kind);
    if (combo.kind === "team") {
      assert.equal(summary.team, "crew");
      assert.equal(summary.role, "lead");
    } else {
      assert.equal(summary.team, null);
    }

    const previewArgs = combo.kind === "bot"
      ? ["resolve", combo.target]
      : ["team", "resolve", combo.target];
    const expectedArgs = combo.task
      ? [...previewArgs, ...baseArgs, "--async", "--task", "check receipt", "--json"]
      : [...previewArgs, ...baseArgs, "--json"];
    const previewCall = commands[commands.length - 1];
    assert.deepEqual(previewCall.args, expectedArgs);
    assert.equal(previewCall.home, home);
    assert.equal(previewCall.cwd, combo.cwd);
    assert.equal(previewCall.entry, join(PACKAGE_ROOT, "dist", "entry.js"));
    assert.ok(previewCall.timeoutMs > 0);
    assert.equal(previewCall.env.BOTS_BOARD_URL, info.url);
    assert.equal(previewCall.env.KEEP_ME, "visible");
    assert.equal(previewCall.env.PATH, process.env.PATH);
    for (const key of Object.keys(previewCall.env)) {
      assert.equal(/^(?:HC_|HERDR_BOTS_)/i.test(key), false, `env leaked ${key}`);
      if (/^BOTS_/i.test(key)) assert.equal(key, "BOTS_BOARD_URL");
    }
    assert.equal(JSON.stringify(previewCall.env).includes("board-secret-zz"), false);
    assert.equal(JSON.stringify(previewCall.env).includes("evil.example"), false);
    assert.equal(JSON.stringify(previewCall.env).includes("cfg-secret-qq"), false);

    const launch = await postLaunch(info, "/api/launch", body);
    const launchText = await launch.text();
    assert.equal(launch.status, 200, launchText);
    const receipt = JSON.parse(launchText) as Record<string, any>;
    assert.equal(receipt.ok, true);
    assert.equal(receipt.terminal, combo.kind === "team" ? "t9911" : "t9901");
    assert.equal(receipt.name, "auto-name");
    assert.equal(receipt.mode, combo.target === "alpha" ? "ro" : "rw");
    assert.equal(receipt.cwd, combo.cwd);
    assert.equal(receipt.launch.cli, "pi");
    assert.equal(receipt.launch.model, "model-x");
    if (combo.kind === "team") {
      assert.equal(receipt.team, "crew");
      assert.match(String(receipt.runId), /^[0-9a-f-]{36}$/);
    } else {
      assert.equal(Object.hasOwn(receipt, "team"), false);
      assert.equal(Object.hasOwn(receipt, "runId"), false);
    }
    if (combo.task) {
      assert.equal(receipt.watcher, combo.kind === "team" ? "t9912" : "t9902");
      assert.notEqual(receipt.watcher, receipt.terminal);
    } else {
      assert.equal(Object.hasOwn(receipt, "watcher"), false);
    }
    for (const secret of ["board-secret-zz", "scope-secret", "cfg-secret-qq"]) {
      assert.equal(launchText.includes(secret), false, `receipt must not echo ${secret}`);
    }

    const runArgs = combo.kind === "bot"
      ? ["run", combo.target]
      : ["team", "run", combo.target];
    const expectedRunArgs = combo.task
      ? [...runArgs, ...baseArgs, "--async", "--task", "check receipt", "--json"]
      : [...runArgs, ...baseArgs, "--json"];
    assert.deepEqual(commands[commands.length - 1].args, expectedRunArgs);
  }
  assert.equal(commands.length, 8);
  assert.equal(refreshes.filter(reason => reason === "launch").length, 4, "each successful launch refreshes terminals once");
});

test("preview/launch pass advanced options in the exact CLI argv and expose only safe summary fields", async t => {
  const { home } = fixture(t);
  writeLaunches(home, { launches: { nightly: { cli: "pi" } } });
  const commands: LaunchCommand[] = [];
  const { info } = await startServer(t, {
    home,
    catalogExecutor: standardCatalog(),
    launchExecutor: command => {
      commands.push({ ...command, args: [...command.args] });
      return { status: 0, stderr: "", stdout: command.args[0] === "resolve" ? planOutput(command.args) : receiptOutput(command.args, { target: "t9950", watcher: null }) };
    },
  });
  const body = {
    kind: "bot",
    home,
    cwd: realpathSync(home),
    bot: "beta",
    mode: "ro",
    launch: "nightly",
    scope: "receipt",
    name: "ql-advanced",
    task: "finish the report",
  };
  const response = await postLaunch(info, "/api/launch/preview", body);
  assert.equal(response.status, 200);
  const summary = await response.json() as Record<string, unknown>;
  assert.equal(summary.name, "ql-advanced");
  assert.equal(summary.scope, "receipt");
  assert.equal(summary.launchPreset, "nightly");
  assert.equal(summary.matchedBy, "name");
  assert.equal(summary.provider, "pi-provider");
  assert.ok(!("env" in summary));

  assert.deepEqual(commands[0].args, [
    "resolve", "beta", "--home", home, "--cwd", realpathSync(home), "--bg",
    "--async", "--task", "finish the report", "--mode", "ro", "--launch", "nightly",
    "--scope", "receipt", "--name", "ql-advanced", "--json",
  ]);
  const launch = await postLaunch(info, "/api/launch", body);
  assert.equal(launch.status, 200);
  assert.deepEqual(commands[1].args, [
    "run", "beta", "--home", home, "--cwd", realpathSync(home), "--bg",
    "--async", "--task", "finish the report", "--mode", "ro", "--launch", "nightly",
    "--scope", "receipt", "--name", "ql-advanced", "--json",
  ]);
});

test("quick launch task-id binding validates the task store and forwards --task-id to the CLI", async t => {
  const { home } = fixture(t);
  const canonical = realpathSync(home);
  const task = createTaskRecord({
    home,
    id: "task-bind-1",
    title: "Bind worker",
    prompt: "Do the work",
    workspace: canonical,
    cwd: canonical,
    status: "working",
    owner: { name: "alpha", workspace: canonical, session: "per-task" },
    route: "direct",
    source: "board",
  });
  const doneBase = createTaskRecord({
    home,
    id: "task-done-1",
    title: "Finished task",
    workspace: canonical,
    cwd: canonical,
    status: "working",
    owner: { name: "alpha", workspace: canonical, session: "per-task" },
    route: "direct",
    source: "board",
  });
  const now = new Date().toISOString();
  const doneTask = writeTask(home, {
    ...doneBase,
    status: "done",
    doneAt: now,
    updatedAt: now,
    timeline: [
      ...doneBase.timeline,
      { id: "ev-done-1", taskId: doneBase.id, at: now, kind: "done", epoch: 1, name: "alpha" },
    ],
  });
  const commands: LaunchCommand[] = [];
  const { info } = await startServer(t, {
    home,
    catalogExecutor: standardCatalog(),
    launchExecutor: command => {
      commands.push({ ...command, args: [...command.args] });
      return {
        status: 0,
        stderr: "",
        stdout: command.args[0] === "resolve"
          ? planOutput(command.args)
          : receiptOutput(command.args, { target: "t9950", watcher: null }),
      };
    },
  });
  const body = { kind: "bot", home, cwd: canonical, bot: "beta", taskId: task.id, task: "bind this worker" };
  const preview = await postLaunch(info, "/api/launch/preview", body);
  const previewText = await preview.text();
  assert.equal(preview.status, 200, previewText);
  const summary = JSON.parse(previewText) as Record<string, unknown>;
  assert.equal(summary.taskId, task.id);
  assert.deepEqual(commands[0].args, [
    "resolve", "beta", "--home", home, "--cwd", canonical, "--bg",
    "--async", "--task", "bind this worker", "--task-id", task.id, "--json",
  ]);
  const launch = await postLaunch(info, "/api/launch", body);
  const launchText = await launch.text();
  assert.equal(launch.status, 200, launchText);
  assert.deepEqual(commands[1].args, [
    "run", "beta", "--home", home, "--cwd", canonical, "--bg",
    "--async", "--task", "bind this worker", "--task-id", task.id, "--json",
  ]);

  const missing = await postLaunch(info, "/api/launch/preview", { ...body, taskId: "task-missing-1" });
  assert.equal(missing.status, 404);
  const done = await postLaunch(info, "/api/launch/preview", { ...body, taskId: doneTask.id });
  assert.equal(done.status, 409);
  const doneRun = await postLaunch(info, "/api/launch", { ...body, taskId: doneTask.id });
  assert.equal(doneRun.status, 409);
  assert.equal(commands.length, 2, "invalid task bindings never reach the CLI executor");
});

test("executor failures return sanitized errors without refreshing terminals", async t => {
  const { home } = fixture(t);
  const { info, refreshes } = await startServer(t, {
    home,
    catalogExecutor: standardCatalog(),
    launchExecutor: () => ({ status: 1, stdout: "", stderr: "failed with api-secret-7f9a /secret/path" }),
  });
  const body = { kind: "bot", home, cwd: realpathSync(home), bot: "alpha" };
  for (const path of ["/api/launch/preview", "/api/launch"]) {
    const response = await postLaunch(info, path, body);
    const text = await response.text();
    assert.equal(response.status, 502);
    assert.equal(text.includes("api-secret-7f9a"), false);
    assert.equal(text.includes("/secret/path"), false);
    assert.match(text, /failed/);
  }
  assert.equal(refreshes.filter(reason => reason === "launch").length, 0);

  const { info: badInfo } = await startServer(t, {
    home,
    catalogExecutor: standardCatalog(),
    launchExecutor: command => ({
      status: 0,
      stderr: "",
      stdout: command.args[0] === "resolve" ? "not json" : JSON.stringify({ ok: true, name: "x" }),
    }),
  });
  assert.equal((await postLaunch(badInfo, "/api/launch/preview", body)).status, 502);
  const badReceipt = await postLaunch(badInfo, "/api/launch", body);
  assert.equal(badReceipt.status, 502);
  assert.match(await badReceipt.text(), /invalid launch receipt/);
});

test("launch service source keeps shell disabled and CLI entry from the package", () => {
  const service = readFileSync(join(BOTS_SOURCE, "launch-service.ts"), "utf8");
  const routes = readFileSync(join(BOTS_SOURCE, "routes-launch.ts"), "utf8");
  assert.match(service, /execFile\(process\.execPath,\s*\[command\.entry,\s*\.\.\.command\.args\]/);
  assert.match(service, /shell:\s*false/);
  assert.match(routes, /entry:\s*cliEntryPath\(\)/);
  assert.equal(/\bexec\b|\bspawn\b|shell:\s*true/.test(service.replace(/execFile/g, "")), false);
});

test("pure launch parsers enforce trees and never surface credentials", () => {
  const parsed = parseQuickLaunchBody({ kind: "bot", home: "/ws", cwd: "/ws", bot: "alpha" });
  assert.equal(parsed.ok, true);
  assert.equal(parseQuickLaunchBody({ kind: "team", home: "/ws", cwd: "/ws", bot: "alpha" }).ok, false);
  assert.equal(parseQuickLaunchBody({ kind: "bot", home: "/ws", cwd: "/ws", bot: "alpha", taskId: "task-1" }).ok, true);
  const args = buildLaunchCliArgs(
    { kind: "team", home: "/ws", cwd: "/ws/sub", target: "crew", task: "t", taskId: "task-1" },
    "launch",
  );
  assert.deepEqual(args, [
    "team", "run", "crew", "--home", "/ws", "--cwd", "/ws/sub", "--bg",
    "--async", "--task", "t", "--task-id", "task-1", "--json",
  ]);
  const env = buildLaunchEnv({ PATH: "/bin", BOTS_X: "1", HC_Y: "2", HERDR_BOTS_HOME: "/z" }, "http://board");
  assert.deepEqual(env, { PATH: "/bin", BOTS_BOARD_URL: "http://board" });
  assert.equal(parseLaunchPreview("{}"), null);
  assert.equal(parseLaunchReceipt(JSON.stringify({ ok: true })), null);
  const receipt = parseLaunchReceipt(JSON.stringify({
    ok: true, target: "t7", watcher: null, name: "n", mode: "ro", cwd: "/ws",
    launch: { cli: "pi", provider: null, model: null, thinking: null },
    childEnvVars: { SECRET: "never" },
  }));
  assert.ok(receipt);
  assert.equal(JSON.stringify(receipt).includes("never"), false);
  assert.equal("watcher" in receipt, false);
});

test("default executor launches packaged CLI via fake hc and returns actual terminal ids", async t => {
  const { root, home } = fixture(t);
  const work = join(home, "work");
  mkdirSync(work, { recursive: true });
  initBot("helper", { homeOpts: home, callerCwd: home, local: true, mode: "rw", spawn: "allowed", description: "Helper" });
  initBot("reader", { homeOpts: home, callerCwd: home, local: true, mode: "ro", spawn: "forbidden", description: "Reader" });
  writeTeam(home, "crew", {
    description: "Crew team",
    leader: "lead",
    roles: { lead: { bot: "helper", spawn: ["worker"] }, worker: { bot: "reader" } },
  });
  writeLaunches(home, {
    defaults: { launch: { cli: "pi" } },
    launches: { nightly: { cli: "pi" } },
  });
  const fake = installFakeHc(root);
  const baseEnv = { ...process.env };
  for (const key of Object.keys(baseEnv)) {
    if (/^(?:BOTS_|HC_|HERDR_BOTS_)/i.test(key)) delete baseEnv[key];
  }
  const env = fake.env({ ...baseEnv, FAKE_HC_RUN_SKIP_EXEC: "1" });
  const { info, refreshes } = await startServer(t, { home, env });
  const cleanupIds: string[] = [];
  t.after(() => {
    for (const id of cleanupIds) {
      spawnSync(process.execPath, [fake.scriptPath, "kill", id], { env, encoding: "utf8", timeout: 8000 });
      spawnSync(process.execPath, [fake.scriptPath, "rm", id], { env, encoding: "utf8", timeout: 8000 });
    }
  });

  const botLaunch = await postLaunch(info, "/api/launch", {
    kind: "bot", home, cwd: work, bot: "helper", name: "ql-bot-real",
  });
  const botText = await botLaunch.text();
  assert.equal(botLaunch.status, 200, botText);
  const botReceipt = JSON.parse(botText) as Record<string, any>;
  cleanupIds.push(String(botReceipt.terminal));
  assert.equal(botReceipt.name, "ql-bot-real");
  assert.equal(botReceipt.mode, "rw");
  assert.equal(botReceipt.cwd, work);
  assert.match(String(botReceipt.terminal), /^t9\d+$/);
  assert.equal(Object.hasOwn(botReceipt, "watcher"), false);

  const state = fake.readState() as { terminals: Array<Record<string, any>> };
  const botTerminal = state.terminals.find(terminal => terminal.address === botReceipt.terminal);
  assert.ok(botTerminal, `missing launched terminal ${botReceipt.terminal}`);
  assert.equal(botTerminal.name, "ql-bot-real");
  assert.equal(botTerminal.labels.bot, "helper");
  assert.equal(botTerminal.labels.mode, "rw");
  assert.ok(botTerminal.argv.includes(`BOTS_BOARD_URL=${info.url}`), String(botTerminal.argv));

  const teamLaunch = await postLaunch(info, "/api/launch", {
    kind: "team", home, cwd: work, team: "crew", name: "ql-team-task", task: "check receipt", scope: "receipt",
  });
  const teamText = await teamLaunch.text();
  assert.equal(teamLaunch.status, 200, teamText);
  const teamReceipt = JSON.parse(teamText) as Record<string, any>;
  cleanupIds.push(String(teamReceipt.terminal));
  if (teamReceipt.watcher) cleanupIds.push(String(teamReceipt.watcher));
  assert.equal(teamReceipt.team, "crew");
  assert.match(String(teamReceipt.runId), /^[0-9a-f-]{36}$/);
  assert.equal(teamReceipt.name, "ql-team-task");
  assert.match(String(teamReceipt.terminal), /^t9\d+$/);
  assert.match(String(teamReceipt.watcher), /^t9\d+$/);
  assert.notEqual(teamReceipt.watcher, teamReceipt.terminal);

  const after = fake.readState() as { terminals: Array<Record<string, any>> };
  const teamTerminal = after.terminals.find(terminal => terminal.address === teamReceipt.terminal);
  assert.ok(teamTerminal);
  assert.equal(teamTerminal.labels.team, "crew");
  assert.equal(teamTerminal.labels.run, teamReceipt.runId);
  const watcherTerminal = after.terminals.find(terminal => terminal.address === teamReceipt.watcher);
  assert.ok(watcherTerminal);
  assert.equal(watcherTerminal.labels.kind, "watcher");
  assert.equal(watcherTerminal.labels.target, teamReceipt.terminal);
  assert.ok(refreshes.filter(reason => reason === "launch").length >= 2);

  const task = createTaskRecord({
    home,
    id: "task-board-worker",
    title: "Bind board worker",
    prompt: "Execute the delegated slice",
    workspace: work,
    cwd: work,
    status: "working",
    owner: { name: "helper", workspace: work, session: "per-task", terminalId: "t9977" },
    route: "direct",
    source: "board",
  });
  const workerLaunch = await postLaunch(info, "/api/launch", {
    kind: "bot", home, cwd: work, bot: "helper", taskId: task.id, task: "execute the delegated slice",
  });
  const workerText = await workerLaunch.text();
  assert.equal(workerLaunch.status, 200, workerText);
  const workerReceipt = JSON.parse(workerText) as Record<string, any>;
  cleanupIds.push(String(workerReceipt.terminal));
  if (workerReceipt.watcher) cleanupIds.push(String(workerReceipt.watcher));
  const bound = readTask(home, task.id);
  const workers = bound.roles.filter(role => role.role === "worker");
  assert.equal(workers.length, 1, "quick launch with --task-id binds a task worker");
  const worker = workers[0] as Record<string, any>;
  assert.equal(worker.kind, "bot");
  assert.equal(worker.name, "helper");
  assert.equal(worker.ownerEpoch, 1);
  assert.equal(worker.status, "running");
  assert.equal(worker.terminalId, workerReceipt.terminal);
  assert.equal(worker.reportToTerminalId, "t9977");

  const preview = await postLaunch(info, "/api/launch/preview", {
    kind: "team", home, cwd: work, team: "crew", launch: "nightly",
  });
  assert.equal(preview.status, 200);
  const summary = await preview.json() as Record<string, unknown>;
  assert.equal(summary.ok, true);
  assert.equal(summary.kind, "team");
  assert.equal(summary.team, "crew");
  assert.equal(summary.mode, "rw");
  assert.equal(summary.cwd, work);
  assert.ok(typeof summary.trust === "string" && summary.trust.length > 0);
  assert.equal(summary.cli, "pi");
});

test("quick launch allows running a workspace bot in another registered workspace cwd while blocking unregistered paths", async t => {
  const { root, home } = fixture(t);
  const peer = join(root, "peer-workspace");
  const peerSub = join(peer, "packages", "web");
  const outside = join(root, "unregistered-dir");
  mkdirSync(join(peer, ".herdr-bots"), { recursive: true });
  mkdirSync(peerSub, { recursive: true });
  mkdirSync(outside, { recursive: true });
  const commands: LaunchCommand[] = [];
  const { info } = await startServer(t, {
    home,
    catalogExecutor: standardCatalog(),
    launchExecutor: command => {
      commands.push({ ...command, args: [...command.args] });
      return { status: 0, stderr: "", stdout: planOutput(command.args) };
    },
  });
  const reg = await fetch(`${info.url}/api/workspaces/register`, {
    method: "POST",
    headers: { Authorization: `Bearer ${info.token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ home: peer }),
  });
  assert.equal(reg.status, 200);

  const okCross = await postLaunch(info, "/api/launch/preview", {
    kind: "bot", home, cwd: peerSub, bot: "alpha",
  });
  assert.equal(okCross.status, 200, await okCross.clone().text());
  const summary = await okCross.json() as Record<string, unknown>;
  assert.equal(summary.cwd, realpathSync(peerSub));
  assert.equal(commands.at(-1)?.home, home);
  assert.equal(commands.at(-1)?.cwd, realpathSync(peerSub));

  const rejectedOutside = await postLaunch(info, "/api/launch/preview", {
    kind: "bot", home, cwd: outside, bot: "alpha",
  });
  assert.equal(rejectedOutside.status, 403);
  assert.match(await rejectedOutside.text(), /escapes workspace root/);
});
