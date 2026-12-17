import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { PACKAGE_ROOT } from "../dist/core/paths.js";
import { initBot, setupHome } from "../dist/core/runner.js";

function workspace(t) {
  const home = mkdtempSync(join(tmpdir(), "hb-adapter #"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const { metaDir, localConfigFile: routingFile } = setupHome({ homeDir: home });
  initBot("helper", { homeOpts: home, callerCwd: home, mode: "ro" });
  const dir = join(metaDir, "adapters");
  mkdirSync(dir);
  writeFileSync(join(dir, "package.json"), '{"type":"module"}');
  // doctor only needs to locate hc. Keep this test independent of the host installation.
  writeFileSync(join(home, process.platform === "win32" ? "hc.exe" : "hc"), "", { mode: 0o755 });
  function run(args: string[], status = 0) {
    const result = spawnSync(process.execPath, [join(PACKAGE_ROOT, "bin", "bots.js"), ...args], {
      cwd: home,
      env: { ...process.env, BOTS_CURRENT_TEAM: undefined, HERDR_BOTS_HOME: home, PATH: `${home}${delimiter}${process.env.PATH}` },
      encoding: "utf8",
    });
    assert.equal(result.status, status, result.stderr || result.stdout);
    return result;
  }
  return { home, dir, routingFile, run };
}

test("workspace adapter handles async build, probe, context, sessions and foreground execution", (t) => {
  const { home, dir, routingFile, run } = workspace(t);
  writeFileSync(routingFile, '{"routes":{"work":{"cli":"sample","model":"test-model"}}}');
  writeFileSync(join(home, ".herdr-bots", "bots", "helper", "memory.local.md"), "test memory");
  writeFileSync(join(dir, "sample.mjs"), `export default {
    name: "sample", binary: process.execPath, capabilities: ["model", "sessions"],
    async probe(binary) { return "probed " + binary; },
    async build({ mode, route, sessionsDir, context, planSinglePromptFile }) {
      const prompt = planSinglePromptFile();
      return {
        args: ["-e", "console.log(process.env.BOTS_CURRENT_BOT, process.cwd())", mode, route.model, prompt.path],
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
  assert.match(readFileSync(cmd.composedPrompt.outputPath, "utf8"), /test memory/);
});

test("workspace .js, .mjs and ignored .local.mjs override builtins deterministically", (t) => {
  const { dir, run } = workspace(t);
  for (const suffix of ["js", "mjs", "local.js", "local.mjs"]) {
    writeFileSync(join(dir, `pi.${suffix}`), `export default {
      name: "pi", binary: "test-${suffix}", capabilities: [], build: () => ({ args: [] })
    }`);
    const rows = JSON.parse(run(["adapters", "--json"]).stdout);
    assert.deepEqual(rows.filter((a) => a.name === "pi"), [
      { name: "pi", binary: `test-${suffix}`, source: "workspace", capabilities: [] },
    ]);
    assert.equal(JSON.parse(run(["resolve", "helper", "--json"]).stdout).cliCommand.cmd, `test-${suffix}`);
  }
});

test("doctor reports invalid overrides and missing fallback adapters without breaking unrelated launches", (t) => {
  const { dir, routingFile, run } = workspace(t);
  writeFileSync(join(dir, "pi.mjs"), 'export default { name: "wrong" }');
  writeFileSync(join(dir, "offline.mjs"), `export default {
    name: "offline", binary: "missing", capabilities: [], probe: () => null, build: () => ({ args: [42] })
  }`);
  writeFileSync(routingFile, JSON.stringify({
    bots: { helper: { route: { cli: "pi", fallback: [{ cli: "offline", fallback: [{ cli: "absent" }] }] } } },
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
