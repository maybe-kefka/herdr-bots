import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { buildLaunchPlan, initBot, runDoctor, setupHome } from "../dist/runner/index.js";
import { loadConfig } from "../dist/config/local-config.js";
import { resolveLaunch } from "../dist/config/launch.js";

function fixture(t: TestContext) {
  const home = mkdtempSync(join(tmpdir(), "hb-unified-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const meta = join(home, ".herdr-bots");
  mkdirSync(meta);
  const config = join(meta, "config.local.jsonc");
  const unrelated = join(meta, "other.jsonc");
  const resolve = () => buildLaunchPlan("helper", { homeOpts: home, cwd: home, board: false });
  return { home, meta, config, unrelated, resolve };
}

test("unified config inherits scopes independently and replaces launches and arrays atomically", async t => {
  const { home, meta, config, unrelated, resolve } = fixture(t);
  setupHome({ homeDir: home });
  assert.ok(!existsSync(unrelated));
  initBot("helper", { homeOpts: home, callerCwd: home });
  const first = join(meta, "first.jsonc");
  const second = join(meta, "second.jsonc");
  writeFileSync(first, JSON.stringify({
    defaults: { context: { cwd: false }, skills: { bot: false }, launch: { cli: "pi", provider: "a", model: "old" } },
    bots: { helper: { skills: { cwd: ["old"] }, launch: { cli: "pi", provider: "b" } } },
  }));
  writeFileSync(second, JSON.stringify({
    defaults: { skills: { cwd: true } },
    bots: { helper: { context: { repo: false }, launch: { cli: "pi", model: "new", fallback: [{ cli: "agy" }] } } },
  }));
  writeFileSync(config, JSON.stringify({
    extends: ["./first.jsonc", "./second.jsonc"], defaults: { context: { repo: true }, launch: { cli: "pi" } }, bots: { helper: { skills: { cwd: ["one"] } } },
  }));
  const p = await resolve();
  assert.equal(p.launch.sourceFile, second);
  assert.equal(p.launch.model, "new");
  assert.equal(p.launch.provider, null);
  assert.deepEqual(p.config.chain, [first, second, config]);
  assert.deepEqual(p.config.skills, { cwd: ["one"], bot: false, repo: true });
  assert.deepEqual(p.config.context, { cwd: false, bot: true, repo: false });
  assert.equal(p.config.sources["skills.bot"].file, first);
  assert.equal(p.config.sources["context.repo"].file, second);
  assert.equal(p.config.sources["skills.cwd"].file, config);
  assert.ok(p.cliCommand.args.includes("--no-context-files"));
  assert.equal(resolveLaunch(loadConfig(home), { botRef: "helper", fallbackIndex: 0 }).cli, "agy");
  assert.equal(resolveLaunch(loadConfig(home)).provider, null);
  writeFileSync(first, '{"extends":"./config.local.jsonc"}');
  await assert.rejects(resolve(), /Circular/);
});

test("setup sets one default launch and leaves unrelated files untouched", async t => {
  const { home, meta, config, unrelated, resolve } = fixture(t);
  writeFileSync(unrelated, '{"notes":"abc"}');
  assert.throws(() => resolveLaunch(loadConfig(home)), /No launch found/);
  setupHome({ homeDir: home, withImplementer: true });
  initBot("helper", { homeOpts: home, callerCwd: home });
  assert.deepEqual(JSON.parse(readFileSync(config, "utf8")), {
    $schema: "./runtime/schemas/config.schema.json", defaults: { launch: { cli: "pi" } },
  });
  assert.deepEqual((await resolve()).config.chain, [config]);
  assert.equal((await resolve()).launch.cli, "pi");
  writeFileSync(unrelated, "invalid JSONC");
  setupHome({ homeDir: home });
  assert.equal(readFileSync(unrelated, "utf8"), "invalid JSONC");
  assert.equal((await runDoctor(home)).checks.find(c => c.name === "config")?.ok, true);
  writeFileSync(config, "{}");
  await assert.rejects(resolve(), /No launch found/);
});

test("config requires scoped defaults and bot launches at every level", async t => {
  const { home, meta, config, resolve } = fixture(t);
  setupHome({ homeDir: home });
  initBot("helper", { homeOpts: home, callerCwd: home });
  for (const [input, field] of [
    [{ context: { bot: false } }, "context"],
    [{ skills: { cwd: false } }, "skills"],
    [{ bots: { helper: { cli: "pi" } } }, "bots.helper.cli"],
  ] as const) {
    for (const name of ["config.local.jsonc", "parent.jsonc"]) {
      if (name === "parent.jsonc") writeFileSync(config, '{"extends":"./parent.jsonc"}');
      const path = join(meta, name);
      writeFileSync(path, JSON.stringify({ defaults: { launch: { cli: "pi" } }, ...input }));
      await assert.rejects(resolve(), (err: Error) => err.message.includes(path) && err.message.includes(field));
      assert.ok((await runDoctor(home)).checks.some(c => !c.ok && c.detail.includes(field)));
    }
  }
});
