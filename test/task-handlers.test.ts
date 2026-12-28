import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { createBoardServer, type BoardServerController } from "../dist/board/server/index.js";
import { initBot, setupHome } from "../dist/runner/index.js";
import { listBots, listBotsWithErrors } from "../dist/workspace/registry.js";
import { PACKAGE_ROOT } from "../dist/workspace/paths.js";

const BIN = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "bots.mjs");

interface TaskHandlerDeclaration {
  session: "resident" | "per-task";
  capabilities: string[];
}

interface HandlerEntry {
  name: string;
  workspace: string;
  session: "resident" | "per-task";
  capabilities: string[];
  mode: "ro" | "rw";
  description: string;
}

interface HandlersPayload {
  defaultWorkspace: string;
  handlers: HandlerEntry[];
  issues?: Array<{ workspace: string; message: string }>;
}

function cleanEnv(base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base };
  const isolatedBoardPort = base.BOTS_BOARD_PORT;
  for (const key of Object.keys(env)) {
    if (/^BOTS_/i.test(key) || key === "HERDR_BOTS_HOME" || /^HC_/i.test(key)) delete env[key];
  }
  if (isolatedBoardPort) env.BOTS_BOARD_PORT = isolatedBoardPort;
  return env;
}

function runCli(args: string[], cwd: string) {
  return spawnSync(process.execPath, [BIN, ...args], { cwd, env: cleanEnv(), encoding: "utf8", timeout: 20000 });
}

function writeBot(
  home: string, name: string,
  spec: Record<string, unknown>,
) {
  const dir = join(home, ".herdr-bots", "bots", name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "bot.jsonc"), JSON.stringify({ mode: "rw", spawn: "forbidden", ...spec }, null, 2));
  writeFileSync(join(dir, "AGENTS.md"), `# ${name}\n`);
}

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "hb-task-handlers-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, "home");
  const second = join(root, "second");
  setupHome({ homeDir: home });
  setupHome({ homeDir: second });
  return { root, home, second };
}

async function startServer(t: TestContext, options: Parameters<typeof createBoardServer>[0]) {
  const controller: BoardServerController = createBoardServer({
    host: "127.0.0.1", port: 0, hcEnabled: false, ...options,
  });
  const info = await controller.start();
  t.after(async () => { await controller.stop(); });
  return info;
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
  return { status: response.status, json: JSON.parse(text) as Record<string, unknown>, text };
}

test("taskHandler schema and runtime validation stay aligned and reject invalid declarations", t => {
  const { root } = fixture(t);
  const schema = JSON.parse(readFileSync(join(PACKAGE_ROOT, "assets", "schemas", "bot.schema.json"), "utf8"));
  const handler = schema.properties.taskHandler;
  assert.equal(handler.type, "object");
  assert.equal(handler.additionalProperties, false);
  assert.deepEqual([...handler.required].sort(), ["capabilities", "session"]);
  assert.deepEqual(handler.properties.session.enum, ["resident", "per-task"]);
  assert.equal(handler.properties.capabilities.type, "array");
  assert.equal(handler.properties.capabilities.items.type, "string");
  assert.equal(handler.properties.capabilities.uniqueItems, true);

  const home = join(root, "validation");
  setupHome({ homeDir: home });
  writeBot(home, "valid", {
    description: "Valid handler",
    taskHandler: { session: "resident", capabilities: ["software-dev", "code-review", "release"] },
  });
  const loaded = listBots({ homeDir: home });
  assert.equal(loaded.length, 1);
  assert.deepEqual(loaded[0].taskHandler, {
    session: "resident", capabilities: ["software-dev", "code-review", "release"],
  });
  const ls = runCli(["ls", "--home", home, "--json"], home);
  assert.equal(ls.status, 0, ls.stderr);
  const rows = JSON.parse(ls.stdout) as Array<{ name: string; taskHandler?: TaskHandlerDeclaration }>;
  assert.deepEqual(rows[0].taskHandler, {
    session: "resident", capabilities: ["software-dev", "code-review", "release"],
  });
  assert.equal("taskHandler" in rows[0], true);

  const invalidCases: unknown[] = [
    { session: "global", capabilities: [] },
    { session: "resident" },
    { session: "resident", capabilities: "software-dev" },
    { session: "resident", capabilities: [1] },
    { session: "resident", capabilities: [""] },
    { session: "resident", capabilities: ["ok", "ok"] },
    { session: "resident", capabilities: [], extra: true },
    true,
  ];
  for (const [index, taskHandler] of invalidCases.entries()) {
    writeFileSync(join(home, ".herdr-bots", "bots", "valid", "bot.jsonc"),
      JSON.stringify({ mode: "rw", spawn: "forbidden", taskHandler }));
    assert.throws(() => listBots({ homeDir: home }), /taskHandler/, `invalid case ${index} must be rejected`);
    const failed = listBotsWithErrors({ homeDir: home });
    assert.equal(failed.bots.length, 0);
    assert.equal(failed.failures.length, 1);
  }
});

test("shared live handler catalog orders the default workspace first and distinguishes same-name handlers", async t => {
  const { home, second } = fixture(t);
  writeBot(home, "plain", { description: "Not a handler" });
  writeBot(home, "router", {
    description: "Home router", mode: "ro",
    taskHandler: { session: "per-task", capabilities: ["routing"] },
  });
  writeBot(home, "supervisor", {
    description: "Home supervisor",
    taskHandler: { session: "resident", capabilities: ["software-dev", "code-review", "release"] },
  });
  writeBot(second, "reviewer", {
    description: "Second reviewer", mode: "ro",
    taskHandler: { session: "resident", capabilities: ["code-review"] },
  });
  writeBot(second, "router", {
    description: "Second router",
    taskHandler: { session: "resident", capabilities: ["routing"] },
  });

  const before = runCli(["task", "handlers", "--home", home, "--json"], home);
  assert.equal(before.status, 0, before.stderr);
  const beforePayload = JSON.parse(before.stdout) as HandlersPayload;
  assert.equal(beforePayload.defaultWorkspace, home);
  assert.deepEqual(beforePayload.handlers.map(entry => `${entry.workspace}:${entry.name}`), [
    `${home}:router`, `${home}:supervisor`,
  ]);

  const info = await startServer(t, { home });
  const registered = await callJson(info, "/api/workspaces/register", { method: "POST", body: { home: second } });
  assert.equal(registered.status, 200, registered.text);

  const api = await callJson(info, "/api/task-handlers");
  assert.equal(api.status, 200, api.text);
  const payload = api.json as unknown as HandlersPayload;
  assert.equal(payload.defaultWorkspace, home);
  assert.deepEqual(payload.handlers.map(entry => `${entry.workspace}:${entry.name}`), [
    `${home}:router`, `${home}:supervisor`, `${second}:reviewer`, `${second}:router`,
  ]);
  const routers = payload.handlers.filter(entry => entry.name === "router");
  assert.equal(routers.length, 2);
  assert.notEqual(routers[0].workspace, routers[1].workspace);
  assert.deepEqual(routers.map(entry => entry.workspace), [home, second]);
  assert.equal(routers[0].description, "Home router");
  assert.equal(routers[1].description, "Second router");

  const cli = runCli(["task", "handlers", "--home", home, "--json"], home);
  assert.equal(cli.status, 0, cli.stderr);
  assert.deepEqual(JSON.parse(cli.stdout), payload);

  const switched = await callJson(info, "/api/workspaces/default", { method: "POST", body: { home: second } });
  assert.equal(switched.status, 200, switched.text);
  const reordered = (await callJson(info, "/api/task-handlers")).json as unknown as HandlersPayload;
  assert.equal(reordered.defaultWorkspace, second);
  assert.deepEqual(reordered.handlers.map(entry => `${entry.workspace}:${entry.name}`), [
    `${second}:reviewer`, `${second}:router`, `${home}:router`, `${home}:supervisor`,
  ]);
  const cliSwitched = runCli(["task", "handlers", "--home", home, "--json"], home);
  assert.equal(cliSwitched.status, 0, cliSwitched.stderr);
  assert.deepEqual(JSON.parse(cliSwitched.stdout), reordered);

  const catalog = await callJson(info, `/api/workspace/catalog?home=${encodeURIComponent(home)}`);
  assert.equal(catalog.status, 200, catalog.text);
  const bots = catalog.json.bots as Array<{ name: string; taskHandler?: TaskHandlerDeclaration }>;
  assert.equal("taskHandler" in bots.find(bot => bot.name === "plain")!, false);
  assert.deepEqual(bots.find(bot => bot.name === "supervisor")!.taskHandler, {
    session: "resident", capabilities: ["software-dev", "code-review", "release"],
  });
});

test("handler catalog skips stale workspaces and rejects invalid declarations", async t => {
  const { root, home, second } = fixture(t);
  writeBot(home, "supervisor", {
    taskHandler: { session: "resident", capabilities: ["software-dev"] },
  });
  writeBot(second, "reviewer", {
    taskHandler: { session: "resident", capabilities: ["code-review"] },
  });
  writeBot(second, "broken", {
    taskHandler: { session: "bogus", capabilities: [] },
  });
  const info = await startServer(t, { home });
  await callJson(info, "/api/workspaces/register", { method: "POST", body: { home: second } });

  const invalidCli = runCli(["task", "handlers", "--home", home, "--json"], home);
  assert.notEqual(invalidCli.status, 0);
  assert.match(invalidCli.stderr, /taskHandler/);

  const api = await callJson(info, "/api/task-handlers");
  assert.equal(api.status, 200, api.text);
  const payload = api.json as unknown as HandlersPayload;
  assert.deepEqual(payload.handlers.map(entry => `${entry.workspace}:${entry.name}`), [
    `${home}:supervisor`, `${second}:reviewer`,
  ]);
  assert.ok(payload.issues?.some(issue => issue.workspace === second && /taskHandler/.test(issue.message)));

  rmSync(second, { recursive: true, force: true });
  const stale = await callJson(info, "/api/task-handlers");
  assert.equal(stale.status, 200, stale.text);
  const stalePayload = stale.json as unknown as HandlersPayload;
  assert.deepEqual(stalePayload.handlers.map(entry => entry.name), ["supervisor"]);
  assert.ok(stalePayload.issues?.some(issue => /not found/i.test(issue.message)));
  assert.equal(existsSync(root), true);
});

test("setup installs supervisor and router templates while preserving console, coordinator and idempotence", t => {
  const { root } = fixture(t);
  const home = join(root, "templates");
  const first = runCli(["setup", "--home", home, "--with-supervisor", "--with-router", "--json"], root);
  assert.equal(first.status, 0, first.stderr);
  const payload = JSON.parse(first.stdout) as Record<string, unknown>;
  assert.equal(payload.createdSupervisor, true);
  assert.equal(payload.createdRouter, true);
  assert.equal("createdConsole" in payload, false);

  const supervisorConfig = JSON.parse(readFileSync(join(home, ".herdr-bots", "bots", "supervisor", "bot.jsonc"), "utf8"));
  assert.equal(supervisorConfig.mode, "rw");
  assert.equal(supervisorConfig.spawn, "allowed");
  assert.deepEqual(supervisorConfig.taskHandler, {
    session: "resident", capabilities: ["software-dev", "code-review", "release"],
  });
  const routerConfig = JSON.parse(readFileSync(join(home, ".herdr-bots", "bots", "router", "bot.jsonc"), "utf8"));
  assert.equal(routerConfig.mode, "ro");
  assert.equal(routerConfig.spawn, "forbidden");
  assert.deepEqual(routerConfig.taskHandler, { session: "per-task", capabilities: ["routing"] });
  const routerAgents = readFileSync(join(home, ".herdr-bots", "bots", "router", "AGENTS.md"), "utf8");
  for (const marker of ["bots task handlers", "bots task handoff", "bots task reply", "detach"]) {
    assert.ok(routerAgents.toLowerCase().includes(marker.toLowerCase()), marker);
  }
  assert.equal(
    readFileSync(join(home, ".herdr-bots", "bots", "supervisor", "AGENTS.md"), "utf8"),
    readFileSync(join(PACKAGE_ROOT, "assets", "templates", "supervisor", "AGENTS.md"), "utf8"),
  );
  assert.equal(
    readFileSync(join(home, ".herdr-bots", "bots", "router", "AGENTS.md"), "utf8"),
    readFileSync(join(PACKAGE_ROOT, "assets", "templates", "router", "AGENTS.md"), "utf8"),
  );

  writeFileSync(join(home, ".herdr-bots", "bots", "router", "AGENTS.md"), "custom router\n");
  const second = runCli(["setup", "--home", home, "--with-supervisor", "--with-router", "--json"], root);
  assert.equal(second.status, 0, second.stderr);
  const secondPayload = JSON.parse(second.stdout) as Record<string, unknown>;
  assert.equal(secondPayload.createdSupervisor, false);
  assert.equal(secondPayload.createdRouter, false);
  assert.equal(readFileSync(join(home, ".herdr-bots", "bots", "router", "AGENTS.md"), "utf8"), "custom router\n");

  const legacy = join(root, "legacy");
  const consoleSetup = runCli(["setup", "--home", legacy, "--with-console", "--json"], root);
  assert.equal(consoleSetup.status, 0, consoleSetup.stderr);
  const consolePayload = JSON.parse(consoleSetup.stdout) as Record<string, unknown>;
  assert.equal(consolePayload.createdConsole, true);
  assert.equal("createdSupervisor" in consolePayload, false);
  assert.equal("createdRouter" in consolePayload, false);
  assert.equal(existsSync(join(legacy, ".herdr-bots", "bots", "console", "bot.jsonc")), true);
  assert.equal(existsSync(join(legacy, ".herdr-bots", "bots", "supervisor")), false);
  assert.equal(existsSync(join(legacy, ".herdr-bots", "bots", "router")), false);

  const coordinator = runCli(["setup", "--home", legacy, "--with-coordinator", "--json"], root);
  assert.equal(coordinator.status, 0, coordinator.stderr);
  assert.equal(JSON.parse(coordinator.stdout).createdCoordinator, true);
  assert.equal(existsSync(join(legacy, ".herdr-bots", "bots", "coordinator", "bot.jsonc")), true);

  const help = runCli(["setup", "--help"], root);
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /--with-supervisor/);
  assert.match(help.stdout, /--with-router/);
});

test("init accepts supervisor and router templates", t => {
  const { root, home } = fixture(t);
  const supervisor = runCli(["init", "lead", "--template", "supervisor", "--home", home], home);
  assert.equal(supervisor.status, 0, supervisor.stderr);
  assert.deepEqual(
    JSON.parse(readFileSync(join(home, ".herdr-bots", "bots", "lead", "bot.jsonc"), "utf8")).taskHandler,
    { session: "resident", capabilities: ["software-dev", "code-review", "release"] },
  );
  const router = runCli(["init", "triage", "--template", "router", "--home", home], home);
  assert.equal(router.status, 0, router.stderr);
  assert.equal(
    JSON.parse(readFileSync(join(home, ".herdr-bots", "bots", "triage", "bot.jsonc"), "utf8")).mode,
    "ro",
  );
  initBot("unused", { homeOpts: home, callerCwd: home });
});
