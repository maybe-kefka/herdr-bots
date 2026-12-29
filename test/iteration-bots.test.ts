import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve, sep } from "node:path";
import test, { type TestContext } from "node:test";
import { PACKAGE_ROOT } from "../dist/workspace/paths.js";
import { assertMemoryReader } from "./support/memory-reader.ts";

const workspace = join(PACKAGE_ROOT, ".herdr-bots");
const bots = ["supervisor", "coordinator", "implementer", "reviewer"];
const team = join(workspace, "teams", "iteration");
const bin = join(PACKAGE_ROOT, "skills/herdr-bots/scripts/bots.mjs");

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
    assert.ok(plan.cliCommand.context.skillPaths.every(path => !path.includes("/teams/")));
    assert.deepEqual(plan.cliCommand.context.promptFiles.map(p => p.layer), ["session", "bot"]);
  }
  const coord = cli("team", "resolve", "iteration", "--cwd", target);
  assert.equal(coord.bot.name, "coordinator");
  assert.equal(coord.team.role, "leader");
  assert.ok(!("taskType" in coord.bot));
  assert.deepEqual([coord.mode, coord.bot.spawn], ["rw", "self"]);
  assert.deepEqual(
    coord.team.skillPaths.map((p: string) => basename(p)),
    ["domain-modeling", "grill-with-docs", "grilling", "iteration-coordination", "setup-matt-pocock-skills", "to-spec", "to-tickets", "iteration-protocol"],
  );
  assert.deepEqual(
    coord.team.roleSkillPaths,
    ["domain-modeling", "grill-with-docs", "grilling", "iteration-coordination", "setup-matt-pocock-skills", "to-spec", "to-tickets"]
      .map((skill: string) => join(meta, "teams/iteration/roles/leader/skills", skill)),
  );
  assert.equal(coord.team.roleSkills.length, 7);
  for (const skill of ["domain-modeling", "grill-with-docs", "grilling", "iteration-coordination",
    "setup-matt-pocock-skills", "to-spec", "to-tickets"]) {
    assert.equal(coord.skills.find((entry: { name: string }) => entry.name === skill).source, "role", skill);
  }
  assert.equal(coord.skills.find((entry: { name: string }) => entry.name === "iteration-protocol").source, "team");
  assert.deepEqual(coord.team.tools, ["check-review", "memory-search"]);
  const plans = [coord];
  parent = coord.childEnvVars;
  for (const [role, name, task, brief] of [
    ["developer", "impl-r1", "iteration-implementation", "handoff.md"],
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
    if (role === "developer") {
      assert.deepEqual([plan.mode, plan.bot.spawn], ["rw", "self"]);
      assert.deepEqual(
        plan.team.skillPaths.map((p: string) => basename(p)),
        ["implement-spec", "iteration-implementation", "retro", "writing-for-agents", "iteration-protocol"],
      );
      assert.equal(plan.team.roleSkills.length, 4);
      for (const skill of ["implement-spec", "iteration-implementation", "retro", "writing-for-agents"]) {
        assert.equal(plan.skills.find((entry: { name: string }) => entry.name === skill).source, "role", skill);
      }
      assert.equal(plan.skills.find((entry: { name: string }) => entry.name === "iteration-protocol").source, "team");
      assert.deepEqual(plan.team.tools, ["check-review", "memory-search"]);
      assert.ok(!plan.skills.some((entry: { name: string }) => entry.name === "grill-with-docs"));
      parent = plan.childEnvVars;
    } else if (role === "worker") {
      assert.deepEqual([plan.mode, plan.bot.spawn], ["rw", false]);
      assert.deepEqual(
        plan.team.skillPaths.map((p: string) => basename(p)),
        ["codebase-design", "implement", "iteration-worker", "tdd", "iteration-protocol"],
      );
      assert.equal(plan.team.roleSkills.length, 4);
      for (const skill of ["codebase-design", "implement", "iteration-worker", "tdd"]) {
        assert.equal(plan.skills.find((entry: { name: string }) => entry.name === skill).source, "role", skill);
      }
      assert.equal(plan.skills.find((entry: { name: string }) => entry.name === "iteration-protocol").source, "team");
      assert.ok(!plan.skills.some((entry: { name: string }) => entry.name === "implement-spec"));
    } else {
      assert.deepEqual([plan.mode, plan.bot.spawn], ["ro", false]);
      assert.ok(plan.cliCommand.args.includes("*subagent*,edit,write,subagent"));
      assert.deepEqual(plan.team.skillPaths.map((p: string) => basename(p)), ["iteration-protocol", "iteration-review", "code-review"]);
      assert.equal(plan.team.roleSkills.length, 0);
      assert.equal(plan.cliCommand.context.skillPaths.length, 4);
      for (const skill of ["iteration-protocol", "iteration-review", "code-review"]) {
        assert.equal(plan.skills.find((entry: { name: string }) => entry.name === skill).source, "team", skill);
      }
      assert.ok(!plan.team.skillPaths.some((path: string) => path.includes("/roles/")));
    }
  }
  for (const plan of plans) {
    assertMemoryReader(plan);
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
    leader: ["domain-modeling", "grill-with-docs", "grilling", "iteration-coordination", "setup-matt-pocock-skills", "to-spec", "to-tickets"],
    developer: ["implement-spec", "iteration-implementation", "retro", "writing-for-agents"],
    worker: ["codebase-design", "implement", "iteration-worker", "tdd"],
  } as const;
  const layout = JSON.parse(readFileSync(join(team, "team.jsonc"), "utf8"));
  assert.equal(existsSync(join(team, "contracts")), false, "contracts/ replaced by skills/iteration-protocol + tools/check-review.mjs");
  assert.equal(existsSync(join(team, "tools", "check-review.mjs")), true);
  for (const role of Object.keys(layout.roles)) {
    const expected = ["leader", "developer"].includes(role) ? ["check-review", "memory-search"] : ["memory-search"];
    assert.deepEqual(layout.roles[role].tools, expected, role);
  }
  for (const [role, names] of Object.entries(roleSkills)) {
    assert.deepEqual(layout.roles[role].skills, ["iteration-protocol"], `${role} selects only shared iteration-protocol`);
    for (const name of names) {
      assert.ok(existsSync(join(team, "roles", role, "skills", name, "SKILL.md")), `${role}:${name}`);
      assert.ok(!existsSync(join(team, "skills", name)), `${name} moved out of shared skills/`);
    }
  }
  assert.deepEqual(layout.roles["standards-reviewer"].skills, ["iteration-protocol", "iteration-review", "code-review"]);
  assert.deepEqual(layout.roles["spec-reviewer"].skills, ["iteration-protocol", "iteration-review", "code-review"]);
  const shared = readdirSync(join(team, "skills")).filter(name => existsSync(join(team, "skills", name, "SKILL.md"))).sort();
  assert.deepEqual(shared, ["code-review", "iteration-protocol", "iteration-review"]);
  for (const role of ["leader", "developer", "worker"]) {
    const text = readFileSync(join(team, "roles", role, "AGENTS.md"), "utf8");
    assert.match(text, new RegExp(`\\(skills/[a-z0-9-]+/SKILL\\.md\\)`));
  }
  for (const role of ["standards-reviewer", "spec-reviewer"]) {
    const text = readFileSync(join(team, "roles", role, "AGENTS.md"), "utf8");
    assert.match(text, /\(\.\.\/\.\.\/skills\/iteration-review\/SKILL\.md\)/);
  }
});

test("review receipts require distinct participants and the same final clean worktree commit", t => {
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
  const commit = (body: string) => {
    writeFileSync(join(wt, "feature"), body);
    git(wt, "add", "feature");
    git(wt, "commit", "-qm", body);
    return git(wt, "rev-parse", "HEAD");
  };
  const first = commit("feature");
  function receipt(axis: string, id: string, sha: string, verdict = "pass") {
    writeFileSync(join(root, axis === "Spec" ? "review-spec.md" : "review-std.md"),
      `axis: ${axis}\nreviewer: ${id}\nbase: ${base}\nhead: ${sha}\nverdict: ${verdict}\n\nEvidence\n`);
  }
  function check(head: string, failure?: RegExp) {
    const run = spawnSync(process.execPath, [
      bin, "tools", "run", "check-review",
      "--home", home, "--team", "iteration", "--role", "leader",
      "--arg", `worktree=${wt}`, "--arg", "branch=feat/test",
      "--arg", `base=${base}`, "--arg", `head=${head}`,
      "--arg", `scratch=${root}`, "--arg", "implementer=t1",
    ], { cwd: home, encoding: "utf8", timeout: 10_000 });
    if (failure) {
      assert.equal(run.status, 1);
      assert.match(`${run.stderr}${run.stdout}`, failure);
    } else assert.equal(run.status, 0, run.stderr || run.stdout);
  }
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
