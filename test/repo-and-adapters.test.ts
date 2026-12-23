import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildCliCommand } from "../dist/adapters/index.js";
import { writeBotMemory } from "../dist/core/docs-store.js";
import { PACKAGE_ROOT } from "../dist/core/paths.js";
import { getBot } from "../dist/core/registry.js";
import { encodeRepoPath, resolveRepoContext, writeRepoDoc } from "../dist/core/repo-docs.js";
import { buildLaunchPlan, initBot, setupHome } from "../dist/core/runner.js";

function makeTempRoot(prefix = "hb-repo-") {
  return mkdtempSync(join(tmpdir(), prefix));
}

test("repo-docs traces git worktrees to canonical root and composes cwd + bot + repo with assets/bots-cli", async () => {
  const home = makeTempRoot("hb-home-");
  const targetRepo = makeTempRoot("hb-target-");
  try {
    setupHome({ homeDir: home, ignoreRepos: true });
    writeFileSync(
      join(home, ".herdr-bots", "config.local.jsonc"),
      `{ "defaults": { "launch": { "cli": "pi", "provider": "p", "model": "m", "thinking": "high" } } }`
    );

    initBot("builder", { homeOpts: home, callerCwd: home, mode: "rw" });
    writeBotMemory("builder", { homeOpts: home, content: "- Remember tests\n" });

    assert.equal(spawnSync("git", ["-C", targetRepo, "init", "-q"]).status, 0);
    assert.equal(spawnSync("git", ["-C", targetRepo, "config", "user.email", "t@example.com"]).status, 0);
    assert.equal(spawnSync("git", ["-C", targetRepo, "config", "user.name", "Test"]).status, 0);
    mkdirSync(join(targetRepo, ".agents", "skills", "repo-native"), { recursive: true });
    writeFileSync(join(targetRepo, ".agents", "skills", "repo-native", "SKILL.md"), "# native\n");
    writeFileSync(join(targetRepo, "README.md"), "# Target\n");
    assert.equal(spawnSync("git", ["-C", targetRepo, "add", "."]).status, 0);
    assert.equal(spawnSync("git", ["-C", targetRepo, "commit", "-q", "-m", "init"]).status, 0);

    const wtDir = join(targetRepo, ".worktrees", "feat-1");
    assert.equal(
      spawnSync("git", ["-C", targetRepo, "worktree", "add", "-q", wtDir, "-b", "feat/feat-1"]).status,
      0
    );

    writeRepoDoc({ cwd: wtDir, content: "# Target Repo Local Notes\n", homeOpts: home });
    writeRepoDoc({
      cwd: wtDir,
      file: "skills/ops-helper/SKILL.md",
      content: "# Ops Helper\n",
      homeOpts: home,
    });

    const repoCtx = resolveRepoContext({ cwd: wtDir, homeOpts: home });
    assert.ok(repoCtx);
    assert.equal(repoCtx.encoded, encodeRepoPath(targetRepo));
    assert.ok(repoCtx.agentsFile);
    assert.ok(repoCtx.skillsDir);

    const plan = await buildLaunchPlan("builder", { cwd: wtDir, homeOpts: home });
    assert.deepEqual(
      plan.cliCommand.context.promptFiles.map((p) => p.layer),
      ["session", "bot", "bot-memory", "repo"]
    );
    assert.ok(plan.cliCommand.context.skillPaths.includes(join(PACKAGE_ROOT, "assets", "bots-cli")));
    assert.ok(plan.cliCommand.context.skillPaths.includes(join(home, ".herdr-bots", "bots", "builder", "skills")));
    assert.ok(plan.cliCommand.context.skillPaths.includes(repoCtx.skillsDir));
    assert.ok(plan.cliCommand.context.skillPaths.includes(join(wtDir, ".agents", "skills")));
  } finally {
    rmSync(home, { recursive: true, force: true });
    rmSync(targetRepo, { recursive: true, force: true });
  }
});

test("adapters build correct CLI flags for pi, agy, codex, and claude", async () => {
  const home = makeTempRoot("hb-adapter-home-");
  const repoDir = makeTempRoot("hb-adapter-repo-");
  try {
    setupHome({ homeDir: home });
    initBot("auditor", { homeOpts: home, callerCwd: home, mode: "ro" });
    writeRepoDoc({ repo: repoDir, content: "# Repo Notes\n", homeOpts: home });
    const repoContext = resolveRepoContext({ repo: repoDir, homeOpts: home });
    const bot = getBot("auditor", home);

    const piCmd = await buildCliCommand(
      bot,
      { cli: "pi", provider: "p", model: "m", thinking: "max", fallback: [], matchedBy: "defaults", sourceFile: null },
      { cwd: repoDir, repoContext, homeOpts: home }
    );
    assert.equal(piCmd.args.filter((a) => a === "--append-system-prompt").length, 3);
    const session = piCmd.context.promptFiles[0];
    assert.equal(piCmd.args[piCmd.args.indexOf("--append-system-prompt") + 1], session.path);
    assert.equal(piCmd.args[piCmd.args.indexOf("--exclude-tools") + 1], "edit,write");

    const agyCmd = await buildCliCommand(
      bot,
      { cli: "agy", provider: null, model: "m", thinking: "high", fallback: [], matchedBy: "defaults", sourceFile: null },
      { cwd: repoDir, repoContext, homeOpts: home }
    );
    assert.equal(agyCmd.args.filter((a) => a === "--add-dir").length, 2);
    assert.equal(agyCmd.inlinePromptFiles.length, 2);
    assert.match(agyCmd.args[agyCmd.args.indexOf("--prompt-interactive") + 1], /hc run --bg/);
    const task = await buildLaunchPlan("auditor", {
      homeOpts: home, cwd: repoDir, cli: "agy", bg: true, task: "audit", asyncDelivery: true,
    });
    assert.ok(!task.cliCommand.args.includes("--prompt-interactive"));
    assert.equal(task.taskEnvelope!.split("hc run --bg").length, 2);
    assert.match(task.taskEnvelope!, /Session rules: .*persona=.*audit/);

    const codexCmd = await buildCliCommand(
      bot,
      { cli: "codex", provider: null, model: "m", thinking: "high", fallback: [], matchedBy: "defaults", sourceFile: null },
      { cwd: repoDir, repoContext, homeOpts: home }
    );
    assert.equal(codexCmd.args[0], "--no-daemon");
    assert.ok(codexCmd.composedPrompt?.outputPath.startsWith(join(home, ".herdr-bots", "runtime", "composed")));

    const claudeCmd = await buildCliCommand(
      bot,
      { cli: "claude", provider: null, model: "m", thinking: null, fallback: [], matchedBy: "defaults", sourceFile: null },
      { cwd: repoDir, repoContext, homeOpts: home }
    );
    assert.ok(claudeCmd.args.includes("--append-system-prompt-file"));
    for (const cmd of [codexCmd, claudeCmd]) {
      assert.deepEqual(cmd.composedPrompt?.sources.map(f => f.layer), ["session", "bot", "repo"]);
      assert.ok(cmd.args.some(arg => arg.includes(cmd.composedPrompt!.outputPath)));
    }
    assert.ok(claudeCmd.args.includes("--permission-mode"));
    assert.equal(piCmd.trust.effective, "inherit");
    assert.ok(!piCmd.args.includes("--approve") && !piCmd.args.includes("--no-approve"));
    for (const [cli, guard] of [["pi", "--exclude-tools"], ["agy", "--mode"], ["codex", "--sandbox"], ["claude", "--permission-mode"]]) {
      const build = trust => buildCliCommand(bot, {
        cli, provider: null, model: null, thinking: null, fallback: [], matchedBy: "test", sourceFile: null,
      }, { cwd: repoDir, homeOpts: home, settings: { trust } });
      const approved = await build("always");
      assert.ok(approved.args.includes(guard));
      assert.equal(approved.args.includes("--approve"), cli === "pi");
      assert.ok(!approved.args.some(flag => flag.includes("dangerously")));
      if (cli === "pi") {
        assert.ok((await build("never")).args.includes("--no-approve"));
        assert.equal(approved.args[approved.args.indexOf(guard) + 1], "edit,write");
      } else {
        if (cli === "agy") {
          assert.equal(approved.trust.warning, undefined);
          assert.equal(approved.trust.effective, "always");
          assert.ok(approved.args.includes("--settings"));
        } else {
          assert.match(approved.trust.warning, /does not support/);
        }
        await assert.rejects(build("never"), /Cannot enforce/);
      }
    }
  } finally {
    rmSync(home, { recursive: true, force: true });
    rmSync(repoDir, { recursive: true, force: true });
  }
});
