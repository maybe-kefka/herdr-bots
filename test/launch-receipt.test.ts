import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PACKAGE_ROOT } from "@herdr-bots/bots/workspace";
import { readBoardServerInfo } from "@herdr-bots/board/client/discovery";
import { stopBoard } from "@herdr-bots/board/lifecycle";
import { installFakeHc, type FakeHcTerminal } from "./support/fake-hc.mjs";

const BOARD = join(PACKAGE_ROOT, "skills/herdr-bots/scripts/board.mjs");
const CLI = join(PACKAGE_ROOT, "skills/herdr-bots/scripts/bots.mjs");

function cleanEnv(base: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base };
  const boardPort = base.BOTS_BOARD_PORT;
  for (const key of Object.keys(env)) {
    if (/^BOTS_/i.test(key) || /^HC_/i.test(key) || key === "HERDR_BOTS_HOME" || key.startsWith("FAKE_HC_")) delete env[key];
  }
  if (boardPort) env.BOTS_BOARD_PORT = boardPort;
  return env;
}

function workspace(t: test.TestContext) {
  const root = mkdtempSync(join(tmpdir(), "hb-launch-receipt-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, "home");
  const work = join(root, "work");
  mkdirSync(home, { recursive: true });
  mkdirSync(work, { recursive: true });
  const fake = installFakeHc(root);
  const env = fake.env(cleanEnv(process.env));
  function ui(args: string[], extraEnv: Record<string, string> = {}, entry = CLI) {
    return spawnSync(process.execPath, [entry, ...args], {
      cwd: home, env: { ...env, ...extraEnv }, encoding: "utf8", timeout: 30000,
    });
  }
  function ok(args: string[], extraEnv: Record<string, string> = {}, entry = CLI) {
    const res = ui(args, extraEnv, entry);
    assert.equal(res.status, 0, `${args.join(" ")}\n${res.stderr}\n${res.stdout}`);
    return res.stdout;
  }
  function hc(args: string[]) {
    return spawnSync(process.execPath, [fake.scriptPath, ...args], { env, encoding: "utf8", timeout: 8000 });
  }
  function cleanup(ids: string[]) {
    for (const id of ids) {
      if (!id) continue;
      hc(["kill", id]);
      hc(["rm", id]);
    }
  }
  function cleanupAll() {
    try {
      const state = fake.readState() as { terminals?: Array<{ address?: string }> };
      cleanup((state.terminals ?? []).map(terminal => terminal.address ?? ""));
    } catch {
      // The workspace root may already be removed by an outer after hook.
    }
  }
  ok(["setup", "--home", home, "--with-coordinator", "--ignore-repos", "--json"]);
  ok(["init", "helper", "--home", home, "--local", "--mode", "rw"]);
  ok(["init", "reader", "--home", home, "--local", "--mode", "ro"]);
  ok(["team", "init", "crew", "--home", home, "--bot", "helper", "--local"]);
  ok(["team", "init", "review", "--home", home, "--bot", "reader", "--local"]);
  return { root, home, work, fake, env, ui, ok, hc, cleanup, cleanupAll };
}

test("background JSON receipts distinguish interactive targets and async watchers for bots and teams", t => {
  const fx = workspace(t);
  t.after(() => fx.cleanupAll());
  for (const kind of ["bot", "team"] as const) {
    for (const withTask of [false, true]) {
      const name = `hb-receipt-${kind}-${withTask ? "task" : "interactive"}`;
      const ids: string[] = [];
      try {
        const args = kind === "bot"
          ? ["run", "helper", "--home", fx.home, "--cwd", fx.work, "--bg", "--name", name]
          : ["team", "run", "crew", "--home", fx.home, "--cwd", fx.work, "--bg", "--name", name];
        if (withTask) args.push("--async", "--task", "check receipt", "--scope", "receipt");
        args.push("--json");
        const output = fx.ok(args, { FAKE_HC_RUN_SKIP_EXEC: "1" });
        const receipt = JSON.parse(output) as Record<string, unknown> & { launch: { cli: string } };
        ids.push(String(receipt.target));
        if (receipt.watcher) ids.push(String(receipt.watcher));
        assert.equal(receipt.ok, true);
        assert.match(String(receipt.target), /^t9\d+$/);
        assert.equal(receipt.name, name);
        assert.equal(receipt.mode, "rw");
        assert.equal(receipt.cwd, fx.work);
        assert.equal(receipt.launch.cli, "pi");
        assert.equal(receipt.team, kind === "team" ? "crew" : null);
        if (kind === "team") assert.match(String(receipt.runId), /^[a-f0-9-]{36}$/);
        else assert.equal(receipt.runId, null);
        if (withTask) {
          assert.match(String(receipt.watcher), /^t9\d+$/);
          assert.notEqual(receipt.watcher, receipt.target);
          assert.equal(receipt.delivery, "pending");
          assert.deepEqual(receipt.files, []);
          assert.equal(receipt.scope, "receipt");
        } else {
          assert.equal(receipt.watcher, null);
          assert.equal(Object.hasOwn(receipt, "delivery"), false);
          assert.equal(Object.hasOwn(receipt, "files"), false);
        }

        const state = fx.fake.readState() as { terminals: FakeHcTerminal[] };
        const target = state.terminals.find(terminal => terminal.address === receipt.target);
        assert.ok(target, `missing target terminal ${receipt.target}`);
        assert.equal(target.name, name);
        assert.equal(target.labels.kind, "agent");
        assert.equal(target.labels.bot, "helper");
        assert.equal(target.labels.mode, "rw");
        assert.ok(target.argv.includes("BOTS_CURRENT_MODE=rw"), String(target.argv));
        if (kind === "team") {
          assert.equal(target.labels.team, "crew");
          assert.equal(target.labels.run, receipt.runId);
          assert.ok(target.argv.includes("BOTS_CURRENT_TEAM=crew"), String(target.argv));
          assert.ok(target.argv.includes(`BOTS_TEAM_RUN_ID=${receipt.runId}`), String(target.argv));
        }

        const runLog = (fx.fake.logs() as Array<{ cmd: string; args: string[] }>).find(entry => {
          if (entry.cmd !== "run") return false;
          const index = entry.args.indexOf("--name");
          return index >= 0 && entry.args[index + 1] === name;
        });
        assert.ok(runLog, "background launch must invoke hc run");
        assert.ok(runLog.args.includes("--bg"));
        assert.ok(runLog.args.includes("--json"), "interactive JSON receipt must request hc --json");
        assert.equal(runLog.args.includes("--parent"), false);

        if (withTask) {
          const watcher = state.terminals.find(terminal => terminal.address === receipt.watcher);
          assert.ok(watcher, `missing watcher terminal ${receipt.watcher}`);
          assert.equal(watcher.labels.kind, "watcher");
          assert.equal(watcher.labels.target, receipt.target);
          if (kind === "team") assert.equal(watcher.labels.run, receipt.runId);
        }
      } finally {
        fx.cleanup(ids);
        const remaining = (fx.fake.readState() as { terminals: Array<{ address: string }> }).terminals
          .filter(terminal => ids.includes(terminal.address));
        assert.deepEqual(remaining, []);
      }
    }
  }
});

test("read-only team JSON receipt keeps ro and rejects widening while launch failure returns no receipt", t => {
  const fx = workspace(t);
  t.after(() => fx.cleanupAll());
  const ids: string[] = [];
  try {
    const name = "hb-receipt-review";
    const receipt = JSON.parse(fx.ok([
      "team", "run", "review", "--home", fx.home, "--cwd", fx.work, "--bg", "--name", name, "--json",
    ], { FAKE_HC_RUN_SKIP_EXEC: "1" })) as Record<string, unknown>;
    ids.push(String(receipt.target));
    assert.equal(receipt.mode, "ro");
    assert.equal(receipt.team, "review");
    const target = (fx.fake.readState() as { terminals: FakeHcTerminal[] }).terminals
      .find(terminal => terminal.address === receipt.target);
    assert.ok(target);
    assert.equal(target.labels.mode, "ro");
    assert.ok(target.argv.includes("BOTS_CURRENT_MODE=ro"), String(target.argv));

    const widened = fx.ui([
      "team", "run", "review", "--home", fx.home, "--cwd", fx.work, "--bg", "--mode", "rw", "--json",
    ], { FAKE_HC_RUN_SKIP_EXEC: "1" });
    assert.equal(widened.status, 1);
    assert.match(widened.stderr, /Cannot widen a read-only role/);
    assert.equal(widened.stdout.trim(), "");

    const failed = fx.ui([
      "run", "helper", "--home", fx.home, "--cwd", fx.work, "--bg", "--name", "hb-receipt-fail", "--json",
    ], { FAKE_HC_FAIL_RUN: "1" });
    assert.equal(failed.status, 1);
    assert.match(failed.stderr, /Failed to launch hb-receipt-fail/);
    assert.equal(failed.stdout.trim(), "");
  } finally {
    fx.cleanup(ids);
  }
});

test("only Board launches mount a running service and expose its URL and parent", async t => {
  const fx = workspace(t);
  t.after(() => {
    const server = readBoardServerInfo(fx.home);
    if (server) {
      try { process.kill(server.pid, "SIGKILL"); } catch { /* already gone */ }
    }
    fx.cleanupAll();
  });
  const name = "hb-receipt-board";
  try {
    const adapters = join(fx.home, ".herdr-bots", "adapters");
    mkdirSync(adapters, { recursive: true });
    writeFileSync(join(adapters, "nap.mjs"), `export default {
      name: "nap", binary: process.execPath, capabilities: [],
      build: ({ context }) => ({ args: ["-e", "process.exit(0)", context.promptFiles[0].path] })
    }`);
    writeFileSync(join(fx.home, ".herdr-bots", "config.local.jsonc"), JSON.stringify({
      defaults: { launch: { cli: "nap" } },
    }));
    fx.ok(["start", "--bg", "--home", fx.home, "--port", "0", "--json"], {}, BOARD);
    const plain = JSON.parse(fx.ok(["run", "helper", "--home", fx.home, "--cwd", fx.work,
      "--bg", "--name", "hb-receipt-plain", "--json"], { FAKE_HC_RUN_SKIP_EXEC: "1" }));
    assert.equal(plain.ok, true);
    assert.equal(Object.hasOwn(plain, "board"), false);
    const terminal = fx.fake.readState().terminals.find(item => item.address === plain.target);
    assert.ok(terminal);
    assert.ok(!terminal.argv.some((arg: string) => arg.startsWith("BOTS_BOARD_URL=")));
    const receipt = JSON.parse(fx.ok([
      "launch", "helper", "--home", fx.home, "--cwd", fx.work, "--bg", "--name", name, "--json",
    ], {}, BOARD)) as Record<string, unknown> & { board: Record<string, unknown> };
    assert.equal(receipt.ok, true);
    assert.equal(receipt.watcher, null);
    assert.equal(receipt.board.enabled, true);
    assert.equal(receipt.board.action, "reuse");
    assert.equal(receipt.board.mount, "board");
    const server = readBoardServerInfo(fx.home);
    assert.ok(server, "board server info must exist");
    assert.equal(receipt.board.url, server.url);
    assert.equal(receipt.board.hcTerminal, receipt.board.parent);
    assert.match(String(receipt.board.parent), /^t9\d+$/);

    const runLog = (fx.fake.logs() as Array<{ cmd: string; args: string[] }>).find(entry => {
      if (entry.cmd !== "run") return false;
      const index = entry.args.indexOf("--name");
      return index >= 0 && entry.args[index + 1] === name;
    });
    assert.ok(runLog, "background launch must invoke hc run");
    assert.ok(runLog.args.includes("--json"));
    const parentIndex = runLog.args.indexOf("--parent");
    assert.ok(parentIndex >= 0);
    assert.equal(runLog.args[parentIndex + 1], receipt.board.parent);
    assert.ok(runLog.args.includes("BOTS_BOARD_URL=" + server.url), runLog.args.join(" "));
  } finally {
    await stopBoard({ home: fx.home, env: fx.env });
    const server = readBoardServerInfo(fx.home);
    if (server) {
      try { process.kill(server.pid, "SIGKILL"); } catch { /* already gone */ }
    }
    fx.cleanupAll();
  }
});
