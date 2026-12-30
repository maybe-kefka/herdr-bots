import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { hcBackgroundArgs } from "../dist/board/lifecycle/background.js";
import { buildBoardLinkHcArgs } from "../dist/board/lifecycle/board-link.js";
import { readBoardAsset } from "../dist/board/store/assets.js";
import { collectWorkspaceCatalog } from "../dist/board/store/catalog.js";
import { createBoardItem, saveBoardAnswers, tryDeliverBoardItem } from "../dist/board/store/index.js";
import { buildTaskLaunchCommand } from "../dist/board/store/task-launch.js";
import { AdapterRegistry } from "../dist/config/adapter-registry.js";
import { runtimeEntries, withRuntimeEntries } from "../dist/config/runtime-entries.js";
import { buildLaunchPlan, setupHome } from "../dist/runner/index.js";
import { materializeRuntimeCli } from "../dist/runner/prompt.js";
import { runtimeCliBinDir } from "../dist/runner/runtime-cli.js";
import { resolveBotsPaths } from "../dist/workspace/paths.js";
import { renderManual } from "../dist/workspace/skill-manual.js";
import { installFakeHc } from "./support/fake-hc.mjs";

const root = join(import.meta.dirname, "..");

function boardCommands() {
  const start = hcBackgroundArgs(root, "127.0.0.1", 22345, null, false, 1000, {});
  const link = buildBoardLinkHcArgs({
    home: root, hostHome: root, tabId: "t1", sessionId: "test", bot: null, boardUrl: "http://localhost:22345",
  });
  return [start, link].map(args => args.slice(args.indexOf("--") + 2, args.indexOf("--home")));
}

test("Board background and link use the Board entry with its own command prefix", () => {
  const shared = join(root, "dist", "entry.js");
  assert.deepEqual(boardCommands(), [[shared, "board", "start"], [shared, "board", "--internal-link"]]);
  const boardEntry = join(root, "web service", "board.mjs");
  const entries = { ...runtimeEntries(), boardEntry, boardPrefix: undefined };
  assert.deepEqual(withRuntimeEntries(entries, boardCommands), [[boardEntry, "start"], [boardEntry, "--internal-link"]]);
  assert.deepEqual(withRuntimeEntries({ ...entries, boardPrefix: ["web"] }, boardCommands), [
    [boardEntry, "web", "start"], [boardEntry, "web", "--internal-link"],
  ]);
});

test("concurrent catalog and handler launches keep the local caller's Bots entry", async () => {
  const original = runtimeEntries();
  await Promise.all(["a", "b"].map(async name => {
    const botsEntry = join(root, name, "bots.mjs");
    await withRuntimeEntries({ ...original, botsEntry }, async () => {
      const calls: string[] = [];
      await collectWorkspaceCatalog(root, {
        executor(command) {
          calls.push(command.entry);
          return { status: 0, stdout: "[]", stderr: "" };
        },
      });
      const task = buildTaskLaunchCommand({
        task: { id: "task-1", title: "Example", prompt: "Test", scope: "test" }, taskDir: root,
        handler: { workspace: root, name: "example" }, cwd: root,
      });
      assert.deepEqual([...calls, task.entry], [botsEntry, botsEntry, botsEntry]);
    });
  }));
  assert.equal(runtimeEntries(), original);
});

test("Ask delivery runs the injected Bots holder against fake hc", t => {
  const home = mkdtempSync(join(tmpdir(), "hb-holder-"));
  t.after(() => rmSync(home, { force: true, recursive: true }));
  const fake = installFakeHc(home);
  fake.update(state => state.terminals.push({ address: "t42", state: "live", status: "idle" }));
  const botsEntry = join(home, "custom holder.mjs");
  const marker = join(home, "argv.json");
  const cli = new URL("../dist/entry.js", import.meta.url);
  writeFileSync(botsEntry, `
    import { writeFileSync } from "node:fs";
    writeFileSync(${JSON.stringify(marker)}, JSON.stringify(process.argv.slice(2)));
    await import(${JSON.stringify(cli.href)});
  `);
  const item = createBoardItem({ home, title: "Example", replyTo: "t42" });
  saveBoardAnswers(home, item.id, {});
  const result = withRuntimeEntries({ ...runtimeEntries(), botsEntry }, () =>
    tryDeliverBoardItem(home, item.id, { env: fake.env(), waitMs: 5000 }));
  assert.equal(result.delivery.status, "delivered");
  assert.deepEqual(JSON.parse(readFileSync(marker, "utf8")), ["--internal-terminal-deliver", home, result.delivery.id]);
});

test("runtime shim and internal launch environment both use the selected Bots entry", async t => {
  const home = mkdtempSync(join(tmpdir(), "hb-shim-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const { localConfigFile } = setupHome({ homeDir: home, withImplementer: true });
  writeFileSync(localConfigFile, JSON.stringify({ defaults: { launch: { cli: "pi", env: { EXAMPLE: "test" } } } }));
  const botsEntry = join(home, "scripts", "bots.mjs");
  await withRuntimeEntries({ ...runtimeEntries(), botsEntry }, async () => {
    const plan = await buildLaunchPlan("implementer", { homeOpts: home, callerCwd: home, bg: true, board: false });
    assert.ok(plan.hcCommand);
    const args = plan.hcCommand.args;
    const index = args.indexOf("--internal-launch-env");
    assert.ok(index > 0);
    assert.equal(args[index - 1], botsEntry);
    const bin = runtimeCliBinDir(home);
    assert.equal(bin, join(home, ".herdr-bots", "runtime", "bin"));
    materializeRuntimeCli(bin, { platform: "linux" });
    assert.ok(readFileSync(join(bin, "bots"), "utf8").includes(botsEntry));
  });
});

test("workspace assets, session rules, built-in adapters and Board UI use independent roots", async t => {
  const home = mkdtempSync(join(tmpdir(), "hb-assets-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const assetsRoot = join(home, "resources");
  const boardAssetsDir = join(home, "web");
  const adaptersDir = join(home, "plugins");
  cpSync(join(root, "assets"), assetsRoot, { recursive: true });
  writeFileSync(join(assetsRoot, "types", "tool.d.ts"), "// local tool types");
  const rules = join(assetsRoot, "session-rules.md");
  writeFileSync(rules, readFileSync(rules, "utf8").replace("## Responsiveness", "## Responsiveness\nCustom rule."));
  mkdirSync(boardAssetsDir);
  writeFileSync(join(boardAssetsDir, "index.html"), "local UI");
  mkdirSync(adaptersDir);
  writeFileSync(join(adaptersDir, "local.mjs"), `export default {
    name: "local", binary: "example", capabilities: [],
    build: ({assetsDir, sessionRules}) => ({args: [assetsDir, sessionRules]})
  }`);
  const entries = { ...runtimeEntries(), assetsRoot, boardAssetsDir, adaptersDir, adapterExtension: ".mjs" as const };
  await withRuntimeEntries(entries, async () => {
    assert.equal(readBoardAsset("index.html"), "local UI");
    assert.deepEqual(new AdapterRegistry().names, ["local"]);
    const paths = resolveBotsPaths(home);
    assert.equal(paths.botsCliSkillDir, join(assetsRoot, "bots-cli"));
    assert.equal(paths.templatesDir, join(assetsRoot, "templates"));
    const setup = setupHome({ homeDir: home, withImplementer: true });
    assert.equal(readFileSync(setup.toolTypesFile, "utf8"), "// local tool types");
    writeFileSync(setup.localConfigFile, JSON.stringify({ defaults: { launch: { cli: "local" } } }));
    const plan = await buildLaunchPlan("implementer", { homeOpts: home, callerCwd: home, board: false });
    assert.equal(plan.cliCommand.args[0], assetsRoot);
    assert.ok(plan.cliCommand.args[1].includes("Custom rule."));
    assert.ok(plan.cliCommand.args[1].includes(rules));
  });
});

test("full manual references follow the trusted local layout", () => {
  const referencesDir = join(root, "custom guides");
  const manual = withRuntimeEntries({ ...runtimeEntries(), referencesDir }, () => renderManual());
  assert.ok(manual.includes(pathToFileURL(join(referencesDir, "install-and-setup.md")).href));
});

test("a relocated Skill uses its actual entry and sibling assets for a background preview", t => {
  const home = mkdtempSync(join(tmpdir(), "hb-package-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const skill = join(realpathSync(home), "custom skill");
  cpSync(join(root, "skills", "herdr-bots"), skill, { recursive: true });
  const scripts = join(skill, "scripts");
  const entry = join(scripts, "preview.mjs");
  renameSync(join(scripts, "bots.mjs"), entry);
  const run = (...args: string[]) => execFileSync(process.execPath, [entry, ...args], {
    cwd: home, encoding: "utf8", timeout: 10000,
  });
  run("setup", "--with-implementer", "--json");
  writeFileSync(join(home, ".herdr-bots", "config.local.jsonc"),
    JSON.stringify({ defaults: { launch: { cli: "pi", env: { EXAMPLE: "test" } } } }));
  const plan = JSON.parse(run("resolve", "implementer", "--no-board", "--bg", "--json"));
  const args: string[] = plan.hcCommand.args;
  assert.equal(args[args.indexOf("--internal-launch-env") - 1], entry);
  assert.ok(plan.cliCommand.context.skillPaths.includes(join(scripts, "assets", "bots-cli")));
  assert.ok(run("--skill", "--all").includes(pathToFileURL(join(skill, "references", "board.md")).href));
});
