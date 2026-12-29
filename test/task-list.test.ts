import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createTaskRecord, doneTaskRecord, replyTaskRecord } from "../dist/board/store/index.js";
import { setupHome } from "../dist/runner/index.js";
import { PACKAGE_ROOT } from "../dist/workspace/paths.js";

const BIN = join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "bots.mjs");

test("task ls scopes agents by active terminal or resident identity and cwd independently of status", t => {
  const root = mkdtempSync(join(tmpdir(), "hb-task-list-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, "home");
  const peer = join(root, "peer");
  setupHome({ homeDir: home });
  setupHome({ homeDir: peer });
  const create = (title: string, workspace: string, cwd: string, terminalId: string | null, session: "resident" | "per-task" = "resident") =>
    createTaskRecord({ home, title, workspace: home, cwd, source: "cli", owner: { name: "review", workspace, session, terminalId } });
  create("native", home, home, "t1");
  create("borrowed", home, peer, "t2");
  create("peer", peer, home, "t3");
  create("offline", home, home, null, "per-task");
  replyTaskRecord({ home, task: create("waiting", home, home, "t4"), actorName: "review", outcome: "blocked", text: "Need input" });
  doneTaskRecord({ home, task: create("finished", home, home, "t5", "per-task"), actorName: "review" });

  const run = (identity: NodeJS.ProcessEnv, cwd: string, args: string[]) => spawnSync(process.execPath, [
    BIN, "task", "ls", "--home", home, "--json", ...args,
  ], {
    cwd, encoding: "utf8", timeout: 5000,
    env: { PATH: root, BOTS_BOARD_PORT: String(20000 + process.pid % 40000), ...identity },
  });
  const titles = (identity: NodeJS.ProcessEnv, cwd = home, ...args: string[]) => {
    const result = run(identity, cwd, args);
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout).map((task: { title: string }) => task.title).sort();
  };
  const agent = { HERDR_BOTS_HOME: home, BOTS_CURRENT_BOT: "review" };
  const all = ["borrowed", "finished", "native", "offline", "peer", "waiting"];
  assert.deepEqual(titles({}), all);
  assert.deepEqual(titles(agent), ["native", "waiting"]);
  assert.deepEqual(titles(agent, peer), ["borrowed"]);
  assert.deepEqual(titles({ ...agent, HERDR_BOTS_HOME: peer }), ["peer"]);
  assert.deepEqual(titles({ ...agent, BOTS_CURRENT_BOT: `${peer}:review` }), ["peer"]);
  assert.deepEqual(titles({ BOTS_CURRENT_BOT: "another" }), []);
  assert.deepEqual(titles({ BOTS_CURRENT_ROLE: "worker", HC_TERMINAL_ID: "t5" }), ["finished"]);
  assert.deepEqual(titles({ BOTS_TEAM_RUN_ID: "run-1", HC_TERMINAL_ID: " t5 " }), ["finished"]);
  assert.deepEqual(titles({ BOTS_TASK_ID: "other-task", HC_TERMINAL_ID: "t1" }), ["native"]);
  assert.deepEqual(titles(agent, home, "--status", "waiting"), ["waiting"]);
  assert.deepEqual(titles(agent, home, "--status", "done"), []);
  assert.deepEqual(titles(agent, home, "--all"), all);
  assert.deepEqual(titles(agent, home, "--all", "--status", "working"), ["borrowed", "native", "offline", "peer"]);
  const invalid = run({}, home, ["--status", "routing"]);
  assert.notEqual(invalid.status, 0);
  assert.match(invalid.stderr, /Invalid --status/);
});
