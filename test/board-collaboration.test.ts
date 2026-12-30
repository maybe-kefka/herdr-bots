import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { stopBoard } from "@herdr-bots/board/lifecycle";
import { readBoardServerInfo } from "@herdr-bots/board/store/board-client";
import { initBot } from "@herdr-bots/board/runner";
import { PACKAGE_ROOT } from "@herdr-bots/bots/workspace";
import { cleanEnv, fixture } from "./support/board-server.ts";
import { confirmedCollab } from "./support/collab.ts";
import { installFakeHc } from "./support/fake-hc.mjs";

const cli = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "bots.mjs");
const boardCli = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "board.mjs");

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
      if (process.argv[1]?.endsWith("board.mjs") && process.argv.includes("--internal-serve")) {
        appendFileSync(${JSON.stringify(trace)}, process.pid + "\\n");
      }`);
    const env = fake.env({ ...cleanEnv(), NODE_OPTIONS: `--import=${pathToFileURL(probe).href}` });
    function run(args: string[], session: NodeJS.ProcessEnv = {}, entry = cli) {
      const result = spawnSync(process.execPath, [entry, ...args], {
        cwd: home, env: { ...env, ...session }, encoding: "utf8", timeout: 20000,
      });
      assert.equal(result.status, 0, result.stderr || result.stdout);
      return result;
    }

    const caller = { HC_TERMINAL_ID: owner };
    const targets: string[] = [];
    try {
      const board = mode === "offline" ? null : JSON.parse(run(["--bg", "--port", "0", "--json"], {}, boardCli).stdout);
      if (board) assert.equal(board.started, true);
      fake.clearLogs();
      for (const args of [["launch", "helper"], ["launch", "crew", "--team"]]) {
        const session = { ...caller, FAKE_HC_RUN_SKIP_EXEC: "1",
          ...(mode === "disabled" && args[1] === "helper" ? { BOTS_NO_BOARD: "1" } : {}) };
        const launch = run([...args, "--bg", "--json"], session, boardCli);
        const { target, board: plan } = JSON.parse(launch.stdout);
        targets.push(target);
        assert.equal(plan.action, mode);
        if (mode === "disabled") assert.equal(plan.reason, args[1] === "helper" ? "BOTS_NO_BOARD" : "config");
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
