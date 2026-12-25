import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseJsonc } from "../dist/workspace/jsonc.js";
import { resolveHomeDir } from "../dist/workspace/paths.js";
import { loadConfig } from "../dist/config/local-config.js";
import { resolveLaunch } from "../dist/config/launch.js";
import { setupHome } from "../dist/runner/index.js";

function makeTempRoot(prefix = "hb-test-") {
  return mkdtempSync(join(tmpdir(), prefix));
}

test("parseJsonc parses comments and trailing commas via jsonc-parser", () => {
  const raw = `{
    // line comment
    "url": "https://example.com/a//b/*not-a-comment*/",
    /* block comment */
    "items": [1, 2,],
  }`;
  assert.deepEqual(parseJsonc(raw, "inline.jsonc"), {
    url: "https://example.com/a//b/*not-a-comment*/",
    items: [1, 2],
  });
  assert.throws(() => parseJsonc("{ invalid", "bad.jsonc"), /Failed to parse JSONC/);
});

test("setupHome creates self-contained .herdr-bots/, supports trailing .herdr-bots path, and isolates repos", () => {
  const homeA = makeTempRoot("hb-home-a-");
  const homeB = makeTempRoot("hb-home-b-");
  const outside = makeTempRoot("hb-outside-");
  const prevEnv = process.env.HERDR_BOTS_HOME;
  delete process.env.HERDR_BOTS_HOME;
  try {
    const resA = setupHome({ homeDir: homeA, ignoreRepos: true });
    assert.equal(resA.createdLocalConfig, true);
    assert.ok(!existsSync(join(resA.metaDir, "config.example.jsonc")));
    assert.equal(resA.updatedGitignore, true);
    assert.ok(!existsSync(join(homeA, ".gitignore")), "root .gitignore should stay untouched");

    const igA = readFileSync(join(homeA, ".herdr-bots", ".gitignore"), "utf8");
    assert.ok(igA.includes("bin/"));
    assert.ok(igA.includes("runtime/"));
    assert.ok(igA.includes("bots.local/"));
    assert.ok(igA.includes("*.local.*"));
    assert.ok(igA.includes("repos/"));

    // Passing a path ending with `.herdr-bots` (e.g. ~/.config/.herdr-bots) normalizes cleanly
    const resB = setupHome({
      homeDir: join(homeB, ".herdr-bots"),
      extendsConfig: resA.localConfigFile,
    });
    assert.equal(resB.home, homeB);
    assert.equal(resB.metaDir, join(homeB, ".herdr-bots"));
    assert.equal(parseJsonc(readFileSync(resB.localConfigFile, "utf8")).$schema, "./runtime/schemas/config.schema.json");
    assert.equal(resB.createdLocalConfig, true);

    assert.throws(() => resolveHomeDir({ callerCwd: outside }), /No \.herdr-bots\/ workspace found/);

    const nestedA = join(homeA, ".herdr-bots", "bots", "nested");
    mkdirSync(nestedA, { recursive: true });
    assert.equal(resolveHomeDir({ callerCwd: nestedA }).home, homeA);
    assert.equal(resolveHomeDir({ callerCwd: homeB }).home, homeB);

    const custom = '{ "launches": { "custom": { "cli": "pi" } } }\n';
    writeFileSync(resA.localConfigFile, custom);
    const second = setupHome({ homeDir: homeA, ignoreRepos: true });
    assert.equal(readFileSync(resA.localConfigFile, "utf8"), custom);
    assert.equal(second.createdLocalConfig, false);
    assert.equal(second.updatedGitignore, false);
  } finally {
    if (prevEnv === undefined) delete process.env.HERDR_BOTS_HOME;
    else process.env.HERDR_BOTS_HOME = prevEnv;
    rmSync(homeA, { recursive: true, force: true });
    rmSync(homeB, { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
  }
});

test("config.local.jsonc supports extends inheritance, overrides, fallback, and cycle detection", () => {
  const baseHome = makeTempRoot("hb-launch-base-");
  const childHome = makeTempRoot("hb-launch-child-");
  try {
    setupHome({ homeDir: baseHome });
    writeFileSync(
      join(baseHome, ".herdr-bots", "config.local.jsonc"),
      `{
        "defaults": {
          "launch": {
            "cli": "pi",
            "provider": "provider-a",
            "model": "coding-model",
            "thinking": "max",
            "fallback": [
              { "cli": "pi", "provider": "provider-b", "model": "coding-backup", "thinking": "high" }
            ]
          }
        },
        "launches": { "research": { "cli": "agy", "model": "research-model", "thinking": "high" } },
        "bots": {
          "scout": { "launch": "research" },
          "reviewer": { "launch": { "cli": "agy", "model": "review-model", "thinking": "high" } }
        }
      }`
    );

    setupHome({ homeDir: childHome });
    writeFileSync(
      join(childHome, ".herdr-bots", "config.local.jsonc"),
      `{
        "extends": ${JSON.stringify(join(baseHome, ".herdr-bots", "config.local.jsonc"))},
        "launches": {
          "research": { "cli": "pi", "provider": "provider-c", "model": "child-research", "thinking": "medium" }
        }
      }`
    );

    const config = loadConfig(childHome);
    assert.equal(config.layers.length, 2);
    assert.equal(resolveLaunch(config, { botRef: "implementer" }).provider, "provider-a");
    assert.equal(
      resolveLaunch(config, { botRef: "implementer", fallbackIndex: 0 }).provider,
      "provider-b"
    );
    assert.equal(resolveLaunch(config, { botRef: "scout" }).model, "child-research");
    assert.equal(resolveLaunch(config, { botRef: "reviewer" }).matchedBy, "bots.reviewer");

    writeFileSync(
      join(baseHome, ".herdr-bots", "config.local.jsonc"),
      `{ "extends": ${JSON.stringify(join(childHome, ".herdr-bots", "config.local.jsonc"))} }`
    );
    assert.throws(() => loadConfig(childHome), /Circular "extends"/);
  } finally {
    rmSync(baseHome, { recursive: true, force: true });
    rmSync(childHome, { recursive: true, force: true });
  }
});
