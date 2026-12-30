import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { PACKAGE_ROOT } from "../dist/workspace/paths.js";
import { readJsoncFile } from "../dist/workspace/jsonc.js";

const BIN = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "bots.mjs");
const TEMPLATES = ["router", "supervisor", "coordinator", "implementer", "inspector"] as const;

function run(args: string[], cwd: string) {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of Object.keys(env)) {
    if (/^(?:BOTS_|HC_|HERDR_BOTS_)/.test(key)) delete env[key];
  }
  return spawnSync(process.execPath, [BIN, ...args], { cwd, env, encoding: "utf8", timeout: 20000 });
}

function temp(t: TestContext, prefix = "hb-templates-") {
  const root = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

function manifest(path: string): Record<string, any> {
  return readJsoncFile<Record<string, any>>(path);
}

test("exactly five built-in templates exist, console is removed and manifests match Batch 1", () => {
  const dir = join(PACKAGE_ROOT, "assets", "templates");
  assert.deepEqual(readdirSync(dir).sort(), [...TEMPLATES].sort());
  assert.equal(existsSync(join(dir, "console")), false);
  for (const name of TEMPLATES) {
    assert.equal(manifest(join(dir, name, "bot.jsonc")).name, undefined);
    assert.ok(readFileSync(join(dir, name, "AGENTS.md"), "utf8").trim().length > 20);
  }
  const router = manifest(join(dir, "router", "bot.jsonc"));
  assert.equal(router.mode, "ro");
  assert.equal(router.spawn, false);
  assert.deepEqual(router.taskHandler, { session: "per-task", capabilities: ["routing"] });
  const supervisor = manifest(join(dir, "supervisor", "bot.jsonc"));
  assert.equal(supervisor.mode, "rw");
  assert.equal(supervisor.spawn, "self");
  assert.deepEqual(supervisor.taskHandler, {
    session: "resident", capabilities: ["delivery", "coordination", "review"],
  });
  const coordinator = manifest(join(dir, "coordinator", "bot.jsonc"));
  assert.equal(coordinator.mode, "rw");
  assert.equal(coordinator.spawn, "self");
  assert.equal("taskHandler" in coordinator, false);
  const implementer = manifest(join(dir, "implementer", "bot.jsonc"));
  assert.equal(implementer.mode, "rw");
  assert.equal(implementer.spawn, false);
  assert.equal("taskHandler" in implementer, false);
  const inspector = manifest(join(dir, "inspector", "bot.jsonc"));
  assert.equal(inspector.mode, "ro");
  assert.equal(inspector.spawn, false);
  assert.equal(inspector.includeBotsSkill, false);
  assert.deepEqual(inspector.excludeTools, ["edit", "write", "subagent"]);
  assert.equal("taskHandler" in inspector, false);
});

test("repository bots are migrated to the new spawn syntax", () => {
  const bots = join(PACKAGE_ROOT, ".herdr-bots", "bots");
  const expected: Record<string, unknown> = {
    supervisor: "self",
    coordinator: "self",
    curator: false,
    implementer: false,
    researcher: "self",
    designer: false,
    editor: false,
    matt: false,
    inspector: false,
    router: false,
  };
  for (const [name, spawn] of Object.entries(expected)) {
    assert.equal(manifest(join(bots, name, "bot.jsonc")).spawn, spawn, name);
  }
});

test("standalone assignment bots resolve with their advertised duties and permissions", t => {
  const root = temp(t);
  for (const [name, mode, spawn, duty] of [
    ["coordinator", "rw", "self", /one assignment.*team leader/i],
    ["implementer", "rw", false, /scoped work.*verify/i],
    ["inspector", "ro", false, /independent.*review.*read-only/i],
  ] as const) {
    const home = join(root, name);
    const setup = run(["setup", "--home", home, `--with-${name}`], root);
    assert.equal(setup.status, 0, setup.stderr);
    const bots = join(home, ".herdr-bots", "bots");
    assert.deepEqual(readdirSync(bots), [name]);
    assert.equal(readFileSync(join(bots, name, "AGENTS.md"), "utf8"),
      readFileSync(join(PACKAGE_ROOT, "assets", "templates", name, "AGENTS.md"), "utf8"));
    const preview = run(["resolve", name, "--home", home, "--no-board", "--json"], home);
    assert.equal(preview.status, 0, preview.stderr);
    const plan = JSON.parse(preview.stdout);
    assert.match(plan.bot.description, duty);
    assert.doesNotMatch(plan.bot.description, /engineering|code|software|project/i);
    assert.equal(plan.mode, mode);
    assert.equal(plan.bot.spawn, spawn);
    assert.equal(plan.sessionProfile.canSpawn, spawn === "self");
    if (name === "inspector") {
      assert.equal(plan.bot.includeBotsSkill, false);
      assert.deepEqual(plan.bot.excludeTools, ["edit", "write", "subagent"]);
      assert.equal(plan.skills.some((skill: { name: string }) => skill.name === "bots-cli"), false);
    }
  }
});

test("setup flags install all five templates and reject removed --with-console", t => {
  const root = temp(t);
  const home = join(root, "ws");
  const setup = run([
    "setup", "--home", home, "--json",
    "--with-router", "--with-supervisor", "--with-coordinator",
    "--with-implementer", "--with-inspector",
  ], root);
  assert.equal(setup.status, 0, setup.stderr);
  const payload = JSON.parse(setup.stdout);
  for (const field of ["createdRouter", "createdSupervisor", "createdCoordinator", "createdImplementer", "createdInspector"]) {
    assert.equal(payload[field], true, field);
  }
  assert.equal("createdConsole" in payload, false);
  for (const name of TEMPLATES) {
    assert.equal(existsSync(join(home, ".herdr-bots", "bots", name, "bot.jsonc")), true, name);
  }
  assert.deepEqual(readdirSync(join(home, ".herdr-bots", "bots")).sort(), [...TEMPLATES].sort());
  const second = JSON.parse(run(["setup", "--home", home, "--json", "--with-implementer"], root).stdout);
  assert.equal(second.createdImplementer, false);
  const removed = run(["setup", "--home", home, "--with-console", "--json"], root);
  assert.equal(removed.status, 1);
  assert.match(removed.stderr, /unknown option '--with-console'/);
  const help = run(["setup", "--help"], root);
  for (const flag of ["--with-router", "--with-supervisor", "--with-coordinator", "--with-implementer", "--with-inspector"]) {
    assert.ok(help.stdout.includes(flag), flag);
  }
  assert.equal(help.stdout.includes("--with-console"), false);
});

test("init templates and --spawn policies parse new syntax and reject legacy values", t => {
  const root = temp(t);
  const home = join(root, "ws");
  run(["setup", "--home", home, "--json"], root);
  const init = (...args: string[]) => run(["init", ...args, "--home", home], home);
  for (const template of TEMPLATES) {
    const name = `tpl-${template}`;
    const res = init(name, "--template", template);
    assert.equal(res.status, 0, `${template}: ${res.stderr}`);
    const config = manifest(join(home, ".herdr-bots", "bots", name, "bot.jsonc"));
    const templateConfig = manifest(join(PACKAGE_ROOT, "assets", "templates", template, "bot.jsonc"));
    assert.deepEqual(config, templateConfig);
  }
  const spawnCases: Array<[string, unknown]> = [
    ["false", false],
    ["true", true],
    ["self", "self"],
    ["global", "global"],
    ["implementer,team:iteration", ["implementer", "team:iteration"]],
  ];
  for (const [index, [raw, expected]] of spawnCases.entries()) {
    const name = `spawn-${index}`;
    const res = init(name, "--spawn", raw);
    assert.equal(res.status, 0, `${raw}: ${res.stderr}`);
    assert.deepEqual(manifest(join(home, ".herdr-bots", "bots", name, "bot.jsonc")).spawn, expected, raw);
  }
  const defaultSpawn = init("spawn-default");
  assert.equal(defaultSpawn.status, 0, defaultSpawn.stderr);
  assert.equal(manifest(join(home, ".herdr-bots", "bots", "spawn-default", "bot.jsonc")).spawn, false);

  for (const [raw, pattern] of [
    ["allowed", /no longer supported/],
    ["forbidden", /no longer supported/],
    ["implementer,implementer", /duplicate spawn target/],
    ["BadName", /invalid bot name/],
    ["", /--spawn expects/],
  ] as const) {
    const res = init(`bad-${Math.random().toString(36).slice(2, 8)}`, "--spawn", raw);
    assert.equal(res.status, 1, raw);
    assert.match(res.stderr, pattern);
  }
  const unknown = init("bad-template", "--template", "console");
  assert.equal(unknown.status, 1);
  assert.match(unknown.stderr, /Unknown bot template "console"/);
  assert.match(unknown.stderr, /router, supervisor, coordinator, implementer, inspector/);

  const listed = run(["ls", "--home", home, "--json"], root);
  assert.equal(listed.status, 0, listed.stderr);
  const rows = JSON.parse(listed.stdout) as Array<{ name: string; spawn: string }>;
  assert.equal(rows.find(row => row.name === "spawn-0")!.spawn, "false");
  assert.equal(rows.find(row => row.name === "spawn-1")!.spawn, "true");
  assert.equal(rows.find(row => row.name === "spawn-2")!.spawn, "self");
  assert.equal(rows.find(row => row.name === "spawn-3")!.spawn, "global");
  assert.equal(rows.find(row => row.name === "spawn-4")!.spawn, "allowlist");
});
