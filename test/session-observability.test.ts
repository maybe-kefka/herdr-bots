import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import agy from "../dist/adapters/agy.js";
import codex from "../dist/adapters/codex.js";
import pi from "../dist/adapters/pi.js";
import { emptyTranscript } from "../dist/types/transcript.js";
import { AdapterRegistry } from "../dist/config/adapter-registry.js";
import { runtimeEntries, withRuntimeEntries } from "../dist/config/runtime-entries.js";
import { buildLaunchPlan, initBot, setupHome } from "../dist/runner/index.js";

function workspace(t) {
  const home = mkdtempSync(join(tmpdir(), "hb-session #"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const { metaDir } = setupHome({ homeDir: home });
  initBot("helper", { homeOpts: home, callerCwd: home, mode: "ro" });
  const adapters = join(metaDir, "adapters");
  mkdirSync(adapters);
  return { home, adapters, metaDir };
}

test("each launch binds the adapter fingerprint to its hc agent without materializing a session on resolve", async t => {
  const { home, adapters } = workspace(t);
  writeFileSync(join(adapters, "sample.mjs"), `export default {
    name: "sample", binary: "sample", capabilities: [],
    build: ({ launchId, sessionRules, sessionsDir }) => ({ args: [sessionRules, String(launchId)], sessionsDir })
  }`);
  const resolve = () => buildLaunchPlan("helper", { cli: "sample", bg: true, homeOpts: home, cwd: home, board: false });
  const [first, second] = await Promise.all([resolve(), resolve()]);
  for (const plan of [first, second]) {
    const id = plan.cliCommand.args.at(-1);
    assert.match(id, /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
    const args = plan.hcCommand.args;
    assert.equal(plan.cliCommand.launchId, id);
    const labels = args.slice(0, args.indexOf("--")).filter((_, index) => args[index - 1] === "--label");
    assert.ok(labels.includes(`bots.launch_id=${id}`));
    assert.ok(labels.includes("bots.cli=sample"));
    assert.ok(labels.includes(`bots.home=${home}`));
    assert.equal(existsSync(plan.sessionRulesPath), false);
    assert.equal(existsSync(plan.cliCommand.sessionsDir), false);
  }
  assert.notEqual(first.cliCommand.args.at(-1), second.cliCommand.args.at(-1));
});

test("new Pi sessions use the launch fingerprint and preserve explicit session selection", async t => {
  const { home } = workspace(t);
  const plan = (passthrough: string[] = [], ephemeral = false) => buildLaunchPlan("helper", {
    cli: "pi", bg: true, homeOpts: home, cwd: home, board: false, passthrough, ephemeral,
  });
  const { cliCommand } = await plan();
  const index = cliCommand.args.indexOf("--session-id");
  assert.ok(index > 0);
  assert.equal(cliCommand.args[index + 1], cliCommand.launchId);
  assert.equal(existsSync(cliCommand.sessionsDir), false);
  for (const args of [["--continue"], ["-r"], ["--session-id", "existing"], ["--fork", "existing"]]) {
    const { cliCommand: continued } = await plan(args);
    assert.equal(continued.args.includes(continued.launchId), false);
    assert.deepEqual(continued.args.slice(-args.length), args);
  }
  assert.equal((await plan([], true)).cliCommand.args.includes("--session-id"), false);
});

test("built-in observers agree on runner wrappers and reject conflicting launch evidence", () => {
  const id = "11223344-1234-4567-89ab-112233445566";
  const cwd = tmpdir();
  const script = "Object.assign(process.env, JSON.parse(process.argv[1]));";
  const source = JSON.stringify({ file: join(cwd, "config.jsonc"), path: ["launch", "env"] });
  for (const adapter of [pi, codex, agy]) {
    const cli = adapter.name;
    const labels = { kind: "agent", "bots.launch_id": id, "bots.home": cwd, "bots.cli": cli };
    const args = cli === "pi" ? ["--session-dir", cwd, "--session-id", id] : cli === "codex"
      ? ["-c", `developer_instructions="""<launch_id>${id}</launch_id>\nrules"""`] : [];
    const matches = (argv: string[], launchId = id) => adapter.observability.matchTerminal({
      address: "t1", argv, cwd, createdMs: 1000, labels: { ...labels, "bots.launch_id": launchId },
    });
    const env = { HERDR_BOTS_HOME: cwd, AGY_HOOK_LAUNCH_ID: id };
    const unix = ["env", `HERDR_BOTS_HOME=${cwd}`, `AGY_HOOK_LAUNCH_ID=${id}`];
    const windows = ["C:\\node\\node.exe", "-e", script, "--", JSON.stringify(env)];
    const internal = ["node", "/opt/dist/entry.js", "--internal-launch-env", source];
    const command = [cli, ...args];
    assert.equal(matches([...unix, ...internal, ...command]), true, cli);
    assert.equal(matches([...windows, "node.exe", "C:\\bots\\bots.mjs", "--internal-launch-env", source, `${cli}.cmd`, ...args]), true, cli);
    assert.equal(matches(["node", "-e", "unrelated", "--", "{}", ...command]), false, cli);
    assert.equal(matches(["node", "other.js", "--internal-launch-env", source, ...command]), false, cli);
    assert.equal(matches(["node", "bots.mjs", "--internal-launch-env", "{", ...command]), false, cli);
    assert.equal(matches([...unix, "HERDR_BOTS_HOME=/other", ...command]), false, cli);
    const wrongHome = JSON.stringify({ ...env, HERDR_BOTS_HOME: "/other" });
    assert.equal(matches(["node", "-e", script, "--", wrongHome, ...command]), false, cli);
    for (const bad of [id.replace("4567", "3567"), id.replace("89ab", "c9ab"), id.toUpperCase()]) {
      assert.equal(matches(command.map(arg => arg.replace(id, bad)), bad), false, cli);
    }
  }
});

test("a renamed launcher with launch.env is recognized only for its own runtime", async t => {
  const { home, metaDir } = workspace(t);
  const botsEntry = join(home, "renamed entry.mjs");
  writeFileSync(join(metaDir, "config.local.jsonc"), JSON.stringify({
    defaults: { launch: { cli: "pi", env: { EXAMPLE: "demo" } } },
  }));
  const { terminal, observer } = await withRuntimeEntries({ ...runtimeEntries(), botsEntry }, async () => {
    const { hcCommand, cliCommand } = await buildLaunchPlan("helper", { homeOpts: home, cwd: home, bg: true, board: false });
    assert.ok(hcCommand);
    const argv = hcCommand.args.slice(hcCommand.args.indexOf("--") + 1);
    assert.equal(argv[argv.indexOf("--internal-launch-env") - 1], botsEntry);
    const labels = { kind: "agent", "bots.launch_id": cliCommand.launchId, "bots.home": home, "bots.cli": "pi" };
    const { adapter } = await new AdapterRegistry(metaDir).load("pi");
    assert.ok(adapter.observability);
    return { terminal: { argv, labels, cwd: home, createdMs: null, address: "t1" }, observer: adapter.observability };
  });
  assert.equal(observer.matchTerminal(terminal), true);
  const argv = terminal.argv.map(arg => arg === botsEntry ? join(home, "other", "renamed entry.mjs") : arg);
  assert.equal(observer.matchTerminal({ ...terminal, argv }), false);
});

test("workspace adapters opt in with a complete session-observability contract", async t => {
  const { adapters, metaDir } = workspace(t);
  const methods = `{
    matchTerminal: terminal => terminal.labels.kind === "agent",
    locateSession: async () => null,
    parseSession: () => (${JSON.stringify(emptyTranscript())})
  }`;
  for (const [name, capability, extension] of [
    ["legacy", false, "undefined"], ["missing", true, "undefined"], ["implicit", false, methods],
    ["incomplete", true, "{ matchTerminal() {}, locateSession() {}, parseSession: true }"],
    ["sample", true, methods],
  ]) {
    writeFileSync(join(adapters, `${name}.mjs`), `export default {
      name: "${name}", binary: "sample", build() {}, observability: ${extension},
      capabilities: ${capability ? '["session-observability"]' : '[]'}
    }`);
  }
  const registry = new AdapterRegistry(metaDir);
  assert.equal((await registry.load("legacy")).adapter.observability, undefined);
  for (const name of ["missing", "implicit", "incomplete"]) {
    await assert.rejects(registry.load(name), /session-observability/);
  }
  const { adapter } = await registry.load("sample");
  const terminal = {
    address: "t1", argv: ["sample"], labels: { kind: "agent" }, cwd: null, createdMs: null,
  };
  assert.equal(adapter.observability.matchTerminal(terminal), true);
});
