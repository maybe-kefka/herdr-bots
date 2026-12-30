import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { parseFieldSpec, validateFields } from "../dist/board/store/index.js";
import { PACKAGE_ROOT } from "../dist/workspace/paths.js";

const skill = join(PACKAGE_ROOT, "skills", "herdr-bots");
const assets = join(skill, "scripts", "assets");
const read = (...path: string[]) => readFileSync(join(...path), "utf8");
const cli = spawnSync(process.execPath, [join(skill, "scripts", "bots.mjs"), "--skill", "--all"], { encoding: "utf8" });
const guides = {
  "bots --skill --all": cli.stdout,
  "bots-cli": read(assets, "bots-cli", "SKILL.md"),
  "public Skill": read(skill, "SKILL.md"),
  "Board guide": read(skill, "references", "board.md"),
};

test("packaged ask help lists all field types and gives usable single and multiple choices", () => {
  const help = spawnSync(process.execPath, [join(skill, "scripts", "bots.mjs"), "ask", "--help"], { encoding: "utf8" });
  assert.equal(help.status, 0, help.stderr);
  const option = help.stdout.split("--field <spec>")[1]?.split("--spec")[0] ?? "";
  for (const type of ["text", "textarea", "select", "multiselect", "boolean"]) {
    assert.match(option, new RegExp(`\\b${type}\\b`));
  }
  const examples = Array.from(help.stdout.matchAll(/--field "([^"]+)"/g), match => parseFieldSpec(match[1]));
  const fields = validateFields(examples);
  for (const type of ["select", "multiselect"]) {
    assert.ok(fields.some(field => field.type === type && (field.options?.length ?? 0) >= 2), type);
  }
});

test("published task guides explain Owner updates and where to diagnose a missed response", () => {
  for (const [label, text] of Object.entries({
    ...guides,
    "README.md": read(PACKAGE_ROOT, "README.md"),
    "README.en.md": read(PACKAGE_ROOT, "README.en.md"),
  })) {
    for (const marker of ["bots task reply --task-id <id> --message", "[TASK_FOLLOWUP]", "#task=<id>", "ownerTasks", "event_id", "--ack <eventId>",
      "bots task use <id>", "[TASK_DIGEST]", "stale", "bots task use --clear", "bots ask --no-task", "查看任务", "--field", "--result"]) {
      assert.ok(text.includes(marker), `${label} missing ${marker}`);
    }
  }
  for (const text of [cli.stdout, guides["Board guide"]]) {
    assert.match(text, /ackEventIds/);
    assert.match(text, /resume_event_id/);
  }
  assert.match(guides["Board guide"], /ownerIdleDebounceMs/);
  assert.match(guides["Board guide"], /\/followup/);
});

test("the Board guide preserves local artifact safeguards and preview controls", () => {
  const board = guides["Board guide"];
  for (const feature of ["canonical realpath", "other schemes rejected", "filters", "delete", "sandboxed iframe",
    "lightbox", "allowlisted Markdown", "bookmarks", "download", "#artifact=<id>", "inline inbox previews"]) {
    assert.ok(board.includes(feature), `missing artifact guidance for ${feature}`);
  }
});

test("the full manual links the session adapter contract and explains the two transcript views", () => {
  assert.equal(cli.status, 0, cli.stderr);
  const link = cli.stdout.match(/\((file:[^)]+\/adapters\.md)\)/);
  assert.ok(link, "missing session adapter reference");
  const contract = readFileSync(new URL(link[1]), "utf8");
  for (const marker of ["session-observability", "matchTerminal", "locateSession", "parseSession", "CanonicalTranscript", "bots.launch_id"]) {
    assert.ok(contract.includes(marker), `adapter contract missing ${marker}`);
  }
  for (const [label, text] of Object.entries({ manual: cli.stdout, board: guides["Board guide"] })) {
    for (const marker of ["展开全文", "Event Flow", "工作中…", "resident", "taskId", "roleId", "drawer"]) {
      assert.ok(text.includes(marker), `${label} missing ${marker}`);
    }
  }
});

test("Supervisor acknowledges assignments and follow-ups before formal delivery", () => {
  for (const rules of [
    read(assets, "templates", "supervisor", "AGENTS.md"),
    read(PACKAGE_ROOT, ".herdr-bots", "bots", "supervisor", "AGENTS.md"),
  ]) {
    assert.match(rules, /\[TASK_FOLLOWUP\].*bots task reply --task-id <id> --message/);
    assert.match(rules, /bots task reply --task-id <id> --result/);
    assert.match(rules, /event_id.*--ack <eventId>/);
    assert.match(rules, /\[TASK_DIGEST\].*bots task use <id>/);
    assert.match(rules, /bots ask.*--field/);
  }
});

test("setup help and published guides distinguish Handler capabilities and assignment roles", () => {
  const help = spawnSync(process.execPath, [join(skill, "scripts", "bots.mjs"), "setup", "--help"], { encoding: "utf8" });
  assert.equal(help.status, 0, help.stderr);
  assert.equal(cli.status, 0, cli.stderr);
  for (const [label, text] of Object.entries({
    "setup --help": help.stdout.replace(/\s+/g, " "),
    "bots --skill --all": cli.stdout,
    "bots-cli": guides["bots-cli"],
    "public Skill": guides["public Skill"],
    "setup guide": read(skill, "references", "install-and-setup.md"),
    "authoring guide": read(skill, "references", "authoring-bots.md"),
    "README.en.md": read(PACKAGE_ROOT, "README.en.md"),
  })) {
    assert.match(text, /--with-supervisor.*resident.*delivery.*coordination.*review/i, label);
    assert.match(text, /--with-router.*per-task.*routing/i, label);
    const flags = text.split(/(?=--with-)/);
    for (const role of [
      /--with-coordinator.*one assignment.*rw.*spawn="?self/i,
      /--with-implementer.*scoped work.*rw.*spawn=false/i,
      /--with-inspector.*independent review.*ro.*spawn=false/i,
    ]) {
      assert.ok(flags.some(flag => role.test(flag)), `${label} missing ${role}`);
    }
    assert.doesNotMatch(text, /implementation\/TDD|project coordinator bot/i, label);
  }
  const zh = read(PACKAGE_ROOT, "README.md");
  assert.match(zh, /--with-supervisor.*常驻.*交付.*协调.*审查/);
  assert.match(zh, /--with-router.*独占.*路由/);
  assert.match(zh, /--with-coordinator.*单次协调.*rw.*spawn="self"/);
  assert.match(zh, /--with-implementer.*按范围执行.*rw.*spawn=false/);
  assert.match(zh, /--with-inspector.*独立检查.*ro.*spawn=false/);
});

test("published guides connect the read-only session preview to the full manual", () => {
  for (const [label, text] of Object.entries({
    "README.md": read(PACKAGE_ROOT, "README.md"),
    "README.en.md": read(PACKAGE_ROOT, "README.en.md"),
    "AGENTS.md": read(PACKAGE_ROOT, "AGENTS.md"),
    "public Skill": guides["public Skill"],
    "bots-cli": guides["bots-cli"],
  })) {
    for (const marker of ["sessionProfile", "sessionRulesPath", "bots --skill --all"]) {
      assert.ok(text.includes(marker), `${label} missing ${marker}`);
    }
  }
});

test("published delivery guidance distinguishes queued work from an unknown outcome", () => {
  for (const [label, text] of Object.entries({
    ...guides,
    "team guide": read(skill, "references", "teams.md"),
    "README.md": read(PACKAGE_ROOT, "README.md"),
    "README.en.md": read(PACKAGE_ROOT, "README.en.md"),
    "AGENTS.md": read(PACKAGE_ROOT, "AGENTS.md"),
  })) {
    const hasReceipt = text.split("\n\n").some(paragraph => paragraph.includes("`queued`") && paragraph.includes("`id`"));
    assert.ok(hasReceipt, `${label} missing queued receipt ID`);
    assert.ok(text.includes("`unknown`"), `${label} missing unknown outcome`);
    assert.doesNotMatch(text, /environment keeps the first (task )?ID/i, label);
  }
});

test("published commands require a handler and separate its workspace from the execution directory", () => {
  assert.equal(cli.status, 0, cli.stderr);
  for (const [label, text] of Object.entries({
    ...guides,
    "README.md": read(PACKAGE_ROOT, "README.md"),
    "README.en.md": read(PACKAGE_ROOT, "README.en.md"),
  })) {
    assert.match(text, /bots task create [^\n`]* --handler <name>/, label);
    assert.doesNotMatch(text, /\[--handler|routes automatically|自动路由|routing`?\/`?working/i, label);
    assert.match(text, /bots task ls [^\n`]*--all/, label);
    assert.match(text, /bots task handoff [^\n`]*--workspace [^\n`]*--cwd /, label);
  }
  for (const router of [
    read(assets, "templates", "router", "AGENTS.md"),
    read(PACKAGE_ROOT, ".herdr-bots", "bots", "router", "AGENTS.md"),
  ]) {
    assert.match(router, /spawn=false/);
    assert.match(router, /bots task handlers --json[\s\S]*workspaces\[\][\s\S]*ownHandlers[\s\S]*defaultFallbackHandlers/);
    assert.match(router, /bots task handoff [^\n`]*--workspace <defaultWorkspace> --cwd <targetWorkspace>/);
  }
});

test("published task guidance distinguishes direct Worker asks from Owner decisions and starter reports", () => {
  for (const [label, text] of Object.entries({
    ...guides,
    "session rules": read(assets, "session-rules.md"),
    "team guide": read(skill, "references", "teams.md"),
  })) {
    for (const marker of ["bots ask --task-id", "resident", "per-task", "$BOTS_TASK_ID", "[BOARD_REPLY]", "[RESULT]", "[BLOCKED]"]) {
      assert.ok(text.includes(marker), `${label} missing ${marker}`);
    }
    assert.match(text, /running (?:bound )?Workers?[^.\n]*epoch/i, label);
    assert.doesNotMatch(text, /workers and stale epochs are rejected|bypassing the owner|unauthorized, worker/i, label);
  }
});
