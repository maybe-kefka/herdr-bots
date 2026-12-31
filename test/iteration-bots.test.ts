import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve, sep } from "node:path";
import test, { type TestContext } from "node:test";
import { PACKAGE_ROOT } from "@herdr-bots/bots/workspace";
import { assertMemoryReader } from "./support/memory-reader.ts";

const workspace = join(PACKAGE_ROOT, ".herdr-bots");
const bots = ["supervisor", "coordinator", "implementer", "inspector"];
const team = join(workspace, "teams", "iteration");
const bin = join(PACKAGE_ROOT, "skills/herdr-bots/scripts/bots.mjs");
const writerTeamSkills = ["iteration-protocol", "setup-quality-harness"];
const reviewerTeamSkills = ["iteration-protocol", "iteration-review", "code-review"];

function temporary(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "hb-iteration-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

function copyIterationWorkspace(home: string) {
  const meta = join(home, ".herdr-bots");
  mkdirSync(meta, { recursive: true });
  for (const name of [...bots.map(bot => join("bots", bot)), "bots/curator", "teams/iteration"]) {
    cpSync(join(workspace, name), join(meta, name), { recursive: true, filter: path => !basename(path).includes(".local.") });
  }
  // Git does not preserve the empty skills directory created by bot setup.
  for (const bot of bots) mkdirSync(join(meta, "bots", bot, "skills"), { recursive: true });
  return meta;
}

test("iteration role instructions and shared contracts have valid relative links", () => {
  const roots = [team, ...bots.map(role => join(workspace, "bots", role))];
  for (const root of roots) {
    for (const name of readdirSync(root, { recursive: true })) {
      if (!name.endsWith(".md") || name.includes(".local.")) continue;
      const file = join(root, name);
      const text = readFileSync(file, "utf8");
      if (basename(file) === "SKILL.md") {
        assert.ok(text.startsWith(`---\nname: ${basename(dirname(file))}\ndescription: `));
      }
      const stripped = text.replace(/```[\s\S]*?```/g, "");
      for (const [, link] of stripped.matchAll(/\]\(([^)#]+)(?:#[^)]*)?\)/g)) {
        if (/^(?:https?:|mailto:)/.test(link)) continue;
        const target = resolve(dirname(file), link);
        assert.ok(existsSync(target), `${file} -> ${link}`);
        assert.ok(target.startsWith(root + sep), `External dependency: ${file} -> ${link}`);
      }
    }
  }
});

test("iteration leaders use Board for bound work and bots for ordinary delegation", () => {
  const guide = (path: string) => readFileSync(join(team, path), "utf8");
  const protocol = "skills/iteration-protocol/references";
  const lifecycle = guide(`${protocol}/lifecycle.md`);
  for (const text of [guide("roles/leader/AGENTS.md"), guide(`${protocol}/blocked.md`), lifecycle]) {
    assert.doesNotMatch(text, /\bbots ask\b/);
    assert.match(text, /\bboard ask\b/);
    assert.match(text, /\bbots reply\b/);
  }
  for (const text of [lifecycle, guide("roles/leader/skills/iteration-coordination/SKILL.md")]) {
    assert.match(text, /board reply --result/);
    assert.match(text, /bots reply --result/);
  }
  assert.match(lifecycle, /bots send <owner>/);
  assert.match(lifecycle, /bots close <target/);
});

test("standalone CLI plans one writer and two separate single-axis review tasks", t => {
  const root = temporary(t);
  const home = join(root, "project");
  const meta = copyIterationWorkspace(home);
  const target = join(root, "target");
  const skills = join(target, ".agents", "skills");
  mkdirSync(skills, { recursive: true });
  const stubBin = join(root, "stub-bin");
  mkdirSync(stubBin, { recursive: true });
  writeFileSync(join(stubBin, process.platform === "win32" ? "hc.cmd" : "hc"),
    process.platform === "win32" ? "@exit /b 1\r\n" : "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  const basePath = `${stubBin}${process.platform === "win32" ? ";" : ":"}${process.env.PATH ?? ""}`;
  let parent = {};
  function cli(...args: string[]) {
    return JSON.parse(execFileSync(process.execPath, [bin, ...args, "--home", home, "--json"], {
      cwd: home, encoding: "utf8", env: { ...process.env, PATH: basePath, HC_TERMINAL_ID: "t123", ...parent },
    }));
  }
  cli("setup");
  writeFileSync(join(meta, "config.local.jsonc"), JSON.stringify({
    defaults: { launch: { cli: "pi" }, skills: { cwd: false } },
  }));
  for (const bot of bots) {
    const plan = cli("resolve", bot, "--cwd", target);
    assert.equal(plan.team, undefined);
    assert.deepEqual(plan.cliCommand.context.missingSkillPaths, []);
    assert.ok(plan.cliCommand.context.skillPaths.every(path => !path.includes(`${sep}teams${sep}`)));
    assert.ok(!plan.skills.some((entry: { name: string }) => entry.name === "setup-quality-harness"), bot);
    assert.deepEqual(plan.cliCommand.context.promptFiles.map(p => p.layer), ["session", "bot"]);
  }
  const coord = cli("team", "resolve", "iteration", "--cwd", target);
  assert.equal(coord.bot.name, "coordinator");
  assert.equal(coord.team.role, "leader");
  assert.ok(!("taskType" in coord.bot));
  assert.deepEqual([coord.mode, coord.bot.spawn], ["rw", "self"]);
  const leaderRoleSkills = [
    "domain-modeling", "grill-with-docs", "grilling", "implement-spec", "iteration-coordination",
    "retro", "setup-matt-pocock-skills", "to-spec", "to-tickets", "writing-for-agents",
  ];
  assert.deepEqual(
    coord.team.skillPaths.map((p: string) => basename(p)),
    [...leaderRoleSkills, ...writerTeamSkills],
  );
  assert.deepEqual(
    coord.team.roleSkillPaths,
    leaderRoleSkills.map((skill: string) => join(meta, "teams/iteration/roles/leader/skills", skill)),
  );
  assert.equal(coord.team.roleSkills.length, leaderRoleSkills.length);
  for (const skill of leaderRoleSkills) {
    assert.equal(coord.skills.find((entry: { name: string }) => entry.name === skill).source, "role", skill);
  }
  assert.deepEqual(coord.team.tools, ["check-review", "memory-search"]);
  const plans = [coord];
  parent = coord.childEnvVars;
  for (const [role, name, task, brief] of [
    ["worker", "worker-r1-01", "Ticket 01", "ticket-01.md"],
    ["standards-reviewer", "review-std-r1", "Standards", "review-std-brief.md"],
    ["spec-reviewer", "review-spec-r1", "Spec", "review-spec-brief.md"],
  ]) {
    const file = join(root, brief);
    writeFileSync(file, task);
    const plan = cli("resolve", "--role", role, "--cwd", target, "--bg", "--scope", "r1", "--name", name, "--task", task, "--brief", file);
    plans.push(plan);
    assert.equal(plan.terminalName, name);
    assert.ok(plan.taskEnvelope.includes(`${task} | ref=${file} | reply="hc send t123"`));
    assert.ok(plan.hcCommand.args.includes("scope=r1"));
    assert.ok(plan.hcCommand.args.includes("owner=t123"));
    assert.ok(plan.hcCommand.args.includes("BOTS_CURRENT_ROLE=" + role));
    assert.ok(plan.hcCommand.args.includes("run=" + coord.team.runId));
    if (role === "worker") {
      assert.deepEqual([plan.mode, plan.bot.spawn], ["rw", false]);
      assert.deepEqual(
        plan.team.skillPaths.map((p: string) => basename(p)),
        ["codebase-design", "implement", "iteration-worker", "tdd", ...writerTeamSkills],
      );
      assert.equal(plan.team.roleSkills.length, 4);
      for (const skill of ["codebase-design", "implement", "iteration-worker", "tdd"]) {
        assert.equal(plan.skills.find((entry: { name: string }) => entry.name === skill).source, "role", skill);
      }
      assert.ok(!plan.skills.some((entry: { name: string }) => entry.name === "implement-spec"));
    } else {
      assert.deepEqual([plan.mode, plan.bot.spawn], ["ro", false]);
      assert.ok(plan.cliCommand.args.includes("*subagent*,edit,write,subagent"));
      assert.deepEqual(plan.team.skillPaths.map((p: string) => basename(p)), reviewerTeamSkills);
      assert.equal(plan.team.roleSkills.length, 0);
      assert.equal(plan.cliCommand.context.skillPaths.length, 4);
      assert.ok(!plan.skills.some((entry: { name: string }) => entry.name === "setup-quality-harness"), role);
      assert.ok(!plan.team.skillPaths.some((path: string) => path.includes(`${sep}roles${sep}`)));
    }
  }
  for (const plan of plans) {
    assertMemoryReader(plan);
    const shared = plan.mode === "rw" ? writerTeamSkills : reviewerTeamSkills;
    for (const skill of shared) {
      assert.equal(plan.skills.find((entry: { name: string }) => entry.name === skill)?.source, "team", skill);
      assert.ok(plan.team.skillPaths.includes(join(meta, "teams/iteration/skills", skill)), skill);
    }
    assert.equal(plan.cwd, target);
    const { skillPaths, missingSkillPaths, promptFiles } = plan.cliCommand.context;
    assert.deepEqual(missingSkillPaths, []);
    assert.deepEqual(promptFiles.map(p => p.layer), ["session", "bot", "team", "role"]);
    assert.equal(promptFiles.at(-1).path, join(meta, "teams/iteration/roles", plan.team.role, "AGENTS.md"));
    assert.ok(skillPaths.includes(join(plan.bot.dir, "skills")));
    assert.ok(!skillPaths.includes(skills));
    assert.deepEqual(skillPaths.filter(p => p.startsWith(plan.team.dir)), plan.team.skillPaths);
    assert.equal(plan.cliCommand.sessionsDir, join(meta, "runtime/sessions/teams/iteration", coord.team.runId, plan.team.role));
    assert.ok(!existsSync(plan.cliCommand.sessionsDir));
  }
  assert.ok(!existsSync(join(meta, "runtime", "bin")));
});

test("iteration team keeps role-private skills under roles/<role>/skills and shared protocol/tools clean", () => {
  const roleSkills = {
    leader: [
      "domain-modeling", "grill-with-docs", "grilling", "implement-spec", "iteration-coordination",
      "retro", "setup-matt-pocock-skills", "to-spec", "to-tickets", "writing-for-agents",
    ],
    worker: ["codebase-design", "implement", "iteration-worker", "tdd"],
  } as const;
  const layout = JSON.parse(readFileSync(join(team, "team.jsonc"), "utf8"));
  assert.deepEqual(Object.keys(layout.roles), ["leader", "worker", "standards-reviewer", "spec-reviewer"]);
  assert.equal(existsSync(join(team, "contracts")), false, "contracts/ replaced by skills/iteration-protocol + tools/check-review.mjs");
  assert.equal(existsSync(join(team, "tools", "check-review.mjs")), true);
  for (const role of Object.keys(layout.roles)) {
    const expected = role === "leader" ? ["check-review", "memory-search"] : ["memory-search"];
    assert.deepEqual(layout.roles[role].tools, expected, role);
  }
  for (const [role, names] of Object.entries(roleSkills)) {
    assert.deepEqual(layout.roles[role].skills, writerTeamSkills, role);
    for (const name of names) {
      assert.ok(existsSync(join(team, "roles", role, "skills", name, "SKILL.md")), `${role}:${name}`);
      assert.ok(!existsSync(join(team, "skills", name)), `${name} moved out of shared skills/`);
    }
  }
  assert.deepEqual(layout.roles["standards-reviewer"].skills, reviewerTeamSkills);
  assert.deepEqual(layout.roles["spec-reviewer"].skills, reviewerTeamSkills);
  const shared = readdirSync(join(team, "skills")).filter(name => existsSync(join(team, "skills", name, "SKILL.md"))).sort();
  assert.deepEqual(shared, ["code-review", "iteration-protocol", "iteration-review", "setup-quality-harness"]);
  for (const role of ["leader", "worker"]) {
    const text = readFileSync(join(team, "roles", role, "AGENTS.md"), "utf8");
    assert.match(text, new RegExp(`\\(skills/[a-z0-9-]+/SKILL\\.md\\)`));
  }
  for (const role of ["standards-reviewer", "spec-reviewer"]) {
    const text = readFileSync(join(team, "roles", role, "AGENTS.md"), "utf8");
    assert.match(text, /\(\.\.\/\.\.\/skills\/iteration-review\/SKILL\.md\)/);
  }
});

function reviewWorkspace(t: TestContext) {
  const root = temporary(t);
  const home = join(root, "project");
  copyIterationWorkspace(home);
  const repo = join(root, "repo");
  const wt = join(root, "worktree");
  mkdirSync(repo);
  const git = (cwd: string, ...args: string[]) => execFileSync("git", ["-C", cwd, "-c", "user.name=Test",
    "-c", "user.email=test@example.invalid", "-c", "commit.gpgsign=false", ...args], { encoding: "utf8" }).trim();
  git(repo, "init", "-q");
  git(repo, "commit", "--allow-empty", "-qm", "base");
  const base = git(repo, "rev-parse", "HEAD");
  git(repo, "worktree", "add", "-q", "-b", "feat/test", wt);
  function receipt(axis: string, id: string, version: { head: string } | { tree: string }, verdict = "pass") {
    const line = "tree" in version ? `tree: ${version.tree}` : `head: ${version.head}`;
    writeFileSync(join(root, axis === "Spec" ? "review-spec.md" : "review-std.md"),
      `axis: ${axis}\nreviewer: ${id}\nbase: ${base}\n${line}\nverdict: ${verdict}\n\nEvidence\n`);
  }
  function check(input: Record<string, string>, failure?: RegExp, env = process.env) {
    const run = spawnSync(process.execPath, [
      bin, "tools", "run", "check-review",
      "--home", home, "--team", "iteration", "--role", "leader",
      "--input", JSON.stringify({ worktree: wt, branch: "feat/test", base, scratch: root, implementer: "t1", ...input }),
    ], { cwd: home, encoding: "utf8", timeout: 10_000, env });
    if (failure) {
      assert.equal(run.status, 1, run.stderr || run.stdout);
      assert.match(`${run.stderr}${run.stdout}`, failure);
      return;
    }
    assert.equal(run.status, 0, run.stderr || run.stdout);
    const result = JSON.parse(run.stdout);
    assert.equal(result.tree, input.tree);
    assert.equal(result.head, input.head);
  }
  function stage(cwd: string, body = "feature") {
    writeFileSync(join(cwd, "feature"), body);
    git(cwd, "add", "feature");
    return { tree: git(cwd, "write-tree") };
  }
  return { root, repo, wt, git, base, receipt, check, stage };
}

test("review receipts require distinct participants and the same final clean worktree commit", t => {
  const { repo, wt, git, receipt, check, stage } = reviewWorkspace(t);
  const commit = (body: string) => {
    stage(wt, body);
    git(wt, "commit", "-qm", body);
    return { head: git(wt, "rev-parse", "HEAD") };
  };
  const first = commit("feature");
  receipt("Standards", "t2", first);
  check(first, /review-spec/);
  receipt("Spec", "t1", first);
  check(first, /independent/);
  receipt("Spec", "t2", first);
  check(first, /independent/);
  receipt("Spec", "t3", first, "needs-fix");
  check(first, /expected Spec pass/);
  receipt("Spec", "t3", first);
  check(first);
  check({ ...first, mainWorktree: repo }, /mainWorktree requires tree/);
  writeFileSync(join(wt, "feature"), "pending");
  check(first, /dirty/);
  const final = commit("fix");
  check(first, /HEAD changed/);
  check(final, /expected Standards pass/);
  receipt("Standards", "t4", final);
  check(final, /expected Spec pass/);
  receipt("Spec", "t5", final);
  check(final);
});

test("staged review requires two independent passes naming the exact index tree", t => {
  const { wt, git, base, receipt, check, stage } = reviewWorkspace(t);
  const candidate = stage(wt);
  receipt("Standards", "t2", candidate);
  receipt("Spec", "t3", candidate);
  check(candidate);
  check({}, /exactly one/);
  check({ ...candidate, head: base }, /exactly one/);
  check({ tree: base }, /full tree ID/);
  check({ tree: candidate.tree.slice(0, 12) }, /full tree ID/);
  receipt("Spec", "t3", { head: candidate.tree });
  check(candidate, /expected Spec pass/);
  receipt("Spec", "t3", { tree: git(wt, "rev-parse", "HEAD^{tree}") });
  check(candidate, /expected Spec pass/);
  for (const id of ["t1", "t2"]) {
    receipt("Spec", id, candidate);
    check(candidate, /independent/);
  }
});

test("staged review compares both indexes at the baseline and rejects changes outside the index", t => {
  const { repo, wt, git, receipt, check, stage } = reviewWorkspace(t);
  check({ tree: git(wt, "write-tree") }, /Empty change/);
  const candidate = { ...stage(wt), mainWorktree: repo };
  receipt("Standards", "t2", candidate);
  receipt("Spec", "t3", candidate);
  const index = git(wt, "rev-parse", "--path-format=absolute", "--git-path", "index");
  stage(repo, "different");
  writeFileSync(join(repo, "feature"), "feature");
  check(candidate, /unstaged or untracked/, { ...process.env, GIT_INDEX_FILE: index });
  stage(repo);
  writeFileSync(`${index}.lock`, "");
  check(candidate);
  rmSync(`${index}.lock`);
  check({ ...candidate, branch: "other" }, /Wrong iteration branch/);
  check({ ...candidate, worktree: repo }, /linked worktree root/);
  for (const cwd of [wt, repo]) {
    const extra = join(cwd, "untracked");
    writeFileSync(extra, "pending");
    check(candidate, /unstaged or untracked/);
    rmSync(extra);
    writeFileSync(join(cwd, "feature"), "pending");
    check(candidate, /unstaged or untracked/);
    git(cwd, "add", "feature");
    check(candidate, /Index differs/);
    stage(cwd);
  }
  git(repo, "commit", "-qm", "advance main");
  check(candidate, /HEAD changed/);
  git(wt, "commit", "-qm", "advance integration");
  check({ tree: candidate.tree }, /HEAD changed/);
});

test("matching staged content only counts at the same repository's main worktree root", t => {
  const { root, repo, wt, git, receipt, check, stage } = reviewWorkspace(t);
  const candidate = stage(wt);
  receipt("Standards", "t2", candidate);
  receipt("Spec", "t3", candidate);
  const clone = join(root, "clone");
  git(root, "clone", "-q", repo, clone);
  const subdir = join(repo, "subdir");
  mkdirSync(subdir);
  assert.deepEqual(stage(clone), candidate);
  assert.deepEqual(stage(repo), candidate);
  for (const mainWorktree of [wt, clone, subdir]) {
    check({ ...candidate, mainWorktree }, /main worktree root/);
  }
});
