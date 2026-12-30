import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import test, { type TestContext } from "node:test";
import { initTeam, resolveBotsPaths } from "@herdr-bots/bots/workspace";
import { launchEnvironment, runtimeEntries, withRuntimeEntries } from "@herdr-bots/bots/config";
import {
  buildLaunchPlan, executeLaunchPlan, initBot, materializeRuntimeCli, setupHome, type LaunchExtension,
} from "@herdr-bots/bots/runner";

function workspace(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "bots-extension-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, "home");
  setupHome({ homeDir: home });
  const options = { homeOpts: home, callerCwd: home, cli: "pi" };
  initBot("reader", { ...options, mode: "ro", spawn: true });
  return { root, home, options };
}

for (const linked of [false, true]) {
  for (const extendedFirst of [false, true]) {
    test(`${linked ? "linked" : "regular"} checkout keeps both sessions usable after ${extendedFirst ? "extended" : "plain"} launches first`, async t => {
      const { root, home, options } = workspace(t);
      const checkout = join(root, "checkout");
      mkdirSync(checkout);
      const botsEntry = join(checkout, "bots.mjs");
      if (linked) writeFileSync(join(checkout, ".git"), "gitdir: ../metadata\n");
      const review = join(root, "review.mjs");
      writeFileSync(botsEntry, 'console.log("local bots");');
      writeFileSync(review, 'console.log(process.env.BOTS_TASK_ID);');
      const extension: LaunchExtension = {
        extraBinShims: { "review-local": review },
        extraEnv: { BOTS_TASK_ID: "current", BOTS_TASK_DIR: home, BOTS_BOARD_URL: "https://example.invalid" },
        extraSessionRules: ["Inspect the checklist."],
      };
      const runtime = join(home, ".herdr-bots", "runtime");
      const standard = join(runtime, "bin");
      const launch = async (host?: LaunchExtension, env?: NodeJS.ProcessEnv) => {
        const plan = await withRuntimeEntries({ ...runtimeEntries(), botsEntry }, () =>
          buildLaunchPlan("reader", { ...options, extension: host, env }));
        if (!env) {
          assert.equal(existsSync(standard), false);
          assert.equal(existsSync(plan.childEnvVars.PATH.split(delimiter)[0]), false);
        }
        let child!: NodeJS.ProcessEnv;
        assert.equal(executeLaunchPlan(plan, false, { foreground(env) { child = env; return 0; } }), 0);
        return { child, rules: readFileSync(plan.sessionRulesPath, "utf8"), path: child.PATH!.split(delimiter) };
      };
      const first = await launch(extendedFirst ? extension : undefined);
      if (!linked) assert.equal(runCommand(join(standard, "bots"), first.child), "local bots");
      const second = await launch(extendedFirst ? undefined : extension, first.child);
      const [plain, extended] = extendedFirst ? [second, first] : [first, second];
      if (linked) {
        assert.equal(existsSync(standard), false);
      } else {
        assert.equal(plain.path[0], join(runtime, "bin-core"));
        assert.equal(extended.path[0], standard);
        assert.equal(runCommand(join(standard, "review-local"), extended.child), "current");
      }
      assert.equal(plain.path.some(dir => existsSync(join(dir, "review-local"))), false);
      assert.equal(plain.path.includes(extended.path[0]), false);
      assert.doesNotMatch(plain.rules, /Inspect the checklist/);
      assert.match(extended.rules, /Inspect the checklist/);
      assert.equal(plain.child.BOTS_TASK_ID, undefined);
      assert.equal(plain.child.BOTS_TASK_DIR, undefined);
      assert.equal(plain.child.BOTS_BOARD_URL, undefined);
      for (const session of [plain, extended]) {
        assert.equal(session.child.BOTS_CURRENT_MODE, "ro");
        if (linked) assert.equal(dirname(session.path[0]), join(home, ".herdr-bots", "runtime", "bin-alt"));
        assert.ok(existsSync(join(session.path[0], "bots")));
        assert.equal(runCommand("bots", session.child), "local bots");
      }
      assert.equal(extended.path.includes(plain.path[0]), false);
      assert.equal(runCommand("review-local", extended.child), "current");
      for (const [session, host] of [[first, extendedFirst], [second, !extendedFirst]] as const) {
        materializeRuntimeCli(session.path[0], { platform: "win32", entryPath: botsEntry, ...(host && extension) });
      }
      for (const name of ["review-local.cmd", "herdr-review-local-launcher.ps1"]) {
        assert.ok(existsSync(join(extended.path[0], name)));
        assert.equal(plain.path.some(dir => existsSync(join(dir, name))), false);
      }
      assert.ok(existsSync(join(plain.path[0], "bots.cmd")));
    });
  }
}

test("trusted skills take precedence in native, composed and mirrored adapter inputs only for the extended launch", async t => {
  const { root, home, options } = workspace(t);
  const trusted = join(root, "review-cli");
  const local = join(home, ".herdr-bots", "bots", "reader", "skills", "review-cli");
  for (const dir of [trusted, local]) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "SKILL.md"), `---\nname: review-cli\ndescription: Review\n---\n${dir === trusted ? "Trusted" : "Local"}`);
  }
  const extension: LaunchExtension = { extraSkillDirs: [trusted] };
  for (const cli of ["pi", "codex", "agy"]) {
    const plan = await buildLaunchPlan("reader", { ...options, cli, extension });
    const plain = await buildLaunchPlan("reader", { ...options, cli, env: plan.childEnvVars });
    assert.deepEqual(plan.skills?.map(skill => skill.name), ["bots-cli", "review-cli"]);
    assert.equal(plan.skills?.at(-1)?.root, trusted);
    assert.equal(plain.skills?.at(-1)?.root, local);
    const { args, composedPrompt } = plan.cliCommand;
    if (cli === "pi") assert.ok(args.includes(trusted));
    if (cli === "codex") assert.ok(composedPrompt?.skills?.some(skill => skill.location === join(trusted, "SKILL.md")));
    if (cli === "agy") assert.ok(composedPrompt?.resourceCopies?.some(copy =>
      copy.source === join(trusted, "SKILL.md") && copy.destination.includes(join(".agents", "skills"))));
  }
  for (const dir of ["relative", home]) {
    await assert.rejects(buildLaunchPlan("reader", { ...options, extension: { extraSkillDirs: [dir] } }), /skill directory/i);
  }
});

test("session skill queries see the same extension as the adapter without passing it to a nested launch", async t => {
  const { home, options, root } = workspace(t);
  const dir = join(root, "review-cli");
  mkdirSync(dir);
  writeFileSync(join(dir, "SKILL.md"), "---\nname: review-cli\ndescription: Review\n---\nTrusted");
  const plan = await buildLaunchPlan("reader", { ...options, extension: { extraSkillDirs: [dir] } });
  const nested = await buildLaunchPlan("reader", { ...options, env: plan.childEnvVars });
  const skills = (env: NodeJS.ProcessEnv, ...args: string[]) => execFileSync("bots", ["skills", ...args, "--json"], {
    env, cwd: home, encoding: "utf8", shell: process.platform === "win32", timeout: 5000,
  });
  assert.equal(executeLaunchPlan(plan, false, { foreground(env) {
    assert.deepEqual(JSON.parse(skills(env, "ls")), plan.skills);
    assert.match(JSON.parse(skills(env, "read", "review-cli")).content, /Trusted/);
    assert.doesNotMatch(skills(env, "ls", "--bot", "reader"), /review-cli/);
    return 0;
  } }), 0);
  assert.equal(executeLaunchPlan(nested, false, { foreground(env) {
    assert.doesNotMatch(skills(env, "ls"), /review-cli/);
    return 0;
  } }), 0);
});

test("launch.env cannot replace session skills, PATH or host identity at preview or execution", async t => {
  const { home, options } = workspace(t);
  const file = join(home, ".herdr-bots", "config.local.jsonc");
  for (const key of ["Path", "bots_session_skill_dirs", "BOTS_TASK_ID", "BOTS_TASK_DIR", "BOTS_BOARD_URL"]) {
    const env = { [key]: "override" };
    writeFileSync(file, JSON.stringify({ defaults: { launch: { cli: "pi", env } } }));
    await assert.rejects(buildLaunchPlan("reader", options), /reserved variable/);
    assert.throws(() => launchEnvironment({ file, path: ["defaults", "launch", "env"] }, {}), /reserved variable/);
  }
});

test("linked Windows launchers stay pinned to each extension entry and outside the plain team PATH", async t => {
  const { home, root, options } = workspace(t);
  initTeam(resolveBotsPaths(home), "crew", "reader", true);
  const checkout = join(root, "linked");
  mkdirSync(checkout);
  writeFileSync(join(checkout, ".git"), "gitdir: ../metadata\n");
  const entries = { ...runtimeEntries(), botsEntry: join(checkout, "bots.mjs") };
  const team = { ...options, team: "crew" };
  const first = join(root, "first %测试.mjs");
  const second = join(root, "second.mjs");
  const bins: string[] = [];
  for (const review of [first, second]) {
    const extension = { extraBinShims: { review } };
    const plan = await withRuntimeEntries(entries, () => buildLaunchPlan("", { ...team, extension }));
    const bin = plan.childEnvVars.PATH.split(delimiter)[0];
    assert.equal(existsSync(bin), false);
    materializeRuntimeCli(bin, { platform: "win32", entryPath: plan.botsEntry, ...extension });
    bins.push(bin);
  }
  const inherited = [...bins, dirname(process.execPath)].join(delimiter);
  const plain = await buildLaunchPlan("", { ...team, env: { PATH: inherited } });
  const path = plain.childEnvVars.PATH.split(delimiter);
  assert.deepEqual(path.slice(1), [dirname(process.execPath)]);
  assert.equal(existsSync(join(path[0], "review.cmd")), false);
  assert.match(readFileSync(join(bins[0], "review.cmd"), "utf8"), /herdr-review-launcher\.ps1/);
  assert.ok(readFileSync(join(bins[0], "herdr-review-launcher.ps1"), "utf8").includes(Buffer.from(first).toString("base64")));
});

function runCommand(command: string, env: NodeJS.ProcessEnv) {
  return execFileSync(command, [], { env, encoding: "utf8", shell: process.platform === "win32", timeout: 5000 }).trim();
}
