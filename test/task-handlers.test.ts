import { callJson, record, records } from "./support/board-server.ts";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { createBoardServer, type BoardServerController } from "@herdr-bots/board/server";
import type { TaskHandlerCatalogPayload as HandlersPayload } from "@herdr-bots/protocol/task-handlers";
import { resolveTaskHandler } from "@herdr-bots/collab/task-launch";
import { scanTaskHandlerBots } from "@herdr-bots/board/config";
import { initBot, setupHome } from "@herdr-bots/board/runner";
import { listBots, listBotsWithErrors, PACKAGE_ROOT } from "@herdr-bots/bots/workspace";

const BOTS = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "bots.mjs");
const BIN = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "board.mjs");

function handlerCatalog(value: unknown) {
  const { workspaces, issues } = record(value);
  return {
    workspaces: records(workspaces).map(group => ({
      path: group.path, isDefault: group.isDefault, ownHandlers: records(group.ownHandlers),
      defaultFallbackHandlers: records(group.defaultFallbackHandlers),
    })),
    issues: issues === undefined ? [] : records(issues).map(issue => {
      assert.ok(typeof issue.message === "string");
      return { workspace: issue.workspace, message: issue.message };
    }),
  };
}

interface TaskHandlerDeclaration {
  session: "resident" | "per-task";
  capabilities: string[];
}

function cleanEnv(base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base };
  const isolatedBoardPort = base.BOTS_BOARD_PORT;
  for (const key of Object.keys(env)) {
    if (/^BOTS_/i.test(key) || key === "HERDR_BOTS_HOME" || /^HC_/i.test(key)) delete env[key];
  }
  if (isolatedBoardPort) env.BOTS_BOARD_PORT = isolatedBoardPort;
  // Keep hc discovery from registering temporary fixtures with a host Board.
  env.PATH = "";
  return env;
}

function runCli(args: string[], cwd: string) {
  return spawnSync(process.execPath, [args[0] === "ls" ? BOTS : BIN, ...args], { cwd, env: cleanEnv(), encoding: "utf8", timeout: 20000 });
}

function writeBot(
  home: string, name: string,
  spec: Record<string, unknown>,
) {
  const dir = join(home, ".herdr-bots", "bots", name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "bot.jsonc"), JSON.stringify({ mode: "rw", spawn: false, ...spec }, null, 2));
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
      JSON.stringify({ mode: "rw", spawn: false, taskHandler }));
    assert.throws(() => listBots({ homeDir: home }), /taskHandler/, `invalid case ${index} must be rejected`);
    const failed = listBotsWithErrors({ homeDir: home });
    assert.equal(failed.bots.length, 0);
    assert.equal(failed.failures.length, 1);
  }
});

test("registered workspaces without declarations can borrow every live default handler", async t => {
  const { root, home, second } = fixture(t);
  const bare = join(root, "bare");
  mkdirSync(bare);
  writeBot(second, "plain", { description: "Not a handler" });
  const info = await startServer(t, { home });
  for (const workspace of [second, bare]) {
    const registered = await callJson(info, "/api/workspaces/register", { method: "POST", body: { home: workspace } });
    assert.equal(registered.status, 200, registered.text);
  }
  const empty = await callJson(info, "/api/task-handlers");
  assert.deepEqual(empty.json, {
    defaultWorkspace: home,
    workspaces: [
      { path: home, isDefault: true, ownHandlers: [], defaultFallbackHandlers: [] },
      { path: second, isDefault: false, ownHandlers: [], defaultFallbackHandlers: [] },
      { path: bare, isDefault: false, ownHandlers: [], defaultFallbackHandlers: [] },
    ],
  });

  writeBot(home, "triage", {
    mode: "ro", description: "Assess issues",
    taskHandler: { session: "per-task", capabilities: ["routing", "review"] },
  });
  const triage = {
    name: "triage", workspace: home, origin: "default", mode: "ro", description: "Assess issues",
    session: "per-task", capabilities: ["routing", "review"],
  };
  const updated = await callJson(info, "/api/task-handlers");
  assert.deepEqual(updated.json.workspaces, [
    { path: home, isDefault: true, ownHandlers: [triage], defaultFallbackHandlers: [] },
    { path: second, isDefault: false, ownHandlers: [], defaultFallbackHandlers: [triage] },
    { path: bare, isDefault: false, ownHandlers: [], defaultFallbackHandlers: [triage] },
  ]);
  const text = runCli(["task", "handlers", "--home", home], home);
  assert.equal(text.status, 0, text.stderr);
  assert.ok(text.stdout.includes(`[default] ${home}`));
  for (const workspace of [second, bare]) {
    assert.ok(text.stdout.includes(`${workspace}\n  Own handlers: (none)\n  Default fallback handlers:\n    triage`));
  }
  assert.equal(existsSync(join(bare, ".herdr-bots")), false);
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
  assert.deepEqual(beforePayload.workspaces.map(group => group.path), [home]);
  assert.deepEqual(beforePayload.workspaces[0].ownHandlers.map(entry => entry.name), ["router", "supervisor"]);

  const info = await startServer(t, { home });
  const registered = await callJson(info, "/api/workspaces/register", { method: "POST", body: { home: second } });
  assert.equal(registered.status, 200, registered.text);

  const api = await callJson(info, "/api/task-handlers");
  assert.equal(api.status, 200, api.text);
  const payload = handlerCatalog(api.json);
  assert.equal(api.json.defaultWorkspace, home);
  const [primary, other] = payload.workspaces;
  assert.deepEqual(primary, beforePayload.workspaces[0]);
  assert.equal(other.path, second);
  assert.deepEqual(other.defaultFallbackHandlers, primary.ownHandlers);
  assert.deepEqual(other.ownHandlers.map(entry => entry.name), ["reviewer", "router"]);
  assert.deepEqual(primary.ownHandlers.map(entry => entry.origin), ["default", "default"]);
  assert.deepEqual(other.ownHandlers.map(entry => entry.origin), ["workspace", "workspace"]);
  const routers = payload.workspaces.flatMap(group => group.ownHandlers).filter(entry => entry.name === "router");
  assert.equal(routers.length, 2);
  assert.notEqual(routers[0].workspace, routers[1].workspace);
  assert.deepEqual(routers.map(entry => entry.workspace), [home, second]);
  assert.equal(routers[0].description, "Home router");
  assert.equal(routers[1].description, "Second router");

  const input = { defaultWorkspace: home, workspaces: [second, home, second] };
  assert.throws(() => resolveTaskHandler(input, "router", undefined, scanTaskHandlerBots), /multiple workspaces.*--workspace/);
  assert.deepEqual(resolveTaskHandler(input, "router", second, scanTaskHandlerBots), routers[1]);
  assert.deepEqual(resolveTaskHandler(input, "supervisor", undefined, scanTaskHandlerBots), primary.ownHandlers[1]);
  assert.throws(() => resolveTaskHandler(input, "supervisor", second, scanTaskHandlerBots), /not declared in workspace/);

  const cli = runCli(["task", "handlers", "--home", home, "--json"], home);
  assert.equal(cli.status, 0, cli.stderr);
  assert.deepEqual(JSON.parse(cli.stdout), api.json);

  const switched = await callJson(info, "/api/workspaces/default", { method: "POST", body: { home: second } });
  assert.equal(switched.status, 200, switched.text);
  const updated = await callJson(info, "/api/task-handlers");
  const reordered = handlerCatalog(updated.json);
  assert.equal(updated.json.defaultWorkspace, second);
  assert.deepEqual(reordered.workspaces.map(group => group.path), [second, home]);
  assert.deepEqual(reordered.workspaces[0].defaultFallbackHandlers, []);
  assert.deepEqual(reordered.workspaces[0].ownHandlers, other.ownHandlers.map(entry => ({ ...entry, origin: "default" })));
  assert.deepEqual(reordered.workspaces[1].defaultFallbackHandlers, reordered.workspaces[0].ownHandlers);
  assert.deepEqual(reordered.workspaces[1].ownHandlers, primary.ownHandlers.map(entry => ({ ...entry, origin: "workspace" })));
  const cliSwitched = runCli(["task", "handlers", "--home", home, "--json"], home);
  assert.equal(cliSwitched.status, 0, cliSwitched.stderr);
  assert.deepEqual(JSON.parse(cliSwitched.stdout), updated.json);

  const catalog = await callJson(info, `/api/workspace/catalog?home=${encodeURIComponent(home)}`);
  assert.equal(catalog.status, 200, catalog.text);
  const bots = records(catalog.json.bots);
  assert.equal("taskHandler" in bots.find(bot => bot.name === "plain")!, false);
  assert.deepEqual(bots.find(bot => bot.name === "supervisor")!.taskHandler, {
    session: "resident", capabilities: ["software-dev", "code-review", "release"],
  });
});

test("handler catalog reports stale workspaces and invalid declarations alongside usable handlers", async t => {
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
  assert.equal(invalidCli.status, 0, invalidCli.stderr);

  const api = await callJson(info, "/api/task-handlers");
  assert.equal(api.status, 200, api.text);
  const payload = handlerCatalog(api.json);
  assert.deepEqual(JSON.parse(invalidCli.stdout), api.json);
  assert.deepEqual(payload.workspaces.map(group => group.ownHandlers.map(entry => entry.name)), [["supervisor"], ["reviewer"]]);
  assert.ok(payload.issues.some(issue => issue.workspace === second && /taskHandler/.test(issue.message)));

  rmSync(second, { recursive: true, force: true });
  const stale = await callJson(info, "/api/task-handlers");
  assert.equal(stale.status, 200, stale.text);
  const stalePayload = handlerCatalog(stale.json);
  assert.deepEqual(stalePayload.workspaces.map(group => group.path), [home, second]);
  assert.deepEqual(stalePayload.workspaces.map(group => group.ownHandlers.map(entry => entry.name)), [["supervisor"], []]);
  assert.ok(stalePayload.issues.some(issue => /not found/i.test(issue.message)));
  assert.equal(existsSync(root), true);
});

function installHandler(t: TestContext, name: "router" | "supervisor") {
  const { root } = fixture(t);
  const home = join(root, "standalone");
  const setup = runCli(["setup", "--home", home, `--with-${name}`], root);
  assert.equal(setup.status, 0, setup.stderr);
  const catalog = runCli(["task", "handlers", "--home", home, "--json"], home);
  assert.equal(catalog.status, 0, catalog.stderr);
  const { ownHandlers } = (JSON.parse(catalog.stdout) as HandlersPayload).workspaces[0];
  assert.deepEqual(ownHandlers.map(entry => entry.name), [name]);
  const rules = readFileSync(join(home, ".herdr-bots", "bots", name, "AGENTS.md"), "utf8");
  return { ...ownHandlers[0], rules };
}

test("standalone router offers clarification, handoff and authorized splits", t => {
  const { session, capabilities, mode, description, rules } = installHandler(t, "router");
  assert.equal(session, "per-task");
  assert.deepEqual(capabilities, ["routing"]);
  assert.equal(mode, "ro");
  for (const action of [/clarify/i, /hand off/i, /split/i]) assert.match(description, action);
  assert.match(rules, /board ask.*\[BOARD_REPLY\]/);
  assert.match(rules, /authorized split[\s\S]*board task create .*--parent-task-id <id>/i);
  assert.match(rules, /board task reply --task-id <id> --blocked/);
  assert.match(rules, /detach immediately after a successful handoff/i);
});

test("standalone supervisor handles delivery, coordination and review by Task ID", t => {
  const { session, capabilities, mode, description, rules } = installHandler(t, "supervisor");
  assert.equal(session, "resident");
  assert.deepEqual(capabilities, ["delivery", "coordination", "review"]);
  assert.equal(mode, "rw");
  for (const action of [/deliver/i, /coordinat/i, /review/i]) assert.match(description, action);
  for (const command of ["ask", "task run <bot>", "task team <team>", "task reply"]) {
    assert.ok(rules.includes(`board ${command} --task-id <id>`), command);
  }
  assert.match(rules, /board task handoff <handler> --task-id <id> --workspace \S+ --cwd <targetWorkspace>/);
  assert.match(rules, /workspace rules.*live state/i);
  assert.match(rules, /each Task.*separate/i);
  assert.match(rules, /evidence.*limits/i);
  assert.match(rules, /verify .*deliverables/i);
  assert.match(rules, /leave closing .*to the user/i);
  assert.doesNotMatch(`${description}\n${rules}`, /software|code review|release/i);
});

test("setup preserves customized handler settings and instructions on repeat runs", t => {
  const { root } = fixture(t);
  const home = join(root, "templates");
  const setup = ["setup", "--home", home, "--json", "--with-supervisor", "--with-router",
    "--with-coordinator", "--with-implementer", "--with-inspector"];
  const first = runCli(setup, root);
  assert.equal(first.status, 0, first.stderr);
  const payload = JSON.parse(first.stdout) as Record<string, unknown>;
  assert.equal(payload.createdSupervisor, true);
  assert.equal(payload.createdRouter, true);
  assert.equal("createdConsole" in payload, false);
  assert.equal(payload.createdCoordinator, true);
  assert.equal(payload.createdImplementer, true);
  assert.equal(payload.createdInspector, true);

  const catalog = runCli(["task", "handlers", "--home", home, "--json"], home);
  assert.equal(catalog.status, 0, catalog.stderr);
  const { ownHandlers } = (JSON.parse(catalog.stdout) as HandlersPayload).workspaces[0];
  assert.deepEqual(ownHandlers.map(entry => entry.name).sort(), ["router", "supervisor"]);

  const supervisorConfig = JSON.parse(readFileSync(join(home, ".herdr-bots", "bots", "supervisor", "bot.jsonc"), "utf8"));
  assert.equal(supervisorConfig.mode, "rw");
  assert.equal(supervisorConfig.spawn, "self");
  assert.deepEqual(supervisorConfig.taskHandler, {
    session: "resident", capabilities: ["delivery", "coordination", "review"],
  });
  const routerConfig = JSON.parse(readFileSync(join(home, ".herdr-bots", "bots", "router", "bot.jsonc"), "utf8"));
  assert.equal(routerConfig.mode, "ro");
  assert.equal(routerConfig.spawn, false);
  assert.deepEqual(routerConfig.taskHandler, { session: "per-task", capabilities: ["routing"] });
  const routerAgents = readFileSync(join(home, ".herdr-bots", "bots", "router", "AGENTS.md"), "utf8");
  for (const marker of ["board task handlers", "board task handoff", "board task reply", "detach"]) {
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

  const supervisorPath = join(home, ".herdr-bots", "bots", "supervisor");
  const specialized = JSON.stringify({
    ...supervisorConfig,
    taskHandler: { session: "resident", capabilities: ["software-dev", "code-review", "release"] },
  }, null, 2);
  writeFileSync(join(supervisorPath, "bot.jsonc"), specialized);
  writeFileSync(join(supervisorPath, "AGENTS.md"), "Review release notes.\n");
  writeFileSync(join(home, ".herdr-bots", "bots", "router", "AGENTS.md"), "custom router\n");
  const inspectorRules = join(home, ".herdr-bots", "bots", "inspector", "AGENTS.md");
  writeFileSync(inspectorRules, "Check attendance totals.\n");
  const second = runCli(setup, root);
  assert.equal(second.status, 0, second.stderr);
  const secondPayload = JSON.parse(second.stdout) as Record<string, unknown>;
  assert.equal(secondPayload.createdSupervisor, false);
  assert.equal(secondPayload.createdRouter, false);
  assert.equal(secondPayload.createdInspector, false);
  assert.equal(readFileSync(inspectorRules, "utf8"), "Check attendance totals.\n");
  assert.equal(readFileSync(join(supervisorPath, "bot.jsonc"), "utf8"), specialized);
  assert.equal(readFileSync(join(supervisorPath, "AGENTS.md"), "utf8"), "Review release notes.\n");
  assert.equal(readFileSync(join(home, ".herdr-bots", "bots", "router", "AGENTS.md"), "utf8"), "custom router\n");

  const legacy = join(root, "legacy");
  const consoleSetup = runCli(["setup", "--home", legacy, "--with-console", "--json"], root);
  assert.equal(consoleSetup.status, 1);
  assert.match(consoleSetup.stderr, /unknown option/);
  const implementerSetup = runCli(["setup", "--home", legacy, "--with-implementer", "--json"], root);
  assert.equal(implementerSetup.status, 0, implementerSetup.stderr);
  const implementerPayload = JSON.parse(implementerSetup.stdout) as Record<string, unknown>;
  assert.equal(implementerPayload.createdImplementer, true);
  assert.equal("createdSupervisor" in implementerPayload, false);
  assert.equal("createdRouter" in implementerPayload, false);
  assert.equal(existsSync(join(legacy, ".herdr-bots", "bots", "implementer", "bot.jsonc")), true);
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
  assert.match(help.stdout, /--with-implementer/);
  assert.match(help.stdout, /--with-inspector/);
  assert.doesNotMatch(help.stdout, /--with-console/);
});

test("init accepts supervisor and router templates", t => {
  const { home } = fixture(t);
  const supervisor = runCli(["init", "lead", "--template", "supervisor", "--home", home], home);
  assert.equal(supervisor.status, 0, supervisor.stderr);
  assert.deepEqual(
    JSON.parse(readFileSync(join(home, ".herdr-bots", "bots", "lead", "bot.jsonc"), "utf8")).taskHandler,
    { session: "resident", capabilities: ["delivery", "coordination", "review"] },
  );
  const router = runCli(["init", "triage", "--template", "router", "--home", home], home);
  assert.equal(router.status, 0, router.stderr);
  assert.equal(
    JSON.parse(readFileSync(join(home, ".herdr-bots", "bots", "triage", "bot.jsonc"), "utf8")).mode,
    "ro",
  );
  initBot("unused", { homeOpts: home, callerCwd: home });
});
