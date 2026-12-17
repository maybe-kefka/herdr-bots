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

test("split config migration preserves inherited routing, local filters, originals and idempotence", async t => {
  const { home, meta, config, legacy, resolve } = fixture(t);
  const oldSettings = '{ // preserved in backup\n "skills":{"cwd":false},"bots":{"helper":{"context":{"bot":false}}}}';
  writeFileSync(config, oldSettings);
  const oldRouting = '{"extends":"./base.jsonc","bots":{"helper":{"cli":"pi","model":"same"}}}';
  writeFileSync(legacy, oldRouting);
  writeFileSync(join(meta, "base.jsonc"), '{"routes":{"work":{"cli":"agy"}}}');
  setupHome({ homeDir: home });
  initBot("helper", { homeOpts: home, callerCwd: home });
  assert.ok(existsSync(join(meta, "runtime", "schemas", "routing.schema.json")));
  const before = await resolve();
  assert.equal(before.route.model, "same");
  assert.equal(readFileSync(config, "utf8"), oldSettings);
  assert.ok((await runDoctor(home)).checks.some(check => check.detail.includes("--migrate")));
  const result = setupHome({ homeDir: home, migrate: true });
  assert.equal(readFileSync(result.backupFile!, "utf8"), oldSettings);
  assert.equal(readFileSync(legacy, "utf8"), oldRouting);
  const migrated = readFileSync(config, "utf8");
  const data = JSON.parse(migrated);
  assert.equal(data.defaults.skills.cwd, false);
  assert.equal(data.bots.helper.route.model, "same");
  assert.equal(data.extends, "./base.jsonc");
  assert.deepEqual((await resolve()).cliCommand, before.cliCommand);
  assert.equal(resolveRoute({ taskType: "work", homeOpts: home }).cli, "agy");
  setupHome({ homeDir: home, migrate: true });
  assert.equal(readFileSync(config, "utf8"), migrated);
  writeFileSync(legacy, "invalid inactive legacy config");
  assert.equal((await resolve()).route.model, "same");
  assert.ok((await runDoctor(home)).checks.some(check => check.detail.includes("ignored")));
});

test("legacy routing alone works without setup and invalid migration keeps the original", () => {
  const home = mkdtempSync(join(tmpdir(), "hb-only-"));
  try {
    const meta = join(home, ".herdr-bots");
    mkdirSync(meta);
    const legacy = join(meta, "routing.jsonc");
    writeFileSync(legacy, '{"bots":{"helper":{"cli":"pi","model":"old"}}}');
    assert.equal(resolveRoute({ botName: "helper", homeOpts: home }).model, "old");
    assert.ok(!existsSync(join(meta, "config.local.jsonc")));
    writeFileSync(legacy, '{"routes":{"work":{"model":"bad"}}}');
    assert.throws(() => setupHome({ homeDir: home, migrate: true }), /cli/);
    assert.ok(!existsSync(join(meta, "config.local.jsonc")));
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
