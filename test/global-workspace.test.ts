import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { PACKAGE_ROOT } from "../dist/workspace/paths.js";
import { encodeRepoPath } from "../dist/workspace/repo-docs.js";
import { runtimeCliBinDir } from "../dist/runner/runtime-cli.js";

const cli = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "bots.mjs");

function sandbox(t: TestContext) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "hb-global-ws-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const user = join(root, "user home");
  const project = join(user, "projects", "app project");
  const other = join(root, "other workspace");
  mkdirSync(user, { recursive: true });
  mkdirSync(project, { recursive: true });
  // doctor only probes command presence; keep that lookup independent of host-installed tools
  // and isolated from real hc E2E tests.
  const fixtureBin = join(root, "fixture bin");
  mkdirSync(fixtureBin, { recursive: true });
  for (const name of ["hc", "pi", "agy", "codex"]) {
    writeFileSync(
      join(fixtureBin, process.platform === "win32" ? `${name}.exe` : name),
      name === "hc" && process.platform !== "win32" ? "#!/bin/sh\nexit 1\n" : "",
      { mode: 0o755 },
    );
  }
  const systemPath = process.platform === "win32"
    ? [dirname(process.execPath), join(process.env.SystemRoot ?? "C:\\Windows", "System32"),
        process.env.SystemRoot ?? "C:\\Windows"].join(delimiter)
    : [dirname(process.execPath), "/usr/bin", "/bin"].join(delimiter);
  const env: NodeJS.ProcessEnv = {
    ...process.env, HOME: user, USERPROFILE: user, PATH: `${fixtureBin}${delimiter}${systemPath}`,
  };
  const noToolsEnv: NodeJS.ProcessEnv = { ...env, PATH: systemPath };
  delete env.HERDR_BOTS_HOME;
  for (const key of Object.keys(env)) if (key.startsWith("BOTS_")) delete env[key];
  function bots(args: string[], options: { cwd?: string; env?: NodeJS.ProcessEnv } = {}) {
    return spawnSync(process.execPath, [cli, ...args], {
      cwd: options.cwd ?? project, env: options.env ?? env, encoding: "utf8", timeout: 30000,
    });
  }
  function json(args: string[], options: { cwd?: string; env?: NodeJS.ProcessEnv } = {}) {
    const res = bots([...args, "--json"], options);
    assert.equal(res.status, 0, `${args.join(" ")}\n${res.stderr}\n${res.stdout}`);
    return JSON.parse(res.stdout);
  }
  return { root, user, project, other, env, noToolsEnv, bots, json };
}

test("global workspace commands share -g/--global, reject --home conflicts and override env", t => {
  const { root, user, project, other, env, noToolsEnv, bots, json } = sandbox(t);
  const meta = join(user, ".herdr-bots");
  assert.match(bots(["ls"]).stderr, /No \.herdr-bots\/ workspace found/);
  const setup = json(["setup", "-g", "--with-implementer", "--with-coordinator"], { cwd: root });
  assert.equal(setup.home, user);
  assert.equal(setup.metaDir, meta);
  assert.equal(existsSync(join(meta, "config.local.jsonc")), true);
  assert.equal(existsSync(join(meta, "bots/implementer/bot.jsonc")), true);
  assert.equal(existsSync(join(meta, "bots/coordinator/bot.jsonc")), true);
  assert.equal(json(["ls", "-g"]).map((row: { name: string }) => row.name).join(","), "coordinator,implementer");
  assert.equal(json(["ls", "--global"]).length, 2);

  json(["setup", "--home", other, "--with-coordinator"]);
  assert.equal(json(["ls", "--home", other]).map((row: { name: string }) => row.name).join(","), "coordinator");
  assert.equal(json(["ls", "-g"], { env: { ...env, HERDR_BOTS_HOME: other } }).length, 2);
  const conflict = bots(["ls", "--home", other, "-g"]);
  assert.equal(conflict.status, 1);
  assert.match(conflict.stderr, /choose either --home or --global/i);

  // Shared personal bots can be scaffolded from inside the personal workspace.
  assert.equal(bots(["init", "helper", "-g", "--mode", "ro"], { cwd: meta }).status, 0);
  assert.equal(existsSync(join(meta, "bots/helper/bot.jsonc")), true);
  const denied = bots(["init", "tracked-from-project", "-g", "--mode", "ro"], { cwd: project });
  assert.equal(denied.status, 1);
  assert.match(denied.stderr, /Permission denied/);
  assert.equal(existsSync(join(meta, "bots/tracked-from-project")), false);
  assert.equal(bots(["init", "local-helper", "-g", "--local"], { cwd: project }).status, 0);
  assert.equal(existsSync(join(meta, "bots.local/local-helper/bot.jsonc")), true);

  writeFileSync(join(meta, "config.local.jsonc"), JSON.stringify({
    defaults: { launch: { cli: "pi", model: "personal-model" } },
    bots: { coordinator: { launch: { cli: "pi", model: "personal-arch" } } },
  }));
  const missingTools = bots(["doctor", "-g", "--json"], { env: noToolsEnv });
  assert.equal(missingTools.status, 1, missingTools.stdout || missingTools.stderr);
  const missingReport = JSON.parse(missingTools.stdout);
  assert.equal(missingReport.ok, false);
  assert.equal(missingReport.home, user);
  assert.equal(missingReport.homeResolvedBy, "explicit");
  assert.deepEqual(missingReport.checks.find((check: { name: string }) => check.name === "hc"), {
    name: "hc", ok: false, detail: "not found in PATH",
  });
  assert.deepEqual(missingReport.checks.find((check: { name: string }) => check.name === "cli:pi"), {
    name: "cli:pi", ok: false, detail: "builtin (pi): not found",
  });

  const doctor = json(["doctor", "-g"]);
  assert.equal(doctor.ok, true);
  assert.equal(doctor.home, user);
  assert.equal(doctor.homeResolvedBy, "explicit");
  assert.equal(doctor.checks.find((check: { name: string }) => check.name === "hc").ok, true);
  assert.equal(doctor.checks.find((check: { name: string }) => check.name === "cli:pi").ok, true);
  assert.equal(json(["adapters", "-g"]).length, 3);
  assert.deepEqual(json(["peers", "-g"]), {});

  // repo, memory and doc subcommands honour the personal workspace.
  const repoPath = json(["repo", "path", "-g", "--cwd", project]);
  assert.equal(repoPath.dir, join(meta, "repos", encodeRepoPath(project)));
  assert.equal(bots(["repo", "write", "-g", "--cwd", project, "--content", "personal repo\n"]).status, 0);
  assert.equal(readFileSync(join(meta, "repos", encodeRepoPath(project), "AGENTS.md"), "utf8"), "personal repo\n");
  assert.equal(bots(["memory", "write", "helper", "-g", "--content", "personal note\n"]).status, 0);
  assert.equal(readFileSync(join(meta, "bots/helper/AGENTS.local.md"), "utf8"), "personal note\n");
  assert.equal(bots(["memory", "path", "helper", "-g"]).stdout.trim(), join(meta, "bots/helper/AGENTS.local.md"));
  assert.match(bots(["doc", "read", "helper", "-g"]).stdout, /# helper/);
  const docDenied = bots(["doc", "write", "helper", "-g", "--content", "bad"], { cwd: project });
  assert.equal(docDenied.status, 1);
  assert.match(docDenied.stderr, /Permission denied/);

  // Teams and bot commands resolve personal bots and use the invocation cwd unless --cwd overrides.
  assert.equal(bots(["team", "init", "solo", "-g", "--bot", "helper", "--local"], { cwd: project }).status, 0);
  assert.equal(json(["team", "ls", "-g"])[0].name, "solo");
  assert.equal(json(["team", "show", "solo", "-g"]).leader, "leader");
  const teamPlan = json(["team", "resolve", "solo", "-g", "--cwd", project]);
  assert.equal(teamPlan.home, user);
  assert.equal(teamPlan.cwd, project);
  assert.equal(teamPlan.bot.dir, join(meta, "bots/helper"));
  assert.equal(json(["team", "resolve", "solo", "-g", "--cwd", project], { cwd: project }).home, user);

  const explicitCwd = join(root, "explicit target");
  mkdirSync(explicitCwd);
  mkdirSync(join(project, ".agents", "skills", "project-skill"), { recursive: true });
  writeFileSync(join(project, ".agents", "skills", "project-skill", "SKILL.md"), "# Project\n");
  const resolve = json(["resolve", "helper", "-g"], { env: { ...env, HERDR_BOTS_HOME: other } });
  assert.equal(resolve.home, user);
  assert.equal(resolve.botHome, user);
  assert.equal(resolve.bot.dir, join(meta, "bots/helper"));
  assert.equal(resolve.cwd, project);
  assert.equal(resolve.config.chain[0], join(meta, "config.local.jsonc"));
  assert.equal(resolve.repoContext.dir, join(meta, "repos", encodeRepoPath(project)));
  assert.ok(resolve.cliCommand.context.skillPaths.includes(join(project, ".agents", "skills")));
  assert.equal(resolve.bot.mode, "ro");
  const overridden = json(["resolve", "helper", "-g", "--cwd", explicitCwd]);
  assert.equal(overridden.cwd, explicitCwd);
  const implementerPlan = json(["resolve", "implementer", "-g"]);
  assert.equal(implementerPlan.home, user);
  assert.equal(implementerPlan.cwd, project);
  assert.equal(implementerPlan.bot.dir, join(meta, "bots/implementer"));
  assert.equal(implementerPlan.cliCommand.sessionsDir, join(meta, "runtime", "sessions", "implementer"));
  const coordPlan = json(["resolve", "coordinator", "-g"], { cwd: project });
  assert.equal(coordPlan.home, user);
  assert.equal(coordPlan.cwd, project);
  assert.equal(coordPlan.bot.dir, join(meta, "bots/coordinator"));
  // Preview commands stay read-only.
  assert.equal(existsSync(join(meta, "runtime", "bin")), false);
  assert.equal(json(["ls", "-g"], { env: { ...env, HERDR_BOTS_HOME: other } }).length, 4);
});

test("run -g uses the invocation cwd and --cwd overrides it", t => {
  const { root, user, project, env, bots, json } = sandbox(t);
  const meta = join(user, ".herdr-bots");
  assert.equal(bots(["setup", "-g", "--with-coordinator"]).status, 0);
  assert.equal(bots(["init", "runner-bot", "-g"], { cwd: meta }).status, 0);
  const output = join(root, "run-output");
  const adapter = join(meta, "adapters");
  mkdirSync(adapter, { recursive: true });
  const script = `require('node:fs').writeFileSync(${JSON.stringify(output)}, process.cwd() + '|' + process.env.HERDR_BOTS_HOME)`;
  writeFileSync(join(adapter, "smoke.mjs"), `export default {
    name: "smoke", binary: process.execPath, capabilities: [],
    build: ({ context }) => ({
      args: ["-e", ${JSON.stringify(script)}, context.promptFiles[0].path]
    })
  }`);
  writeFileSync(join(meta, "config.local.jsonc"), JSON.stringify({
    bots: { "runner-bot": { launch: { cli: "smoke" } } },
  }));
  assert.equal(json(["resolve", "runner-bot", "-g"]).cwd, project);
  const run = bots(["run", "runner-bot", "-g"]);
  assert.equal(run.status, 0, run.stderr);
  assert.equal(readFileSync(output, "utf8"), `${project}|${user}`);
  const explicit = join(root, "explicit run target");
  mkdirSync(explicit);
  const runExplicit = bots(["run", "runner-bot", "-g", "--cwd", explicit]);
  assert.equal(runExplicit.status, 0, runExplicit.stderr);
  assert.equal(readFileSync(output, "utf8"), `${explicit}|${user}`);
  const shimDir = runtimeCliBinDir(user, { entryPath: cli, nodePath: process.execPath });
  assert.equal(existsSync(join(shimDir, "bots")), true);
});

test("personal workspace is not an implicit ancestor and projects under home keep independent context", t => {
  const { root, user, project, env, bots, json } = sandbox(t);
  const personal = join(user, ".herdr-bots");
  assert.equal(bots(["setup", "-g", "--with-implementer", "--with-coordinator"]).status, 0);
  assert.equal(bots(["init", "helper", "-g"], { cwd: personal }).status, 0);
  assert.equal(bots(["init", "runner", "-g"], { cwd: personal }).status, 0);
  writeFileSync(join(personal, "config.local.jsonc"), JSON.stringify({
    defaults: { launch: { cli: "pi", model: "personal-model" } },
  }));

  // A plain project without a workspace must not inherit ~/.herdr-bots/.
  const noWorkspace = join(user, "projects", "no workspace");
  mkdirSync(noWorkspace, { recursive: true });
  const implicit = bots(["ls"], { cwd: noWorkspace });
  assert.equal(implicit.status, 1);
  assert.match(implicit.stderr, /No \.herdr-bots\/ workspace found/);

  // A project with its own workspace resolves its own files, not the personal ones.
  assert.equal(bots(["setup", "--with-coordinator"], { cwd: project }).status, 0);
  const projectMeta = join(project, ".herdr-bots");
  assert.equal(json(["ls"], { cwd: project }).map((row: { name: string }) => row.name).join(","), "coordinator");
  const doctorRun = bots(["doctor", "--json"], { cwd: project });
  assert.equal(doctorRun.status, 0, doctorRun.stderr);
  const doctor = JSON.parse(doctorRun.stdout);
  assert.equal(doctor.ok, true);
  assert.equal(doctor.home, project);
  assert.equal(doctor.homeResolvedBy, "ancestor");
  assert.equal(doctor.checks.find((check: { name: string }) => check.name === "home").ok, true);
  assert.equal(bots(["doc", "read", "implementer"], { cwd: project }).status, 1);

  // Project and personal repo memory remain isolated for the same external target.
  const target = join(root, "external target");
  mkdirSync(target);
  assert.equal(bots(["repo", "write", "--cwd", target, "--content", "project repo\n"], { cwd: project }).status, 0);
  assert.equal(bots(["repo", "write", "-g", "--cwd", target, "--content", "personal repo\n"], { cwd: project }).status, 0);
  assert.equal(readFileSync(join(projectMeta, "repos", encodeRepoPath(target), "AGENTS.md"), "utf8"), "project repo\n");
  assert.equal(readFileSync(join(personal, "repos", encodeRepoPath(target), "AGENTS.md"), "utf8"), "personal repo\n");

  // Personal shared writes are denied from any ordinary project under home, while local memory works.
  const denied = bots(["doc", "write", "helper", "-g", "--content", "x"], { cwd: project });
  assert.equal(denied.status, 1);
  assert.match(denied.stderr, /Permission denied/);
  assert.equal(bots(["memory", "write", "helper", "-g", "--content", "ok\n"], { cwd: project }).status, 0);
  assert.equal(readFileSync(join(personal, "bots/helper/AGENTS.local.md"), "utf8"), "ok\n");

  // Running a personal bot from a project keeps cwd context and personal repo memory.
  const plan = json(["resolve", "helper", "-g"], { cwd: project });
  assert.equal(plan.home, user);
  assert.equal(plan.cwd, project);
  assert.equal(plan.launch.model, "personal-model");
  assert.equal(plan.repoContext.dir, join(personal, "repos", encodeRepoPath(project)));
  assert.equal(plan.bot.dir, join(personal, "bots/helper"));
  mkdirSync(join(project, ".agents", "skills", "project-skill"), { recursive: true });
  writeFileSync(join(project, ".agents", "skills", "project-skill", "SKILL.md"), "# Project\n");
  const withSkills = json(["resolve", "helper", "-g"], { cwd: project });
  assert.ok(withSkills.cliCommand.context.skillPaths.includes(join(project, ".agents", "skills")));
  assert.equal(json(["ls", "--home", project], { env: { ...env, HERDR_BOTS_HOME: personal } }).length, 1);
});

test("project setup preserves .herdr-bots symlinks to an external shared directory", t => {
  const { root, project, bots, json } = sandbox(t);
  const shared = join(root, "shared workspace meta");
  mkdirSync(shared, { recursive: true });
  symlinkSync(shared, join(project, ".herdr-bots"), "dir");
  const setup = bots(["setup", "--with-implementer", "--with-coordinator", "--json"], { cwd: project });
  assert.equal(setup.status, 0, setup.stderr);
  const result = JSON.parse(setup.stdout);
  assert.equal(result.createdImplementer, true);
  assert.equal(result.createdCoordinator, true);
  assert.equal(existsSync(join(shared, "bots/implementer/bot.jsonc")), true);
  assert.equal(existsSync(join(shared, "bots/coordinator/bot.jsonc")), true);
  assert.equal(json(["ls"], { cwd: project }).map((row: { name: string }) => row.name).join(","), "coordinator,implementer");
});
