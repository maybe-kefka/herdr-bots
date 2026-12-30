import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { readJsoncFile } from "@herdr-bots/bots/workspace";
import { initBot, setupHome } from "@herdr-bots/bots/runner";
import { initBot as initFull, setupHome as setupFull } from "@herdr-bots/board/runner";

const root = join(import.meta.dirname, "..");
const standalone = join(root, "skills/herdr-bots/scripts/bots.mjs");
const board = join(root, "skills/herdr-bots/scripts/board.mjs");

function workspace(t: TestContext) {
  const home = mkdtempSync(join(tmpdir(), "hb-setup-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  return home;
}

function cli(entry: string, cwd: string, ...args: string[]) {
  return execFileSync(process.execPath, [entry, ...args], { cwd, encoding: "utf8", timeout: 10000 });
}

test("standalone setup installs editor hints for the supported settings and tool context", t => {
  const home = workspace(t);
  const setup = JSON.parse(cli(standalone, home, "setup", "--with-implementer", "--json"));
  const schemas = join(setup.metaDir, "runtime", "schemas");
  const read = (file: string) => readFileSync(join(schemas, file), "utf8");
  const config = JSON.parse(read("config.schema.json"));
  assert.ok(config.definitions.settings.properties.launch);
  assert.ok(config.definitions.botSettings.properties.spawn);
  assert.deepEqual(JSON.parse(read("bot.schema.json")).properties.taskHandler.required, ["session", "capabilities"]);
  for (const file of readdirSync(schemas)) {
    assert.doesNotMatch(read(file), /board|看板|bots (?:task|ask|inbox|artifact)\b|router|supervisor/i, file);
  }
  const toolDir = join(setup.botsDir, "implementer", "tools");
  mkdirSync(toolDir, { recursive: true });
  writeFileSync(join(toolDir, "context.mjs"), `export default {
    description: "Report context fields", inputSchema: { type: "object" }, run: (_, ctx) => Object.keys(ctx).sort()
  };`);
  const { data } = JSON.parse(cli(standalone, home, "tools", "run", "context", "--bot", "implementer", "--json"));
  const types = readFileSync(setup.toolTypesFile, "utf8");
  const context = types.match(/interface ToolContext\s*\{([^}]*)\}/)?.[1] ?? "";
  assert.deepEqual([...context.matchAll(/^\s*(\w+)\??:/gm)].map(match => match[1]).sort(), data);
  assert.doesNotMatch(types, /board/i);
});

test("standalone setup and init offer only assignment templates through the library and CLI", t => {
  const home = workspace(t);
  const options = { homeDir: home, withRouter: true, withSupervisor: true, withCoordinator: true };
  const result = setupHome(options);
  assert.deepEqual(readdirSync(result.botsDir), ["coordinator"]);
  assert.ok(!("createdRouter" in result) && !("createdSupervisor" in result));
  const output = cli(standalone, home, "setup", "--with-implementer", "--with-inspector");
  assert.match(output, /Created implementer bot/);
  assert.doesNotMatch(output, /handler|router|supervisor/i);
  assert.deepEqual(readdirSync(result.botsDir).sort(), ["coordinator", "implementer", "inspector"]);
  for (const template of ["router", "supervisor", "../templates/router"]) {
    assert.throws(() => initBot("other", { homeOpts: home, callerCwd: home, template }),
      /Unknown bot template .*Available templates: coordinator, implementer, inspector/);
    const init = spawnSync(process.execPath, [standalone, "init", "other", "--template", template], {
      cwd: home, encoding: "utf8", timeout: 10000,
    });
    assert.equal(init.status, 1);
    assert.match(init.stderr, /Available templates: coordinator, implementer, inspector/);
  }
  for (const command of ["setup", "init"]) {
    assert.doesNotMatch(cli(standalone, home, command, "--help"), /handler|supervisor|router/i);
  }
  cli(standalone, home, "init", "other", "--template", "inspector");
});

test("the Board runner and packaged Board entry restore the full editor assets and preserve workspace files", t => {
  const home = workspace(t);
  const options = { homeDir: home, withCoordinator: true };
  const setup = setupHome(options);
  const instructions = join(setup.botsDir, "coordinator", "AGENTS.md");
  writeFileSync(instructions, "Local instructions");
  writeFileSync(setup.localConfigFile, JSON.stringify({ defaults: { trust: "never" } }));
  function checkFullAssets() {
    for (const path of ["schemas/config.schema.json", "schemas/bot.schema.json", "types/tool.d.ts"]) {
      assert.equal(readFileSync(join(setup.metaDir, "runtime", path), "utf8"), readFileSync(join(root, "assets", path), "utf8"));
    }
  }
  assert.equal(setupFull({ ...options, withRouter: true }).createdRouter, true);
  checkFullAssets();
  initFull("assistant", { template: "supervisor", callerCwd: home, homeOpts: home });
  assert.equal(setupHome(options).createdCoordinator, false);
  assert.doesNotMatch(readFileSync(setup.toolTypesFile, "utf8"), /boardUrl/);
  const output = cli(board, home, "setup", "--with-supervisor", "--with-router", "--with-coordinator");
  assert.match(output, /Created supervisor handler:/);
  assert.doesNotMatch(output, /Created router|Created coordinator/);
  checkFullAssets();
  cli(board, home, "init", "triage", "--template", "router");
  const triage = readJsoncFile<{ taskHandler: { session: string } }>(join(setup.botsDir, "triage", "bot.jsonc"));
  assert.equal(triage.taskHandler.session, "per-task");
  assert.equal(readFileSync(instructions, "utf8"), "Local instructions");
  assert.equal(JSON.parse(readFileSync(setup.localConfigFile, "utf8")).defaults.trust, "never");
});
