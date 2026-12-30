import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { setupHome } from "@herdr-bots/bots/runner";
import { PACKAGE_ROOT, type SessionPromptProfile } from "@herdr-bots/bots/workspace";
import { withRelativeManualLinks } from "./support/manual-links.ts";

const cli = join(PACKAGE_ROOT, "skills/herdr-bots/scripts/bots.mjs");
const direct: SessionPromptProfile = {
  audience: "top-level", mode: "ro", canSpawn: false,
  spawnSummary: "false", team: null, cli: "pi",
};

function run(args: string[], profile?: Partial<SessionPromptProfile>, entry = cli) {
  const env = {
    PATH: join(tmpdir(), "manual-no-hc"),
    BOTS_BOARD_PORT: String(20000 + process.pid % 40000),
    BOTS_SESSION_PROFILE: profile && JSON.stringify({ version: 1, ...direct, ...profile }),
  };
  return spawnSync(process.execPath, [entry, ...args], { encoding: "utf8", env, timeout: 10000 });
}

function manual(profile?: Partial<SessionPromptProfile>, ...flags: string[]) {
  const result = run(["--skill", ...flags], profile);
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
}

const collaboration = /\bboard\b|BOTS_TASK_|\[TASK_|BOARD_REPLY|--task-id|bots (?:task|ask|inbox|artifact)\b/i;

test("a direct session sees its mode and tools without inapplicable launch or reporting commands", () => {
  const text = manual(direct);
  for (const marker of ["Active session", "top-level", "pi", "read-only", "bots --skill --all", "bots tools", "bots exec"]) {
    assert.ok(text.includes(marker), marker);
  }
  assert.doesNotMatch(text, /bots (run|team|reply|repo write)\b/);
  assert.doesNotMatch(text, collaboration);
});

test("task hints cannot switch the orchestration manual to an Owner or Worker guide", () => {
  for (const taskRole of ["worker", "owner-per-task", "owner-resident"]) {
    const legacy = { ...direct, boardEnabled: true, taskRole, taskId: "old-assignment" };
    const text = manual(legacy);
    assert.doesNotMatch(text, collaboration);
    assert.doesNotMatch(text, /old-assignment|owner-resident|owner-per-task/);
  }
});

test("delegates report to the starter and only authorized roles see launch commands", () => {
  const reader = manual({ audience: "delegated", team: { team: "crew", role: "reader" } });
  const lead = manual({ audience: "delegated", canSpawn: true, spawnSummary: "reader", mode: "rw" });
  for (const text of [reader, lead]) {
    assert.match(text, /starter.*bots reply --result/);
    assert.match(text, /bots reply --blocked/);
    assert.match(text, /\[BLOCKED\]/);
    assert.doesNotMatch(text, collaboration);
  }
  assert.match(reader, /crew\/reader/);
  assert.doesNotMatch(reader, /bots (run|team)\b/);
  assert.match(lead, /bots run/);
  assert.match(lead, /bots team run/);
});

test("--skill --all restores the same full manual in and out of a session", () => {
  const full = manual();
  assert.ok(full.includes("bots run") && full.includes("bots reply"));
  assert.doesNotMatch(withRelativeManualLinks(full), collaboration);
  assert.equal(manual(undefined, "--all"), full);
  assert.equal(manual(direct, "--all"), full);
});

test("manual isolation ignores only the repository URL prefix in link destinations", () => {
  const root = pathToFileURL(PACKAGE_ROOT).href;
  const prose = `See ${root}/guide.md and [other](${root}-other/guide.md).`;
  assert.equal(withRelativeManualLinks(prose), prose);
  for (const [label, target] of [["board", "guide.md"], ["guide", "board/tasks.md"], ["guide", "guide.md#board"]]) {
    const link = withRelativeManualLinks(`[${label}](${root}/${target})`);
    assert.equal(link, `[${label}](${target})`);
    assert.match(link, collaboration);
  }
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
  const { metaDir } = setupHome({ homeDir: home, withCoordinator: true });
  const team = join(metaDir, "teams", "crew");
  mkdirSync(team, { recursive: true });
  writeFileSync(join(team, "team.jsonc"), JSON.stringify({ leader: "lead", roles: { lead: { bot: "coordinator" } } }));
  const list = (...args: string[]) => {
    const entry = args[0] === "task" ? join(PACKAGE_ROOT, "skills/herdr-bots/scripts/board.mjs") : cli;
    const result = run([...args, "--all", "--json", "--home", home], direct, entry);
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  };
  assert.deepEqual(list("task", "ls"), []);
  assert.deepEqual(list("tools", "ls", "--bot", "coordinator", "--cwd", home), []);
  assert.deepEqual(list("exec", "ls"), []);
  assert.equal(list("team", "resolve", "crew", "--cwd", home).roles[0].role, "lead");
});
