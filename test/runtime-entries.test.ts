import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { buildLaunchPlan as buildBoardPlan } from "@herdr-bots/board/runner";
import { boardLogPreloadUrl, hcBackgroundArgs } from "@herdr-bots/board/lifecycle";
import { buildTaskLaunchCommand } from "@herdr-bots/board/runner/owner-launch";
import { collectWorkspaceCatalog } from "@herdr-bots/board/runner/catalog";
import { readBoardAsset } from "@herdr-bots/board/server/assets";
import { tryDeliverBoardItem } from "@herdr-bots/collab/delivery";
import { createBoardItem, saveBoardAnswers } from "@herdr-bots/collab/asks";
import { runtimeEntries, withRuntimeEntries } from "@herdr-bots/board/config";
import { AdapterRegistry, runtimeEntries as coreEntries, withRuntimeEntries as withCoreEntries } from "@herdr-bots/bots/config";
import { buildLaunchPlan, materializeRuntimeCli, runtimeCliBinDir, setupHome } from "@herdr-bots/bots/runner";
import { resolveBotsPaths } from "@herdr-bots/bots/workspace";
import { renderManual } from "@herdr-bots/cli/skill-manual";
import { installFakeHc } from "./support/fake-hc.mjs";

const root = join(import.meta.dirname, "..");

test("Board background forwards API options to the selected Board entry", () => {
  const boardEntry = join(root, "web service", "board.mjs");
  const args = withRuntimeEntries({ ...runtimeEntries(), boardEntry }, () =>
    hcBackgroundArgs({
      home: root, host: "127.0.0.1", port: 22345, publicUrl: null,
      apiOnly: true, allowOrigin: "https://ui.example", env: {},
    }));
  assert.deepEqual(args.slice(args.indexOf("--") + 1), [
    process.execPath, "--import", boardLogPreloadUrl(), boardEntry, "start", "--home", root,
    "--host", "127.0.0.1", "--port", "22345",
    "--public-url", "", "--internal-serve", "--api-only", "--allow-origin", "https://ui.example",
  ]);
});

test("concurrent catalogs use the caller's Bots entry and handlers use its Board entry", async () => {
  const original = runtimeEntries();
  await Promise.all(["a", "b"].map(async name => {
    const botsEntry = join(root, name, "bots.mjs");
    const boardEntry = join(root, name, "board.mjs");
    await withRuntimeEntries({ ...original, botsEntry, boardEntry }, async () => {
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
      assert.deepEqual(calls, [botsEntry, botsEntry]);
      assert.equal(task.entry, boardEntry);
      assert.deepEqual(task.args.slice(0, 3), ["task", "run", "example"]);
    });
  }));
  assert.equal(runtimeEntries(), original);
});

test("Ask delivery runs the injected Board holder against fake hc", t => {
  const home = mkdtempSync(join(tmpdir(), "hb-holder-"));
  t.after(() => rmSync(home, { force: true, recursive: true }));
  const fake = installFakeHc(home);
  fake.update(state => state.terminals.push({ address: "t42", state: "live", status: "idle" }));
  const boardEntry = join(home, "custom holder.mjs");
  const marker = join(home, "argv.json");
  const cli = new URL("../skills/herdr-bots/scripts/board.mjs", import.meta.url);
  writeFileSync(boardEntry, `
    import { writeFileSync } from "node:fs";
    writeFileSync(${JSON.stringify(marker)}, JSON.stringify(process.argv.slice(2)));
    await import(${JSON.stringify(cli.href)});
  `);
  const item = createBoardItem({ home, title: "Example", replyTo: "t42" });
  saveBoardAnswers(home, item.id, {});
  const result = withRuntimeEntries({ ...runtimeEntries(), boardEntry }, () =>
    tryDeliverBoardItem(home, item.id, {
      env: fake.env(), waitMs: 5000, entry: runtimeEntries().boardEntry,
    }));
  assert.equal(result.delivery.status, "delivered");
  assert.deepEqual(JSON.parse(readFileSync(marker, "utf8")), ["--internal-terminal-deliver", home, result.delivery.id]);
});

test("runtime shim and internal launch environment both use the selected Bots entry", async t => {
  const home = mkdtempSync(join(tmpdir(), "hb-shim-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const { localConfigFile } = setupHome({ homeDir: home, withImplementer: true });
  writeFileSync(localConfigFile, JSON.stringify({ defaults: { launch: { cli: "pi", env: { EXAMPLE: "test" } } } }));
  const botsEntry = join(home, "scripts", "bots.mjs");
  await withCoreEntries({ ...coreEntries(), botsEntry }, async () => {
    const plan = await buildLaunchPlan("implementer", { homeOpts: home, callerCwd: home, bg: true });
    assert.ok(plan.hcCommand);
    const args = plan.hcCommand.args;
    const index = args.indexOf("--internal-launch-env");
    assert.ok(index > 0);
    assert.equal(args[index - 1], botsEntry);
    const bin = runtimeCliBinDir(home);
    assert.equal(bin, join(home, ".herdr-bots", "runtime", "bin-core"));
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
    const plan = await buildBoardPlan("implementer", { homeOpts: home, callerCwd: home, board: false });
    assert.equal(plan.cliCommand.args[0], assetsRoot);
    assert.ok(plan.cliCommand.args[1].includes("Custom rule."));
    assert.ok(plan.cliCommand.args[1].includes(rules));
  });
});

test("full manual references follow the trusted local layout", () => {
  const referencesDir = join(root, "custom guides");
  const manual = withCoreEntries({ ...coreEntries(), referencesDir }, () => renderManual());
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
  const plan = JSON.parse(run("resolve", "implementer", "--bg", "--json"));
  const args: string[] = plan.hcCommand.args;
  assert.equal(args[args.indexOf("--internal-launch-env") - 1], entry);
  assert.ok(plan.cliCommand.context.skillPaths.includes(join(scripts, "assets", "bots-cli")));
  assert.ok(run("--skill", "--all").includes(pathToFileURL(join(skill, "references", "install-and-setup.md")).href));
});
