import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { renderComposedPrompt } from "../dist/adapters/index.js";
import { materializeToolIndex } from "../dist/runner/prompt.js";
import { initBot, runDoctor, setupHome } from "../dist/runner/index.js";
import { PACKAGE_ROOT, resolveBotsPaths } from "../dist/workspace/paths.js";
import { encodeRepoPath, resolveRepoContext, writeRepoDoc } from "../dist/workspace/repo-docs.js";
import { initTeam } from "../dist/workspace/teams.js";
import { applySchemaDefaults } from "../dist/tools/index.js";

const SKILL_CLI = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "bots.mjs");
const NODE_SKILL_SRC = join(PACKAGE_ROOT, "skills", "herdr-bots");

function baseEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of Object.keys(env)) {
    if (/^BOTS_/i.test(key) || key === "HERDR_BOTS_HOME" || /^HC_/i.test(key)) delete env[key];
  }
  return env;
}

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "hb-cap-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, "workspace A");
  const repo = join(root, "target repo");
  mkdirSync(home, { recursive: true });
  mkdirSync(repo, { recursive: true });
  const { metaDir: meta, localConfigFile: configFile } = setupHome({ homeDir: home });
  initBot("worker", { homeOpts: home, callerCwd: home, mode: "rw" });
  initBot("other", { homeOpts: home, callerCwd: home, mode: "rw", spawn: true });
  const botDir = join(meta, "bots", "worker");
  const env = baseEnv();
  function bots(args: string[], options: { cwd?: string; env?: NodeJS.ProcessEnv; input?: string } = {}) {
    return spawnSync(process.execPath, [SKILL_CLI, ...args], {
      cwd: options.cwd ?? repo,
      env: { ...env, ...options.env },
      encoding: "utf8",
      input: options.input,
      timeout: 30000,
    });
  }
  function json(args: string[], options: { cwd?: string; env?: NodeJS.ProcessEnv; input?: string } = {}) {
    const res = bots([...args, "--json"], options);
    assert.equal(res.status, 0, `${args.join(" ")}\n${res.stderr}\n${res.stdout}`);
    return JSON.parse(res.stdout);
  }
  const sessionEnv = { HERDR_BOTS_HOME: home, BOTS_CURRENT_BOT: "worker", BOTS_CURRENT_MODE: "rw" };
  const writeConfig = (value: unknown) => writeFileSync(configFile, JSON.stringify(value));
  return { root, home, repo, meta, configFile, botDir, env, bots, json, sessionEnv, writeConfig };
}

function writeTool(file: string, content: string): void {
  mkdirSync(join(file, ".."), { recursive: true });
  writeFileSync(file, content);
}

test("bots skills ls/read share resolve filters and reject traversal, symlinks and filtered skills", t => {
  const { root, home, repo, meta, botDir, bots, json, sessionEnv, writeConfig } = fixture(t);
  const alpha = join(botDir, "skills", "alpha");
  mkdirSync(join(alpha, "docs"), { recursive: true });
  writeFileSync(join(alpha, "SKILL.md"), "---\nname: alpha\ndescription: Alpha helper\n---\n# Alpha\n");
  writeFileSync(join(alpha, "docs", "guide.md"), "guide body\n");
  writeFileSync(join(root, "secret.txt"), "secret\n");
  symlinkSync(join(root, "secret.txt"), join(alpha, "escape.md"));
  writeRepoDoc({ repo, file: "skills/reposkill/SKILL.md", content: "---\nname: reposkill\ndescription: Repo helper\n---\n# Repo\n", homeOpts: home });
  mkdirSync(join(repo, ".agents", "skills", "cwdskill"), { recursive: true });
  writeFileSync(join(repo, ".agents", "skills", "cwdskill", "SKILL.md"), "---\nname: cwdskill\ndescription: Cwd helper\n---\n# Cwd\n");

  const all = json(["skills", "ls"], { env: sessionEnv });
  assert.deepEqual(all.map((s: { name: string }) => s.name), ["bots-cli", "alpha", "reposkill", "cwdskill"]);
  const alphaEntry = all.find((s: { name: string }) => s.name === "alpha");
  assert.equal(alphaEntry.source, "bot");
  assert.equal(alphaEntry.description, "Alpha helper");
  assert.ok(alphaEntry.files.includes("SKILL.md"));
  assert.ok(alphaEntry.files.includes("docs/guide.md"));

  const viaEnv = bots(["skills", "ls", "--home", home], { env: baseEnv() });
  assert.equal(viaEnv.status, 1);
  assert.match(viaEnv.stderr, /No active bot or team session/);
  const explicit = json(["skills", "ls", "--home", home, "--bot", "worker", "--cwd", repo], { env: baseEnv() });
  assert.deepEqual(explicit.map((s: { name: string }) => s.name), ["bots-cli", "alpha", "reposkill", "cwdskill"]);

  assert.match(bots(["skills", "read", "alpha", "docs/guide.md"], { env: sessionEnv }).stdout, /guide body/);
  assert.match(json(["skills", "read", "alpha"], { env: sessionEnv }).content, /Alpha helper/);

  const traversal = bots(["skills", "read", "alpha", "../alpha/SKILL.md"], { env: sessionEnv });
  assert.equal(traversal.status, 1);
  assert.match(traversal.stderr, /escapes target directory/);
  const absolute = bots(["skills", "read", "alpha", "/etc/passwd"], { env: sessionEnv });
  assert.equal(absolute.status, 1);
  assert.match(absolute.stderr, /relative/);
  const symlink = bots(["skills", "read", "alpha", "escape.md"], { env: sessionEnv });
  assert.equal(symlink.status, 1);
  assert.match(symlink.stderr, /escapes skill directory/);

  writeConfig({ defaults: { launch: { cli: "pi" }, skills: { bot: ["alpha"], repo: false, cwd: false } } });
  assert.deepEqual(json(["skills", "ls"], { env: sessionEnv }).map((s: { name: string }) => s.name), ["bots-cli", "alpha"]);
  const noRepoSkills = json(["skills", "ls"], { env: { ...sessionEnv, BOTS_CURRENT_NO_REPO: "1" } });
  assert.ok(noRepoSkills.some((s: { name: string }) => s.name === "alpha"));
  assert.ok(noRepoSkills.every((s: { name: string }) => s.source !== "repo"));
  const noRepoRead = bots(["skills", "read", "reposkill"], { env: { ...sessionEnv, BOTS_CURRENT_NO_REPO: "1" } });
  assert.equal(noRepoRead.status, 1);
  const filtered = bots(["skills", "read", "reposkill"], { env: sessionEnv });
  assert.equal(filtered.status, 1);
  assert.match(filtered.stderr, /Unknown or filtered skill/);
  assert.equal(existsSync(join(meta, "repos", encodeRepoPath(resolveRepoContext({ cwd: repo, homeOpts: home })!.repoRoot))), true);
});

test("bots tools ls/show/run enforce ro, local overrides, schema validation and input styles", async t => {
  const { root, home, repo, meta, botDir, bots, json, sessionEnv, writeConfig } = fixture(t);
  writeTool(join(botDir, "tools", "echo.ts"), `
export default (s) => ({
  name: "echo",
  description: "Echo a message",
  mode: "ro",
  inputSchema: s.object({
    message: s.string().describe("text to echo"),
    times: s.integer().optional(1),
  }),
  run(input, ctx) {
    return { text: String(input.message).repeat(Number(input.times)), home: ctx.home, cwd: ctx.cwd, mode: ctx.mode };
  },
});
`);
  writeTool(join(botDir, "tools", "write.mjs"), `
export default {
  name: "write_it",
  description: "Write a value",
  mode: "rw",
  inputSchema: {
    type: "object",
    properties: { value: { type: "string" } },
    required: ["value"],
    additionalProperties: false,
  },
  run(input) { return "wrote:" + input.value; },
};
`);
  writeTool(join(botDir, "tools", "shared.ts"), "export default { description: \"Shared rw tool\", mode: \"rw\", inputSchema: { type: \"object\" }, run: () => \"shared\" };\n");
  writeTool(join(botDir, "tools", "shared.local.mjs"), "export default { name: \"shared\", description: \"Local shared tool\", mode: \"rw\", inputSchema: { type: \"object\" }, run: () => \"local\" };\n");
  writeTool(join(botDir, "extra", "extra.mjs"), "export default { name: \"extra\", description: \"Extra path tool\", mode: \"ro\", inputSchema: { type: \"object\", properties: { n: { type: \"number\" } } }, run: (input) => ({ doubled: Number(input.n ?? 0) * 2 }) };\n");
  writeTool(join(botDir, "tools", "mts_tool.mts"), "export default { name: \"mts_tool\", description: \"MTS tool\", mode: \"ro\", inputSchema: { type: \"object\" }, run: () => \"mts\" };\n");
  writeTool(join(botDir, "tools", "js_tool.js"), "export default { name: \"js_tool\", description: \"JS tool\", mode: \"ro\", inputSchema: { type: \"object\" }, run: () => \"js\" };\n");
  writeTool(join(botDir, "tools", "args.mjs"), "export default { name: \"args_tool\", description: \"Argument coercion tool\", mode: \"ro\", inputSchema: { type: \"object\", properties: { flag: { type: \"boolean\" }, tags: { type: \"array\", items: { type: \"string\" } }, options: { type: \"object\" } } }, run: (input) => input };\n");
  writeFileSync(join(botDir, "bot.jsonc"), JSON.stringify({ mode: "rw", tools: ["read", "extra/extra.mjs"] }));
  // Auto-discovery must never load tool code from the target repository.
  writeTool(join(repo, ".agents", "tools", "cwd_escape.ts"), "export default { name: \"cwd_escape\", description: \"Must not load\", mode: \"ro\", inputSchema: { type: \"object\" }, run: () => \"bad\" };\n");
  // Repository memory tools follow repoContext and the tools.repo filter.
  const repoCtx = resolveRepoContext({ cwd: repo, homeOpts: home })!;
  writeTool(join(repoCtx.dir, "tools", "repotool.ts"), "export default { name: \"repotool\", description: \"Repo memory tool\", mode: \"ro\", inputSchema: { type: \"object\" }, run: () => \"repo\" };\n");
  writeRepoDoc({ repo, file: "skills/repo-skill/SKILL.md", content: "---\nname: repo-skill\ndescription: Repo skill\n---\n# Repo skill\n", homeOpts: home });

  const listed = json(["tools", "ls"], { env: sessionEnv });
  const names = listed.map((tool: { name: string }) => tool.name);
  assert.ok(names.includes("echo"));
  assert.ok(names.includes("write_it"));
  assert.ok(names.includes("shared"));
  assert.ok(names.includes("extra"));
  assert.ok(names.includes("repotool"));
  assert.ok(!names.includes("cwd_escape"));
  const shared = listed.find((tool: { name: string }) => tool.name === "shared");
  assert.equal(shared.sourcePath, join(botDir, "tools", "shared.local.mjs"));
  assert.equal(shared.description, "Local shared tool");

  const shown = json(["tools", "show", "echo"], { env: sessionEnv });
  assert.equal(shown.mode, "ro");
  assert.equal(shown.source, "bot");
  assert.equal(shown.inputSchema.properties.message.type, "string");
  assert.deepEqual(shown.inputSchema.required, ["message"]);
  assert.match(shown.example.command, /bots tools run echo/);

  const argRun = json(["tools", "run", "echo", "--arg", "message=hi", "--arg", "times=2"], { env: sessionEnv });
  assert.equal(argRun.ok, true);
  assert.equal(argRun.mode, "rw");
  assert.deepEqual(argRun.data, { text: "hihi", home, cwd: repo, mode: "rw" });

  const inputRun = json(["tools", "run", "echo", "--input", "{\"message\":\"yo\"}"], { env: sessionEnv });
  assert.equal(inputRun.data.text, "yo");
  const stdinRun = json(["tools", "run", "echo", "--input", "-"], { env: sessionEnv, input: "{\"message\":\"pipe\"}" });
  assert.equal(stdinRun.data.text, "pipe");

  const badType = bots(["tools", "run", "echo", "--arg", "times=no", "--json"], { env: sessionEnv });
  assert.equal(badType.status, 1);
  assert.equal(JSON.parse(badType.stdout).ok, false);
  const badJson = bots(["tools", "run", "echo", "--input", "{oops", "--json"], { env: sessionEnv });
  assert.equal(badJson.status, 1);
  assert.match(JSON.parse(badJson.stdout).error, /invalid JSON/);
  const badExtra = bots(["tools", "run", "write_it", "--arg", "value=x", "--arg", "other=1", "--json"], { env: sessionEnv });
  assert.equal(badExtra.status, 1);
  assert.match(JSON.parse(badExtra.stdout).error, /unexpected property/);
  const conflict = bots(["tools", "run", "echo", "--input", "{}", "--arg", "message=x", "--json"], { env: sessionEnv });
  assert.equal(conflict.status, 1);
  assert.match(JSON.parse(conflict.stdout).error, /Choose either --input or --arg/);

  assert.equal(json(["tools", "run", "shared"], { env: sessionEnv }).data, "local");
  assert.deepEqual(json(["tools", "run", "extra", "--arg", "n=4"], { env: sessionEnv }).data, { doubled: 8 });
  assert.equal(json(["tools", "run", "mts_tool"], { env: sessionEnv }).data, "mts");
  assert.equal(json(["tools", "run", "js_tool"], { env: sessionEnv }).data, "js");
  assert.deepEqual(
    json(["tools", "run", "args_tool", "--arg", "flag=true", "--arg", "tags=a,b", "--arg", "options={\"x\":1}"], { env: sessionEnv }).data,
    { flag: true, tags: ["a", "b"], options: { x: 1 } },
  );
  const badBoolean = bots(["tools", "run", "args_tool", "--arg", "flag=yes", "--json"], { env: sessionEnv });
  assert.equal(badBoolean.status, 1);
  assert.match(JSON.parse(badBoolean.stdout).error, /true or false/);

  const roEnv = { ...sessionEnv, BOTS_CURRENT_MODE: "ro" };
  const roList = json(["tools", "ls"], { env: roEnv }).map((tool: { name: string }) => tool.name);
  assert.ok(roList.includes("echo"));
  assert.ok(roList.includes("extra"));
  assert.ok(!roList.includes("write_it"));
  assert.ok(!roList.includes("shared"));
  const allRo = json(["tools", "ls", "--all"], { env: roEnv });
  const blockedWrite = allRo.find((tool: { name: string }) => tool.name === "write_it");
  assert.equal(blockedWrite.status, "blocked");
  assert.match(blockedWrite.reason, /ro/);
  const roWrite = bots(["tools", "run", "write_it", "--arg", "value=x", "--json"], { env: roEnv });
  assert.equal(roWrite.status, 1);
  assert.match(JSON.parse(roWrite.stdout).error, /blocked in ro mode/);
  const roShow = bots(["tools", "show", "write_it"], { env: roEnv });
  assert.equal(roShow.status, 1);
  assert.match(roShow.stderr, /blocked in ro mode/);
  const widen = bots(["tools", "ls", "--mode", "rw"], { env: roEnv });
  assert.equal(widen.status, 1);
  assert.match(widen.stderr, /Cannot widen a read-only session/);
  const roExplicit = json(["tools", "ls", "--bot", "worker"], { env: roEnv }).map((tool: { name: string }) => tool.name);
  assert.ok(roExplicit.includes("echo"));
  assert.ok(!roExplicit.includes("write_it"));
  assert.ok(!roExplicit.includes("shared"));
  const roExplicitWiden = bots(["tools", "ls", "--bot", "worker", "--mode", "rw"], { env: roEnv });
  assert.equal(roExplicitWiden.status, 1);
  assert.match(roExplicitWiden.stderr, /Cannot widen a read-only session/);
  const roExplicitRun = bots(["tools", "run", "write_it", "--bot", "worker", "--arg", "value=x", "--json"], { env: roEnv });
  assert.equal(roExplicitRun.status, 1);
  assert.match(JSON.parse(roExplicitRun.stdout).error, /blocked in ro mode/);
  const noRepoEnv = { ...sessionEnv, BOTS_CURRENT_NO_REPO: "1" };
  assert.ok(!json(["tools", "ls"], { env: noRepoEnv }).some((tool: { name: string }) => tool.name === "repotool"));
  const noRepoPlan = json(["resolve", "worker", "--home", home, "--cwd", repo, "--no-board", "--no-repo"], { env: baseEnv() });
  assert.equal(noRepoPlan.childEnvVars.BOTS_CURRENT_NO_REPO, "1");
  assert.ok(!noRepoPlan.tools.available.some((tool: { name: string }) => tool.name === "repotool"));

  writeConfig({ defaults: { launch: { cli: "pi" }, tools: { bot: ["echo"] } } });
  assert.deepEqual(json(["tools", "ls"], { env: sessionEnv }).map((tool: { name: string }) => tool.name), ["echo", "repotool"]);
  const filteredAll = json(["tools", "ls", "--all"], { env: sessionEnv });
  const filteredShared = filteredAll.find((tool: { name: string }) => tool.name === "shared");
  assert.equal(filteredShared.status, "filtered");
  assert.match(filteredShared.reason, /tools\.bot/);

  writeConfig({ defaults: { launch: { cli: "pi" }, tools: { bot: false, repo: false } } });
  assert.deepEqual(json(["tools", "ls"], { env: sessionEnv }), []);
  writeConfig({ defaults: { launch: { cli: "pi" }, tools: { repo: false } } });
  const noRepo = json(["tools", "ls"], { env: sessionEnv }).map((tool: { name: string }) => tool.name);
  assert.ok(!noRepo.includes("repotool"));
  assert.ok(noRepo.includes("echo"));
  writeConfig({ defaults: { launch: { cli: "pi" } } });
  assert.ok(existsSync(join(meta, "repos")));

  const repoRoot = repoCtx.repoRoot;
  const nestedWithRepo = json(["resolve", "worker", "--home", home, "--cwd", repo, "--no-board"], {
    env: { ...baseEnv(), HERDR_BOTS_HOME: home, BOTS_CURRENT_BOT: "other", BOTS_CURRENT_MODE: "rw", BOTS_CURRENT_NO_REPO: "1", BOTS_CURRENT_REPO: "/stale/repo" },
  });
  assert.equal(nestedWithRepo.childEnvVars.BOTS_CURRENT_NO_REPO, "0");
  assert.equal(nestedWithRepo.childEnvVars.BOTS_CURRENT_REPO, repoRoot);
  const childEnvWithRepo = {
    ...baseEnv(), HERDR_BOTS_HOME: home, BOTS_CURRENT_BOT: "worker", BOTS_CURRENT_MODE: "rw",
    BOTS_CURRENT_NO_REPO: "1", BOTS_CURRENT_REPO: "/stale/repo", ...nestedWithRepo.childEnvVars,
  };
  const childSkillsWithRepo = json(["skills", "ls"], { env: childEnvWithRepo, cwd: repo });
  assert.deepEqual(
    childSkillsWithRepo.map((s: { name: string }) => s.name).sort(),
    nestedWithRepo.skills.map((s: { name: string }) => s.name).sort(),
  );
  assert.ok(childSkillsWithRepo.some((s: { name: string }) => s.name === "repo-skill"));
  const childToolsWithRepo = json(["tools", "ls"], { env: childEnvWithRepo, cwd: repo });
  assert.deepEqual(
    childToolsWithRepo.map((t: { name: string }) => t.name).sort(),
    nestedWithRepo.tools.available.map((t: { name: string }) => t.name).sort(),
  );
  assert.ok(childToolsWithRepo.some((t: { name: string }) => t.name === "repotool"));

  const insideBotsHome = join(home, ".herdr-bots");
  const nestedNoRepo = json(["resolve", "worker", "--home", home, "--cwd", insideBotsHome, "--no-board"], {
    env: { ...baseEnv(), HERDR_BOTS_HOME: home, BOTS_CURRENT_REPO: repoRoot, BOTS_CURRENT_NO_REPO: "0" },
  });
  assert.equal(nestedNoRepo.childEnvVars.BOTS_CURRENT_REPO, "");
  const childEnvNoRepo = {
    ...baseEnv(), HERDR_BOTS_HOME: home, BOTS_CURRENT_BOT: "worker", BOTS_CURRENT_MODE: "rw",
    BOTS_CURRENT_REPO: repoRoot, BOTS_CURRENT_NO_REPO: "0", ...nestedNoRepo.childEnvVars,
  };
  const childSkillsNoRepo = json(["skills", "ls"], { env: childEnvNoRepo, cwd: insideBotsHome });
  assert.deepEqual(
    childSkillsNoRepo.map((s: { name: string }) => s.name).sort(),
    nestedNoRepo.skills.map((s: { name: string }) => s.name).sort(),
  );
  assert.ok(!childSkillsNoRepo.some((s: { name: string }) => s.name === "repo-skill"));
  const childToolsNoRepo = json(["tools", "ls"], { env: childEnvNoRepo, cwd: insideBotsHome });
  assert.deepEqual(
    childToolsNoRepo.map((t: { name: string }) => t.name).sort(),
    nestedNoRepo.tools.available.map((t: { name: string }) => t.name).sort(),
  );
  assert.ok(!childToolsNoRepo.some((t: { name: string }) => t.name === "repotool"));

  writeTool(join(repoCtx.dir, "tools", "repo_dup_a.mjs"), "export default { name: \"repo_dup\", description: \"Repo dup A\", mode: \"ro\", inputSchema: { type: \"object\" }, run: () => 1 };\n");
  writeTool(join(repoCtx.dir, "tools", "repo_dup_b.mjs"), "export default { name: \"repo_dup\", description: \"Repo dup B\", mode: \"ro\", inputSchema: { type: \"object\" }, run: () => 2 };\n");
  const repoDupReport = await runDoctor(home);
  const repoDupCheck = repoDupReport.checks.find((check) => check.name === `tools:repo:${repoCtx.encoded}`);
  assert.equal(repoDupCheck?.ok, false);
  assert.match(repoDupCheck!.detail, /Duplicate tool "repo_dup"/);
});

test("team role tools assign team and role layers while unassigned team tools stay filtered", async t => {
  const { root, home, repo, bots, json, sessionEnv } = fixture(t);
  initTeam(resolveBotsPaths(home), "crew", "worker", true);
  const teamDir = join(home, ".herdr-bots", "teams.local", "crew");
  const teamFile = join(teamDir, "team.jsonc");
  const team = JSON.parse(readFileSync(teamFile, "utf8"));
  team.roles.leader.mode = "ro";
  team.roles.leader.tools = ["teamtool", "rwteam", "extra/role.mjs"];
  writeFileSync(teamFile, JSON.stringify(team, null, 2));
  writeTool(join(teamDir, "tools", "teamtool.ts"), "export default { name: \"teamtool\", description: \"Team ro tool\", mode: \"ro\", inputSchema: { type: \"object\" }, run: () => \"team\" };\n");
  writeTool(join(teamDir, "tools", "rwteam.mjs"), "export default { name: \"rwteam\", description: \"Team rw tool\", mode: \"rw\", inputSchema: { type: \"object\" }, run: () => \"rw\" };\n");
  writeTool(join(teamDir, "tools", "unassigned.mjs"), "export default { name: \"unassigned\", description: \"Unassigned team tool\", mode: \"ro\", inputSchema: { type: \"object\" }, run: () => \"no\" };\n");
  writeTool(join(teamDir, "extra", "role.mjs"), "export default { name: \"roletool\", description: \"Role path tool\", mode: \"ro\", inputSchema: { type: \"object\" }, run: () => \"role\" };\n");

  const sessionTeamEnv = {
    ...sessionEnv,
    HERDR_BOTS_HOME: home,
    BOTS_CURRENT_TEAM: "crew",
    BOTS_CURRENT_ROLE: "leader",
    BOTS_TEAM_RUN_ID: "11111111-1111-1111-1111-111111111111",
    BOTS_CURRENT_MODE: "rw",
  };
  const listed = json(["tools", "ls", "--all"], { env: sessionTeamEnv });
  const teamtool = listed.find((tool: { name: string }) => tool.name === "teamtool");
  assert.equal(teamtool.source, "team");
  const roletool = listed.find((tool: { name: string }) => tool.name === "roletool");
  assert.equal(roletool.source, "role");
  const unassigned = listed.find((tool: { name: string }) => tool.name === "unassigned");
  assert.equal(unassigned.status, "filtered");
  assert.match(unassigned.reason, /Not assigned to role leader/);

  assert.equal(json(["tools", "run", "teamtool"], { env: sessionTeamEnv }).data, "team");
  assert.equal(json(["tools", "run", "roletool"], { env: sessionTeamEnv }).data, "role");

  const explicit = json(["tools", "ls", "--home", home, "--team", "crew", "--role", "leader", "--cwd", repo], { env: baseEnv() });
  assert.ok(explicit.some((tool: { name: string }) => tool.name === "teamtool"));
  assert.ok(!explicit.some((tool: { name: string }) => tool.name === "rwteam"), "ro role blocks rw team tool");
  const explicitAll = json(["tools", "ls", "--all", "--home", home, "--team", "crew", "--role", "leader", "--cwd", repo], { env: baseEnv() });
  assert.equal(explicitAll.find((tool: { name: string }) => tool.name === "rwteam").status, "blocked");
  const explicitWiden = bots(["tools", "ls", "--home", home, "--team", "crew", "--role", "leader", "--mode", "rw"], { env: baseEnv() });
  assert.equal(explicitWiden.status, 1);
  assert.match(explicitWiden.stderr, /Cannot widen a read-only role/);

  team.roles.leader.mode = "rw";
  team.roles.leader.tools = ["rwteam"];
  writeFileSync(teamFile, JSON.stringify(team, null, 2));
  const roSessionEnv = { ...baseEnv(), HERDR_BOTS_HOME: home, BOTS_CURRENT_MODE: "ro" };
  const roRoleList = json(["tools", "ls", "--home", home, "--team", "crew", "--role", "leader", "--cwd", repo], { env: roSessionEnv });
  assert.ok(!roRoleList.some((tool: { name: string }) => tool.name === "rwteam"));
  const roRoleAll = json(["tools", "ls", "--all", "--home", home, "--team", "crew", "--role", "leader", "--cwd", repo], { env: roSessionEnv });
  assert.equal(roRoleAll.find((tool: { name: string }) => tool.name === "rwteam").status, "blocked");
  const roRoleWiden = bots(["tools", "ls", "--home", home, "--team", "crew", "--role", "leader", "--mode", "rw"], { env: roSessionEnv });
  assert.equal(roRoleWiden.status, 1);
  assert.match(roRoleWiden.stderr, /Cannot widen a read-only session/);
  team.roles.leader.tools = [];
  writeFileSync(teamFile, JSON.stringify(team, null, 2));
  const emptyRole = json(["tools", "ls", "--home", home, "--team", "crew", "--role", "leader", "--cwd", repo], { env: baseEnv() });
  assert.ok(!emptyRole.some((tool: { name: string }) => tool.name === "teamtool"));
  writeTool(join(teamDir, "tools", "dup_a.mjs"), "export default { name: \"team_dup\", description: \"Dup A\", mode: \"ro\", inputSchema: { type: \"object\" }, run: () => 1 };\n");
  writeTool(join(teamDir, "tools", "dup_b.mjs"), "export default { name: \"team_dup\", description: \"Dup B\", mode: \"ro\", inputSchema: { type: \"object\" }, run: () => 2 };\n");
  const dupReport = await runDoctor(home);
  const dupCheck = dupReport.checks.find((check) => check.name === "tools:team:crew");
  assert.equal(dupCheck?.ok, false);
  assert.match(dupCheck!.detail, /Duplicate tool "team_dup"/);
  assert.match(dupCheck!.detail, /dup_a\.mjs.*dup_b\.mjs|dup_b\.mjs.*dup_a\.mjs/);
  rmSync(join(teamDir, "tools", "dup_a.mjs"));
  rmSync(join(teamDir, "tools", "dup_b.mjs"));
  writeTool(join(teamDir, "extra", "role_a.mjs"), "export default { name: \"role_dup\", description: \"Role dup A\", mode: \"ro\", inputSchema: { type: \"object\" }, run: () => 1 };\n");
  writeTool(join(teamDir, "extra", "role_b.mjs"), "export default { name: \"role_dup\", description: \"Role dup B\", mode: \"ro\", inputSchema: { type: \"object\" }, run: () => 2 };\n");
  team.roles.leader.tools = ["extra/role_a.mjs", "extra/role_b.mjs"];
  writeFileSync(teamFile, JSON.stringify(team, null, 2));
  const dupRoleReport = await runDoctor(home);
  const dupRoleCheck = dupRoleReport.checks.find((check) => check.name === "tools:team:crew");
  assert.equal(dupRoleCheck?.ok, false);
  assert.match(dupRoleCheck!.detail, /Duplicate tool "role_dup"/);

  const outsideTeamTool = join(root, "team-outside.mjs");
  writeTool(outsideTeamTool, "export default { name: \"outside_team\", description: \"Outside\", mode: \"ro\", inputSchema: { type: \"object\" }, run: () => 1 };\n");
  for (const badPath of [outsideTeamTool, "../../../../team-outside.mjs"]) {
    team.roles.leader.tools = [badPath];
    writeFileSync(teamFile, JSON.stringify(team, null, 2));
    const res = bots(["tools", "ls", "--home", home, "--team", "crew", "--role", "leader", "--cwd", repo], { env: baseEnv() });
    assert.equal(res.status, 1);
    assert.match(res.stderr, /relative|escapes/);
  }
  symlinkSync(outsideTeamTool, join(teamDir, "extra", "escape.mjs"));
  team.roles.leader.tools = ["extra/escape.mjs"];
  writeFileSync(teamFile, JSON.stringify(team, null, 2));
  const symlinkRes = bots(["tools", "ls", "--home", home, "--team", "crew", "--role", "leader", "--cwd", repo], { env: baseEnv() });
  assert.equal(symlinkRes.status, 1);
  assert.match(symlinkRes.stderr, /symlink|escapes/);
});

test("config validation, offline tool.d.ts refresh, resolve preview and doctor tool checks stay consistent", async t => {
  const { root, home, repo, meta, botDir, bots, json, sessionEnv, writeConfig } = fixture(t);
  writeTool(join(botDir, "tools", "echo.ts"), "export default { name: \"echo\", description: \"Echo tool\", mode: \"ro\", inputSchema: { type: \"object\", properties: { message: { type: \"string\" } }, required: [\"message\"] }, run: (input) => String(input.message) };\n");
  writeTool(join(botDir, "tools", "write.mjs"), "export default { name: \"write\", description: \"Write tool\", mode: \"rw\", inputSchema: { type: \"object\" }, run: () => \"ok\" };\n");
  const skillDir = join(botDir, "skills", "demo");
  mkdirSync(skillDir, { recursive: true });
  writeFileSync(join(skillDir, "SKILL.md"), "---\nname: demo\ndescription: Demo skill\n---\n# Demo\n");
  writeFileSync(join(botDir, "bot.jsonc"), JSON.stringify({ mode: "rw", tools: ["missing/tool.ts"] }));

  for (const [config, field] of [
    [{ defaults: { launch: { cli: "pi" }, tools: { cwd: false } } }, /tools\.cwd/],
    [{ defaults: { launch: { cli: "pi" }, tools: { bot: ["Bad Name"] } } }, /tools\.bot/],
    [{ roles: { "crew/leader": { tools: { bot: "yes" } } } }, /tools\.bot/],
  ] as const) {
    writeConfig(config);
    const res = bots(["resolve", "worker", "--home", home, "--cwd", repo, "--no-board"], { env: baseEnv() });
    assert.equal(res.status, 1);
    assert.match(res.stderr, field);
  }
  writeConfig({ defaults: { launch: { cli: "pi" } } });

  for (const badTools of ["read", ["bad name"]]) {
    writeFileSync(join(botDir, "bot.jsonc"), JSON.stringify({ mode: "rw", tools: badTools }));
    const res = bots(["resolve", "worker", "--home", home, "--cwd", repo, "--no-board"], { env: baseEnv() });
    assert.equal(res.status, 1);
    assert.match(res.stderr, /Invalid tools/);
  }
  const outsideTool = join(root, "outside-tool.mjs");
  writeTool(outsideTool, "export default { name: \"outside_bot\", description: \"Outside\", mode: \"ro\", inputSchema: { type: \"object\" }, run: () => 1 };\n");
  for (const badPath of [outsideTool, "../../../../outside-tool.mjs"]) {
    writeFileSync(join(botDir, "bot.jsonc"), JSON.stringify({ mode: "rw", tools: [badPath] }));
    const res = bots(["resolve", "worker", "--home", home, "--cwd", repo, "--no-board"], { env: baseEnv() });
    assert.equal(res.status, 1);
    assert.match(res.stderr, /relative|escapes/);
  }
  mkdirSync(join(botDir, "extra"), { recursive: true });
  symlinkSync(outsideTool, join(botDir, "extra", "escape.mjs"));
  writeFileSync(join(botDir, "bot.jsonc"), JSON.stringify({ mode: "rw", tools: ["extra/escape.mjs"] }));
  const symlinkBotRes = bots(["resolve", "worker", "--home", home, "--cwd", repo, "--no-board"], { env: baseEnv() });
  assert.equal(symlinkBotRes.status, 1);
  assert.match(symlinkBotRes.stderr, /symlink|escapes/);
  rmSync(join(botDir, "extra", "escape.mjs"));
  writeFileSync(join(botDir, "bot.jsonc"), JSON.stringify({ mode: "rw", tools: ["missing/tool.ts"] }));

  const toolTypes = join(meta, "runtime", "types", "tool.d.ts");
  assert.equal(existsSync(toolTypes), true);
  assert.equal(readFileSync(toolTypes, "utf8"), readFileSync(join(PACKAGE_ROOT, "assets", "types", "tool.d.ts"), "utf8"));
  writeFileSync(toolTypes, "stale");
  setupHome({ homeDir: home });
  assert.equal(readFileSync(toolTypes, "utf8"), readFileSync(join(PACKAGE_ROOT, "assets", "types", "tool.d.ts"), "utf8"));

  const preview = json(["resolve", "worker", "--home", home, "--cwd", repo, "--no-board", "--mode", "ro"], { env: baseEnv() });
  assert.equal(preview.mode, "ro");
  assert.deepEqual(preview.tools.available.map((tool: { name: string }) => tool.name), ["echo"]);
  assert.equal(preview.tools.blocked.find((tool: { name: string }) => tool.name === "write").mode, "rw");
  assert.deepEqual(preview.tools.missingToolPaths, [join(botDir, "missing", "tool.ts")]);
  assert.ok(preview.skills.some((skill: { name: string; source: string }) => skill.name === "demo" && skill.source === "bot"));
  assert.ok(preview.cliCommand.toolIndexFiles.length === 1);
  assert.equal(existsSync(preview.cliCommand.toolIndexFiles[0].outputPath), false, "resolve must stay read-only");
  assert.ok(preview.cliCommand.args.includes(preview.cliCommand.toolIndexFiles[0].outputPath));
  assert.equal(existsSync(join(meta, "runtime", "composed")), false);
  materializeToolIndex(preview.cliCommand.toolIndexFiles[0]);
  const toolIndexText = readFileSync(preview.cliCommand.toolIndexFiles[0].outputPath, "utf8");
  assert.match(toolIndexText, /<available_tools>/);
  assert.match(toolIndexText, /echo/);
  assert.doesNotMatch(toolIndexText, /inputSchema|properties/);

  const piPlan = json(["resolve", "worker", "--home", home, "--cwd", repo, "--no-board", "--cli", "pi"], { env: baseEnv() });
  assert.equal(piPlan.cliCommand.args.filter((arg: string) => arg === "--append-system-prompt").length, 3);
  assert.ok(piPlan.cliCommand.context.skillPaths.includes(join(botDir, "skills")));
  const codexPlan = json(["resolve", "worker", "--home", home, "--cwd", repo, "--no-board", "--cli", "codex"], { env: baseEnv() });
  const codexRendered = renderComposedPrompt(codexPlan.cliCommand.composedPrompt);
  assert.match(codexRendered, /<available_skills>/);
  assert.match(codexRendered, /bots skills read <name>/);
  assert.match(codexRendered, /<available_tools>/);
  assert.match(codexRendered, /echo/);
  assert.match(codexRendered, /bots tools show <name>/);
  const agyPlan = json(["resolve", "worker", "--home", home, "--cwd", repo, "--no-board", "--cli", "agy"], { env: baseEnv() });
  assert.match(renderComposedPrompt(agyPlan.cliCommand.composedPrompt), /<available_tools>/);

  initBot("plain", { homeOpts: home, callerCwd: home, mode: "ro", local: true });
  const plainPlan = json(["resolve", "plain", "--home", home, "--cwd", repo, "--no-board", "--cli", "codex"], { env: baseEnv() });
  const plainRendered = renderComposedPrompt(plainPlan.cliCommand.composedPrompt);
  assert.doesNotMatch(plainRendered, /<available_tools>/);
  const plainPi = json(["resolve", "plain", "--home", home, "--cwd", repo, "--no-board", "--cli", "pi"], { env: baseEnv() });
  assert.equal(plainPi.cliCommand.args.filter((arg: string) => arg === "--append-system-prompt").length, 2);

  writeFileSync(join(botDir, "bot.jsonc"), JSON.stringify({ mode: "rw" }));
  const report = await runDoctor(home);
  const toolsCheck = report.checks.find((check) => check.name === "tools:worker");
  assert.ok(toolsCheck?.ok, toolsCheck?.detail);
  assert.ok(report.checks.find((check) => check.name === "session-rules")?.ok);
  writeTool(join(botDir, "tools", "broken.ts"), "export default (s) => ({ name: \"broken\", description: \"Broken tool\" });\n");
  const broken = await runDoctor(home);
  const brokenCheck = broken.checks.find((check) => check.name === "tools:worker");
  assert.equal(brokenCheck?.ok, false);
  assert.match(brokenCheck!.detail, /broken\.ts/);
  assert.equal(broken.checks.find((check) => check.name === "session-rules")?.ok, true);
  rmSync(join(botDir, "tools", "broken.ts"));
  writeTool(join(botDir, "tools", "dup_one.mjs"), "export default { name: \"dup_bot\", description: \"Dup one\", mode: \"ro\", inputSchema: { type: \"object\" }, run: () => 1 };\n");
  writeTool(join(botDir, "tools", "dup_two.mjs"), "export default { name: \"dup_bot\", description: \"Dup two\", mode: \"ro\", inputSchema: { type: \"object\" }, run: () => 2 };\n");
  const dupBotReport = await runDoctor(home);
  const dupBotCheck = dupBotReport.checks.find((check) => check.name === "tools:worker");
  assert.equal(dupBotCheck?.ok, false);
  assert.match(dupBotCheck!.detail, /Duplicate tool "dup_bot"/);
  assert.match(dupBotCheck!.detail, /dup_one\.mjs/);
  assert.match(dupBotCheck!.detail, /dup_two\.mjs/);
  assert.equal(dupBotReport.checks.find((check) => check.name === "session-rules")?.ok, true);

  const normalized = applySchemaDefaults({ type: "object", properties: {} }, JSON.parse('{"__proto__":{"polluted":true}}')) as Record<string, unknown>;
  assert.equal(Object.hasOwn(normalized, "__proto__"), true);
  assert.equal(Object.getPrototypeOf(normalized), Object.prototype);
  assert.equal(({} as { polluted?: boolean }).polluted, undefined);
});

test("doctor reports controlled tool path failures as isolated checks", t => {
  const { root, home, repo, meta, botDir, bots } = fixture(t);
  const outsideBotTools = join(root, "outside-bot-tools");
  mkdirSync(outsideBotTools, { recursive: true });
  writeTool(join(outsideBotTools, "evil.mjs"), "export default { name: \"evil\", description: \"Outside\", mode: \"ro\", inputSchema: { type: \"object\" }, run: () => 1 };\n");
  symlinkSync(outsideBotTools, join(botDir, "tools"));

  const repoRoot = resolveRepoContext({ cwd: repo, homeOpts: home })!.repoRoot;
  const repoMemory = join(meta, "repos", encodeRepoPath(repoRoot));
  mkdirSync(repoMemory, { recursive: true });
  const outsideRepoTools = join(root, "outside-repo-tools");
  mkdirSync(outsideRepoTools, { recursive: true });
  writeTool(join(outsideRepoTools, "evil_repo.mjs"), "export default { name: \"evil_repo\", description: \"Outside repo\", mode: \"ro\", inputSchema: { type: \"object\" }, run: () => 1 };\n");
  symlinkSync(outsideRepoTools, join(repoMemory, "tools"));

  initBot("badbot", { homeOpts: home, callerCwd: home, mode: "rw" });
  writeFileSync(join(meta, "bots", "badbot", "bot.jsonc"), JSON.stringify({ mode: "rw", tools: ["/tmp/evil-outside.mjs"] }));

  const res = bots(["doctor", "--home", home, "--json"], { env: baseEnv() });
  assert.equal(res.status, 1, res.stderr);
  const report = JSON.parse(res.stdout);
  const workerTools = report.checks.find((check: { name: string }) => check.name === "tools:worker");
  assert.equal(workerTools?.ok, false);
  assert.match(workerTools!.detail, /symlink|escapes/);
  const repoTools = report.checks.find((check: { name: string }) => check.name === `tools:repo:${encodeRepoPath(repoRoot)}`);
  assert.equal(repoTools?.ok, false);
  assert.match(repoTools!.detail, /symlink|escapes/);
  const badBot = report.checks.find((check: { name: string }) => check.name === "bot:badbot");
  assert.equal(badBot?.ok, false);
  assert.match(badBot!.detail, /Invalid tools entry|relative|escapes/);
  assert.equal(report.checks.find((check: { name: string }) => check.name === "session-rules")?.ok, true);
});

test("session mode default and relative peer identity match launch preview", t => {
  const { root, home, repo, botDir, bots, json, writeConfig } = fixture(t);
  writeTool(join(botDir, "tools", "rw_tool.mjs"), "export default { name: \"rw_tool\", description: \"RW tool\", mode: \"rw\", inputSchema: { type: \"object\" }, run: () => \"rw-ok\" };\n");
  writeFileSync(join(botDir, "bot.jsonc"), JSON.stringify({ mode: "ro" }));
  const plan = json(["resolve", "worker", "--home", home, "--cwd", repo, "--no-board", "--mode", "rw"], { env: baseEnv() });
  assert.equal(plan.mode, "rw");
  assert.ok(plan.tools.available.some((tool: { name: string }) => tool.name === "rw_tool"));
  assert.equal(plan.childEnvVars.BOTS_CURRENT_MODE, "rw");
  const childEnv = { ...baseEnv(), ...plan.childEnvVars };
  const childTools = json(["tools", "ls"], { env: childEnv, cwd: repo });
  assert.ok(childTools.some((tool: { name: string }) => tool.name === "rw_tool"));
  const childRun = json(["tools", "run", "rw_tool"], { env: childEnv, cwd: repo });
  assert.equal(childRun.data, "rw-ok");
  assert.equal(childRun.mode, "rw");

  const peer = join(root, "peer B");
  mkdirSync(peer, { recursive: true });
  setupHome({ homeDir: peer });
  const peerBot = initBot("worker", { homeOpts: peer, callerCwd: peer, mode: "rw" });
  const peerSkill = join(peerBot.dir, "skills", "peer-skill");
  mkdirSync(peerSkill, { recursive: true });
  writeFileSync(join(peerSkill, "SKILL.md"), "---\nname: peer-skill\ndescription: Peer skill\n---\n# Peer\n");
  writeTool(join(peerBot.dir, "tools", "peer_tool.mjs"), "export default { name: \"peer_tool\", description: \"Peer tool\", mode: \"ro\", inputSchema: { type: \"object\" }, run: () => \"peer\" };\n");
  const peerPlan = json(["resolve", "../peer B:worker", "--home", home, "--no-board"], { env: baseEnv(), cwd: repo });
  assert.equal(peerPlan.bot.dir, peerBot.dir);
  assert.equal(peerPlan.childEnvVars.BOTS_CURRENT_BOT, `${peer}:worker`);
  assert.equal(peerPlan.childEnvVars.BOTS_CURRENT_BOT_REF, "../peer B:worker");
  const peerChildEnv = { ...baseEnv(), ...peerPlan.childEnvVars };
  const peerChildSkills = json(["skills", "ls"], { env: peerChildEnv, cwd: peerPlan.cwd });
  assert.deepEqual(
    peerChildSkills.map((skill: { name: string }) => skill.name).sort(),
    peerPlan.skills.map((skill: { name: string }) => skill.name).sort(),
  );
  assert.ok(peerChildSkills.some((skill: { name: string }) => skill.name === "peer-skill"));

  writeConfig({
    defaults: { launch: { cli: "pi" } },
    bots: { "../peer B:worker": { skills: { bot: false }, tools: { bot: false } } },
  });
  const filteredPeerPlan = json(["resolve", "../peer B:worker", "--home", home, "--no-board"], { env: baseEnv(), cwd: repo });
  assert.ok(!filteredPeerPlan.skills.some((skill: { name: string }) => skill.name === "peer-skill"));
  assert.ok(!filteredPeerPlan.tools.available.some((tool: { name: string }) => tool.name === "peer_tool"));
  const filteredChildEnv = { ...baseEnv(), ...filteredPeerPlan.childEnvVars };
  const filteredChildSkills = json(["skills", "ls"], { env: filteredChildEnv, cwd: filteredPeerPlan.cwd });
  assert.ok(!filteredChildSkills.some((skill: { name: string }) => skill.name === "peer-skill"));
  assert.deepEqual(
    filteredChildSkills.map((skill: { name: string }) => skill.name).sort(),
    filteredPeerPlan.skills.map((skill: { name: string }) => skill.name).sort(),
  );
  const filteredChildTools = json(["tools", "ls"], { env: filteredChildEnv, cwd: filteredPeerPlan.cwd });
  assert.deepEqual(
    filteredChildTools.map((tool: { name: string }) => tool.name).sort(),
    filteredPeerPlan.tools.available.map((tool: { name: string }) => tool.name).sort(),
  );

  const nestedPeer = join(repo, "sub", "peer");
  mkdirSync(nestedPeer, { recursive: true });
  setupHome({ homeDir: nestedPeer });
  const nestedBot = initBot("worker", { homeOpts: nestedPeer, callerCwd: nestedPeer, mode: "rw" });
  const nestedSkill = join(nestedBot.dir, "skills", "sub-skill");
  mkdirSync(nestedSkill, { recursive: true });
  writeFileSync(join(nestedSkill, "SKILL.md"), "---\nname: sub-skill\ndescription: Nested peer skill\n---\n# Sub\n");
  const nestedPlan = json(["resolve", "sub/peer:worker", "--home", home, "--no-board"], { env: baseEnv(), cwd: repo });
  assert.equal(nestedPlan.bot.dir, nestedBot.dir);
  assert.equal(nestedPlan.childEnvVars.BOTS_CURRENT_BOT, `${nestedPeer}:worker`);
  assert.equal(nestedPlan.childEnvVars.BOTS_CURRENT_BOT_REF, "sub/peer:worker");
  const nestedChildEnv = { ...baseEnv(), ...nestedPlan.childEnvVars };
  const nestedChildSkills = json(["skills", "ls"], { env: nestedChildEnv, cwd: nestedPlan.cwd });
  assert.deepEqual(
    nestedChildSkills.map((skill: { name: string }) => skill.name).sort(),
    nestedPlan.skills.map((skill: { name: string }) => skill.name).sort(),
  );
  assert.ok(nestedChildSkills.some((skill: { name: string }) => skill.name === "sub-skill"));
});

test("packaged Skill works in an external repository without herdr-bots or node_modules", t => {
  const root = mkdtempSync(join(tmpdir(), "hb-cross-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const skillCopy = join(root, "isolated-skill");
  cpSync(NODE_SKILL_SRC, skillCopy, { recursive: true });
  const cli = join(skillCopy, "scripts", "bots.mjs");
  const home = join(root, "repo A");
  const external = join(root, "repo B");
  mkdirSync(home, { recursive: true });
  mkdirSync(external, { recursive: true });
  const cleanPath = "/usr/bin:/bin";
  const runEnv: NodeJS.ProcessEnv = { ...baseEnv(), PATH: cleanPath };
  const runCli = (args: string[], options: { cwd?: string; env?: NodeJS.ProcessEnv } = {}) =>
    spawnSync(process.execPath, [cli, ...args], {
      cwd: options.cwd ?? home,
      env: { ...runEnv, ...options.env },
      encoding: "utf8",
      timeout: 30000,
    });
  assert.equal(runCli(["setup", "--home", home, "--with-coordinator"]).status, 0);
  const init = runCli(["init", "worker", "--home", home, "--mode", "rw"], { cwd: home });
  assert.equal(init.status, 0, init.stderr);
  const botDir = join(home, ".herdr-bots", "bots", "worker");
  writeTool(join(botDir, "tools", "echo.ts"), "export default (s) => ({ name: \"echo\", description: \"Cross repo echo\", mode: \"ro\", inputSchema: s.object({ message: s.string() }), run: (input, ctx) => ({ message: input.message, home: ctx.home, cwd: ctx.cwd }) });\n");
  writeTool(join(botDir, "tools", "write.mjs"), "export default { name: \"write\", description: \"Cross repo write\", mode: \"rw\", inputSchema: { type: \"object\", properties: { value: { type: \"string\" } }, required: [\"value\"] }, run: (input) => \"wrote:\" + input.value };\n");
  const demo = join(botDir, "skills", "demo");
  mkdirSync(demo, { recursive: true });
  writeFileSync(join(demo, "SKILL.md"), "---\nname: demo\ndescription: Cross repo skill\n---\n# Demo skill\n");

  const outputFile = join(root, "probe-output.json");
  const probeScript = join(root, "probe-agent.mjs");
  writeFileSync(probeScript, `
import { writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
const output = process.argv[2];
function run(args, input) {
  const res = spawnSync("bots", args, { encoding: "utf8", input, env: { ...process.env } });
  return { status: res.status, stdout: res.stdout, stderr: res.stderr };
}
const results = {
  cwd: process.cwd(),
  skillsLs: run(["skills", "ls", "--json"]),
  skillsRead: run(["skills", "read", "demo"]),
  toolsLs: run(["tools", "ls", "--json"]),
  toolsShow: run(["tools", "show", "echo", "--json"]),
  echoRun: run(["tools", "run", "echo", "--input", "-", "--json"], JSON.stringify({ message: "cross" })),
  writeRun: run(["tools", "run", "write", "--arg", "value=ok", "--json"]),
  writeRo: run(["tools", "run", "write", "--mode", "ro", "--arg", "value=no", "--json"]),
};
writeFileSync(output, JSON.stringify(results));
`);
  const adapters = join(home, ".herdr-bots", "adapters");
  mkdirSync(adapters, { recursive: true });
  writeFileSync(join(adapters, "stub.mjs"), `export default {
  name: "stub",
  binary: process.execPath,
  capabilities: ["skills"],
  build: () => ({ args: [${JSON.stringify(probeScript)}, ${JSON.stringify(outputFile)}], rulesDelivered: true })
};\n`);
  writeFileSync(join(home, ".herdr-bots", "config.local.jsonc"), JSON.stringify({ defaults: { launch: { cli: "stub" } } }));
  const run = runCli(["run", "worker", "--home", home, "--cwd", external, "--no-board"], { cwd: root });
  assert.equal(run.status, 0, run.stderr);
  assert.equal(existsSync(outputFile), true);
  const results = JSON.parse(readFileSync(outputFile, "utf8"));
  assert.equal(results.cwd, external);
  assert.equal(results.skillsLs.status, 0);
  const skills = JSON.parse(results.skillsLs.stdout);
  assert.ok(skills.some((skill: { name: string }) => skill.name === "demo"));
  assert.equal(results.skillsRead.status, 0);
  assert.match(results.skillsRead.stdout, /Demo skill/);
  assert.equal(results.toolsLs.status, 0);
  assert.deepEqual(JSON.parse(results.toolsLs.stdout).map((tool: { name: string }) => tool.name).sort(), ["echo", "write"]);
  assert.equal(results.toolsShow.status, 0);
  assert.equal(JSON.parse(results.toolsShow.stdout).inputSchema.properties.message.type, "string");
  assert.equal(results.echoRun.status, 0);
  const echo = JSON.parse(results.echoRun.stdout);
  assert.equal(echo.data.message, "cross");
  assert.equal(echo.data.home, home);
  assert.equal(echo.data.cwd, external);
  assert.equal(results.writeRun.status, 0);
  assert.equal(JSON.parse(results.writeRun.stdout).data, "wrote:ok");
  assert.equal(results.writeRo.status, 1);
  const writeRo = JSON.parse(results.writeRo.stdout);
  assert.equal(writeRo.ok, false);
  assert.match(writeRo.error, /blocked in ro mode/);
});
