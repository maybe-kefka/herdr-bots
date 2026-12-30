import assert from "node:assert/strict";
import { promisify } from "node:util";
import { execFile, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { buildLaunchPlan, setupHome } from "../dist/runner/index.js";
import { PACKAGE_ROOT } from "../dist/workspace/paths.js";

const cli = join(PACKAGE_ROOT, "skills/herdr-bots/scripts/bots.mjs");

function fixture(t: TestContext) {
  const home = mkdtempSync(join(tmpdir(), "session-profile-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const { metaDir, localConfigFile } = setupHome({ homeDir: home, withSupervisor: true, withRouter: true });
  const team = join(metaDir, "teams", "crew");
  mkdirSync(team, { recursive: true });
  writeFileSync(join(team, "team.jsonc"), JSON.stringify({ leader: "lead", roles: {
    lead: { bot: "supervisor", spawn: ["audit"] }, audit: { bot: "supervisor", mode: "ro" },
  } }));
  const env = { ...process.env, HERDR_BOTS_HOME: home } as NodeJS.ProcessEnv;
  const run = (...args: string[]) => spawnSync(process.execPath, [cli, ...args, "--no-board"], {
    cwd: home, env, encoding: "utf8",
  });
  const json = (...args: string[]) => {
    const result = run(...args, "--json");
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  };
  return { home, metaDir, localConfigFile, env, run, json };
}

test("a previewed Worker gets safe delivery guidance in both packaged manuals", t => {
  const { home, env, json } = fixture(t);
  const { childEnvVars } = json("resolve", "router", "--bg", "--task-id", "review-7", "--cli", "pi");
  for (const flags of [[], ["--all"]]) {
    const result = spawnSync(process.execPath, [cli, "--skill", ...flags], {
      cwd: home, encoding: "utf8", env: { ...env, ...childEnvVars }, timeout: 10000,
    });
    assert.equal(result.status, 0, result.stderr);
    if (!flags.length) {
      assert.ok(result.stdout.includes("task=review-7"));
      assert.doesNotMatch(result.stdout, /bots task handoff/);
    }
    assert.match(result.stdout, /bots reply --result/);
    assert.match(result.stdout, /`queued`[^.\n]*`id`/);
    assert.match(result.stdout, /`unknown`[^.\n]*before retrying/);
  }
});

test("resolve derives the profile from launch facts and protects the child summary", t => {
  const { json, run, env, localConfigFile } = fixture(t);
  env.BOTS_TASK_LAUNCH_ROLE = "owner";
  const bound = (name: string, id: string) => json("resolve", name, "--bg", "--task-id", id, "--cli", "pi");
  const resident = bound("supervisor", "first");
  assert.deepEqual(resident.sessionProfile, {
    audience: "top-level", taskRole: "owner-resident", taskId: null, mode: "rw", canSpawn: true,
    spawnSummary: "self", team: null, boardEnabled: false, cli: "pi",
  });
  assert.deepEqual(JSON.parse(resident.childEnvVars.BOTS_SESSION_PROFILE), { version: 1, ...resident.sessionProfile });
  const perTask = bound("router", "second");
  assert.deepEqual(perTask.sessionProfile, { ...resident.sessionProfile, taskRole: "owner-per-task", taskId: "second",
    mode: "ro", canSpawn: false, spawnSummary: "false" });
  delete env.BOTS_TASK_LAUNCH_ROLE;
  env.BOTS_SESSION_PROFILE = resident.childEnvVars.BOTS_SESSION_PROFILE;
  env.BOTS_CURRENT_BOT = "router";
  assert.match(run("resolve", "supervisor").stderr, /Spawn denied/);
  delete env.BOTS_CURRENT_BOT;
  const worker = bound("router", "third");
  assert.deepEqual(worker.sessionProfile, { ...perTask.sessionProfile, audience: "delegated", taskRole: "worker", taskId: "third" });
  assert.equal(json("resolve", "supervisor").sessionProfile.taskRole, "none");
  const lead = json("team", "resolve", "crew").sessionProfile;
  assert.deepEqual(lead.team, { team: "crew", role: "lead" });
  assert.equal(lead.canSpawn, true);
  assert.match(lead.spawnSummary, /audit/);
  assert.equal(json("team", "resolve", "crew", "--role", "audit").sessionProfile.canSpawn, false);
  writeFileSync(localConfigFile, JSON.stringify({ bots: { supervisor: { spawn: false } } }));
  assert.equal(json("resolve", "supervisor", "--cli", "pi").sessionProfile.canSpawn, false);
  writeFileSync(localConfigFile, JSON.stringify({ defaults: { launch: { cli: "pi", env: { BOTS_SESSION_PROFILE: "fake" } } } }));
  assert.match(run("resolve", "router").stderr, /reserved variable "BOTS_SESSION_PROFILE"/);
});

test("manual readers ignore unknown or malformed summaries and never pin a resident task", async t => {
  const { env, json } = fixture(t);
  env.BOTS_TASK_LAUNCH_ROLE = "owner";
  const plan = json("resolve", "supervisor", "--task-id", "first");
  const { sessionProfileFromEnv } = await import("../dist/workspace/session-profile.js");
  const profile = (data: unknown) => sessionProfileFromEnv({ BOTS_SESSION_PROFILE: JSON.stringify(data) });
  const valid = JSON.parse(plan.childEnvVars.BOTS_SESSION_PROFILE);
  assert.deepEqual(profile({ ...valid, taskId: "old" }), plan.sessionProfile);
  assert.equal(sessionProfileFromEnv({ BOTS_SESSION_PROFILE: "bad" }), undefined);
  for (const override of [{ version: 2 }, { team: [] }, { mode: "admin" }, { canSpawn: "false" }, { taskRole: "owner" }]) {
    assert.equal(profile({ ...valid, ...override }), undefined);
  }
});

test("session rules include only relevant instructions across roles, modes, Board and spawn settings", async t => {
  const { home, metaDir } = fixture(t);
  const adapters = join(metaDir, "adapters");
  mkdirSync(adapters, { recursive: true });
  writeFileSync(join(adapters, "inspect.mjs"), `export default {
    name: "inspect", binary: "inspect", capabilities: [], build: ({sessionRules}) => ({args: [sessionRules]})
  }`);
  for (const role of ["direct", "delegated", "worker", "owner-per-task", "owner-resident"]) {
    for (const board of [false, true]) {
      for (const canSpawn of [false, true]) for (const mode of ["ro", "rw"] as const) {
        const bot = role === "owner-per-task" ? "router" : "supervisor";
        writeFileSync(join(metaDir, "config.local.jsonc"), JSON.stringify({ bots: { [bot]: { spawn: canSpawn } } }));
        const owner = role.startsWith("owner-");
        const plan = await buildLaunchPlan(bot, {
          homeOpts: home, cwd: home, cli: "inspect", board, bg: true, mode,
          taskId: owner || role === "worker" ? "current" : undefined,
          env: { ...process.env, ...(owner ? { BOTS_TASK_LAUNCH_ROLE: "owner" } : {}),
            ...(role === "delegated" ? { BOTS_CURRENT_ROLE: "starter" } : {}) },
        });
        const [rules] = plan.cliCommand.args;
        const check = (marker: string, expected: boolean) => assert.equal(rules.includes(marker), expected,
          `${marker} for ${JSON.stringify(plan.sessionProfile)}`);
        check("<session_context>", true);
        check("Keep this session responsive.", true);
        check("multi_agent", true);
        check("bots inbox", role === "direct" && board);
        check("bots run", canSpawn);
        check("bots task handoff", owner);
        check("--ack <eventId>", owner);
        check("bots ask --task-id", role === "owner-resident");
        check("$BOTS_TASK_ID", role === "worker" || role === "owner-per-task");
        check("bots reply --result", role === "worker" || role === "delegated");
        const canAsk = owner || role === "worker" || (role === "direct" && board);
        check("bots ask", canAsk);
        check("--field", canAsk);
        check("bots task use <id>", role === "owner-resident");
        check("[TASK_DIGEST]", role === "owner-resident");
        check("read-only", plan.mode === "ro");
      }
    }
  }
});

function snapshot(home: string) {
  return readdirSync(home, { recursive: true, encoding: "utf8" }).sort().map(file => {
    const { size, mtimeMs } = statSync(join(home, file));
    return [file, size, mtimeMs];
  });
}

test("packaged Pi, Codex and AGY previews share the planned rules and leave the workspace untouched", t => {
  const { home, metaDir, json, env, run } = fixture(t);
  writeFileSync(join(metaDir, "bots/supervisor/AGENTS.md"), "Static rules\n" + "a".repeat(18500));
  writeFileSync(join(metaDir, "bots/supervisor/AGENTS.local.md"), "Local rules\n" + "b".repeat(3000));
  const before = snapshot(home);
  const paths = new Set<string>();
  for (const adapter of ["pi", "codex", "agy"]) {
    for (const [role, bot, mode] of [["none", "supervisor", "rw"], ["owner-resident", "supervisor", "rw"],
      ["worker", "supervisor", "ro"], ["owner-per-task", "router", "ro"]]) {
      if (role.startsWith("owner")) env.BOTS_TASK_LAUNCH_ROLE = "owner";
      else delete env.BOTS_TASK_LAUNCH_ROLE;
      const args = ["resolve", bot, "--cli", adapter, "--mode", mode, "--bg"];
      if (role !== "none") args.push("--task-id", "red-1");
      const { sessionRulesPath, sessionProfile, cliCommand } = json(...args);
      assert.equal(sessionProfile.taskRole, role);
      assert.equal(sessionProfile.cli, adapter);
      assert.equal(sessionProfile.mode, mode);
      assert.match(sessionRulesPath, /session-rules-[a-f0-9]+\.md$/);
      assert.equal(existsSync(sessionRulesPath), false);
      paths.add(sessionRulesPath);
      const text = run(...args);
      assert.equal(text.status, 0, text.stderr);
      assert.ok(text.stdout.includes("sessionProfile") && text.stdout.includes(role) && text.stdout.includes(sessionRulesPath));
      const session = cliCommand.context.promptFiles[0];
      assert.equal(session.path, sessionRulesPath);
      assert.equal(session.rendered.includes("red-1"), role === "worker" || role === "owner-per-task");
      if (adapter === "pi") {
        assert.equal(cliCommand.args[cliCommand.args.indexOf("--append-system-prompt") + 1], sessionRulesPath);
        continue;
      }
      const layers = adapter === "agy" ? cliCommand.composedPrompt.promptLayers.map(layer => layer.content)
        : [cliCommand.args.find(arg => arg.startsWith("developer_instructions="))
          .replaceAll('\\"', '"').replaceAll("\\\\", "\\")];
      if (adapter === "agy" && bot === "supervisor") assert.ok(layers.length > 1);
      for (const layer of layers) assert.equal(layer.split("<herdr_bots_context>").length, 2);
      const combined = layers.join("\n");
      assert.ok(combined.includes(session.rendered));
      for (const tag of ["<session_context>", "<session_rules ", "</session_rules>"]) assert.equal(combined.split(tag).length, 2);
    }
  }
  assert.equal(paths.size, 12);
  assert.deepEqual(snapshot(home), before);
});

test("concurrent launches atomically publish the previewed rules for each profile", async t => {
  const { home, metaDir, json, env } = fixture(t);
  const adapters = join(metaDir, "adapters");
  mkdirSync(adapters, { recursive: true });
  writeFileSync(join(adapters, "probe.mjs"), `export default {
    name: "probe", binary: process.execPath, capabilities: [],
    build: ({context}) => ({args: ["-e", "process.stdout.write(require('node:fs').readFileSync(process.argv[1]))", context.promptFiles[0].path]})
  }`);
  const args = (mode: string) => ["supervisor", "--cli", "probe", "--mode", mode];
  const plans = ["ro", "rw"].map(mode => json("resolve", ...args(mode)));
  assert.notEqual(plans[0].sessionRulesPath, plans[1].sessionRulesPath);
  const execute = promisify(execFile);
  await Promise.all([...plans, ...plans].map(async plan => {
    const result = await execute(process.execPath, [cli, "run", ...args(plan.mode), "--no-board"], { cwd: home, env });
    assert.equal(result.stdout, plan.cliCommand.context.promptFiles[0].rendered);
  }));
  const files = readdirSync(join(metaDir, "runtime", "composed"));
  assert.equal(files.filter(file => file.startsWith("session-rules-")).length, 2);
  assert.ok(!files.some(file => file.endsWith(".tmp")));
});

test("team roster previews show the profile and planned rules for each role", t => {
  const { run, json } = fixture(t);
  const args = ["team", "resolve", "crew", "--all"];
  const text = run(...args);
  assert.equal(text.status, 0, text.stderr);
  const { roles } = json(...args);
  for (const role of roles) {
    assert.deepEqual(role.sessionProfile.team, { team: "crew", role: role.role });
    assert.ok(text.stdout.includes(role.sessionRulesPath));
    assert.equal(existsSync(role.sessionRulesPath), false);
  }
});

test("AGY digest and long prompt layers ignore any previous rules file", t => {
  const { json, metaDir } = fixture(t);
  writeFileSync(join(metaDir, "bots/router/AGENTS.md"), "Long static instruction\n" + "x".repeat(19800));
  const resolve = () => json("resolve", "router", "--cli", "agy");
  const preview = resolve();
  const original = preview.cliCommand.composedPrompt;
  assert.ok(original.promptLayers.length > 1);
  mkdirSync(join(metaDir, "runtime/composed"), { recursive: true });
  writeFileSync(preview.sessionRulesPath, "stale rules");
  const repeated = resolve().cliCommand.composedPrompt;
  assert.equal(repeated.outputPath, original.outputPath);
  assert.deepEqual(repeated.promptLayers, original.promptLayers);
});

test("static prompt sections render supplied content independently of their source path", async () => {
  const { renderPromptSection } = await import("../dist/workspace/prompt-sections.js");
  const source = { kind: "file", layer: "repo", label: "Repo", path: "a&b/AGENTS.md" } as const;
  assert.equal(renderPromptSection(source, "  Keep this rule.\n"),
    '<repo_memory source="a&amp;b/AGENTS.md">\nKeep this rule.\n</repo_memory>');
});

test("rule context escapes values without introducing prompt sections", async t => {
  const { json } = fixture(t);
  const { renderSessionRules, readSessionRules } = await import("../dist/workspace/session-rules.js");
  const { sessionProfile } = json("resolve", "router");
  const content = renderSessionRules({ ...sessionProfile, cli: `</cli>&"'`,
    team: { team: "<session_rules>", role: "<role>" } }, readSessionRules());
  assert.ok(content.includes("<cli>&lt;/cli&gt;&amp;&quot;&apos;</cli>"));
  assert.ok(content.includes("&lt;session_rules&gt;"));
  assert.equal(content.split("<session_rules").length, 2);
});
