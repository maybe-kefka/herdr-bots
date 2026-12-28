import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { initBot, setupHome } from "../dist/runner/index.js";
import { PACKAGE_ROOT } from "../dist/workspace/paths.js";
import { writeRepoDoc } from "../dist/workspace/repo-docs.js";

const SKILL_CLI = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "bots.mjs");

function cleanEnv(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of Object.keys(env)) {
    if (/^BOTS_/i.test(key) || key === "HERDR_BOTS_HOME" || /^HC_/i.test(key)) delete env[key];
  }
  return { ...env, ...extra };
}

function writeSkill(dir: string, name: string, description: string, body = "# " + name + "\n"): string {
  mkdirSync(dir, { recursive: true });
  const file = join(dir, "SKILL.md");
  writeFileSync(file, `---\nname: ${name}\ndescription: ${description}\n---\n${body}`);
  return file;
}

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "hb-role-skills-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, "home");
  const repo = join(root, "repo");
  mkdirSync(home, { recursive: true });
  mkdirSync(repo, { recursive: true });
  const { metaDir: meta } = setupHome({ homeDir: home, ignoreRepos: true });
  initBot("worker", { homeOpts: home, callerCwd: home, mode: "rw", spawn: "allowed" });
  const botDir = join(meta, "bots", "worker");
  const teamDir = join(meta, "teams", "crew");
  mkdirSync(join(teamDir, "roles", "leader"), { recursive: true });
  mkdirSync(join(teamDir, "roles", "worker"), { recursive: true });
  mkdirSync(join(teamDir, "skills"), { recursive: true });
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

test("role-private skills are discovered without a manifest and resolve by effective-name precedence across every entry point", t => {
  const { home, repo, botDir, teamDir, bots, json } = fixture(t);
  // 同名技能分布在全部层级，按有效名称 Role 私有 > Team 选用 > Bot > Repo > Cwd 唯一生效。
  const roleShadow = writeSkill(join(teamDir, "roles/leader/skills/shadow"), "shadow", "Role shadow", "# Role shadow\n");
  writeSkill(join(teamDir, "roles/leader/skills/leader-only"), "leader-only", "Leader only", "# Leader only\n");
  const teamShadow = writeSkill(join(teamDir, "skills/shadow"), "shadow", "Team shadow", "# Team shadow\n");
  writeSkill(join(teamDir, "skills/overlap"), "overlap", "Team overlap", "# Team overlap\n");
  writeSkill(join(teamDir, "skills/shared"), "shared", "Shared helper", "# Shared\n");
  writeSkill(join(teamDir, "skills/team-over-bot"), "team-over-bot", "Team over bot", "# Team over bot\n");
  const workerOverlap = writeSkill(join(teamDir, "roles/worker/skills/overlap"), "overlap", "Worker overlap", "# Worker overlap\n");
  writeSkill(join(teamDir, "roles/worker/skills/worker-only"), "worker-only", "Worker only", "# Worker only\n");
  const botShadow = writeSkill(join(botDir, "skills/shadow"), "shadow", "Bot shadow", "# Bot shadow\n");
  writeSkill(join(botDir, "skills/bot-only"), "bot-only", "Bot only", "# Bot only\n");
  writeSkill(join(botDir, "skills/bot-over-repo"), "bot-over-repo", "Bot over repo", "# Bot wins\n");
  writeSkill(join(botDir, "skills/team-over-bot"), "team-over-bot", "Bot copy", "# Bot copy\n");
  const repoDoc = (name: string, description: string) => writeRepoDoc({
    repo,
    file: `skills/${name}/SKILL.md`,
    content: `---\nname: ${name}\ndescription: ${description}\n---\n# ${description}\n`,
    homeOpts: home,
  });
  repoDoc("shadow", "Repo shadow");
  repoDoc("repo-only", "Repo only");
  repoDoc("repo-over-cwd", "Repo over cwd");
  repoDoc("bot-over-repo", "Repo copy");
  writeSkill(join(repo, ".agents/skills/cwd-only"), "cwd-only", "Cwd only", "# Cwd only\n");
  writeSkill(join(repo, ".agents/skills/repo-over-cwd"), "repo-over-cwd", "Cwd copy", "# Cwd copy\n");
  writeSkill(join(repo, ".agents/skills/shadow"), "shadow", "Cwd shadow", "# Cwd shadow\n");

  writeTeamJson(teamDir, {
    leader: "leader",
    roles: {
      leader: { bot: "worker", spawn: ["worker"], skills: ["shadow", "shared", "team-over-bot"] },
      worker: { bot: "worker", spawn: [], skills: ["overlap", "shadow", "team-over-bot"] },
    },
  });
  // Worker 不与 leader 共享私有技能，且 team 的 overlap 被 role 私有同名覆盖。

  const leaderSkills = json(["skills", "ls", "--team", "crew", "--role", "leader", "--cwd", repo, "--home", home]);
  const byName = (items: Array<{ name: string; source: string; location: string }>) =>
    Object.fromEntries(items.map(item => [item.name, item]));
  const leaderMap = byName(leaderSkills);
  assert.equal(leaderSkills.filter(item => item.name === "shadow").length, 1);
  assert.equal(leaderSkills[0].name, "bots-cli");
  assert.equal(leaderMap.shadow.source, "role");
  assert.equal(leaderMap.shadow.location, roleShadow);
  assert.equal(leaderMap.shared.source, "team");
  assert.equal(leaderMap["bot-only"].source, "bot");
  assert.equal(leaderMap["repo-only"].source, "repo");
  assert.equal(leaderMap["cwd-only"].source, "cwd");
  assert.equal(leaderMap["bot-over-repo"].source, "bot");
  assert.equal(leaderMap["repo-over-cwd"].source, "repo");
  assert.equal(leaderMap["team-over-bot"].source, "team");
  assert.ok(leaderSkills.findIndex(item => item.name === "leader-only") <
    leaderSkills.findIndex(item => item.name === "bot-only"), "role private skills precede bot skills");
  assert.ok(leaderSkills.findIndex(item => item.name === "shared") <
    leaderSkills.findIndex(item => item.name === "bot-only"), "shared team skills precede bot skills");
  assert.ok(!("worker-only" in leaderMap));

  const workerSkills = json(["skills", "ls", "--team", "crew", "--role", "worker", "--cwd", repo, "--home", home]);
  const workerMap = byName(workerSkills);
  assert.equal(workerSkills.filter(item => item.name === "shadow").length, 1);
  assert.equal(workerMap.shadow.source, "team", "without a role override, selected team skill wins over bot");
  assert.equal(workerMap.shadow.location, teamShadow);
  assert.equal(workerMap.overlap.source, "role");
  assert.equal(workerMap.overlap.location, workerOverlap);
  assert.equal(workerMap["worker-only"].source, "role");
  assert.ok(!("leader-only" in workerMap));
  assert.ok(!("shared" in workerMap), "unselected shared team skills stay hidden");

  const botOnly = json(["skills", "ls", "--bot", "worker", "--cwd", repo, "--home", home]);
  const botMap = byName(botOnly);
  assert.equal(botMap.shadow.source, "bot");
  assert.equal(botMap.shadow.location, botShadow);
  assert.equal(botMap["repo-over-cwd"].source, "repo");
  assert.ok(!("shared" in botMap));
  assert.ok(!("leader-only" in botMap));

  assert.match(bots(["skills", "read", "shadow", "--team", "crew", "--role", "leader", "--cwd", repo, "--home", home]).stdout, /Role shadow/);
  assert.match(bots(["skills", "read", "shadow", "--team", "crew", "--role", "worker", "--cwd", repo, "--home", home]).stdout, /Team shadow/);
  assert.match(bots(["skills", "read", "shadow", "--bot", "worker", "--cwd", repo, "--home", home]).stdout, /Bot shadow/);
  const hidden = bots(["skills", "read", "leader-only", "--team", "crew", "--role", "worker", "--cwd", repo, "--home", home]);
  assert.equal(hidden.status, 1);
  assert.match(hidden.stderr, /Unknown or filtered skill/);

  const shown = json(["team", "show", "crew", "--home", home]);
  assert.deepEqual(shown.roles.leader.roleSkills, ["leader-only", "shadow"]);
  assert.deepEqual(shown.roles.leader.skills, ["shadow", "shared", "team-over-bot"]);
  assert.deepEqual(shown.roles.worker.roleSkills, ["overlap", "worker-only"]);
  const shownText = bots(["team", "show", "crew", "--home", home]).stdout;
  assert.match(shownText, /role-skills=\[leader-only, shadow\]/);

  const leaderPlan = json(["team", "resolve", "crew", "--role", "leader", "--cwd", repo, "--home", home, "--no-board"]);
  assert.deepEqual(leaderPlan.team.roleSkillPaths, [
    join(teamDir, "roles/leader/skills/leader-only"),
    join(teamDir, "roles/leader/skills/shadow"),
  ]);
  assert.equal(leaderPlan.team.skillPaths[0], join(teamDir, "roles/leader/skills/leader-only"));
  assert.equal(leaderPlan.team.skillPaths[1], join(teamDir, "roles/leader/skills/shadow"));
  const planShadow = leaderPlan.skills.filter((skill: { name: string }) => skill.name === "shadow");
  assert.equal(planShadow.length, 1);
  assert.equal(planShadow[0].source, "role");
  assert.equal(planShadow[0].location, roleShadow);
  assert.ok(leaderPlan.cliCommand.context.skillPaths.includes(join(botDir, "skills")));
  assert.ok(leaderPlan.cliCommand.context.skillPaths.indexOf(join(teamDir, "roles/leader/skills/shadow")) <
    leaderPlan.cliCommand.context.skillPaths.indexOf(join(botDir, "skills")));
  const piSkills = leaderPlan.cliCommand.args.flatMap((arg: string, index: number, args: string[]) =>
    arg === "--skill" ? [args[index + 1]] : []);
  assert.ok(piSkills.includes(join(teamDir, "roles/leader/skills/shadow")));
  assert.ok(!piSkills.includes(join(botDir, "skills", "shadow")));
  assert.ok(!piSkills.includes(join(botDir, "skills")), "conflicting bot root expands to effective skill directories");

  const workerPlan = json(["team", "resolve", "crew", "--role", "worker", "--cwd", repo, "--home", home, "--no-board"]);
  assert.ok(!workerPlan.cliCommand.context.skillPaths.includes(join(teamDir, "skills/overlap")),
    "a fully overridden selected team skill path is omitted from effective skill paths");
  assert.ok(workerPlan.cliCommand.context.skillPaths.includes(join(teamDir, "roles/worker/skills/overlap")));
  const overlapPlan = workerPlan.skills.filter((skill: { name: string }) => skill.name === "overlap");
  assert.equal(overlapPlan.length, 1);
  assert.equal(overlapPlan[0].source, "role");

  // team resolve --all 也呈现每个角色的来源。
  const roster = json(["team", "resolve", "crew", "--all", "--cwd", repo, "--home", home, "--no-board"]);
  const rosterLeader = roster.roles.find((role: { role: string }) => role.role === "worker");
  assert.ok(rosterLeader.skills.some((skill: { name: string; source: string }) => skill.name === "shadow" && skill.source === "team"));

  // 子角色会话继续只能看到自己的私有技能和选中共享项。
  const parentEnv = { ...leaderPlan.childEnvVars, BOTS_TEAM_SPAWN: "worker" };
  const inherited = json(["resolve", "--role", "worker", "--cwd", repo, "--home", home, "--no-board"], {
    env: parentEnv,
  });
  assert.equal(inherited.team.role, "worker");
  const inheritedMap = byName(inherited.skills);
  assert.equal(inheritedMap.overlap.source, "role");
  assert.ok(inheritedMap["worker-only"]);
  assert.ok(!("leader-only" in inheritedMap));

  const doctor = json(["doctor", "--home", home]);
  const teamCheck = doctor.checks.find((check: { name: string }) => check.name === "team:crew");
  assert.equal(teamCheck.ok, true);
  assert.match(teamCheck.detail, /role skills/);
});

test("role skill escapes through symlinks or configured shared paths fail closed across team commands and doctor", t => {
  const outside = mkdtempSync(join(tmpdir(), "hb-role-outside-"));
  t.after(() => rmSync(outside, { recursive: true, force: true }));
  const secretDir = join(outside, "secret-skill");
  writeSkill(secretDir, "escape", "Escaped", "# escaped\n");
  const secretFile = join(outside, "secret.txt");
  writeFileSync(secretFile, "outside secret\n");

  function setupTeamCase(t: TestContext) {
    const ctx = fixture(t);
    const { teamDir } = ctx;
    writeTeamJson(teamDir, {
      leader: "leader",
      roles: {
        leader: { bot: "worker", spawn: [], skills: [] },
      },
    });
    return ctx;
  }

  // 角色私有技能目录本身是逃逸符号链接。
  {
    const { home, repo, teamDir, bots, json } = setupTeamCase(t);
    mkdirSync(join(teamDir, "roles/leader/skills"), { recursive: true });
    symlinkSync(secretDir, join(teamDir, "roles/leader/skills/escape"));
    const shown = bots(["team", "show", "crew", "--home", home]);
    assert.equal(shown.status, 1);
    assert.match(shown.stderr, /escapes|symlink/);
    const listed = bots(["skills", "ls", "--team", "crew", "--role", "leader", "--cwd", repo, "--home", home]);
    assert.equal(listed.status, 1);
    assert.match(listed.stderr, /escapes|symlink/);
    const resolved = bots(["team", "resolve", "crew", "--role", "leader", "--cwd", repo, "--home", home]);
    assert.equal(resolved.status, 1);
    assert.match(resolved.stderr, /escapes|symlink/);
    const report = json(["doctor", "--home", home], { expect: 1 });
    assert.equal(report.ok, false);
    const check = report.checks.find((entry: { name: string }) => entry.name === "team:crew");
    assert.equal(check.ok, false);
    assert.match(check.detail, /escapes|symlink/);
  }

  // 角色技能里的 SKILL.md 指向外部。
  {
    const { home, teamDir, bots } = setupTeamCase(t);
    const skillDir = join(teamDir, "roles/leader/skills/escape");
    mkdirSync(skillDir, { recursive: true });
    symlinkSync(join(secretDir, "SKILL.md"), join(skillDir, "SKILL.md"));
    const shown = bots(["team", "show", "crew", "--home", home]);
    assert.equal(shown.status, 1);
    assert.match(shown.stderr, /escapes|symlink/);
  }

  // 旧 team.jsonc 选用的共享技能同样受控。
  {
    const { home, teamDir, bots } = setupTeamCase(t);
    writeTeamJson(teamDir, {
      leader: "leader",
      roles: {
        leader: { bot: "worker", spawn: [], skills: ["escape"] },
      },
    });
    symlinkSync(secretDir, join(teamDir, "skills/escape"));
    const shown = bots(["team", "show", "crew", "--home", home]);
    assert.equal(shown.status, 1);
    assert.match(shown.stderr, /escapes|symlink/);
  }

  // 读取角色技能内的相对文件仍然拒绝逃逸符号链接。
  {
    const { home, repo, teamDir, bots } = setupTeamCase(t);
    const skillDir = join(teamDir, "roles/leader/skills/safe");
    writeSkill(skillDir, "safe", "Safe role skill");
    symlinkSync(secretFile, join(skillDir, "escape.md"));
    const read = bots(["skills", "read", "safe", "escape.md", "--team", "crew", "--role", "leader", "--cwd", repo, "--home", home]);
    assert.equal(read.status, 1);
    assert.match(read.stderr, /escapes skill directory/);
  }

  // 角色目录下的 skills 根目录逃逸同样拒绝。
  {
    const { home, teamDir, bots } = setupTeamCase(t);
    symlinkSync(outside, join(teamDir, "roles/leader/skills"));
    const shown = bots(["team", "show", "crew", "--home", home]);
    assert.equal(shown.status, 1);
    assert.match(shown.stderr, /escapes|symlink/);
  }
});

test("legacy team.jsonc shared skill selection stays compatible alongside role-private skills", t => {
  const { home, repo, teamDir, bots, json } = fixture(t);
  writeSkill(join(teamDir, "skills/legacy-shared"), "legacy-shared", "Legacy shared");
  writeSkill(join(teamDir, "roles/leader/skills/private"), "private", "Private");
  writeTeamJson(teamDir, {
    leader: "leader",
    roles: {
      leader: { bot: "worker", spawn: [], skills: ["legacy-shared"] },
    },
  });
  const listed = json(["skills", "ls", "--team", "crew", "--role", "leader", "--cwd", repo, "--home", home]);
  const map = Object.fromEntries(listed.map((item: { name: string; source: string }) => [item.name, item]));
  assert.equal(map["legacy-shared"].source, "team");
  assert.equal(map.private.source, "role");
  assert.match(bots(["skills", "read", "legacy-shared", "--team", "crew", "--role", "leader", "--cwd", repo, "--home", home]).stdout, /Legacy shared/);
  writeTeamJson(teamDir, {
    leader: "leader",
    roles: {
      leader: { bot: "worker", spawn: [], skills: ["missing-shared"] },
    },
  });
  const failed = bots(["team", "show", "crew", "--home", home]);
  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /missing/);
  assert.ok(existsSync(join(teamDir, "roles/leader/skills/private/SKILL.md")));
});

test("cross-role symlinks for role roots and skills are rejected consistently across team list/show/resolve/skills/tools/doctor", t => {
  function setupCrew(t: TestContext) {
    const ctx = fixture(t);
    writeTeamJson(ctx.teamDir, {
      leader: "leader",
      roles: {
        leader: { bot: "worker", spawn: ["worker"] },
        worker: { bot: "worker", mode: "ro", spawn: [] },
      },
    });
    writeSkill(join(ctx.teamDir, "roles/worker/skills/worker-secret"), "worker-secret", "Worker secret", "# Worker secret\n");
    writeFileSync(join(ctx.teamDir, "roles/worker/AGENTS.md"), "WORKER_ONLY\n");
    return ctx;
  }

  function expectAllEntriesRejected(
    ctx: ReturnType<typeof setupCrew>,
    label: string,
  ): void {
    const { home, repo, bots, json } = ctx;
    const checks: Array<[string, ReturnType<typeof bots>]> = [
      ["team show", bots(["team", "show", "crew", "--home", home])],
      ["team ls", bots(["team", "ls", "--home", home])],
      ["team resolve", bots(["team", "resolve", "crew", "--role", "leader", "--cwd", repo, "--home", home])],
      ["skills ls", bots(["skills", "ls", "--team", "crew", "--role", "leader", "--cwd", repo, "--home", home])],
      ["tools ls", bots(["tools", "ls", "--team", "crew", "--role", "leader", "--cwd", repo, "--home", home])],
    ];
    for (const [name, res] of checks) {
      assert.equal(res.status, 1, `${label}: ${name} must fail\n${res.stdout}\n${res.stderr}`);
      assert.match(res.stderr, /escapes|symlink/i, `${label}: ${name} stderr`);
    }
    const report = json(["doctor", "--home", home], { expect: 1 });
    assert.equal(report.ok, false, `${label}: doctor`);
    const check = report.checks.find((entry: { name: string }) => entry.name === "team:crew");
    assert.equal(check.ok, false, `${label}: doctor team check`);
    assert.match(String(check.detail), /escapes|symlink/i, `${label}: doctor detail`);
  }

  // 角色目录本身指向同团队其他角色。
  {
    const ctx = setupCrew(t);
    rmSync(join(ctx.teamDir, "roles/leader"), { recursive: true, force: true });
    symlinkSync(join(ctx.teamDir, "roles/worker"), join(ctx.teamDir, "roles/leader"));
    expectAllEntriesRejected(ctx, "role directory symlink");
  }

  // 角色 skills 根目录指向同团队其他角色技能池。
  {
    const ctx = setupCrew(t);
    rmSync(join(ctx.teamDir, "roles/leader/skills"), { recursive: true, force: true });
    symlinkSync(join(ctx.teamDir, "roles/worker/skills"), join(ctx.teamDir, "roles/leader/skills"));
    expectAllEntriesRejected(ctx, "role skills symlink");
  }

  // 角色 tools 根目录指向同团队其他角色工具池。
  {
    const ctx = setupCrew(t);
    mkdirSync(join(ctx.teamDir, "roles/worker/tools"), { recursive: true });
    rmSync(join(ctx.teamDir, "roles/leader/tools"), { recursive: true, force: true });
    symlinkSync(join(ctx.teamDir, "roles/worker/tools"), join(ctx.teamDir, "roles/leader/tools"));
    expectAllEntriesRejected(ctx, "role tools symlink");
  }
});
