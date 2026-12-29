import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { resolveBoardConfig, loadConfig } from "../dist/config/local-config.js";
import { resolveBoardSettings } from "../dist/config/board-config.js";
import { createBoardServer, type BoardServerController } from "../dist/board/server/index.js";
import { setupHome } from "../dist/runner/index.js";
import { PACKAGE_ROOT } from "../dist/workspace/paths.js";
import { installFakeHc } from "./support/fake-hc.mjs";
import { createOfflineUi, sleep, waitFor } from "./support/offline-ui-harness.mjs";

const BIN = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "bots.mjs");

interface WorkspaceEntry {
  path: string;
  name: string;
  host: boolean;
  valid: boolean;
  isDefault: boolean;
}

interface WorkspacesPayload {
  hostHome: string;
  workspaces: string[];
  defaultWorkspace: string;
  defaultWorkspaceSource: "host" | "config" | "board";
  defaultWorkspaceError?: string | null;
  entries: WorkspaceEntry[];
}

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "hb-workspace-registry-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, "home");
  setupHome({ homeDir: home });
  const second = join(root, "second");
  mkdirSync(second, { recursive: true });
  writeFileSync(join(second, "keep.txt"), "do not touch\n");
  const third = join(root, "third");
  mkdirSync(third, { recursive: true });
  writeFileSync(join(third, "keep.txt"), "third file\n");
  const meta = join(home, ".herdr-bots");
  const config = join(meta, "config.local.jsonc");
  return { root, home, meta, config, second, third };
}

function cleanEnv(base: NodeJS.ProcessEnv = process.env, path?: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base };
  const isolatedBoardPort = base.BOTS_BOARD_PORT;
  for (const key of Object.keys(env)) {
    if (/^BOTS_/i.test(key) || key === "HERDR_BOTS_HOME" || /^HC_/i.test(key)) delete env[key];
  }
  if (isolatedBoardPort) env.BOTS_BOARD_PORT = isolatedBoardPort;
  if (path !== undefined) env.PATH = path;
  return env;
}

async function startServer(t: TestContext, options: Parameters<typeof createBoardServer>[0]) {
  const controller = createBoardServer({ host: "127.0.0.1", port: 0, hcEnabled: false, ...options });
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
  let parsed: Record<string, unknown> = {};
  try { parsed = JSON.parse(text) as Record<string, unknown>; } catch { parsed = { error: text }; }
  return { status: response.status, json: parsed };
}

async function readWorkspaces(info: { url: string; token: string }) {
  const response = await callJson(info, "/api/workspaces");
  assert.equal(response.status, 200, JSON.stringify(response.json));
  return response.json as unknown as WorkspacesPayload;
}

function runCli(args: string[], cwd: string, env: NodeJS.ProcessEnv) {
  return spawnSync(process.execPath, [BIN, ...args], { cwd, env, encoding: "utf8", timeout: 25000 });
}

test("board.defaultWorkspace config merges layers, resolves relative paths and validates shape", t => {
  const { root, home, meta } = fixture(t);
  const second = join(home, "second");
  const third = join(home, "third");
  mkdirSync(second, { recursive: true });
  mkdirSync(third, { recursive: true });
  const config = join(meta, "config.local.jsonc");
  const base = join(meta, "base.jsonc");
  writeFileSync(base, JSON.stringify({
    board: { host: "127.0.0.1", port: 4321, defaultWorkspace: "../second" },
  }));
  writeFileSync(config, JSON.stringify({
    extends: "./base.jsonc",
    board: { defaultWorkspace: "../third" },
  }));
  assert.equal(resolveBoardConfig(loadConfig(home)).defaultWorkspace, third);
  const settings = resolveBoardSettings({ home, env: {} });
  assert.equal(settings.defaultWorkspace, third);
  assert.equal(settings.port, 4321);

  writeFileSync(config, JSON.stringify({ extends: "./base.jsonc", board: { defaultWorkspace: null } }));
  assert.equal(resolveBoardConfig(loadConfig(home)).defaultWorkspace, null);
  assert.equal(resolveBoardSettings({ home, env: {} }).defaultWorkspace, null);

  writeFileSync(config, JSON.stringify({ extends: "./base.jsonc" }));
  assert.equal(resolveBoardConfig(loadConfig(home)).defaultWorkspace, second);

  // No board config leaves the optional field absent so existing settings shape stays unchanged.
  writeFileSync(config, JSON.stringify({ defaults: { launch: { cli: "pi" } } }));
  assert.equal("defaultWorkspace" in resolveBoardSettings({ home, env: {} }), false);
  assert.equal(resolveBoardConfig(loadConfig(home)).defaultWorkspace, undefined);

  for (const invalid of [
    '{"board":{"defaultWorkspace":true}}',
    '{"board":{"defaultWorkspace":1}}',
    '{"board":{"defaultWorkspace":[]}}',
    '{"board":{"defaultWorkspace":""}}',
    '{"board":{"defaultWorkspace":"   "}}',
    '{"board":{"defaultWorkspace":" /tmp/x"}}',
    '{"board":{"defaultWorkspace":"/tmp/x\\n"}}',
    '{"board":{"defaultWorkspace":"/tmp/\\u0000x"}}',
    '{"board":{"__proto__":{"defaultWorkspace":"/tmp/x"}}}',
  ]) {
    writeFileSync(config, invalid);
    assert.throws(() => loadConfig(home), /Invalid config.*board/, invalid);
  }
  const schema = JSON.parse(readFileSync(join(PACKAGE_ROOT, "assets/schemas/config.schema.json"), "utf8"));
  assert.equal(schema.properties.board.properties.defaultWorkspace.anyOf[0].type, "string");
  assert.equal(schema.properties.board.properties.defaultWorkspace.anyOf[1].type, "null");
  assert.ok(root && home);
});

test("workspace registry API registers, switches, persists, cleans stale entries and preserves files", async t => {
  const { root, home, second, third } = fixture(t);
  const { controller, info } = await startServer(t, { home, env: cleanEnv(process.env) });
  let payload = await readWorkspaces(info);
  assert.equal(payload.hostHome, home);
  assert.deepEqual(payload.workspaces, [home]);
  assert.equal(payload.defaultWorkspace, home);
  assert.equal(payload.defaultWorkspaceSource, "host");
  assert.equal(payload.defaultWorkspaceError, null);
  assert.deepEqual(payload.entries, [{ path: home, name: "home", host: true, valid: true, isDefault: true }]);

  const missing = join(root, "missing");
  const notDirectory = join(second, "keep.txt");
  for (const [body, status, pattern] of [
    [{}, 400, /workspace path|non-empty/i],
    [{ home: "" }, 400, /non-empty|workspace path/i],
    [{ home: "   " }, 400, /non-empty|workspace path/i],
    [{ home: 42 }, 400, /non-empty|workspace path/i],
    [{ home: `${root}\u0000bad` }, 400, /path|NUL/i],
    [{ home: missing }, 400, /not found/i],
    [{ home: notDirectory }, 400, /not a directory/i],
  ] as const) {
    const response = await callJson(info, "/api/workspaces/register", { method: "POST", body });
    assert.equal(response.status, status, `${JSON.stringify(body)} -> ${JSON.stringify(response.json)}`);
    assert.match(String(response.json.error), pattern);
  }
  payload = await readWorkspaces(info);
  assert.deepEqual(payload.workspaces, [home]);
  assert.equal(payload.defaultWorkspace, home);

  // Registering a real workspace only changes registry state and never touches user files.
  const registered = await callJson(info, "/api/workspaces/register", { method: "POST", body: { home: second } });
  assert.equal(registered.status, 200);
  assert.equal(registered.json.added, true);
  assert.equal(registered.json.defaultWorkspace, home);
  assert.ok((registered.json.workspaces as string[]).includes(second));
  payload = await readWorkspaces(info);
  assert.ok(payload.workspaces.includes(second));
  assert.deepEqual(payload.entries.find(entry => entry.path === second), {
    path: second, name: "second", host: false, valid: true, isDefault: false,
  });
  assert.equal(readFileSync(join(second, "keep.txt"), "utf8"), "do not touch\n");

  // Symlink aliases resolve to the same canonical registration.
  const alias = join(root, "second-alias");
  symlinkSync(second, alias);
  const duplicate = await callJson(info, "/api/workspaces/register", { method: "POST", body: { home: alias } });
  assert.equal(duplicate.status, 200);
  assert.equal(duplicate.json.added, false);
  payload = await readWorkspaces(info);
  assert.equal(payload.workspaces.filter(entry => entry === second).length, 1);

  // Default switching rejects unregistered or illegal targets without corrupting the current boundary.
  for (const [body, status, pattern] of [
    [{}, 400, /non-empty|workspace path/i],
    [{ home: third }, 404, /workspace not registered/i],
    [{ home: join(root, "missing") }, 404, /workspace not registered/i],
  ] as const) {
    const response = await callJson(info, "/api/workspaces/default", { method: "POST", body });
    assert.equal(response.status, status, `${JSON.stringify(body)} -> ${JSON.stringify(response.json)}`);
    assert.match(String(response.json.error), pattern);
  }
  payload = await readWorkspaces(info);
  assert.equal(payload.defaultWorkspace, home);
  assert.equal(payload.defaultWorkspaceSource, "host");

  const switched = await callJson(info, "/api/workspaces/default", { method: "POST", body: { home: second } });
  assert.equal(switched.status, 200);
  assert.equal(switched.json.defaultWorkspace, second);
  assert.equal(switched.json.defaultWorkspaceSource, "board");
  payload = await readWorkspaces(info);
  assert.equal(payload.defaultWorkspace, second);
  assert.equal(payload.entries.find(entry => entry.path === second)?.isDefault, true);

  // Persisted default survives a Board restart even without board.defaultWorkspace config.
  await controller.stop();
  const restarted = await startServer(t, { home, env: cleanEnv(process.env) });
  const persisted = await readWorkspaces(restarted.info);
  assert.ok(persisted.workspaces.includes(second));
  assert.equal(persisted.defaultWorkspace, second);
  assert.equal(persisted.defaultWorkspaceSource, "board");

  // Host is always registered and cannot be removed.
  const removeHost = await callJson(restarted.info, "/api/workspaces/remove", { method: "POST", body: { home } });
  assert.equal(removeHost.status, 400);
  assert.match(String(removeHost.json.error), /host workspace cannot be removed/i);
  const removeUnknown = await callJson(restarted.info, "/api/workspaces/remove", { method: "POST", body: { home: third } });
  assert.equal(removeUnknown.status, 404);
  assert.match(String(removeUnknown.json.error), /workspace not registered/i);

  // Removing a stale directory registration cleans the registry entry without deleting anything else.
  assert.equal((await callJson(restarted.info, "/api/workspaces/register", { method: "POST", body: { home: third } })).status, 200);
  assert.equal((await callJson(restarted.info, "/api/workspaces/default", { method: "POST", body: { home: third } })).status, 200);
  rmSync(third, { recursive: true, force: true });
  const stale = await readWorkspaces(restarted.info);
  assert.ok(stale.workspaces.includes(third), "stale registration stays visible so it can be cleaned up");
  assert.equal(stale.defaultWorkspace, home, "missing default falls back to the host boundary");
  assert.match(String(stale.defaultWorkspaceError), /not found|not a directory/i);
  assert.equal(stale.entries.find(entry => entry.path === third)?.valid, false);
  const removedStale = await callJson(restarted.info, "/api/workspaces/remove", { method: "POST", body: { home: third } });
  assert.equal(removedStale.status, 200, JSON.stringify(removedStale.json));
  assert.equal(removedStale.json.removed, third);
  assert.equal(removedStale.json.defaultWorkspace, home);
  assert.equal(removedStale.json.defaultWorkspaceError, null);
  payload = await readWorkspaces(restarted.info);
  assert.equal(payload.workspaces.includes(third), false);

  // Removing the current default resets the effective default to host and keeps user files.
  assert.equal((await callJson(restarted.info, "/api/workspaces/default", { method: "POST", body: { home: second } })).status, 200);
  const removedDefault = await callJson(restarted.info, "/api/workspaces/remove", { method: "POST", body: { home: second } });
  assert.equal(removedDefault.status, 200);
  assert.equal(removedDefault.json.defaultWorkspace, home);
  assert.equal(removedDefault.json.defaultWorkspaceSource, "host");
  assert.equal(readFileSync(join(second, "keep.txt"), "utf8"), "do not touch\n");
  payload = await readWorkspaces(restarted.info);
  assert.deepEqual(payload.workspaces, [home]);

  // Removed workspaces lose catalog, files and launch access while host traversal stays blocked.
  assert.equal((await callJson(restarted.info, `/api/workspace/catalog?home=${encodeURIComponent(second)}`)).status, 404);
  assert.equal((await callJson(restarted.info, `/api/fs/tree?home=${encodeURIComponent(second)}`)).status, 403);
  const launch = await callJson(restarted.info, "/api/launch/preview", {
    method: "POST",
    body: { kind: "bot", home: second, cwd: second, bot: "alpha" },
  });
  assert.equal(launch.status, 404);
  const traversal = await callJson(restarted.info, `/api/fs/file?home=${encodeURIComponent(home)}&path=${encodeURIComponent("../second/keep.txt")}`);
  assert.equal(traversal.status, 403);
});

test("removing a prefix-overlapping workspace keeps the missing default error for the other workspace", async t => {
  const { root, home } = fixture(t);
  const app = join(root, "app");
  const appTwo = join(root, "app2");
  mkdirSync(app, { recursive: true });
  mkdirSync(appTwo, { recursive: true });
  const { info } = await startServer(t, { home, env: cleanEnv(process.env) });
  for (const workspace of [app, appTwo]) {
    const registered = await callJson(info, "/api/workspaces/register", { method: "POST", body: { home: workspace } });
    assert.equal(registered.status, 200, registered.json ? JSON.stringify(registered.json) : "");
  }
  assert.equal((await callJson(info, "/api/workspaces/default", { method: "POST", body: { home: appTwo } })).status, 200);
  rmSync(appTwo, { recursive: true, force: true });
  const stale = await readWorkspaces(info);
  assert.match(String(stale.defaultWorkspaceError), /app2/);

  const removedOverlap = await callJson(info, "/api/workspaces/remove", { method: "POST", body: { home: app } });
  assert.equal(removedOverlap.status, 200);
  assert.equal(removedOverlap.json.defaultReset, false);
  const stillStale = await readWorkspaces(info);
  assert.equal(stillStale.defaultWorkspace, home);
  assert.match(String(stillStale.defaultWorkspaceError), /app2/);

  const removedMissing = await callJson(info, "/api/workspaces/remove", { method: "POST", body: { home: appTwo } });
  assert.equal(removedMissing.status, 200);
  assert.equal(removedMissing.json.defaultReset, true);
  assert.equal(removedMissing.json.defaultWorkspaceError, null);
})

test("personal workspace is only selected explicitly and never used as a silent fallback", async t => {
  const { root, home } = fixture(t);
  const personal = join(root, "personal");
  mkdirSync(join(personal, ".herdr-bots"), { recursive: true });
  const previousHome = process.env.HOME;
  process.env.HOME = personal;
  t.after(() => {
    if (previousHome === undefined) delete process.env.HOME;
    else process.env.HOME = previousHome;
  });
  const missingDefault = join(root, "missing-default");
  const { info } = await startServer(t, {
    home,
    env: cleanEnv(process.env),
    defaultWorkspace: missingDefault,
  });
  let payload = await readWorkspaces(info);
  assert.equal(payload.defaultWorkspace, home);
  assert.equal(payload.defaultWorkspaceSource, "host");
  assert.match(String(payload.defaultWorkspaceError), /missing-default/);
  assert.deepEqual(payload.workspaces, [home]);
  assert.ok(!payload.workspaces.includes(personal), "personal workspace must not be a fallback");
  assert.ok(!payload.workspaces.some(path => path.includes(".herdr-bots")), "meta directory must not become a workspace");

  const invalid = await callJson(info, "/api/workspaces/register", { method: "POST", body: { home: join(root, "nope") } });
  assert.equal(invalid.status, 400);
  payload = await readWorkspaces(info);
  assert.deepEqual(payload.workspaces, [home]);

  // Explicit personal workspace selection normalizes ~/.herdr-bots to the personal workspace root.
  const explicit = await callJson(info, "/api/workspaces/register", { method: "POST", body: { home: join(personal, ".herdr-bots") } });
  assert.equal(explicit.status, 200, JSON.stringify(explicit.json));
  payload = await readWorkspaces(info);
  assert.ok(payload.workspaces.includes(personal));
  assert.equal(payload.defaultWorkspace, home);
  const chosen = await callJson(info, "/api/workspaces/default", { method: "POST", body: { home: personal } });
  assert.equal(chosen.status, 200, JSON.stringify(chosen.json));
  assert.equal(chosen.json.defaultWorkspace, personal);
});

test("packaged CLI starts with board.defaultWorkspace and status mirrors API changes", async t => {
  const { root, home, second, config } = fixture(t);
  writeFileSync(config, JSON.stringify({
    board: { host: "127.0.0.1", port: 0, defaultWorkspace: second },
    defaults: { launch: { cli: "pi" } },
  }));
  const fake = installFakeHc(root);
  const env = fake.env(cleanEnv(process.env));
  try {
    const started = await new Promise<{ status: number | null; stdout: string; stderr: string }>((resolvePromise) => {
      const child = spawn(process.execPath, [BIN, "board", "start", "--home", home, "--bg", "--json"], {
        cwd: home, env, stdio: ["ignore", "pipe", "pipe"],
      });
      let stdout = "";
      let stderr = "";
      child.stdout.on("data", chunk => { stdout += chunk; });
      child.stderr.on("data", chunk => { stderr += chunk; });
      child.on("close", status => resolvePromise({ status, stdout, stderr }));
    });
    assert.equal(started.status, 0, started.stderr);
    const report = JSON.parse(started.stdout) as Record<string, unknown>;
    assert.equal(report.running, true);
    assert.equal(report.defaultWorkspace, second);
    assert.equal(report.defaultWorkspaceSource, "config");
    assert.ok((report.workspaces as string[]).includes(home));
    assert.ok((report.workspaces as string[]).includes(second));

    const status = runCli(["board", "status", "--home", home, "--json"], home, env);
    assert.equal(status.status, 0, status.stderr);
    const statusReport = JSON.parse(status.stdout) as Record<string, unknown>;
    assert.equal(statusReport.defaultWorkspace, second);
    assert.equal(statusReport.defaultWorkspaceSource, "config");
    assert.ok((statusReport.workspaces as string[]).includes(second));

    const openUrl = new URL(String(report.openUrl));
    const token = openUrl.searchParams.get("token");
    assert.ok(token);
    const mutate = await fetch(`${openUrl.origin}/api/workspaces/default`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ home }),
    });
    assert.equal(mutate.status, 200, await mutate.clone().text());

    const after = runCli(["board", "status", "--home", home, "--json"], home, env);
    assert.equal(after.status, 0, after.stderr);
    const afterReport = JSON.parse(after.stdout) as Record<string, unknown>;
    assert.equal(afterReport.defaultWorkspace, home);
    assert.equal(afterReport.defaultWorkspaceSource, "board");
  } finally {
    runCli(["board", "stop", "--home", home, "--json"], home, env);
  }
});

test("sidebar workspace manager exposes add, set-default and remove controls wired to the API", () => {
  const uiRoot = join(PACKAGE_ROOT, "src", "board-ui");
  const sidebar = readFileSync(join(uiRoot, "widgets", "sidebar", "Sidebar.tsx"), "utf8");
  const app = readFileSync(join(uiRoot, "app", "App.tsx"), "utf8");
  const endpoints = readFileSync(join(uiRoot, "shared", "api", "endpoints.ts"), "utf8");
  const managerPath = join(uiRoot, "features", "workspace-catalog", "WorkspaceRegistryActions.tsx");
  assert.equal(existsSync(managerPath), true, "workspace registry controls must exist");
  const manager = readFileSync(managerPath, "utf8");
  assert.match(sidebar, /WorkspaceRegistryActions/);
  assert.match(sidebar, /defaultWorkspace/);
  assert.match(app, /defaultWorkspace/);
  assert.match(endpoints, /\/api\/workspaces\/register/);
  assert.match(endpoints, /\/api\/workspaces\/remove/);
  assert.match(endpoints, /\/api\/workspaces\/default/);
  for (const marker of ["添加工作区目录", "data-workspace-registry"]) {
    assert.ok(manager.includes(marker), `workspace manager missing ${marker}`);
  }
  for (const marker of ["设默认", "移除", "data-workspace-action=\"default\"", "data-workspace-action=\"remove\""]) {
    assert.ok(sidebar.includes(marker), `sidebar workspace controls missing ${marker}`);
  }
});

test("offline web UI adds, selects, sets default and removes workspaces from the sidebar", async t => {
  const fixture = await createOfflineUi(t);
  const { env, root, work, info } = fixture;
  const workTwo = join(root, "work-two");
  mkdirSync(join(workTwo, ".herdr-bots"), { recursive: true });
  writeFileSync(join(workTwo, "note.txt"), "keep me\n");
  const readSnapshot = async () => {
    const response = await fetch(`${info.url}/api/workspaces`, {
      headers: { Authorization: `Bearer ${info.token}` },
    });
    assert.equal(response.status, 200);
    return await response.json() as WorkspacesPayload;
  };
  await waitFor("initial SSE ready", () => env.sseEvents.some(event => event.type === "ready"));
  env.click(await waitFor("add workspace trigger", () => env.findByAttribute("data-workspace-add", "true")));
  const input = await waitFor("workspace add input", () => env.findByAttribute("aria-label", "添加工作区目录"));
  input.value = workTwo;
  env.fire(input, "input");
  await sleep(20);
  const addButton = env.findByAttribute("data-workspace-registry", "true")
    .querySelectorAll("button").find(button => button.textContent.trim() === "添加");
  assert.ok(addButton);
  env.click(addButton);
  await waitFor("workspace two listed in sidebar", () => env.findByAttribute("data-workspace-nav", workTwo));
  assert.ok((await readSnapshot()).workspaces.includes(workTwo));

  const selectTwo = await waitFor("workspace two selector", () =>
    env.findByAttribute("data-workspace-nav", workTwo));
  env.click(selectTwo);
  const defaultButton = await waitFor("set default action", () =>
    env.findByAttribute("data-workspace-action", "default"));
  env.click(defaultButton);
  await waitFor("default workspace switched", async () => (await readSnapshot()).defaultWorkspace === workTwo);
  await waitFor("default marker shown on workspace two", () => {
    const row = env.findByAttribute("data-workspace-nav", workTwo)?.parentElement;
    return row?.textContent.includes("默认") ? true : null;
  });

  // Invalid directory entry surfaces an actionable error without changing the valid boundary.
  env.click(env.findByAttribute("data-workspace-add", "true"));
  const badInput = await waitFor("add input reopened", () => env.findByAttribute("aria-label", "添加工作区目录"));
  badInput.value = join(root, "missing-workspace");
  env.fire(badInput, "input");
  await sleep(20);
  const badAdd = env.findByAttribute("data-workspace-registry", "true")
    .querySelectorAll("button").find(button => button.textContent.trim() === "添加");
  assert.ok(badAdd);
  env.click(badAdd);
  await waitFor("invalid workspace error", () => env.findByRole("alert")?.textContent.includes("not found"));
  assert.equal((await readSnapshot()).defaultWorkspace, workTwo);

  const removeButton = await waitFor("remove workspace action", () =>
    env.findByAttribute("data-workspace-action", "remove"));
  env.click(removeButton);
  await waitFor("workspace two removed from API", async () => !(await readSnapshot()).workspaces.includes(workTwo));
  await waitFor("default reset to host after removal", async () => (await readSnapshot()).defaultWorkspace === work);
  assert.equal(readFileSync(join(workTwo, "note.txt"), "utf8"), "keep me\n");
  await waitFor("removed workspace leaves sidebar", () => env.findByAttribute("data-workspace-nav", workTwo) === null);
  assert.ok(env.findByAttribute("data-workspace-nav", work));
});

test("workspace browse API and tree dialog list subdirectories with badges and optional set-default", async t => {
  const fixture = await createOfflineUi(t);
  const { env, root, info } = fixture;
  const browseRoot = join(root, "projects-dir");
  const repoA = join(browseRoot, "alpha-repo");
  const repoB = join(browseRoot, "beta-plain");
  const hiddenDir = join(browseRoot, ".secret-dir");
  mkdirSync(join(repoA, ".herdr-bots"), { recursive: true });
  mkdirSync(join(repoA, ".git"), { recursive: true });
  mkdirSync(join(repoA, "nested"), { recursive: true });
  mkdirSync(repoB, { recursive: true });
  mkdirSync(hiddenDir, { recursive: true });

  const browseRes = await fetch(`${info.url}/api/workspaces/browse?path=${encodeURIComponent(browseRoot)}`, {
    headers: { Authorization: `Bearer ${info.token}` },
  });
  assert.equal(browseRes.status, 200);
  const payload = await browseRes.json() as {
    path: string;
    entries: Array<{ name: string; path: string; hasHerdrBots: boolean; hasGit: boolean; registered: boolean; hasChildren: boolean }>;
  };
  assert.equal(payload.path, browseRoot);
  assert.deepEqual(payload.entries.map(entry => entry.name), ["alpha-repo", "beta-plain"]);
  assert.equal(payload.entries[0].hasHerdrBots, true);
  assert.equal(payload.entries[0].hasGit, true);
  assert.equal(payload.entries[0].hasChildren, true);
  assert.equal(payload.entries[1].hasHerdrBots, false);

  const hiddenRes = await fetch(`${info.url}/api/workspaces/browse?path=${encodeURIComponent(browseRoot)}&hidden=1`, {
    headers: { Authorization: `Bearer ${info.token}` },
  });
  assert.equal(hiddenRes.status, 200);
  const hiddenPayload = await hiddenRes.json() as { entries: Array<{ name: string }> };
  assert.ok(hiddenPayload.entries.some(entry => entry.name === ".secret-dir"));

  const missingRes = await fetch(`${info.url}/api/workspaces/browse?path=${encodeURIComponent(join(root, "no-such-dir"))}`, {
    headers: { Authorization: `Bearer ${info.token}` },
  });
  assert.equal(missingRes.status, 404);

  await waitFor("initial SSE ready", () => env.sseEvents.some(event => event.type === "ready"));
  env.click(await waitFor("add workspace button", () => env.findByAttribute("data-workspace-add", "true")));
  const modal = await waitFor("add workspace modal", () => env.findByAttribute("data-workspace-add-modal", "true"));
  const input = await waitFor("path input", () => env.findByAttribute("aria-label", "添加工作区目录"));
  await waitFor("initial browse loaded", () => env.findByAttribute("data-workspace-browse-roots", "true"));
  input.value = browseRoot;
  env.fire(input, "input");
  await sleep(20);
  const locateBtn = modal.querySelectorAll("button").find(btn => btn.textContent.trim() === "定位");
  assert.ok(locateBtn);
  env.click(locateBtn);
  const alphaRow = await waitFor("alpha-repo tree row", () => env.findByAttribute("data-workspace-browse-row", repoA));
  assert.match(alphaRow.textContent, /\.herdr-bots/);
  assert.match(alphaRow.textContent, /git/);
  env.click(alphaRow);
  await sleep(20);
  const setDefaultBox = env.findByAttribute("data-workspace-add-default", "true") as HTMLInputElement;
  setDefaultBox.checked = true;
  env.fire(setDefaultBox, "change", { bubbles: true });
  await sleep(20);
  env.click(env.findByAttribute("data-workspace-add-submit", "true")!);
  await waitFor("add workspace modal closed", () => env.findByAttribute("data-workspace-add-modal", "true") === null);
  await waitFor("alpha-repo added to sidebar", () => env.findByAttribute("data-workspace-nav", repoA));
  const wsSnap = await fetch(`${info.url}/api/workspaces`, {
    headers: { Authorization: `Bearer ${info.token}` },
  }).then(r => r.json()) as WorkspacesPayload;
  assert.equal(wsSnap.defaultWorkspace, repoA);
});
