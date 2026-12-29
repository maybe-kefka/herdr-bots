import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { linkSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test, { type TestContext } from "node:test";

const packageRoot = join(import.meta.dirname, "..");
const cli = join(packageRoot, "skills/herdr-bots/scripts/bots.mjs");
const tool = "bots/curator/tools/audit-l1.mjs";

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "hb-audit-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, "workspace");
  const meta = join(home, ".herdr-bots");
  function write(file: string, text: string) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
  }
  write(join(meta, "bots/curator/bot.jsonc"), "{}");
  for (const name of [tool, "bots/curator/memory-access.mjs"]) {
    write(join(meta, name), readFileSync(join(packageRoot, ".herdr-bots", name), "utf8"));
  }
  function local(dir: string, text: string) {
    write(join(meta, dir, "AGENTS.local.md"), text);
  }
  function register(repo: string, content: string) {
    const result = spawnSync(process.execPath, [cli, "repo", "write", "--home", home, "--repo", repo,
      "--file", "AGENTS.local.md", "--content", content], {
      cwd: repo, encoding: "utf8", timeout: 10000,
    });
    assert.equal(result.status, 0, result.stderr);
  }
  function audit(action: "show" | "run" = "run", ...args: string[]) {
    const output = execFileSync(process.execPath, [cli, "tools", action, "audit-l1", "--bot", "curator",
      "--home", home, "--mode", "ro", "--json", ...args], { cwd: root, encoding: "utf8", timeout: 10000 });
    return JSON.parse(output);
  }
  return { audit, root, home, meta, local, write, register };
}

test("audit-l1 discovery exposes read-only metadata and leaves the workspace untouched", t => {
  const { audit, local, meta } = fixture(t);
  local("bots/curator", "private reminder");
  const before = readdirSync(meta, { recursive: true });
  const shown = audit("show");
  assert.equal(shown.mode, "ro");
  assert.doesNotMatch(JSON.stringify(shown), /private reminder/);
  assert.deepEqual(readdirSync(meta, { recursive: true }), before);
});

test("audit-l1 measures each context subject in UTF-8 bytes, including local definitions", t => {
  const { audit, local, write, meta } = fixture(t);
  write(join(meta, "bots.local/worker/bot.jsonc"), "{}");
  write(join(meta, "teams.local/design/team.jsonc"), '{"leader":"lead","roles":{"lead":{"bot":"worker"}}}');
  write(join(meta, "bots/curator/AGENTS.md"), "z".repeat(4000));
  local("bots/curator", "a".repeat(2799));
  local("bots.local/worker", "工".repeat(1167));
  local("repos/--project--", "r".repeat(4000));
  local("teams/design", "a".repeat(1600));
  local("teams/design/roles/lead", "x".repeat(2000));
  local("teams.local/design", "界".repeat(667));
  local("teams.local/design/roles/lead", "ok");
  const { data, mode } = audit();
  assert.equal(mode, "ro");
  const byPath = Object.fromEntries(data.files.map((file: Record<string, unknown>) =>
    [file.path, [file.subject, file.bytes, file.softLimit, file.hardLimit, file.budget]]));
  assert.deepEqual(byPath, {
    ".herdr-bots/bots/curator/AGENTS.local.md": ["bot", 2799, 2800, 3500, "ok"],
    ".herdr-bots/bots.local/worker/AGENTS.local.md": ["bot", 3501, 2800, 3500, "over"],
    ".herdr-bots/repos/--project--/AGENTS.local.md": ["repo", 4000, 3200, 4000, "warning"],
    ".herdr-bots/teams/design/AGENTS.local.md": ["team", 1600, 1600, 2000, "warning"],
    ".herdr-bots/teams/design/roles/lead/AGENTS.local.md": ["role", 2000, 1600, 2000, "warning"],
    ".herdr-bots/teams.local/design/AGENTS.local.md": ["team", 2001, 1600, 2000, "over"],
    ".herdr-bots/teams.local/design/roles/lead/AGENTS.local.md": ["role", 2, 1600, 2000, "ok"],
  });
});

test("audit-l1 checks subcommands and aliases against the running CLI without executing examples", t => {
  const { audit, local, home, meta } = fixture(t);
  const text = [
    "`bots resolve coordinator` and `bots ls` or `bots list`",
    "避免使用 `bots coord --resolve`",
    "bots fake-subcommand --help",
    "`bots tools run audit-l1` and `bots init unwanted --home " + home + "`",
    "`bots --skill` and `bots --help`",
  ].join("\r\n");
  local("bots/curator", text);
  const before = readdirSync(home, { recursive: true });
  const { files } = audit().data;
  assert.deepEqual(files[0].findings, [
    { line: 2, kind: "unknown-command", reference: "bots coord" },
    { line: 3, kind: "unknown-command", reference: "bots fake-subcommand" },
  ]);
  assert.deepEqual(readdirSync(home, { recursive: true }), before);
  assert.equal(readFileSync(join(meta, "bots/curator/AGENTS.local.md"), "utf8"), text);
});

test("audit-l1 resolves backticked repository references from the workspace and pinpoints stale paths", t => {
  const { audit, home, local, write } = fixture(t);
  write(join(home, "src/current.ts"), "");
  write(join(home, "README.md"), "");
  local("teams.local/docs/roles/editor", [
    "`src/current.ts:9` `./README.md` `.herdr-bots/bots/curator/bot.jsonc`",
    "`src/removed.ts` and `test/old.test.ts:12:2`",
    "`node src/current.ts` `https://example.org/doc` `src/*.ts` `bots repo read --repo ./src`",
    "`scripts/old.mjs` `.herdr-bots/deleted` `MISSING.md`",
  ].join("\n"));
  const { files } = audit().data;
  assert.deepEqual(files[0].findings, [
    { line: 2, kind: "missing-path", reference: "src/removed.ts" },
    { line: 2, kind: "missing-path", reference: "test/old.test.ts" },
    { line: 4, kind: "missing-path", reference: "scripts/old.mjs" },
    { line: 4, kind: "missing-path", reference: ".herdr-bots/deleted" },
    { line: 4, kind: "missing-path", reference: "MISSING.md" },
  ]);
});

test("registered repo paths are checked against the target checkout even when the workspace differs", t => {
  const { audit, home, root, write, register } = fixture(t);
  const repo = join(root, "target repo");
  write(join(repo, "src/target.ts"), "");
  write(join(home, "src/workspace.ts"), "");
  register(repo, "`src/target.ts`\n`src/workspace.ts`");
  const { files } = audit("run", "--cwd", repo).data;
  assert.equal(files[0].subject, "repo");
  assert.deepEqual(files[0].findings, [
    { line: 2, kind: "missing-path", reference: "src/workspace.ts" },
  ]);
});

test("repo references need a confirmed root even when two existing checkouts share a registration", t => {
  const { audit, root, home, register, write } = fixture(t);
  const repo = join(root, "my--repo");
  const nested = join(root, "my", "repo");
  write(join(repo, "src/target.ts"), "");
  write(join(nested, "src/other.ts"), "");
  write(join(home, "src/other.ts"), "");
  register(repo, "`src/target.ts`\n`src/other.ts`\n`bots ls` and `bots coord`");
  const command = { line: 3, kind: "unknown-command", reference: "bots coord" };
  const pending = [
    { line: 1, kind: "unverified-path", reference: "src/target.ts" },
    { line: 2, kind: "unverified-path", reference: "src/other.ts" },
    command,
  ];
  assert.deepEqual(audit().data.files[0].findings, pending);
  const check = (...repoRoots: string[]) => audit("run", "--input", JSON.stringify({ repoRoots })).data.files[0].findings;
  assert.deepEqual(check(repo, nested), pending);
  assert.deepEqual(check(repo), [
    { line: 2, kind: "missing-path", reference: "src/other.ts" },
    command,
  ]);
});

test("audit-l1 rejects a local rule aliased to another workspace", t => {
  const { audit, meta } = fixture(t);
  const other = fixture(t);
  other.local("bots/curator", "`src/private.ts`");
  const path = "bots/curator/AGENTS.local.md";
  linkSync(join(other.meta, path), join(meta, path));
  assert.throws(() => audit(), { stdout: /Linked audit source/ });
});

test("audit-l1 omits command arguments and private prose from findings", t => {
  const { audit, local } = fixture(t);
  local("bots/curator", [
    "private-text `bots coord --token private-value`",
    "`scripts/deploy.sh --token private-value`",
    "`./run.sh private-value`",
    "`docs/old.md`",
  ].join("\n"));
  const { data } = audit();
  assert.doesNotMatch(JSON.stringify(data), /private-/);
  assert.deepEqual(data.files[0].findings, [
    { line: 1, kind: "unknown-command", reference: "bots coord" },
    { line: 4, kind: "missing-path", reference: "docs/old.md" },
  ]);
});
