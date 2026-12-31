import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildLaunchPlan, initBot, setupHome } from "@herdr-bots/bots/runner";
import {
  PACKAGE_ROOT, buildTeamMember, getBot, initTeam, loadTeam, resolveBotsPaths, resolveRepoContext, writeRepoDoc,
  buildContextSubjectStack, collectSubjectPrompts, inspectContextSubjectDir, resolveSkillsFromStack,
} from "@herdr-bots/bots/workspace";

const SKILL_CLI = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "bots.mjs");

function cleanEnv(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of Object.keys(env)) {
    if (/^BOTS_/i.test(key) || key === "HERDR_BOTS_HOME" || /^HC_/i.test(key)) delete env[key];
  }
  return { ...env, ...extra };
}

function writeSkill(dir: string, name: string, description: string, body = `# ${name}\n`): string {
  mkdirSync(dir, { recursive: true });
  const file = join(dir, "SKILL.md");
  writeFileSync(file, `---\nname: ${name}\ndescription: ${description}\n---\n${body}`);
  return file;
}

function writeToolFile(file: string, name: string, description: string, mode: "ro" | "rw" = "ro", result = description): void {
  mkdirSync(join(file, ".."), { recursive: true });
  writeFileSync(file, `export default {
  name: ${JSON.stringify(name)},
  description: ${JSON.stringify(description)},
  mode: ${JSON.stringify(mode)},
  inputSchema: { type: "object" },
  run: () => ${JSON.stringify(result)},
};\n`);
}

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "hb-subjects-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, "home");
  const repo = join(root, "repo");
  mkdirSync(home, { recursive: true });
  mkdirSync(repo, { recursive: true });
  const { metaDir: meta } = setupHome({ homeDir: home, ignoreRepos: true });
  initBot("worker", { homeOpts: home, callerCwd: home, mode: "rw", spawn: true });
  const botDir = join(meta, "bots", "worker");
  const teamDir = initTeam(resolveBotsPaths(home), "crew", "worker", true);
  mkdirSync(join(teamDir, "roles", "worker"), { recursive: true });
  const env = cleanEnv();
  function bots(args: string[], options: { cwd?: string; env?: NodeJS.ProcessEnv } = {}) {
    return spawnSync(process.execPath, [SKILL_CLI, ...args], {
      cwd: options.cwd ?? repo,
      env: { ...env, ...options.env },
      encoding: "utf8",
      timeout: 30000,
    });
  }
  function json(args: string[], options: { cwd?: string; env?: NodeJS.ProcessEnv; expect?: 0 | 1 } = {}) {
    const res = bots([...args, "--json"], options);
    const expect = options.expect ?? 0;
    assert.equal(res.status, expect, `${args.join(" ")}\n${res.stderr}\n${res.stdout}`);
    return JSON.parse(res.stdout);
  }
  return { root, home, repo, meta, botDir, teamDir, env, bots, json };
}

function writeTeamJson(teamDir: string, doc: unknown): void {
  writeFileSync(join(teamDir, "team.jsonc"), `${JSON.stringify(doc, null, 2)}\n`);
}

test("inspectContextSubjectDir and collectSubjectPrompts cover four context subjects, legacy bot memory and repo local rules", async t => {
  const { home, repo, botDir, teamDir } = fixture(t);
  writeFileSync(join(botDir, "AGENTS.md"), "BOT_SHARED\n");
  writeFileSync(join(botDir, "memory.local.md"), "BOT_LEGACY\n");
  mkdirSync(join(botDir, "skills"), { recursive: true });
  mkdirSync(join(botDir, "tools"), { recursive: true });

  writeRepoDoc({ repo, content: "REPO_SHARED\n", homeOpts: home });
  writeRepoDoc({ repo, file: "AGENTS.local.md", content: "REPO_LOCAL\n", homeOpts: home });
  writeFileSync(join(teamDir, "AGENTS.md"), "TEAM_SHARED\n");
  writeFileSync(join(teamDir, "memory.local.md"), "BOT_ONLY\n");
  assert.equal(inspectContextSubjectDir(teamDir, { kind: "team" }).instructions.local, null);
  writeFileSync(join(teamDir, "AGENTS.local.md"), "TEAM_LOCAL\n");
  writeFileSync(join(teamDir, "roles", "leader", "AGENTS.md"), "ROLE_SHARED\n");
  writeFileSync(join(teamDir, "roles", "leader", "AGENTS.local.md"), "ROLE_LOCAL\n");
  writeTeamJson(teamDir, { leader: "leader", roles: { leader: { bot: "worker", spawn: [] } } });

  const botInspection = inspectContextSubjectDir(botDir, { kind: "bot" });
  assert.equal(botInspection.instructions.shared, join(botDir, "AGENTS.md"));
  assert.equal(botInspection.instructions.local, join(botDir, "memory.local.md"));
  assert.equal(botInspection.skillsDir, join(botDir, "skills"));
  assert.equal(botInspection.toolsDir, join(botDir, "tools"));

  const repoContext = resolveRepoContext({ cwd: repo, homeOpts: home })!;
  const repoInspection = inspectContextSubjectDir(repoContext.dir, { kind: "repo" });
  assert.equal(repoInspection.instructions.shared, join(repoContext.dir, "AGENTS.md"));
  assert.equal(repoInspection.instructions.local, join(repoContext.dir, "AGENTS.local.md"));

  const teamInspection = inspectContextSubjectDir(teamDir, { kind: "team" });
  assert.equal(teamInspection.instructions.shared, join(teamDir, "AGENTS.md"));
  assert.equal(teamInspection.instructions.local, join(teamDir, "AGENTS.local.md"));
  const roleInspection = inspectContextSubjectDir(join(teamDir, "roles", "leader"), { kind: "role", rootDir: teamDir });
  assert.equal(roleInspection.instructions.shared, join(teamDir, "roles", "leader", "AGENTS.md"));
  assert.equal(roleInspection.instructions.local, join(teamDir, "roles", "leader", "AGENTS.local.md"));

  const settings = {
    context: { bot: true, repo: true, cwd: false },
    skills: { bot: true, repo: true, cwd: false as const },
    tools: { bot: true, repo: true },
  };
  const bot = getBot("worker", home);
  const standalone = buildContextSubjectStack({ bot, repoContext, settings });
  assert.equal(standalone.mode, "standalone");
  assert.ok(standalone.repo);
  assert.deepEqual(collectSubjectPrompts(standalone).map((entry) => entry.layer), [
    "session", "bot", "bot-memory", "repo", "repo-local",
  ]);

  const team = buildTeamMember(loadTeam(resolveBotsPaths(home), "crew"), "leader", "11111111-1111-1111-1111-111111111111");
  for (const [dir, source, names] of [
    [repoContext.dir, "repo", ["base", "repo-only"]],
    [botDir, "bot", ["base", "shared"]],
    [teamDir, "team", ["base", "shared", "probe"]],
    [roleInspection.dir, "role", ["probe"]],
  ] as const) {
    for (const name of names) writeSkill(join(dir, "skills", name), name, source);
  }
  const stacked = buildContextSubjectStack({ bot, repoContext, settings, team: { ...team, skills: ["shared", "probe"] } });
  const skills = resolveSkillsFromStack(stacked, { homeOpts: home, includeBotsSkill: false, inheritCwdContext: false });
  assert.deepEqual(skills.entries.map(entry => [entry.name, entry.source]), [
    ["probe", "role"], ["shared", "team"], ["base", "bot"], ["repo-only", "repo"],
  ]);
  assert.equal(stacked.mode, "team");
  assert.ok(stacked.repo);
  const prompts = collectSubjectPrompts(stacked);
  assert.deepEqual(prompts.map((entry) => entry.layer), [
    "session", "bot", "bot-memory", "repo", "repo-local", "team", "team-local", "role", "role-local",
  ]);
  assert.equal(prompts[0].kind, "memory");
  assert.deepEqual(prompts.map((entry) => entry.path), [
    "@herdr-bots/bots",
    join(botDir, "AGENTS.md"),
    join(botDir, "memory.local.md"),
    join(repoContext.dir, "AGENTS.md"),
    join(repoContext.dir, "AGENTS.local.md"),
    join(teamDir, "AGENTS.md"),
    join(teamDir, "AGENTS.local.md"),
    join(teamDir, "roles", "leader", "AGENTS.md"),
    join(teamDir, "roles", "leader", "AGENTS.local.md"),
  ]);

  const plan = await buildLaunchPlan("", { homeOpts: home, team: "crew", cwd: repo });
  assert.deepEqual(plan.cliCommand.context.promptFiles.map((entry) => entry.layer), prompts.map((entry) => entry.layer));
  assert.equal(plan.cliCommand.context.promptFiles.at(-1)?.path, join(teamDir, "roles", "leader", "AGENTS.local.md"));

  const local = join(botDir, "AGENTS.local.md");
  writeFileSync(local, "BOT_LOCAL\n");
  assert.equal(inspectContextSubjectDir(botDir, { kind: "bot" }).instructions.local, local);
});

test("bot skill paths keep local skills first and preserve explicit extension order", t => {
  const { home, botDir } = fixture(t);
  const defaults = join(botDir, "defaults");
  const local = join(botDir, "skills");
  const first = join(botDir, "z-extra"), second = join(botDir, "a-extra");
  writeSkill(join(defaults, "unused"), "unused", "Default");
  writeSkill(join(local, "probe"), "probe", "Local");
  writeSkill(join(first, "probe"), "probe", "Shadowed");
  writeSkill(join(first, "extra"), "extra", "First");
  writeSkill(join(second, "extra"), "extra", "Shadowed");
  writeSkill(join(second, "other"), "other", "Second");

  // Keep the registered default distinct from the directory discovered on disk.
  const stack = buildContextSubjectStack({
    bot: { ...getBot("worker", home), skillsDir: defaults, skillPaths: [defaults, first, local, second] },
    settings: { skills: { bot: true } },
  });
  assert.deepEqual(stack.bot.extraSkillPaths, [first, second]);
  const skills = resolveSkillsFromStack(stack, { homeOpts: home, includeBotsSkill: false, inheritCwdContext: false });
  assert.deepEqual(skills.skillPaths, [local, first, second]);
  assert.deepEqual(skills.entries.map(entry => entry.description), ["Local", "First", "Second"]);
});

test("role-private tools auto-discover, keep legacy paths, honor layer priority and ro gating", t => {
  const { root, home, repo, botDir, teamDir, bots, json } = fixture(t);
  const repoContext = resolveRepoContext({ cwd: repo, homeOpts: home })!;
  writeToolFile(join(repoContext.dir, "tools", "layer.mjs"), "layer", "repo layer", "ro", "repo");
  writeToolFile(join(botDir, "tools", "layer.mjs"), "layer", "bot layer", "ro", "bot");
  writeToolFile(join(teamDir, "tools", "layer.mjs"), "layer", "team layer", "ro", "team");
  writeToolFile(join(teamDir, "tools", "team_only.mjs"), "team_only", "team selected", "ro", "team-only");
  writeToolFile(join(teamDir, "tools", "unassigned.mjs"), "unassigned", "team unassigned", "ro", "unused");
  writeToolFile(join(teamDir, "extra", "legacy.mjs"), "legacy_tool", "legacy role path", "ro", "legacy");
  writeToolFile(join(teamDir, "roles", "leader", "tools", "role_auto.mjs"), "role_auto", "role auto", "ro", "role-auto");
  writeToolFile(join(teamDir, "roles", "leader", "tools", "layer.mjs"), "layer", "role layer", "ro", "role");
  writeToolFile(join(teamDir, "roles", "leader", "tools", "role_rw.mjs"), "role_rw", "role write", "rw", "wrote");
  writeToolFile(join(teamDir, "roles", "leader", "tools", "local_tool.mjs"), "local_tool", "role shared", "ro", "shared");
  writeToolFile(join(teamDir, "roles", "leader", "tools", "local_tool.local.mjs"), "local_tool", "role local", "ro", "local");
  writeToolFile(join(teamDir, "roles", "worker", "tools", "worker_auto.mjs"), "worker_auto", "worker private", "ro", "worker");
  writeToolFile(join(teamDir, "roles", "worker", "tools", "worker_rw.mjs"), "worker_rw", "worker write", "rw", "worker-write");

  writeTeamJson(teamDir, {
    leader: "leader",
    roles: {
      leader: { bot: "worker", spawn: ["worker"], tools: ["layer", "team_only", "extra/legacy.mjs"] },
      worker: { bot: "worker", mode: "ro", spawn: [] },
    },
  });

  const leaderAll = json(["tools", "ls", "--all", "--team", "crew", "--role", "leader", "--cwd", repo, "--home", home]);
  const byName = (list: Array<{ name: string; source?: string; status?: string }>) =>
    Object.fromEntries(list.map((item) => [item.name, item]));
  const leaderAvailable = byName(leaderAll.filter((item: { status?: string }) => item.status === "available"));
  assert.equal(leaderAvailable.layer.source, "role");
  const leaderMap = byName(leaderAll);
  assert.equal(leaderMap.role_auto.source, "role");
  assert.equal(leaderMap.legacy_tool.source, "role");
  assert.equal(leaderMap.team_only.source, "team");
  assert.equal(leaderMap.unassigned.status, "filtered");
  assert.equal(leaderMap.local_tool.source, "role");
  assert.equal(leaderMap["worker_auto"], undefined, "role private tools stay isolated");
  assert.equal(json(["tools", "run", "local_tool", "--team", "crew", "--role", "leader", "--cwd", repo, "--home", home]).data, "local");
  assert.equal(json(["tools", "run", "layer", "--team", "crew", "--role", "leader", "--cwd", repo, "--home", home]).data, "role");
  assert.equal(json(["tools", "run", "role_auto", "--team", "crew", "--role", "leader", "--cwd", repo, "--home", home]).data, "role-auto");
  assert.equal(json(["tools", "run", "legacy_tool", "--team", "crew", "--role", "leader", "--cwd", repo, "--home", home]).data, "legacy");

  // 移除最高层同名角色工具后，仍有 team 层生效。
  rmSync(join(teamDir, "roles", "leader", "tools", "layer.mjs"));
  assert.equal(json(["tools", "run", "layer", "--team", "crew", "--role", "leader", "--cwd", repo, "--home", home]).data, "team");
  // 取消角色点名后，team 工具被过滤，bot 层同名工具接手。
  writeTeamJson(teamDir, {
    leader: "leader",
    roles: {
      leader: { bot: "worker", spawn: ["worker"], tools: ["team_only", "extra/legacy.mjs"] },
      worker: { bot: "worker", mode: "ro", spawn: [] },
    },
  });
  assert.equal(json(["tools", "run", "layer", "--team", "crew", "--role", "leader", "--cwd", repo, "--home", home]).data, "bot");
  rmSync(join(botDir, "tools", "layer.mjs"));
  assert.equal(json(["tools", "run", "layer", "--team", "crew", "--role", "leader", "--cwd", repo, "--home", home]).data, "repo");

  // ro 角色隐藏并拒绝角色私有 rw 工具。
  const workerNames = json(["tools", "ls", "--team", "crew", "--role", "worker", "--cwd", repo, "--home", home])
    .map((tool: { name: string }) => tool.name);
  assert.ok(workerNames.includes("worker_auto"));
  assert.ok(!workerNames.includes("worker_rw"));
  assert.ok(!workerNames.includes("role_auto"));
  const workerAll = json(["tools", "ls", "--all", "--team", "crew", "--role", "worker", "--cwd", repo, "--home", home]);
  const blocked = workerAll.find((tool: { name: string }) => tool.name === "worker_rw");
  assert.equal(blocked.status, "blocked");
  assert.match(blocked.reason, /ro/);
  const blockedRun = bots(["tools", "run", "worker_rw", "--team", "crew", "--role", "worker", "--cwd", repo, "--home", home, "--json"]);
  assert.equal(blockedRun.status, 1);
  assert.match(JSON.parse(blockedRun.stdout).error, /blocked in ro mode/);

  // 同层同性质重名在角色层失败关闭。
  writeToolFile(join(teamDir, "roles", "leader", "tools", "dup_a.mjs"), "role_dup", "dup a");
  writeToolFile(join(teamDir, "roles", "leader", "tools", "dup_b.mjs"), "role_dup", "dup b");
  const dup = bots(["tools", "ls", "--team", "crew", "--role", "leader", "--cwd", repo, "--home", home]);
  assert.equal(dup.status, 1);
  assert.match(dup.stderr, /Duplicate tool "role_dup" in role layer/);

  // 历史相对路径越界或在团队目录内通过 symlink 逃逸都失败关闭。
  const outsideTool = join(root, "outside.mjs");
  writeToolFile(outsideTool, "outside_tool", "outside");
  for (const badPath of [outsideTool, "../outside.mjs"]) {
    writeTeamJson(teamDir, {
      leader: "leader",
      roles: { leader: { bot: "worker", tools: [badPath] } },
    });
    const res = bots(["tools", "ls", "--team", "crew", "--role", "leader", "--cwd", repo, "--home", home]);
    assert.equal(res.status, 1);
    assert.match(res.stderr, /relative|escapes/);
  }
  symlinkSync(outsideTool, join(teamDir, "extra", "escape.mjs"));
  writeTeamJson(teamDir, {
    leader: "leader",
    roles: { leader: { bot: "worker", tools: ["extra/escape.mjs"] } },
  });
  const escaped = bots(["tools", "ls", "--team", "crew", "--role", "leader", "--cwd", repo, "--home", home]);
  assert.equal(escaped.status, 1);
  assert.match(escaped.stderr, /symlink|escapes/);
});

test("subject directories reject escaping symlinks while cwd keeps only native rules and .agents/skills", t => {
  const { root, home, repo, botDir, teamDir, bots, json } = fixture(t);
  writeTeamJson(teamDir, {
    leader: "leader",
    roles: {
      leader: { bot: "worker", spawn: ["worker"] },
      worker: { bot: "worker", mode: "ro", spawn: [] },
    },
  });
  const outside = join(root, "outside");
  writeSkill(join(outside, "skills", "secret"), "secret", "Secret outside");
  writeToolFile(join(outside, "tools", "secret_tool.mjs"), "secret_tool", "Secret outside");
  const outsideNote = join(outside, "AGENTS.local.md");
  mkdirSync(outside, { recursive: true });
  writeFileSync(outsideNote, "OUTSIDE\n");

  // 目标仓库自身只有原生规则与 .agents/skills，repo/tools 绝不扫描。
  writeToolFile(join(repo, "tools", "cwd_tool.mjs"), "cwd_tool", "Must never load");
  writeSkill(join(repo, ".agents", "skills", "cwd_skill"), "cwd_skill", "Cwd native skill");
  const cwdTools = json(["tools", "ls", "--team", "crew", "--role", "leader", "--cwd", repo, "--home", home])
    .map((tool: { name: string }) => tool.name);
  assert.ok(!cwdTools.includes("cwd_tool"), "cwd/tools must never be scanned");
  const cwdSkills = json(["skills", "ls", "--team", "crew", "--role", "leader", "--cwd", repo, "--home", home]);
  assert.equal(cwdSkills.find((skill: { name: string }) => skill.name === "cwd_skill")?.source, "cwd");

  const repoContext = resolveRepoContext({ cwd: repo, homeOpts: home })!;
  mkdirSync(repoContext.dir, { recursive: true });
  writeRepoDoc({ repo, content: "REPO_SHARED\n", homeOpts: home });

  // repo skills 越界 symlink。
  symlinkSync(join(outside, "skills"), join(repoContext.dir, "skills"));
  let res = bots(["skills", "ls", "--bot", "worker", "--cwd", repo, "--home", home]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /escapes|symlink/);
  rmSync(join(repoContext.dir, "skills"));

  // repo 本机说明越界 symlink。
  symlinkSync(outsideNote, join(repoContext.dir, "AGENTS.local.md"));
  res = bots(["resolve", "worker", "--cwd", repo, "--home", home]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /escapes|symlink/);
  rmSync(join(repoContext.dir, "AGENTS.local.md"));

  // bot skills 越界 symlink。
  rmSync(join(botDir, "skills"), { recursive: true, force: true });
  symlinkSync(join(outside, "skills"), join(botDir, "skills"));
  res = bots(["skills", "ls", "--bot", "worker", "--cwd", repo, "--home", home]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /escapes|symlink/);
  rmSync(join(botDir, "skills"));

  // role tools 越界 symlink。
  symlinkSync(join(outside, "tools"), join(teamDir, "roles", "leader", "tools"));
  res = bots(["tools", "ls", "--team", "crew", "--role", "leader", "--cwd", repo, "--home", home]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /escapes|symlink/);
  rmSync(join(teamDir, "roles", "leader", "tools"));

  // 角色工具通过 symlink 指向同团队其他角色同样拒绝，避免跨角色泄漏。
  writeToolFile(join(teamDir, "roles", "worker", "tools", "worker_private.mjs"), "worker_private", "Worker private");
  symlinkSync(join(teamDir, "roles", "worker", "tools"), join(teamDir, "roles", "leader", "tools"));
  res = bots(["tools", "ls", "--team", "crew", "--role", "leader", "--cwd", repo, "--home", home]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /escapes|symlink/);
  rmSync(join(teamDir, "roles", "leader", "tools"));

  // 受控 symlink 清理后同一入口恢复正常。
  const ok = bots(["tools", "ls", "--team", "crew", "--role", "leader", "--cwd", repo, "--home", home]);
  assert.equal(ok.status, 0, ok.stderr);
  assert.ok(existsSync(botDir));
});
