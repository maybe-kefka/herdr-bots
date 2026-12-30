import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import test from "node:test";
import { runtimeEntries } from "@herdr-bots/bots/config";
import {
  buildLaunchPlan, executeLaunchPlan, findLinkedWorktreeRoot, initBot, runtimeCliBinDir, runtimeCliShimKey, setupHome,
} from "@herdr-bots/bots/runner";

test("linked worktree detection and runtime shim selection stay pure filesystem reads", t => {
  const root = mkdtempSync(join(tmpdir(), "hb-runtime-shim-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));

  const main = join(root, "main");
  mkdirSync(join(main, ".git"), { recursive: true });
  const mainEntry = join(main, "skills", "herdr-bots", "scripts", "bots.mjs");
  mkdirSync(join(mainEntry, ".."), { recursive: true });
  writeFileSync(mainEntry, "#!/usr/bin/env node\n", "utf8");

  const worktree = join(root, "worktree");
  mkdirSync(join(worktree, "scripts"), { recursive: true });
  writeFileSync(join(worktree, ".git"), `gitdir: ${join(main, ".git", "worktrees", "worktree")}\n`, "utf8");
  const worktreeEntry = join(worktree, "scripts", "bots.mjs");
  writeFileSync(worktreeEntry, "", "utf8");

  const plain = join(root, "plain", "nested");
  mkdirSync(plain, { recursive: true });
  const plainEntry = join(plain, "bots.mjs");
  writeFileSync(plainEntry, "", "utf8");

  assert.equal(findLinkedWorktreeRoot(mainEntry), null);
  assert.equal(findLinkedWorktreeRoot(worktreeEntry), worktree);
  assert.equal(findLinkedWorktreeRoot(plainEntry), null);

  const node = "/usr/bin/node";
  const key = createHash("sha256").update(`${node}\0${worktreeEntry}`).digest("hex").slice(0, 12);
  assert.equal(runtimeCliShimKey(node, worktreeEntry), key);
  assert.equal(
    runtimeCliBinDir(main, { entryPath: worktreeEntry, nodePath: node }),
    join(main, ".herdr-bots", "runtime", "bin-alt", key),
  );
  assert.equal(existsSync(join(main, ".herdr-bots")), false, "bin-alt selection must not create directories");
  assert.equal(
    runtimeCliBinDir(worktree, { entryPath: worktreeEntry, nodePath: node }),
    join(worktree, ".herdr-bots", "runtime", "bin-core"),
    "a plain session in its own worktree uses the isolated local PATH",
  );
  const nestedHome = join(worktree, "projects", "app");
  mkdirSync(nestedHome, { recursive: true });
  assert.equal(
    runtimeCliBinDir(nestedHome, { entryPath: worktreeEntry, nodePath: node }),
    join(nestedHome, ".herdr-bots", "runtime", "bin-core"),
    "a nested callerHome uses its own isolated local PATH",
  );
  assert.equal(
    runtimeCliBinDir(main, { entryPath: mainEntry, nodePath: node }),
    join(main, ".herdr-bots", "runtime", "bin-core"),
    "plain main checkout invocations isolate PATH from future extensions",
  );
});

test("launch publishes the selected shims and resolve computes PATH read-only", async t => {
  const root = mkdtempSync(join(tmpdir(), "hb-runtime-launch-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, "home");
  setupHome({ homeDir: home });
  initBot("noop", { homeOpts: home, callerCwd: home });
  writeFileSync(join(home, ".herdr-bots", "config.local.jsonc"), JSON.stringify({
    defaults: { launch: { cli: "noop" } },
  }));
  const adapters = join(home, ".herdr-bots", "adapters");
  mkdirSync(adapters, { recursive: true });
  writeFileSync(join(adapters, "noop.mjs"), `export default {
  name: "noop",
  binary: process.execPath,
  capabilities: [],
  build: ({ context }) => ({ args: ["-e", "process.exit(0)", context.promptFiles[0]?.path ?? ""] }),
};
`, "utf8");

  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of Object.keys(env)) {
    if (/^BOTS_/i.test(key) || key === "HERDR_BOTS_HOME" || /^HC_/i.test(key)) delete env[key];
  }
  const expectedDir = runtimeCliBinDir(home, { entryPath: runtimeEntries().botsEntry, nodePath: process.execPath });
  const normalDir = join(home, ".herdr-bots", "runtime", "bin");
  const altRoot = join(home, ".herdr-bots", "runtime", "bin-alt");

  const plan = await buildLaunchPlan("noop", {
    homeOpts: home, callerCwd: home, cwd: home, bg: false, env,
  });
  const pathParts = plan.childEnvVars.PATH.split(delimiter);
  assert.equal(pathParts[0], expectedDir);
  assert.equal(pathParts.filter(part => part === expectedDir).length, 1);
  assert.equal(pathParts.includes(normalDir), false);
  assert.equal(existsSync(expectedDir), false, "resolve must not create the session shim directory");
  assert.equal(existsSync(normalDir), false, "resolve must not create runtime/bin");
  assert.equal(existsSync(altRoot), false, "resolve must not create runtime/bin-alt");

  const linked = expectedDir.startsWith(altRoot);
  if (linked) {
    mkdirSync(normalDir, { recursive: true });
    writeFileSync(join(normalDir, "bots"), "main-checkout-sentinel\n", "utf8");
  }
  assert.equal(executeLaunchPlan(plan, false, { isTTY: false }), 0);
  assert.equal(existsSync(join(expectedDir, "bots")), true);
  if (linked) {
    assert.equal(readFileSync(join(normalDir, "bots"), "utf8"), "main-checkout-sentinel\n",
      "cross-checkout launch must not overwrite the caller runtime/bin shim");
    assert.match(expectedDir.replaceAll("\\", "/"), /runtime\/bin-alt\/[0-9a-f]{12}$/);
  } else {
    assert.equal(readFileSync(join(normalDir, "bots"), "utf8"), readFileSync(join(expectedDir, "bots"), "utf8"));
  }
});
