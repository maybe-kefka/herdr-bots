import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

test("the workspace CLI uses core adapters and a standalone built-in skill", async () => {
  const { AdapterRegistry, runtimeEntries, runtimeEntriesFor, withRuntimeEntries } = await import("@herdr-bots/bots/config");
  const { resolveBotsPaths } = await import("@herdr-bots/bots/workspace");
  const entry = runtimeEntries().botsEntry;
  await withRuntimeEntries(runtimeEntriesFor(entry), async () => {
    assert.deepEqual(new AdapterRegistry().names, ["agy", "codex", "pi"]);
    const { botsCliSkillDir } = resolveBotsPaths(import.meta.dirname);
    const skill = readFileSync(join(botsCliSkillDir, "SKILL.md"), "utf8");
    assert.equal(skill, readFileSync(join(import.meta.dirname, "../assets/bots-cli/SKILL.md"), "utf8"));
    assert.match(skill, /runtime\/bin-core\//);
    assert.match(skill, /bots resolve/);
    assert.doesNotMatch(skill, /board|bots (ask|inbox|artifact|task)\b/i);
  });
});

test("the standalone AGY hook enforces native tool boundaries with local guidance", async () => {
  const { runtimeEntries } = await import("@herdr-bots/bots/config");
  const { assetsRoot, sessionAssets = "core" } = runtimeEntries();
  const script = join(assetsRoot, sessionAssets, "agy-hook.mjs");
  for (const name of ["ask_question", "schedule", "write_file", "run_command", "manage_task"]) {
    const toolCall = { name, args: { ArtifactMetadata: {} } };
    const input = JSON.stringify({ hookEventName: "PreToolUse", toolCall });
    const result = JSON.parse(execFileSync(process.execPath, [script], { input, encoding: "utf8", timeout: 5000 }));
    assert.equal(result.decision, "deny");
    assert.doesNotMatch(result.reason, /board|bots (ask|artifact)\b/i);
    if (name === "run_command" || name === "manage_task") {
      for (const tool of ["bots_exec", "bots_exec_manage", "herdr_cli"]) assert.match(result.reason, new RegExp(tool));
    }
  }
});

test("standalone adapters plan a read-only session with host rules and workspace capabilities", async t => {
  const { getBot, resolveBotsPaths, resolveSkills } = await import("@herdr-bots/bots/workspace");
  const { loadConfig, resolveLaunch, resolveSettings } = await import("@herdr-bots/bots/config");
  const { resolveTools } = await import("@herdr-bots/bots/tools");
  const { buildCliCommand } = await import("@herdr-bots/bots/adapters");
  const home = mkdtempSync(join(tmpdir(), "bots-core-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const paths = resolveBotsPaths(home);
  const dir = join(paths.botsDir, "reader");
  mkdirSync(join(dir, "skills", "notes"), { recursive: true });
  writeFileSync(join(dir, "skills", "notes", "SKILL.md"), "---\nname: notes\ndescription: Read notes\n---\nNotes");
  writeFileSync(join(dir, "bot.jsonc"), JSON.stringify({ mode: "ro", includeBotsSkill: false }));
  const bot = getBot("reader", home);
  const config = loadConfig(home, JSON.stringify({ defaults: { launch: { cli: "pi" }, trust: "never" } }));
  const settings = resolveSettings(config, bot, bot.name, home);
  const options = { bot, mode: bot.mode, cwd: home, homeOpts: home, settings };
  assert.deepEqual(resolveSkills(options).entries.map(entry => entry.name), ["notes"]);
  assert.equal((await resolveTools(options)).view.mode, "ro");
  const launch = resolveLaunch(config, { botRef: bot.name });
  const command = await buildCliCommand(bot, launch, { ...options, extraSessionRules: ["Use local notes."] });
  assert.ok(command.args.includes("--no-approve"));
  const rules = command.context.promptFiles[0];
  assert.equal(rules.kind, "memory");
  assert.match(rules.rendered, /Use local notes\./);
  assert.match(rules.rendered, /read-only/);
  assert.doesNotMatch(rules.rendered, /board|taskRole|taskId|bots (ask|inbox|artifact|task)\b/i);
  assert.ok(!("board" in settings) && !("board" in bot));
});
