import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseJsonc } from "../dist/core/jsonc.js";
import { resolveHomeDir } from "../dist/core/paths.js";
import { loadModelRouting, resolveRoute } from "../dist/core/routing.js";
import { setupHome } from "../dist/core/runner.js";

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
    assert.ok(existsSync(resA.configExampleFile));
    assert.equal(resA.updatedGitignore, true);
    assert.ok(!existsSync(join(homeA, ".gitignore")), "root .gitignore should stay untouched");

    const igA = readFileSync(join(homeA, ".herdr-bots", ".gitignore"), "utf8");
    assert.ok(igA.includes("routing.jsonc"));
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

    const custom = '{ "routes": { "custom": { "cli": "pi" } } }\n';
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

test("routing.jsonc supports extends inheritance, overrides, fallback, and cycle detection", () => {
  const baseHome = makeTempRoot("hb-route-base-");
  const childHome = makeTempRoot("hb-route-child-");
  try {
    setupHome({ homeDir: baseHome });
    writeFileSync(
      join(baseHome, ".herdr-bots", "routing.jsonc"),
      `{
        "routes": {
          "work": {
            "cli": "pi",
            "provider": "provider-a",
            "model": "coding-model",
            "thinking": "max",
            "fallback": [
              { "cli": "pi", "provider": "provider-b", "model": "coding-backup", "thinking": "high" }
            ]
          },
          "research": { "cli": "agy", "model": "research-model", "thinking": "high" }
        },
        "bots": {
          "reviewer": { "cli": "agy", "model": "review-model", "thinking": "high" }
        }
      }`
    );

    setupHome({ homeDir: childHome });
    rmSync(join(baseHome, ".herdr-bots", "config.local.jsonc"));
    rmSync(join(childHome, ".herdr-bots", "config.local.jsonc"));
    writeFileSync(
      join(childHome, ".herdr-bots", "routing.jsonc"),
      `{
        "extends": ${JSON.stringify(join(baseHome, ".herdr-bots", "routing.jsonc"))},
        "routes": {
          "research": { "cli": "pi", "provider": "provider-c", "model": "child-research", "thinking": "medium" }
        }
      }`
    );

    assert.equal(loadModelRouting(childHome).chain.length, 2);
    assert.equal(resolveRoute({ botName: "implementer", taskType: "work", homeOpts: childHome }).provider, "provider-a");
    assert.equal(
      resolveRoute({ botName: "implementer", taskType: "work", fallbackIndex: 0, homeOpts: childHome }).provider,
      "provider-b"
    );
    assert.equal(resolveRoute({ botName: "scout", taskType: "research", homeOpts: childHome }).model, "child-research");
    assert.equal(resolveRoute({ botName: "reviewer", taskType: "work", homeOpts: childHome }).matchedBy, "bots.reviewer");

    writeFileSync(
      join(baseHome, ".herdr-bots", "routing.jsonc"),
      `{ "extends": ${JSON.stringify(join(childHome, ".herdr-bots", "routing.jsonc"))} }`
    );
    assert.throws(() => loadModelRouting(childHome), /Circular "extends"/);
  } finally {
    rmSync(baseHome, { recursive: true, force: true });
    rmSync(childHome, { recursive: true, force: true });
  }
});
