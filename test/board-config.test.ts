import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test, { type TestContext } from "node:test";
import { buildLaunchPlan, initBot, setupHome } from "../dist/runner/index.js";
import { createBoardServer } from "../dist/board/server/index.js";
import { PACKAGE_ROOT } from "../dist/workspace/paths.js";
import { installFakeHc } from "./support/fake-hc.mjs";

const BIN = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "bots.mjs");

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "hb-board-config-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, "home");
  setupHome({ homeDir: home });
  initBot("helper", { homeOpts: home, callerCwd: home });
  const config = join(home, ".herdr-bots", "config.local.jsonc");
  const botConfig = join(home, ".herdr-bots", "bots", "helper", "bot.jsonc");
  const fake = installFakeHc(root);
  return { root, home, config, botConfig, fake };
}

function cleanEnv(base: NodeJS.ProcessEnv = process.env, path?: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base };
  const isolatedBoardPort = base.BOTS_BOARD_PORT;
  for (const key of Object.keys(env)) {
    if (/^BOTS_/i.test(key) || key === "HERDR_BOTS_HOME" || /^HC_/i.test(key)) delete env[key];
  }
  if (isolatedBoardPort) env.BOTS_BOARD_PORT = isolatedBoardPort;
  if (path !== undefined) env.PATH = path;
  return env;
}

function runCliAsync(args: string[], cwd: string, env: NodeJS.ProcessEnv) {
  return new Promise<{ status: number | null; stdout: string; stderr: string }>((resolvePromise) => {
    const child = spawn(process.execPath, [BIN, ...args], { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", chunk => { stdout += chunk; });
    child.stderr.on("data", chunk => { stderr += chunk; });
    child.on("close", status => resolvePromise({ status, stdout, stderr }));
  });
}

function snapshot(dir: string): Array<[string, number, string]> {
  if (!existsSync(dir)) return [];
  const rows: Array<[string, number, string]> = [];
  function walk(current: string) {
    for (const entry of readdirSync(current, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const full = join(current, entry.name);
      const stat = statSync(full);
      rows.push([full, stat.mtimeMs, entry.isDirectory() ? "dir" : readFileSync(full, "utf8")]);
      if (entry.isDirectory()) walk(full);
    }
  }
  walk(dir);
  return rows;
}

test("board config defaults to auto and layers bot, defaults, bots and roles with strict validation", async t => {
  const { root, home, botConfig, config, fake } = fixture(t);
  const env = fake.env(cleanEnv());
  const expectedBoardUrl = `http://127.0.0.1:${env.BOTS_BOARD_PORT}`;
  const plan = () => buildLaunchPlan("helper", { homeOpts: home, cwd: home, env });
  let p = await plan();
  assert.equal(p.board.enabled, true);
  assert.equal(p.board.action, "will-start");
  assert.equal(p.board.reason, "default");
  assert.equal(p.board.topLevel, true);
  assert.equal(p.board.mount, "board");
  assert.equal(p.board.parent, "bots-board");
  assert.equal(p.board.attach, true);
  assert.equal(p.board.attachCommand, "hc attach --history 200 <id>");
  assert.equal(p.board.port, Number(env.BOTS_BOARD_PORT));
  assert.equal(p.childEnvVars.BOTS_BOARD_URL, expectedBoardUrl);
  assert.equal(p.config.board, null);
  assert.equal(p.config.sources.board, undefined);

  const noHc = cleanEnv(process.env, dirname(process.execPath));
  const noHcPlan = await buildLaunchPlan("helper", { homeOpts: home, cwd: home, env: noHc });
  assert.equal(noHcPlan.board.enabled, false);
  assert.equal(noHcPlan.board.reason, "hc-unavailable");
  assert.equal(noHcPlan.childEnvVars.BOTS_BOARD_URL, undefined);

  writeFileSync(botConfig, JSON.stringify({ board: true }));
  p = await plan();
  assert.equal(p.board.enabled, true);
  assert.equal(p.board.action, "will-start");
  assert.equal(p.board.reason, "config");
  assert.equal(p.config.board, true);

  writeFileSync(config, JSON.stringify({ defaults: { launch: { cli: "pi" }, board: false } }));
  p = await plan();
  assert.equal(p.board.enabled, false);
  assert.equal(p.board.reason, "config");
  assert.equal(p.config.board, false);
  assert.equal(p.config.sources.board.file, config);

  writeFileSync(config, JSON.stringify({
    defaults: { launch: { cli: "pi" }, board: true },
    bots: { helper: { board: false } },
  }));
  p = await plan();
  assert.equal(p.board.enabled, false);
  assert.equal(p.config.board, false);

  writeFileSync(config, JSON.stringify({ defaults: { launch: { cli: "pi" } }, bots: { helper: { board: true } } }));
  p = await plan();
  assert.equal(p.board.enabled, true);
  assert.equal(p.board.action, "will-start");

  writeFileSync(config, JSON.stringify({ defaults: { launch: { cli: "pi" }, board: true }, bots: { helper: { board: false } } }));
  p = await buildLaunchPlan("", { homeOpts: home, role: "helper", cwd: home, env }).catch(() => null) as typeof p | null;
  // Role-only resolution needs a team; create one to verify role precedence.
  assert.equal(p, null);
  mkdirSync(join(home, ".herdr-bots", "teams", "crew"), { recursive: true });
  writeFileSync(join(home, ".herdr-bots", "teams", "crew", "team.jsonc"), JSON.stringify({
    leader: "member", roles: { member: { bot: "helper", spawn: [] } },
  }));
  writeFileSync(config, JSON.stringify({
    defaults: { launch: { cli: "pi" }, board: true },
    bots: { helper: { board: false } },
    roles: { "crew/member": { board: true } },
  }));
  const teamPlan = await buildLaunchPlan("", { homeOpts: home, team: "crew", cwd: home, env });
  assert.equal(teamPlan.board.enabled, true);
  assert.equal(teamPlan.config.board, true);

  writeFileSync(config, JSON.stringify({ defaults: { board: "yes" } }));
  await assert.rejects(plan(), /config\.local\.jsonc\) defaults\.board/);
  writeFileSync(botConfig, JSON.stringify({ board: "yes" }));
  writeFileSync(config, JSON.stringify({ defaults: { launch: { cli: "pi" } } }));
  await assert.rejects(plan(), /Invalid board/);

  // CLI flags override config: --no-board disables explicit true, --board re-enables explicit false.
  writeFileSync(botConfig, JSON.stringify({}));
  const disabled = await buildLaunchPlan("helper", { homeOpts: home, cwd: home, env, board: false });
  assert.equal(disabled.board.enabled, false);
  assert.equal(disabled.board.reason, "--no-board");
  writeFileSync(config, JSON.stringify({ defaults: { launch: { cli: "pi" }, board: false } }));
  const forced = await buildLaunchPlan("helper", { homeOpts: home, cwd: home, env, board: true });
  assert.equal(forced.board.enabled, true);
  assert.equal(forced.board.reason, "--board");
  writeFileSync(botConfig, JSON.stringify({}));
  writeFileSync(config, JSON.stringify({ defaults: { launch: { cli: "pi" } } }));
  assert.ok(root);
});

test("resolve --board is strictly read-only and reports disabled, will-start and reuse", async t => {
  const { root, home } = fixture(t);
  const nodeOnlyPath = dirname(process.execPath);
  const isolatedPort = cleanEnv(process.env, nodeOnlyPath).BOTS_BOARD_PORT;
  const boardDir = join(home, ".herdr-bots", "runtime", "board");
  const before = snapshot(join(home, ".herdr-bots"));

  const disabled = spawnSync(process.execPath, [BIN, "resolve", "helper", "--home", home, "--cwd", home, "--json"], {
    cwd: home, env: cleanEnv(process.env, nodeOnlyPath), encoding: "utf8",
  });
  assert.equal(disabled.status, 0, disabled.stderr);
  const disabledPlan = JSON.parse(disabled.stdout);
  assert.equal(disabledPlan.board.enabled, false);
  assert.equal(disabledPlan.board.action, "disabled");
  assert.deepEqual(snapshot(join(home, ".herdr-bots")), before);

  const willStart = spawnSync(process.execPath, [BIN, "resolve", "helper", "--home", home, "--cwd", home, "--board", "--json"], {
    cwd: home, env: cleanEnv(process.env, nodeOnlyPath), encoding: "utf8",
  });
  assert.equal(willStart.status, 0, willStart.stderr);
  const willStartPlan = JSON.parse(willStart.stdout);
  assert.equal(willStartPlan.board.enabled, true);
  assert.equal(willStartPlan.board.action, "will-start");
  assert.equal(willStartPlan.board.running, false);
  assert.equal(willStartPlan.board.url, null);
  assert.equal(willStartPlan.board.port, Number(isolatedPort));
  assert.equal(willStartPlan.childEnvVars.BOTS_BOARD_URL, `http://127.0.0.1:${isolatedPort}`);
  assert.equal(existsSync(boardDir), false);
  assert.deepEqual(snapshot(join(home, ".herdr-bots")), before);

  const controller = createBoardServer({ home, host: "127.0.0.1", port: 0, hcEnabled: false, env: cleanEnv(process.env, nodeOnlyPath) });
  const info = await controller.start();
  try {
    const afterStart = snapshot(join(home, ".herdr-bots"));
    const reuse = await runCliAsync(["resolve", "helper", "--home", home, "--cwd", home, "--board", "--json"], home, cleanEnv(process.env, nodeOnlyPath));
    assert.equal(reuse.status, 0, reuse.stderr);
    const reusePlan = JSON.parse(reuse.stdout);
    assert.equal(reusePlan.board.enabled, true);
    assert.equal(reusePlan.board.action, "reuse");
    assert.equal(reusePlan.board.running, true);
    assert.equal(reusePlan.board.url, info.url);
    assert.equal(reusePlan.board.hostHome, home);
    assert.equal(reusePlan.board.pid, process.pid);
    assert.equal(reusePlan.childEnvVars.BOTS_BOARD_URL, info.url);
    assert.ok(!reuse.stdout.includes(info.token), "resolve output must not expose the board token");
    assert.deepEqual(snapshot(join(home, ".herdr-bots")), afterStart);

    const textReuse = await runCliAsync(["resolve", "helper", "--home", home, "--cwd", home, "--board"], home, cleanEnv(process.env, nodeOnlyPath));
    assert.equal(textReuse.status, 0, textReuse.stderr);
    assert.match(textReuse.stdout, /board:\s+reuse http:\/\/127\.0\.0\.1:\d+/);
    assert.match(textReuse.stdout, new RegExp(`hostHome=${home.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
  } finally {
    await controller.stop();
  }
});

test("board flag schemas document the option and bundled schemas match sources", () => {
  const botSchema = JSON.parse(readFileSync(join(PACKAGE_ROOT, "assets", "schemas", "bot.schema.json"), "utf8"));
  const configSchema = JSON.parse(readFileSync(join(PACKAGE_ROOT, "assets", "schemas", "config.schema.json"), "utf8"));
  const bundledBot = JSON.parse(readFileSync(join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "assets", "schemas", "bot.schema.json"), "utf8"));
  const bundledConfig = JSON.parse(readFileSync(join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "assets", "schemas", "config.schema.json"), "utf8"));
  assert.equal(botSchema.properties.board.type, "boolean");
  assert.ok(botSchema.properties.board.description.includes("BOTS_BOARD_URL"));
  assert.equal(configSchema.definitions.settings.properties.board.type, "boolean");
  assert.equal(configSchema.properties.roles.additionalProperties.properties.board.type, "boolean");
  assert.deepEqual(bundledBot, botSchema);
  assert.deepEqual(bundledConfig, configSchema);
});

test("team resolve --all --board reports board state for every role", async t => {
  const { home } = fixture(t);
  writeFileSync(join(home, ".herdr-bots", "bots", "helper", "bot.jsonc"), JSON.stringify({
    mode: "rw", spawn: "allowed", inheritCwdContext: true, skills: [],
  }));
  mkdirSync(join(home, ".herdr-bots", "teams", "crew"), { recursive: true });
  writeFileSync(join(home, ".herdr-bots", "teams", "crew", "team.jsonc"), JSON.stringify({
    leader: "leader", roles: { leader: { bot: "helper", spawn: ["member"] }, member: { bot: "helper", spawn: [] } },
  }));
  writeFileSync(join(home, ".herdr-bots", "config.local.jsonc"), JSON.stringify({
    defaults: { launch: { cli: "pi" } },
    roles: { "crew/member": { board: true } },
  }));
  const nodeOnlyPath = dirname(process.execPath);
  const disabledPlan = await runCliAsync(["team", "resolve", "crew", "--all", "--home", home, "--cwd", home, "--json"], home, cleanEnv(process.env, nodeOnlyPath));
  assert.equal(disabledPlan.status, 0, disabledPlan.stderr);
  const disabledRoles = JSON.parse(disabledPlan.stdout).roles as Array<{ role: string; board: { enabled: boolean; action: string } }>;
  assert.equal(disabledRoles.find(role => role.role === "leader")!.board.enabled, false);
  assert.equal(disabledRoles.find(role => role.role === "leader")!.board.action, "disabled");
  assert.equal(disabledRoles.find(role => role.role === "member")!.board.enabled, true);
  assert.equal(disabledRoles.find(role => role.role === "member")!.board.action, "will-start");

  const flagged = await runCliAsync(["team", "resolve", "crew", "--all", "--board", "--home", home, "--cwd", home, "--json"], home, cleanEnv(process.env, nodeOnlyPath));
  assert.equal(flagged.status, 0, flagged.stderr);
  const flaggedRoles = JSON.parse(flagged.stdout).roles as Array<{ role: string; board: { enabled: boolean; action: string; url: string | null } }>;
  assert.ok(flaggedRoles.every(role => role.board.enabled && role.board.action === "will-start" && role.board.url === null));
  const text = await runCliAsync(["team", "resolve", "crew", "--all", "--board", "--home", home, "--cwd", home], home, cleanEnv(process.env, nodeOnlyPath));
  assert.equal(text.status, 0, text.stderr);
  assert.match(text.stdout, /leader -> .* board=will-start/);
  assert.match(text.stdout, /member -> .* board=will-start/);
});
