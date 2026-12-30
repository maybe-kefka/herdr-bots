import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { setupHome } from "../dist/runner/index.js";
import { PACKAGE_ROOT } from "../dist/workspace/paths.js";
import type { SessionPromptProfile } from "../dist/workspace/session-profile.js";

const cli = join(PACKAGE_ROOT, "skills/herdr-bots/scripts/bots.mjs");
const direct: SessionPromptProfile = {
  audience: "top-level", taskRole: "none", taskId: null, mode: "ro", canSpawn: false,
  spawnSummary: "false", team: null, boardEnabled: true, cli: "pi",
};

function run(args: string[], profile?: Partial<SessionPromptProfile>) {
  const env = {
    PATH: join(tmpdir(), "manual-no-hc"),
    BOTS_BOARD_PORT: String(20000 + process.pid % 40000),
    BOTS_SESSION_PROFILE: profile && JSON.stringify({ version: 1, ...direct, ...profile }),
  };
  return spawnSync(process.execPath, [cli, ...args], { encoding: "utf8", env, timeout: 10000 });
}

function manual(profile?: Partial<SessionPromptProfile>, ...flags: string[]) {
  const result = run(["--skill", ...flags], profile);
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
}

test("a direct session sees its mode, Board and tools without inapplicable launch or reporting commands", () => {
  const text = manual(direct);
  assert.ok(text.includes("Active session"));
  for (const marker of ["top-level", "pi", "read-only", "bots --skill --all", "bots ask", "bots inbox", "bots tools", "bots exec"]) {
    assert.ok(text.includes(marker), marker);
  }
  assert.doesNotMatch(text, /bots (run|team|reply|task done|repo write)\b/);
  assert.doesNotMatch(manual({ boardEnabled: false }), /bots (ask|inbox)\b/);
});

test("sessions that can ask get structured decision guidance and only residents switch Tasks", () => {
  for (const taskRole of ["none", "worker", "owner-per-task", "owner-resident"] as const) {
    const text = manual({ taskRole, audience: taskRole === "worker" ? "delegated" : "top-level" });
    assert.match(text, /bots ask.*--field.*--spec/);
    assert.match(text, /\[BOARD_REPLY\]/);
    assert.equal(text.includes("[TASK_DIGEST]"), taskRole === "owner-resident");
    assert.equal(text.includes("bots ask --no-task"), taskRole === "owner-resident");
    assert.equal(text.includes("bots task use <id>"), taskRole === "owner-resident");
    if (taskRole === "owner-resident") {
      for (const marker of ["bots task use --clear", "stale", "unread", "--ack <eventId>"]) {
        assert.ok(text.includes(marker), marker);
      }
    }
  }
});

test("Owners see mine by default, resident task overrides and binding only with spawn", () => {
  const resident = manual({ taskRole: "owner-resident", taskId: "stale-first-task", canSpawn: true, spawnSummary: "self", mode: "rw" });
  const dedicated = manual({ taskRole: "owner-per-task", taskId: "dedicated-1" });
  for (const text of [resident, dedicated]) {
    assert.match(text, /bots task ls`.*your.*by default/i);
    assert.match(text, /bots task ls --all`.*all Owners/i);
    for (const action of ["handoff", "reply", "done"]) assert.ok(text.includes("bots task " + action), action);
    assert.match(text, /bots task reply --task-id <id> --message/);
    assert.match(text, /\[TASK_FOLLOWUP\]/);
    assert.match(text, /--result.*--blocked/);
    assert.doesNotMatch(text, /bots reply\b/);
  }
  assert.match(resident, /bots ask --task-id <id>/);
  assert.match(resident, /bots run <bot> --task-id <id>/);
  assert.doesNotMatch(resident, /stale-first-task|\$BOTS_TASK_ID/);
  assert.match(dedicated, /dedicated-1/);
  assert.match(dedicated, /bots ask.*\$BOTS_TASK_ID/);
  assert.doesNotMatch(dedicated, /bots (run|team|ask --task-id)\b/);
});

test("a bound team Worker can ask and report to the starter while ordinary delegates escalate", () => {
  const worker = manual({ audience: "delegated", taskRole: "worker", taskId: "review-1", team: { team: "crew", role: "reviewer" } });
  const delegate = manual({ audience: "delegated", canSpawn: true, spawnSummary: "reviewer", mode: "rw" });
  for (const text of [worker, delegate]) {
    assert.match(text, /starter.*bots reply --result/);
    assert.match(text, /bots reply --blocked/);
    assert.doesNotMatch(text, /bots task (handoff|reply|done)|bots inbox/);
  }
  assert.match(worker, /crew\/reviewer/);
  assert.match(worker, /bots ask.*\$BOTS_TASK_ID/);
  assert.doesNotMatch(worker, /bots (run|team)\b/);
  assert.doesNotMatch(delegate, /bots ask/);
  assert.match(delegate, /bots run/);
  assert.match(delegate, /bots team run/);
});

test("--skill --all restores the same full manual in and out of a session", () => {
  const full = manual();
  assert.ok(full.includes("bots run") && full.includes("bots reply") && full.includes("bots task handoff"));
  assert.equal(manual(undefined, "--all"), full);
  assert.equal(manual(direct, "--all"), full);
});

test("manual flags reject commands, extra flags, repetitions and passthrough", () => {
  for (const args of [
    ["--all"], ["--all", "tools", "ls", "--help"], ["--skill", "--json"], ["--skill", "--skill"], ["--skill", "--all", "--all"],
    ["--skill", "task", "ls", "--help"], ["exec", "ls", "--skill", "--help"], ["--skill", "--", "--all"],
  ]) {
    const result = run(args);
    assert.equal(result.status, 1, args.join(" "));
    assert.match(result.stderr, /--skill|--all/, args.join(" "));
    assert.equal(result.stdout, "");
  }
});

test("--all still belongs to task ls, tools ls, exec ls and team resolve", t => {
  const home = mkdtempSync(join(tmpdir(), "session-manual-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const { metaDir } = setupHome({ homeDir: home, withRouter: true });
  const team = join(metaDir, "teams", "crew");
  mkdirSync(team, { recursive: true });
  writeFileSync(join(team, "team.jsonc"), JSON.stringify({ leader: "lead", roles: { lead: { bot: "router" } } }));
  const list = (...args: string[]) => {
    const result = run([...args, "--all", "--json", "--home", home], direct);
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  };
  assert.deepEqual(list("task", "ls"), []);
  assert.deepEqual(list("tools", "ls", "--bot", "router", "--cwd", home), []);
  assert.deepEqual(list("exec", "ls"), []);
  assert.equal(list("team", "resolve", "crew", "--cwd", home, "--no-board").roles[0].role, "lead");
});
