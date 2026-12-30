import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import test from "node:test";
import { runtimeEntries } from "@herdr-bots/bots/config";
import { confirmedCollab } from "./support/collab.ts";
import { installFakeHc } from "./support/fake-hc.mjs";
import { withRelativeManualLinks } from "./support/manual-links.ts";

const entry = runtimeEntries().botsEntry;

function cli(args: string[], env = process.env, cwd?: string) {
  return execFileSync(process.execPath, [entry, ...args], { env, cwd, encoding: "utf8", timeout: 15000 });
}

test("a standalone workspace can be set up, inspected, previewed and used for offline jobs", t => {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "hb-cli-offline-")));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const bin = join(home, "bin");
  mkdirSync(bin);
  // Doctor checks PATH. Make the hc version probe fail so exec runs the job directly.
  for (const name of ["hc", "pi"]) {
    if (process.platform === "win32") writeFileSync(join(bin, `${name}.cmd`), "@exit /b 1\r\n");
    else writeFileSync(join(bin, name), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  }
  const env = { ...process.env, PATH: [bin, process.env.PATH].join(delimiter) };
  const json = (...args: string[]) => JSON.parse(cli([...args, "--json"], env, home));
  const pkg = JSON.parse(readFileSync(join(import.meta.dirname, "../packages/cli/package.json"), "utf8"));
  assert.equal(cli(["--version"], env, home).trim(), pkg.version);
  const setup = json("setup", "--with-implementer");
  assert.ok(setup.createdImplementer);
  const tools = join(setup.botsDir, "implementer", "tools");
  mkdirSync(tools, { recursive: true });
  writeFileSync(join(tools, "check.mjs"), `export default {
    description: "Check the workspace", mode: "ro", inputSchema: { type: "object" }, run: () => "checked",
  };`);
  const report = json("doctor");
  assert.equal(report.ok, true);
  assert.doesNotMatch(JSON.stringify(report.checks.map(({ name }: { name: string }) => name)), /board/i);
  assert.deepEqual(json("ls").map(({ name, mode }: { name: string; mode: string }) => [name, mode]), [["implementer", "rw"]]);
  assert.ok(json("skills", "ls", "--bot", "implementer").some((skill: { name: string }) => skill.name === "bots-cli"));
  assert.equal(json("tools", "run", "check", "--bot", "implementer").data, "checked");

  const plan = json("resolve", "implementer", "--mode", "ro");
  assert.equal(plan.home, home);
  assert.deepEqual(plan.sessionProfile, {
    audience: "top-level", mode: "ro", canSpawn: false, spawnSummary: "false", team: null, cli: "pi",
  });
  assert.deepEqual(JSON.parse(plan.childEnvVars.BOTS_SESSION_PROFILE), { version: 1, ...plan.sessionProfile });
  assert.doesNotMatch(JSON.stringify(plan), /"(?:board\w*|taskId|taskRole|BOTS_TASK_\w+|BOTS_BOARD_\w+)":/i);
  const rules = plan.cliCommand.context.promptFiles[0];
  assert.equal(plan.sessionRulesPath, rules.path);
  assert.equal(existsSync(rules.path), false);
  assert.match(rules.rendered, /read-only/);
  assert.doesNotMatch(rules.rendered, /board|taskId|taskRole|bots (?:task|inbox|ask|artifact)\b/i);

  const job = JSON.parse(cli(["exec", "--json", "--wait", "--timeout", "10", "--",
    process.execPath, "-p", "'offline job'"], { ...env, PATH: bin }, home));
  assert.equal(job.exitCode, 0);
  assert.match(job.logTail, /offline job/);
  assert.equal(existsSync(join(home, ".herdr-bots/runtime/board")), false);
});

test("standalone and packaged Bots launches clear inherited task and Board settings", t => {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "hb-launch-env-")));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const { metaDir, localConfigFile } = JSON.parse(cli(["setup", "--with-implementer", "--json"], process.env, home));
  const adapters = join(metaDir, "adapters");
  mkdirSync(adapters, { recursive: true });
  const probe = `console.log(JSON.stringify(Object.fromEntries(Object.entries(process.env).filter(([key]) =>
    /^(?:BOTS_(?:TASK_|BOARD_|NO_BOARD|CURRENT_MODE|LAUNCH_ENV)|HB_PROBE_|HC_SCOPE)/i.test(key)))))`;
  writeFileSync(join(adapters, "probe.mjs"), `export default {
    name: "probe", binary: process.execPath, capabilities: [],
    build: ({ context }) => ({ args: ["-e", ${JSON.stringify(probe)}, context.promptFiles[0].path] }),
  };`);
  const launch = { cli: "probe", env: { HB_PROBE_LOCAL: "child" } };
  writeFileSync(localConfigFile, JSON.stringify({ defaults: { launch } }));
  const task = { BOTS_TASK_ID: "task-probe", BOTS_TASK_DIR: join(metaDir, "runtime/board/tasks/task-probe") };
  const settings = { BOTS_BOARD_HOST: "127.0.0.1", BOTS_BOARD_PORT: process.env.BOTS_BOARD_PORT ?? "28761" };
  const env = {
    ...process.env, ...settings, ...task, BOTS_TASK_LAUNCH_ROLE: "owner", BOTS_BOARD_URL: "http://stale.invalid",
    bots_Task_Extra: "parent", BOTS_LAUNCH_ENV: "HB_PROBE_PRIVATE", HB_PROBE_PRIVATE: "parent",
    HB_PROBE_SHARED: "shared", HC_SCOPE: "probe",
  };
  const expected = {
    BOTS_CURRENT_MODE: "ro", BOTS_LAUNCH_ENV: "HB_PROBE_LOCAL", HB_PROBE_LOCAL: "child",
    HB_PROBE_SHARED: "shared", HC_SCOPE: "probe",
  };
  const args = ["run", "implementer", "--mode", "ro"];
  assert.deepEqual(JSON.parse(cli(args, env, home)), expected);
  const skill = join(import.meta.dirname, "../skills/herdr-bots/scripts/bots.mjs");
  const output = execFileSync(process.execPath, [skill, ...args], {
    env, cwd: home, encoding: "utf8", timeout: 15000,
  });
  assert.deepEqual(JSON.parse(output), expected);
});

test("standalone command help exposes only harness commands and launch options", () => {
  const help = cli(["--help"]);
  assert.match(help, /resolve \[options\] \[bot-ref\]/);
  assert.doesNotMatch(help, /^\s+(?:board|task|ask|artifact|inbox)\b/m);
  for (const args of [["run"], ["resolve"], ["team", "run"], ["team", "resolve"]]) {
    const options = cli([...args, "--help"]);
    assert.match(options, /--task <text>/);
    assert.doesNotMatch(options, /--(?:no-)?board|--task-id/);
  }
});

test("standalone session and full manuals describe the available commands even under a host profile", () => {
  const env = {
    ...process.env,
    BOTS_SESSION_PROFILE: JSON.stringify({
      version: 1, audience: "delegated", mode: "ro", canSpawn: false, spawnSummary: "false",
      cli: "pi", team: null, boardEnabled: true, taskRole: "worker", taskId: "task-123",
    }),
  };
  const active = cli(["--skill"], env);
  const full = cli(["--skill", "--all"], env);
  assert.match(active, /Reporting to the starter/);
  assert.match(active, /Read-only mode/);
  assert.match(full, /bots team resolve/);
  for (const manual of [active, full]) {
    assert.doesNotMatch(withRelativeManualLinks(manual), /\bboard\b|bots (?:task|ask|inbox|artifact)\b|--task-id|task-123/i);
  }
});

test("the standalone delivery holder confirms a reply using local terminal sequences", t => {
  const home = mkdtempSync(join(tmpdir(), "hb-cli-reply-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const fake = installFakeHc(home);
  fake.writeState({ seq: 1000, terminals: [
    { address: "t1", state: "live", labels: { owner: "t2", "bots.inbox_seq": "5" } },
    { address: "t2", state: "live", labels: { "bots.inbox_seq": "2" } },
  ] });
  const result = spawnSync(process.execPath, [entry, "reply", "--result", "ready", "--json"], {
    cwd: home, encoding: "utf8", timeout: 15000,
    env: fake.env({ ...process.env, HERDR_BOTS_HOME: home, HC_TERMINAL_ID: "t1" }),
  });
  const reply = confirmedCollab(home, result);
  assert.equal(reply.progressSeq, 5);
  assert.equal(reply.targetInboxSeq, 3);
});

test("the standalone environment entry reads launch settings in the child", t => {
  const home = mkdtempSync(join(tmpdir(), "hb-cli-env-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const file = join(home, "launch.jsonc");
  writeFileSync(file, JSON.stringify({ env: { CLI_VALUE: "child value" } }));
  const source = JSON.stringify({ file, path: ["env"] });
  const result = cli(["--internal-launch-env", source, process.execPath, "-p", "process.env.CLI_VALUE"]);
  assert.equal(result.trim(), "child value");
});
