import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { PACKAGE_ROOT } from "../dist/workspace/paths.js";
import { initBot, setupHome } from "../dist/runner/index.js";

function workspace(t) {
  const home = mkdtempSync(join(tmpdir(), "hb-adapter #"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const { metaDir, localConfigFile: sourceFile } = setupHome({ homeDir: home });
  initBot("helper", { homeOpts: home, callerCwd: home, mode: "ro" });
  const dir = join(metaDir, "adapters");
  mkdirSync(dir);
  writeFileSync(join(dir, "package.json"), '{"type":"module"}');
  // doctor only locates hc; --version fails so board auto-detection treats hc as unavailable.
  writeFileSync(join(home, process.platform === "win32" ? "hc.exe" : "hc"),
    process.platform === "win32" ? "@exit /b 1\r\n" : "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  function run(args: string[], status = 0) {
    const result = spawnSync(process.execPath, [join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "bots.mjs"), ...args], {
      cwd: home,
      env: { ...process.env, BOTS_CURRENT_TEAM: undefined, HERDR_BOTS_HOME: home, PATH: `${home}${delimiter}${process.env.PATH}` },
      encoding: "utf8",
    });
    assert.equal(result.status, status, result.stderr || result.stdout);
    return result;
  }
  return { home, dir, sourceFile, run };
}

test("workspace adapter handles async build, probe, context, sessions and foreground execution", (t) => {
  const { home, dir, sourceFile, run } = workspace(t);
  writeFileSync(sourceFile, '{"defaults":{"launch":{"cli":"sample","model":"test-model"}}}');
  writeFileSync(join(home, ".herdr-bots", "bots", "helper", "memory.local.md"), "test memory");
  writeFileSync(join(dir, "sample.mjs"), `export default {
    name: "sample", binary: process.execPath, capabilities: ["model", "sessions"],
    async probe(binary) { return "probed " + binary; },
    async build({ mode, launch, sessionsDir, context, planSinglePromptFile }) {
      const prompt = planSinglePromptFile();
      return {
        args: ["-e", "console.log(process.env.BOTS_CURRENT_BOT, process.cwd())", mode, launch.model, prompt.path],
        sessionsDir, composedPrompt: prompt.composed, inlinePromptFiles: context.promptFiles
      };
    }
  }`);
  const doctor = JSON.parse(run(["doctor", "--json"]).stdout);
  assert.equal(doctor.ok, true);
  assert.ok(doctor.checks.find((c) => c.name === "cli:sample").detail.includes(`probed ${process.execPath}`));
  const plan = JSON.parse(run(["resolve", "helper", "--bg", "--task", "check", "--json"]).stdout);
  const cmd = plan.cliCommand;
  assert.equal(cmd.cmd, process.execPath);
  assert.deepEqual(cmd.args.slice(2), ["ro", "test-model", cmd.composedPrompt.outputPath]);
  assert.match(plan.taskEnvelope, /persona=.*bot_memory=/);
  assert.equal(existsSync(cmd.composedPrompt.outputPath), false);
  assert.equal(existsSync(cmd.sessionsDir), false);
  assert.equal(run(["run", "helper", "--cwd", home]).stdout.trim(), `helper ${home}`);
  assert.equal(existsSync(cmd.sessionsDir), true);
  const contents = readFileSync(cmd.composedPrompt.outputPath, "utf8");
  assert.match(contents, /test memory/);
  assert.equal(contents.split("bots exec -- <cmd>").length, 2);
  assert.doesNotMatch(plan.taskEnvelope, /bots exec -- <cmd>/);
});

test("an adapter without a prompt channel needs an actual task envelope", t => {
  const { dir, run } = workspace(t);
  writeFileSync(join(dir, "bare.mjs"), `export default {
    name: "bare", binary: process.execPath, capabilities: [],
    build: () => ({args:["-e", "console.log('unexpected launch')"]})
  }`);
  const args = ["helper", "--cli", "bare"];
  for (const flags of [[], ["--bg"], ["--task", "ignored in foreground"]]) {
    assert.match(run(["run", ...args, ...flags], 1).stderr, /session rules/);
  }
  for (const flags of [["--brief", "brief.md"], ["--async", "--task", "test"]]) {
    const plan = JSON.parse(run(["resolve", ...args, "--bg", ...flags, "--json"]).stdout);
    assert.equal(plan.taskEnvelope.split("bots exec -- <cmd>").length, 2);
    assert.ok(!plan.taskEnvelope.includes("\\n"));
  }
});

test("selected adapters must declare project-trust before receiving a per-launch override", t => {
  const { home, dir, sourceFile, run } = workspace(t);
  const config = trust => writeFileSync(sourceFile, JSON.stringify({
    defaults: { trust, launch: { cli: "pi" } },
  }));
  const override = join(dir, "pi.local.mjs");
  const adapter = capabilities => writeFileSync(override, `export default {
    name: "pi", binary: process.execPath, capabilities: ${JSON.stringify(capabilities)},
    build: ({trust, sessionRules}) => ({ args: ["-e", "console.log(process.argv[1])", trust, sessionRules] })
  }`);
  adapter([]);
  config("always");
  const native = run(["run", "helper", "--cwd", home]);
  assert.equal(native.stdout.trim(), "inherit");
  assert.match(native.stderr, /native project trust/);
  assert.match(run(["doctor"]).stdout, /trust:pi.*Native trust only/);
  config("never");
  assert.match(run(["resolve", "helper"], 1).stderr, /Cannot enforce trust=never/);
  adapter(["project-trust"]);
  assert.equal(run(["run", "helper"]).stdout.trim(), "never");
  assert.match(run(["doctor"]).stdout, /trust:pi.*Per-launch/);
  assert.match(run(["resolve", "helper"]).stdout, /trust:.*never -> never/);
  assert.match(run(["adapters"]).stdout, /pi .*project-trust/);
});

test("workspace .js, .mjs and ignored .local.mjs override builtins deterministically", (t) => {
  const { dir, run } = workspace(t);
  for (const suffix of ["js", "mjs", "local.js", "local.mjs"]) {
    writeFileSync(join(dir, `pi.${suffix}`), `export default {
      name: "pi", binary: "test-${suffix}", capabilities: [], build: ({ sessionRules }) => ({ args: [sessionRules] })
    }`);
    const rows = JSON.parse(run(["adapters", "--json"]).stdout);
    assert.deepEqual(rows.filter((a) => a.name === "pi"), [
      { name: "pi", binary: `test-${suffix}`, source: "workspace", capabilities: [] },
    ]);
    assert.equal(JSON.parse(run(["resolve", "helper", "--json"]).stdout).cliCommand.cmd, `test-${suffix}`);
  }
});

test("doctor reports invalid overrides and missing fallback adapters without breaking unrelated launches", (t) => {
  const { dir, sourceFile, run } = workspace(t);
  writeFileSync(join(dir, "pi.mjs"), 'export default { name: "wrong" }');
  writeFileSync(join(dir, "offline.mjs"), `export default {
    name: "offline", binary: "missing", capabilities: [], probe: () => null, build: () => ({ args: [42] })
  }`);
  writeFileSync(sourceFile, JSON.stringify({
    bots: { helper: { launch: { cli: "pi", fallback: [{ cli: "offline", fallback: [{ cli: "absent" }] }] } } },
  }));
  const report = JSON.parse(run(["doctor", "--json"], 1).stdout);
  for (const name of ["pi", "offline", "absent"]) {
    assert.equal(report.checks.find((c) => c.name === `cli:${name}`).ok, false);
  }
  assert.match(JSON.parse(run(["adapters", "--json"], 1).stdout).find((a) => a.name === "pi").error, /pi\.mjs/);
  assert.match(run(["resolve", "helper"], 1).stderr, /Cannot load adapter .*pi\.mjs/);
  assert.match(run(["resolve", "helper", "--fallback"], 1).stderr, /must return args/);
  assert.match(run(["resolve", "helper", "--cli", "../escape"], 1).stderr, /Unsupported CLI/);
  assert.equal(JSON.parse(run(["resolve", "helper", "--cli", "agy", "--json"]).stdout).cliCommand.cmd, "agy");
});
