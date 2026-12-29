import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildCliCommand, renderComposedPrompt } from "../dist/adapters/index.js";
import { writeBotMemory } from "../dist/workspace/docs-store.js";
import { PACKAGE_ROOT } from "../dist/workspace/paths.js";
import { getBot } from "../dist/workspace/registry.js";
import { resolveBotsPaths as resolveBotPaths } from "../dist/workspace/paths.js";
import { encodeRepoPath, resolveRepoContext, writeRepoDoc } from "../dist/workspace/repo-docs.js";
import { initTeam } from "../dist/workspace/teams.js";
import { buildLaunchPlan, executeLaunchPlan, initBot, setupHome } from "../dist/runner/index.js";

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

    const plan = await buildLaunchPlan("builder", { cwd: wtDir, homeOpts: home, board: false });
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

test("adapters build correct CLI flags for pi, agy, and codex", async () => {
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
    assert.equal(piCmd.args[piCmd.args.indexOf("--exclude-tools") + 1], "*subagent*,edit,write");
    assert.deepEqual(piCmd.notes, []);

    const agyCmd = await buildCliCommand(
      bot,
      { cli: "agy", provider: null, model: "m", thinking: "high", fallback: [], matchedBy: "defaults", sourceFile: null },
      { cwd: repoDir, repoContext, homeOpts: home }
    );
    assert.equal(agyCmd.args[agyCmd.args.indexOf("--model") + 1], "m");
    assert.equal(agyCmd.args[agyCmd.args.indexOf("--effort") + 1], "high");
    assert.equal(agyCmd.args[agyCmd.args.indexOf("--mode") + 1], "plan");
    assert.ok(!agyCmd.args.includes("--prompt-interactive"));
    const composedRoot = join(home, ".herdr-bots", "runtime", "composed");
    assert.ok(agyCmd.composedPrompt?.outputPath.endsWith(join("AGENTS.md")));
    assert.ok(agyCmd.composedPrompt!.outputPath.startsWith(composedRoot));
    const agyBundleDir = agyCmd.composedPrompt!.outputPath.replace(/[\\/]AGENTS\.md$/, "");
    const addedDirs = agyCmd.args.flatMap((arg, i) => arg === "--add-dir" ? [agyCmd.args[i + 1]] : []);
    assert.equal(addedDirs.filter(d => d === agyBundleDir).length, 1);
    assert.ok(!addedDirs.includes(bot.dir), "bot dir with AGENTS.md must not be added twice");
    assert.ok(addedDirs.includes(join(bot.dir, "skills")));
    assert.deepEqual(agyCmd.composedPrompt?.sources.map(f => f.layer), ["session", "bot", "repo"]);
    assert.equal(agyCmd.composedPrompt?.skills, undefined, "AGY uses native mirrored skills instead of an inline index");
    assert.ok(agyCmd.composedPrompt?.resourceCopies?.some(copy =>
      copy.source === join(PACKAGE_ROOT, "assets", "bots-cli", "SKILL.md") &&
      copy.destination === join(agyBundleDir, ".agents", "skills", "bots-cli", "SKILL.md")));
    assert.equal(agyCmd.env.AGY_CLI_DISABLE_AUTO_UPDATE, "true");
    assert.equal(existsSync(agyCmd.composedPrompt!.outputPath), false, "resolve must not create the agy bundle");
    const task = await buildLaunchPlan("auditor", {
      homeOpts: home, cwd: repoDir, cli: "agy", bg: true, task: "audit", asyncDelivery: true, board: false,
    });
    assert.ok(!task.cliCommand.args.includes("--prompt-interactive"));
    assert.equal(task.childEnvVars.AGY_CLI_DISABLE_AUTO_UPDATE, "true");
    assert.equal(task.taskEnvelope!.split("audit").length, 2);
    assert.ok(task.hcCommand!.args.includes(task.cliCommand.composedPrompt!.outputPath.replace(/[\\/]AGENTS\.md$/, "")));

    const codexCmd = await buildCliCommand(
      bot,
      { cli: "codex", provider: null, model: "m", thinking: "high", fallback: [], matchedBy: "defaults", sourceFile: null },
      { cwd: repoDir, repoContext, homeOpts: home, settings: { context: { cwd: false } } }
    );
    assert.equal(codexCmd.args[0], "--no-daemon");
    assert.equal(codexCmd.args[codexCmd.args.indexOf("-m") + 1], "m");
    assert.ok(codexCmd.args.includes("model_reasoning_effort=high"));
    assert.ok(!codexCmd.args.includes("--no-project-doc"));
    assert.ok(codexCmd.args.includes("project_doc_max_bytes=0"));
    assert.ok(codexCmd.composedPrompt?.outputPath.startsWith(join(home, ".herdr-bots", "runtime", "composed")));
    assert.deepEqual(codexCmd.composedPrompt?.sources.map(f => f.layer), ["session", "bot", "repo"]);
    assert.ok(codexCmd.composedPrompt?.skills?.some(s => s.location === join(PACKAGE_ROOT, "assets", "bots-cli", "SKILL.md")));
    const instruction = codexCmd.args.find(arg => arg.startsWith("developer_instructions="));
    assert.ok(instruction);
    assert.ok(instruction!.includes("<herdr_bots_context>"));
    assert.ok(instruction!.includes("<session_rules source="));
    assert.ok(instruction!.includes("bots exec -- <cmd>"));
    assert.equal(existsSync(session.path), false);
    assert.ok(renderComposedPrompt(codexCmd.composedPrompt!).includes(codexCmd.context.promptFiles[0].rendered!));
    assert.equal(existsSync(codexCmd.composedPrompt!.outputPath), false, "resolve must not create the codex composed file");

    assert.equal(piCmd.trust.effective, "inherit");
    assert.ok(!piCmd.args.includes("--approve") && !piCmd.args.includes("--no-approve"));
    for (const cli of ["pi", "agy", "codex"]) {
      const build = trust => buildCliCommand(bot, {
        cli, provider: null, model: null, thinking: null, fallback: [], matchedBy: "test", sourceFile: null,
      }, { cwd: repoDir, homeOpts: home, settings: { trust } });
      const approved = await build("always");
      assert.ok(!approved.args.some(flag => flag.includes("dangerously")));
      assert.equal(approved.trust.warning, undefined);
      assert.equal(approved.trust.effective, "always");
      if (cli === "pi") {
        assert.ok(approved.args.includes("--approve"));
        assert.ok((await build("never")).args.includes("--no-approve"));
        assert.ok(approved.args.includes("--exclude-tools"));
      } else if (cli === "agy") {
        assert.ok(approved.args.includes("--settings"));
        await assert.rejects(build("never"), /Cannot enforce/);
      } else {
        assert.ok(approved.args.includes("--sandbox"));
        assert.ok(approved.args.some(arg => arg.includes("projects=") && arg.includes("trusted")));
        const denied = await build("never");
        assert.equal(denied.trust.effective, "never");
        assert.ok(denied.args.some(arg => arg.includes("projects=") && arg.includes("untrusted")));
      }
    }
  } finally {
    rmSync(home, { recursive: true, force: true });
    rmSync(repoDir, { recursive: true, force: true });
  }
});

test("Pi defaults exclude native subagent tools while preserving custom excludes and trust flags", async t => {
  const home = makeTempRoot("hb-pi-exclude-home-");
  const repoDir = makeTempRoot("hb-pi-exclude-repo-");
  try {
    setupHome({ homeDir: home });
    initBot("worker", { homeOpts: home, callerCwd: home, mode: "rw", spawn: true });
    const botDir = join(home, ".herdr-bots", "bots", "worker");
    writeFileSync(join(botDir, "bot.jsonc"), JSON.stringify({ mode: "rw", spawn: true, excludeTools: ["custom_tool"] }));
    const launch = {
      cli: "pi", provider: null, model: "m", thinking: null, fallback: [], matchedBy: "defaults", sourceFile: null,
    };
    const cmd = await buildCliCommand(getBot("worker", home), launch, { cwd: repoDir, homeOpts: home });
    const excludeAt = cmd.args.indexOf("--exclude-tools");
    assert.ok(excludeAt >= 0);
    const excluded = cmd.args[excludeAt + 1].split(",");
    assert.ok(excluded.includes("*subagent*"));
    assert.ok(excluded.includes("custom_tool"));
    assert.ok(!excluded.includes("edit") && !excluded.includes("write"));
    assert.equal(cmd.trust.effective, "inherit");
    assert.ok(!cmd.args.includes("--approve") && !cmd.args.includes("--no-approve"));
    const trusted = await buildCliCommand(getBot("worker", home), launch, {
      cwd: repoDir, homeOpts: home, settings: { trust: "always" },
    });
    assert.ok(trusted.args.includes("--approve"));
    assert.ok(trusted.args.includes("--exclude-tools"));
    const denied = await buildCliCommand(getBot("worker", home), launch, {
      cwd: repoDir, homeOpts: home, settings: { trust: "never" },
    });
    assert.ok(denied.args.includes("--no-approve"));
  } finally {
    rmSync(home, { recursive: true, force: true });
    rmSync(repoDir, { recursive: true, force: true });
  }
});

test("tagged composed prompt keeps layer order, source paths and skill index", async () => {
  const home = makeTempRoot("hb-compose-home-");
  const repoDir = makeTempRoot("hb-compose-repo-");
  try {
    setupHome({ homeDir: home });
    initBot("writer", { homeOpts: home, callerCwd: home, mode: "rw" });
    const botDir = join(home, ".herdr-bots", "bots", "writer");
    writeFileSync(join(botDir, "AGENTS.md"), "# Writer Persona\n");
    writeFileSync(join(botDir, "AGENTS.local.md"), "# Writer Local Memory\n");
    writeRepoDoc({ repo: repoDir, content: "# Repo Memory\n", homeOpts: home });
    writeRepoDoc({ repo: repoDir, file: "skills/repo-skill/SKILL.md", content: "---\nname: repo-skill\ndescription: Repo skill helper\n---\n# Repo\n", homeOpts: home });
    const repoContext = resolveRepoContext({ repo: repoDir, homeOpts: home });
    const botSkills = join(botDir, "skills");
    mkdirSync(join(botSkills, "bot-skill"), { recursive: true });
    writeFileSync(join(botSkills, "bot-skill", "SKILL.md"), "---\nname: bot-skill\ndescription: >-\n  Handles bot\n  tasks\n---\n# Bot skill\n");
    mkdirSync(join(repoDir, ".agents", "skills", "native-skill"), { recursive: true });
    writeFileSync(join(repoDir, ".agents", "skills", "native-skill", "SKILL.md"), "---\nname: native-skill\n---\n# Native\n");
    initTeam(resolveBotPaths(home), "crew", "writer", true);
    const teamDir = join(home, ".herdr-bots", "teams.local", "crew");
    const teamJson = JSON.parse(readFileSync(join(teamDir, "team.jsonc"), "utf8"));
    teamJson.roles.leader.skills = ["team-skill"];
    writeFileSync(join(teamDir, "team.jsonc"), JSON.stringify(teamJson, null, 2));
    mkdirSync(join(teamDir, "skills", "team-skill"), { recursive: true });
    writeFileSync(join(teamDir, "skills", "team-skill", "SKILL.md"), "---\nname: team-skill\ndescription: Team skill helper\n---\n# Team\n");
    writeFileSync(join(teamDir, "AGENTS.local.md"), "# Team Local\n");
    writeFileSync(join(teamDir, "roles", "leader", "AGENTS.local.md"), "# Role Local\n");

    const plan = await buildLaunchPlan("", {
      homeOpts: home, team: "crew", cwd: repoDir, cli: "codex", board: false,
    });
    const composed = plan.cliCommand.composedPrompt!;
    assert.deepEqual(composed.sources.map(f => f.layer), [
      "session", "bot", "bot-memory", "repo", "team", "team-local", "role", "role-local",
    ]);
    const rendered = renderComposedPrompt(composed);
    const order = ["session_rules", "bot_instructions", "bot_local_memory", "repo_memory",
      "team_instructions", "team_local_instructions", "role_instructions", "role_local_instructions"];
    let previous = -1;
    for (const tag of order) {
      const at = rendered.indexOf(`<${tag} source="`);
      assert.ok(at > previous, `${tag} must follow previous tags`);
      previous = at;
    }
    assert.match(rendered, new RegExp(`<bot_instructions source="${botDir.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[\\/]AGENTS\\.md">`));
    assert.ok(rendered.includes("<available_skills>"));
    assert.ok(rendered.includes("<name>bot-skill</name>"));
    assert.ok(rendered.includes("<description>Handles bot tasks</description>"));
    assert.ok(rendered.includes("<location>" + join(botSkills, "bot-skill", "SKILL.md") + "</location>"));
    assert.ok(rendered.includes("<name>repo-skill</name>"));
    assert.ok(rendered.includes("<name>team-skill</name>"));
    assert.ok(rendered.includes("<name>native-skill</name>"));
    assert.ok(rendered.includes("<name>bots-cli</name>"));
    assert.ok(rendered.includes("load skills progressively"));
    assert.equal(existsSync(composed.outputPath), false, "resolve preview must stay read-only");
  } finally {
    rmSync(home, { recursive: true, force: true });
    rmSync(repoDir, { recursive: true, force: true });
  }
});

test("codex guardrails reject oversized developer instructions and use dotted canonical trust paths", async () => {
  const home = makeTempRoot("hb-codex-home-");
  const repoDir = join(makeTempRoot("hb-codex-repo-"), "repo.with.dots");
  try {
    mkdirSync(repoDir, { recursive: true });
    setupHome({ homeDir: home });
    initBot("big", { homeOpts: home, callerCwd: home, mode: "rw" });
    const bot = getBot("big", home);
    const plan = await buildCliCommand(bot, {
      cli: "codex", provider: null, model: null, thinking: null, fallback: [], matchedBy: "defaults", sourceFile: null,
    }, { cwd: repoDir, homeOpts: home, settings: { trust: "always" } });
    assert.ok(plan.args.some(arg => arg.includes(`projects={${JSON.stringify(realpathSync.native(repoDir))}={trust_level="trusted"}}`)));
    writeFileSync(join(bot.dir, "AGENTS.local.md"), "x".repeat(130000));
    const bigBot = getBot("big", home);
    await assert.rejects(
      buildCliCommand(bigBot, {
        cli: "codex", provider: null, model: null, thinking: null, fallback: [], matchedBy: "defaults", sourceFile: null,
      }, { cwd: repoDir, homeOpts: home }),
      /command-line limit/
    );
  } finally {
    rmSync(home, { recursive: true, force: true });
    rmSync(join(repoDir, ".."), { recursive: true, force: true });
  }
});

test("AGY run materializes the tagged bundle and exposes root-level Bot, Team and Repo files", async () => {
  const home = makeTempRoot("hb-agy-home-");
  const repoDir = makeTempRoot("hb-agy-repo-");
  const originalTeam = process.env.BOTS_CURRENT_TEAM;
  try {
    setupHome({ homeDir: home });
    initBot("auditor", { homeOpts: home, callerCwd: home, mode: "ro" });
    const botDir = join(home, ".herdr-bots", "bots", "auditor");
    writeFileSync(join(botDir, "helper.sh"), "#!/bin/sh\necho bot-helper\n", { mode: 0o755 });
    writeFileSync(join(botDir, "README.md"), "# Auditor Root README\n");
    writeFileSync(join(botDir, "read-only.txt"), "read-only root note\n", { mode: 0o444 });
    mkdirSync(join(botDir, "scripts"), { recursive: true });
    writeFileSync(join(botDir, "scripts", "tool.sh"), "#!/bin/sh\necho tool\n", { mode: 0o755 });
    initTeam(resolveBotPaths(home), "crew", "auditor", true);
    const teamDir = join(home, ".herdr-bots", "teams.local", "crew");
    writeFileSync(join(teamDir, "team-extra.sh"), "#!/bin/sh\necho team-extra\n", { mode: 0o755 });
    writeRepoDoc({ repo: repoDir, content: "# Repo Memory\n", homeOpts: home });
    const repoContext = resolveRepoContext({ repo: repoDir, homeOpts: home })!;
    writeFileSync(join(repoContext.dir, "repo-note.txt"), "repo root note\n");

    const plan = await buildLaunchPlan("", {
      homeOpts: home, team: "crew", cwd: repoDir, repo: repoDir, cli: "agy", board: false,
    });
    const composed = plan.cliCommand.composedPrompt!;
    const bundleDir = composed.outputPath.replace(/[\\/]AGENTS\.md$/, "");
    const copies = composed.resourceCopies ?? [];
    const copySources = copies.map(copy => copy.source);
    const rootCopies = copies.filter(copy => copy.destination.startsWith(join(bundleDir, "resources")));
    const mirroredCopies = copies.filter(copy => copy.destination.startsWith(join(bundleDir, ".agents", "skills")));
    for (const rootFile of [
      join(botDir, "helper.sh"), join(botDir, "README.md"), join(botDir, "read-only.txt"),
      join(teamDir, "team-extra.sh"), join(repoContext.dir, "repo-note.txt"),
    ]) {
      assert.ok(copySources.includes(rootFile), `missing root resource copy for ${rootFile}`);
    }
    assert.ok(copies.every(copy => !copy.source.endsWith("AGENTS.md")));
    assert.ok(rootCopies.every(copy => copy.destination.startsWith(join(bundleDir, "resources"))));
    assert.ok(mirroredCopies.some(copy => copy.destination === join(bundleDir, ".agents", "skills", "bots-cli", "SKILL.md")));
    assert.equal(new Set(copies.map(copy => copy.destination)).size, copies.length);
    assert.equal(existsSync(composed.outputPath), false, "resolve must not write the AGY bundle");
    assert.ok(copies.every(copy => !existsSync(copy.destination)), "resolve must not copy resources");
    const addedDirs = plan.cliCommand.args.flatMap((arg, i) => arg === "--add-dir" ? [plan.cliCommand.args[i + 1]] : []);
    assert.equal(addedDirs.filter(dir => dir === bundleDir).length, 1);
    assert.ok(!addedDirs.includes(botDir) && !addedDirs.includes(teamDir) && !addedDirs.includes(repoContext.dir));
    assert.ok(addedDirs.includes(join(botDir, "scripts")));

    plan.cliCommand.cmd = process.execPath;
    plan.cliCommand.args = ["-e", "process.exit(0)"];
    plan.cliCommand.needsSessionDir = false;
    plan.cliCommand.sessionsDir = null;
    plan.bg = false;
    plan.hcCommand = null;
    plan.taskEnvelope = null;
    plan.launch.envSource = undefined;
    delete process.env.BOTS_CURRENT_TEAM;
    executeLaunchPlan(plan);

    const promptText = readFileSync(composed.outputPath, "utf8");
    for (const tag of ["session_rules", "bot_instructions", "repo_memory", "team_instructions", "role_instructions"]) {
      assert.ok(promptText.includes(`<${tag} source=`), `missing ${tag} in materialized AGY bundle`);
    }
    assert.equal(promptText.includes("<available_skills>"), false);
    assert.equal(existsSync(join(bundleDir, ".agents", "skills", "bots-cli", "SKILL.md")), true);
    assert.equal(existsSync(join(bundleDir, ".agents", "hooks.json")), true);
    assert.equal(existsSync(join(bundleDir, ".agents", "session-context.json")), true);
    for (const copy of copies) {
      assert.equal(existsSync(copy.destination), true, `missing copied resource ${copy.destination}`);
    }
    const helperCopy = copies.find(copy => copy.source === join(botDir, "helper.sh"))!;
    assert.equal(readFileSync(helperCopy.destination, "utf8"), "#!/bin/sh\necho bot-helper\n");
    if (process.platform !== "win32") {
      assert.ok((statSync(helperCopy.destination).mode & 0o111) !== 0, "copied script keeps executable mode");
      assert.ok((statSync(helperCopy.destination).mode & 0o200) !== 0, "copied resource stays writable for repeat launch");
    }
    const readOnlyCopy = copies.find(copy => copy.source === join(botDir, "read-only.txt"))!;
    assert.equal(readFileSync(readOnlyCopy.destination, "utf8"), "read-only root note\n");
    executeLaunchPlan(plan);
    assert.equal(readFileSync(readOnlyCopy.destination, "utf8"), "read-only root note\n");
    assert.ok(addedDirs.includes(bundleDir), "resource copies live inside the already-added bundle folder");
  } finally {
    if (originalTeam === undefined) delete process.env.BOTS_CURRENT_TEAM;
    else process.env.BOTS_CURRENT_TEAM = originalTeam;
    rmSync(home, { recursive: true, force: true });
    rmSync(repoDir, { recursive: true, force: true });
  }
});
