import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { buildLaunchPlan, initBot, runDoctor, setupHome } from "../dist/core/runner.js";
import { writeRepoDoc } from "../dist/core/repo-docs.js";
import { PACKAGE_ROOT } from "../dist/core/paths.js";

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "hb-context-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, "home");
  const cwd = join(root, "target");
  const meta = setupHome({ homeDir: home }).metaDir;
  const bot = initBot("reviewer", { homeOpts: home, callerCwd: home }).dir;
  const native = join(cwd, ".agents", "skills");
  function skill(dir: string) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "SKILL.md"), "# Example\n");
  }
  skill(join(native, "one"));
  skill(join(native, "two"));
  const config = join(meta, "config.local.jsonc");
  const configure = ({ bots, ...defaults }: Record<string, unknown>) =>
    writeFileSync(config, JSON.stringify({ extends: "./config.example.jsonc", defaults, bots }));
  const plan = () => buildLaunchPlan("reviewer", { homeOpts: home, cwd, repo: cwd });
  return { root, home, cwd, meta, bot, native, skill, config, configure, plan };
}

test("cwd skills are independent of native instructions and can be selected per bot", async t => {
  const { home, cwd, native, configure, plan } = fixture(t);
  configure({ skills: { cwd: false }, bots: { reviewer: { skills: { cwd: ["two", "absent"] } } } });
  const { cliCommand: cmd } = await plan();
  assert.ok(!cmd.args.includes("--no-context-files"));
  assert.ok(!cmd.args.includes(native));
  assert.ok(cmd.args.includes(join(native, "two")));
  assert.ok(!cmd.args.includes(join(native, "one")));
  assert.deepEqual(cmd.context.missingSkillPaths, [join(native, "absent")]);
  initBot("worker", { homeOpts: home, callerCwd: home });
  const worker = await buildLaunchPlan("worker", { homeOpts: home, cwd, bg: true, cli: "pi", model: "m" });
  assert.ok(!worker.hcCommand!.args.includes(native));
  assert.ok(!worker.cliCommand.args.includes("--no-context-files"));
  configure({ context: { cwd: false }, skills: { cwd: true } });
  assert.ok((await plan()).cliCommand.args.includes("--no-context-files"));
  assert.ok((await plan()).cliCommand.args.includes(native));
  assert.ok((await buildLaunchPlan("worker", { homeOpts: home, cwd, cli: "codex" })).cliCommand.args.includes("--no-project-doc"));
});

test("scope filters cover skill roots, explicit bot paths and repo memory independently", async t => {
  const { bot, home, cwd, native, skill, configure, plan } = fixture(t);
  const roots = join(bot, "skills");
  skill(join(roots, "local"));
  skill(join(roots, "extra"));
  skill(join(bot, "direct"));
  writeFileSync(join(bot, "bot.jsonc"), '{"skills":["direct"],"inheritCwdContext":false}');
  writeFileSync(join(bot, "memory.local.md"), "Notes");
  writeRepoDoc({ homeOpts: home, repo: cwd, content: "Repo" });
  writeRepoDoc({ homeOpts: home, repo: cwd, file: "skills/helper/SKILL.md", content: "Helper" });
  assert.ok(!(await plan()).cliCommand.args.includes(native));
  configure({
    context: { repo: false, cwd: true },
    skills: { bot: ["local", "direct"], repo: ["helper"], cwd: [] },
    bots: { reviewer: { context: { bot: false } } },
  });
  const p = await plan();
  assert.deepEqual(p.cliCommand.context.promptFiles, []);
  assert.ok(!p.cliCommand.args.includes("--no-context-files"));
  assert.deepEqual(p.cliCommand.context.skillPaths, [
    join(PACKAGE_ROOT, "assets", "bots-cli"), join(roots, "local"), join(bot, "direct"), join(p.repoContext!.skillsDir!, "helper"),
  ]);
  configure({ skills: { bot: false, repo: false } });
  const { context } = (await plan()).cliCommand;
  assert.deepEqual(context.promptFiles.map(f => f.layer), ["bot", "bot-memory", "repo"]);
  assert.deepEqual(context.skillPaths, [join(PACKAGE_ROOT, "assets", "bots-cli")]);
});

test("explicit cwd selection works in the home project and peers use caller settings", async t => {
  const { home, root, cwd, native, skill, configure, plan } = fixture(t);
  const local = join(home, ".agents", "skills");
  skill(join(local, "one"));
  const atHome = () => buildLaunchPlan("reviewer", { homeOpts: home, cwd: home });
  assert.ok(!(await atHome()).cliCommand.args.includes(local));
  configure({ skills: { cwd: true } });
  assert.ok((await atHome()).cliCommand.args.includes(local));
  const peer = join(root, "peer");
  const { metaDir } = setupHome({ homeDir: peer });
  initBot("reviewer", { homeOpts: peer, callerCwd: peer });
  writeFileSync(join(metaDir, "config.local.jsonc"), '{"skills":{"cwd":false}}');
  writeFileSync(join(home, ".herdr-bots", "peers.jsonc"), JSON.stringify({ peers: { team: peer } }));
  const localRoute = (await plan()).route;
  configure({ skills: { cwd: true }, bots: {
    "team:reviewer": { route: { cli: "pi", model: "peer-only" }, skills: { cwd: ["one"] } },
  } });
  const p = await buildLaunchPlan("team:reviewer", { homeOpts: home, cwd });
  assert.equal(p.route.model, "peer-only");
  assert.equal(p.route.matchedBy, "bots.team:reviewer");
  assert.deepEqual((await plan()).route, localRoute);
  assert.ok(p.cliCommand.args.includes(join(native, "one")));
  assert.ok(!p.cliCommand.args.includes(native));
  assert.ok((await plan()).cliCommand.args.includes(native));
  assert.ok(!existsSync(join(metaDir, "runtime", "bin")));
});

test("missing selections stay visible without broadening to a parent directory", async t => {
  const { home, cwd, native, configure, plan } = fixture(t);
  mkdirSync(join(native, "incomplete", "SKILL.md"), { recursive: true });
  configure({ skills: { cwd: ["incomplete"], repo: ["missing"] } });
  const p = await plan();
  assert.deepEqual(p.cliCommand.context.missingSkillPaths, [
    join(p.repoContext!.dir, "skills", "missing"), join(native, "incomplete"),
  ]);
  assert.ok(p.cliCommand.context.skillPaths.every(path => !path.startsWith(cwd)));
  const noRepo = await buildLaunchPlan("reviewer", { homeOpts: home, cwd, noRepo: true });
  assert.deepEqual(noRepo.cliCommand.context.missingSkillPaths, [join(native, "incomplete")]);
});

test("invalid local filters fail closed with a config path and field", async t => {
  const { configure, plan, home } = fixture(t);
  for (const value of [1, null, "all", [false], [".."], ["a/b"], ["a\\b"], [""], ["*"]]) {
    configure({ skills: { cwd: value } });
    await assert.rejects(plan(), /config\.local\.jsonc.*skills\.cwd/);
  }
  configure({ bots: { other: { context: { cwd: [] } } } });
  await assert.rejects(plan(), /bots\.other\.context\.cwd/);
  configure({ skills: { cww: false } });
  assert.ok((await runDoctor(home)).checks.some(c => !c.ok && c.detail.includes("skills.cww")));
});
