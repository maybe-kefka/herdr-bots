import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { stopBoard } from "../dist/board/lifecycle/index.js";
import { readBoardServerInfo } from "../dist/board/store/board-client.js";
import { initBot } from "../dist/runner/index.js";
import { PACKAGE_ROOT } from "../dist/workspace/paths.js";
import { cleanEnv, fixture } from "./support/board-server.ts";
import { confirmedCollab } from "./support/collab.ts";
import { installFakeHc } from "./support/fake-hc.mjs";

const cli = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "bots.mjs");

for (const mode of ["offline", "reuse", "disabled"] as const) {
  test(`packaged bot and team launches keep send, reply, exec and close local (${mode})`, async t => {
    const { root, home } = fixture(t);
    const fake = installFakeHc(root);
    const owner = "t1";
    fake.update(state => state.terminals.push({ address: owner, state: "live", cwd: home, labels: { kind: "user" } }));
    initBot("helper", { homeOpts: home, callerCwd: home });
    const team = join(home, ".herdr-bots", "teams", "crew");
    mkdirSync(team, { recursive: true });
    writeFileSync(join(team, "team.jsonc"), JSON.stringify({ leader: "lead", roles: { lead: { bot: "helper", spawn: [] } } }));
    if (mode === "disabled") {
      writeFileSync(join(home, ".herdr-bots", "config.local.jsonc"), JSON.stringify({
        defaults: { launch: { cli: "pi" } },
        roles: { "crew/lead": { board: false } },
      }));
    }

    // Also observe detached Node starts that bypass hc, including short-lived processes.
    const trace = join(root, "board-pids");
    const probe = join(root, "trace.mjs");
    writeFileSync(trace, "");
    writeFileSync(probe, `import { appendFileSync } from "node:fs";
      if (process.argv[2] === "board" && process.argv.includes("--internal-serve")) {
        appendFileSync(${JSON.stringify(trace)}, process.pid + "\\n");
      }`);
    const env = fake.env({ ...cleanEnv(), NODE_OPTIONS: `--import=${pathToFileURL(probe).href}` });
    function run(args: string[], session: NodeJS.ProcessEnv = {}) {
      const result = spawnSync(process.execPath, [cli, ...args], {
        cwd: home, env: { ...env, ...session }, encoding: "utf8", timeout: 20000,
      });
      assert.equal(result.status, 0, result.stderr || result.stdout);
      return result;
    }

    const caller = { HC_TERMINAL_ID: owner };
    const targets: string[] = [];
    try {
      const board = mode === "offline" ? null : JSON.parse(run(["board", "--bg", "--port", "0", "--json"]).stdout);
      if (board) assert.equal(board.started, true);
      fake.clearLogs();
      for (const args of [["run", "helper"], ["team", "run", "crew"]]) {
        if (mode === "disabled" && args[0] === "run") args.push("--no-board");
        const launch = run([...args, "--bg", "--json"], { ...caller, FAKE_HC_RUN_SKIP_EXEC: "1" });
        const { target, board: plan } = JSON.parse(launch.stdout);
        targets.push(target);
        assert.equal(plan.action, mode);
        if (mode === "disabled") assert.equal(plan.reason, args[0] === "run" ? "--no-board" : "config");
        assert.equal(plan.url, mode === "reuse" ? board.url : null);
        assert.equal(plan.parent, mode === "reuse" ? board.hcTerminal : null);
      }
      if (board) {
        const health = await fetch(`${board.url}/api/health`, { signal: AbortSignal.timeout(3000) });
        assert.equal((await health.json()).activeSessions, mode === "reuse" ? 2 : 0);
      }
      const [agent, leader] = targets;
      const sent = confirmedCollab(home, run(["send", agent, "check", "--json"], caller));
      assert.equal(sent.receipt.to, agent);
      const reply = confirmedCollab(home, run(["reply", "--result", "done", "--json"], { HC_TERMINAL_ID: leader }));
      assert.equal(reply.receipt.to, owner);
      const job = JSON.parse(run([
        "exec", "--wait", "--timeout", "10", "--json", "--", process.execPath, "-e", "console.log('local job')",
      ], caller).stdout);
      assert.equal(job.exitCode, 0);
      assert.match(job.logTail, /local job/);
      const closed = JSON.parse(run(["close", ...targets, "--json"], caller).stdout);
      assert.deepEqual(closed.map(item => item.ok), [true, true]);
      const launches = fake.logs().filter(entry => entry.cmd === "run");
      assert.deepEqual(launches.map(entry => entry.args.find(arg => arg.startsWith("kind="))), ["kind=agent", "kind=agent", "kind=job"]);
      assert.equal(readFileSync(trace, "utf8"), board ? `${board.pid}\n` : "");
      assert.equal(readBoardServerInfo(home)?.pid, board?.pid);
    } finally {
      if (readBoardServerInfo(home)) await stopBoard({ home, env });
      for (const { address } of fake.readState().terminals) {
        if (address === owner) continue;
        for (const cmd of ["kill", "rm"]) spawnSync(process.execPath, [fake.scriptPath, cmd, address], { env, timeout: 3000 });
      }
    }
  });
}
