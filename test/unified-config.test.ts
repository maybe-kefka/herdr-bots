import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { buildLaunchPlan, initBot, runDoctor, setupHome } from "../dist/core/runner.js";
import { resolveRoute } from "../dist/core/routing.js";

function fixture(t: TestContext) {
  const home = mkdtempSync(join(tmpdir(), "hb-unified-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const meta = join(home, ".herdr-bots");
  mkdirSync(meta);
  const config = join(meta, "config.local.jsonc");
  const legacy = join(meta, "routing.jsonc");
  const resolve = () => buildLaunchPlan("helper", { homeOpts: home, cwd: home });
  return { home, meta, config, legacy, resolve };
}

test("unified config inherits scopes independently and replaces routes and arrays atomically", async t => {
  const { home, meta, config, legacy, resolve } = fixture(t);
  setupHome({ homeDir: home });
  assert.ok(!existsSync(legacy));
  assert.ok(!existsSync(join(meta, "routing.example.jsonc")));
  assert.ok(!existsSync(join(meta, "runtime", "schemas", "routing.schema.json")));
  initBot("helper", { homeOpts: home, callerCwd: home });
  const first = join(meta, "first.jsonc");
  const second = join(meta, "second.jsonc");
  writeFileSync(first, JSON.stringify({
    defaults: { context: { cwd: false }, skills: { bot: false } },
    routes: { work: { cli: "pi", provider: "a", model: "old" } },
    bots: { helper: { skills: { cwd: ["old"] }, route: { cli: "pi", provider: "b" } } },
  }));
  writeFileSync(second, JSON.stringify({
    defaults: { skills: { cwd: true } },
    bots: { helper: { context: { repo: false }, route: { cli: "pi", model: "new", fallback: [{ cli: "agy" }] } } },
  }));
  writeFileSync(config, JSON.stringify({
    extends: ["./first.jsonc", "./second.jsonc"], defaults: { context: { repo: true } },
    routes: { work: { cli: "pi" } }, bots: { helper: { skills: { cwd: ["one"] } } },
  }));
  const p = await resolve();
  assert.equal(p.route.routingFile, second);
  assert.equal(p.route.model, "new");
  assert.equal(p.route.provider, null);
  assert.deepEqual(p.config.chain, [first, second, config]);
  assert.deepEqual(p.config.skills, { cwd: ["one"], bot: false, repo: true });
  assert.deepEqual(p.config.context, { cwd: false, bot: true, repo: false });
  assert.equal(p.config.sources["skills.bot"].file, first);
  assert.equal(p.config.sources["context.repo"].file, second);
  assert.equal(p.config.sources["skills.cwd"].file, config);
  assert.ok(p.cliCommand.args.includes("--no-context-files"));
  assert.equal(resolveRoute({ botName: "helper", homeOpts: home, fallbackIndex: 0 }).cli, "agy");
  assert.equal(resolveRoute({ taskType: "work", homeOpts: home }).provider, null);
  writeFileSync(first, '{"extends":"./config.local.jsonc"}');
  await assert.rejects(resolve(), /Circular/);
});

test("setup uses only the two Pi defaults and leaves unrelated files untouched", async t => {
  const { home, meta, config, legacy, resolve } = fixture(t);
  writeFileSync(legacy, '{"routes":{"work":{"cli":"agy"}}}');
  assert.throws(() => resolveRoute({ homeOpts: home, taskType: "work" }), /No route found/);
  const { configExampleFile } = setupHome({ homeDir: home, withConsole: true });
  initBot("helper", { homeOpts: home, callerCwd: home });
  assert.deepEqual(JSON.parse(readFileSync(config, "utf8")), {
    $schema: "./runtime/schemas/config.schema.json", extends: "./config.example.jsonc",
  });
  assert.deepEqual((await resolve()).config.chain, [configExampleFile, config]);
  assert.equal((await resolve()).route.cli, "pi");
  writeFileSync(legacy, "invalid JSONC");
  setupHome({ homeDir: home });
  assert.equal(readFileSync(legacy, "utf8"), "invalid JSONC");
  assert.equal(existsSync(join(meta, "runtime", "schemas", "routing.schema.json")), false);
  assert.equal((await runDoctor(home)).checks.find(c => c.name === "config")?.ok, true);
  writeFileSync(config, "{}");
  await assert.rejects(resolve(), /No route found/);
});

test("config requires scoped defaults and nested bot routes at every level", async t => {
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
      writeFileSync(path, JSON.stringify({ routes: { work: { cli: "pi" } }, ...input }));
      await assert.rejects(resolve(), (err: Error) => err.message.includes(path) && err.message.includes(field));
      assert.ok((await runDoctor(home)).checks.some(c => !c.ok && c.detail.includes(field)));
    }
  }
});
