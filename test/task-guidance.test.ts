import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { parseFieldSpec, validateFields } from "@herdr-bots/protocol";
import { PACKAGE_ROOT } from "@herdr-bots/bots/workspace";

const skill = join(PACKAGE_ROOT, "skills", "herdr-bots");
const assets = join(PACKAGE_ROOT, "assets");
const read = (...path: string[]) => readFileSync(join(...path), "utf8");
const cli = spawnSync(process.execPath, [join(skill, "scripts", "bots.mjs"), "--skill", "--all"], { encoding: "utf8" });
const guides = {
  "board-cli": read(assets, "board-cli", "SKILL.md"),
  "public Skill": read(skill, "SKILL.md"),
  "Board guide": read(skill, "references", "board.md"),
};

test("packaged ask help lists all field types and gives usable single and multiple choices", () => {
  const help = spawnSync(process.execPath, [join(skill, "scripts", "board.mjs"), "ask", "--help"], { encoding: "utf8" });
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
    for (const marker of ["board task reply --task-id <id> --message", "[TASK_FOLLOWUP]", "#task=<id>", "ownerTasks", "event_id", "--ack <eventId>",
      "board task use <id>", "[TASK_DIGEST]", "stale", "board task use --clear", "board ask --no-task", "查看任务", "--field", "--result"]) {
      assert.ok(text.includes(marker), `${label} missing ${marker}`);
    }
  }
  for (const text of [guides["board-cli"], guides["Board guide"]]) {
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

test("the orchestration manual links the adapter contract and the Board guide distinguishes both transcript views", () => {
  assert.equal(cli.status, 0, cli.stderr);
  const link = cli.stdout.match(/\((file:[^)]+\/adapters\.md)\)/);
  assert.ok(link, "missing session adapter reference");
  const contract = readFileSync(new URL(link[1]), "utf8");
  for (const marker of ["session-observability", "matchTerminal", "locateSession", "parseSession", "CanonicalTranscript", "bots.launch_id"]) {
    assert.ok(contract.includes(marker), `adapter contract missing ${marker}`);
  }
  for (const marker of ["展开全文", "Event Flow", "工作中…", "resident", "taskId", "roleId", "drawer"]) {
    assert.ok(guides["Board guide"].includes(marker), `Board guide missing ${marker}`);
  }
});

for (const [source, dir] of [["template", join(assets, "templates")], ["repository", join(PACKAGE_ROOT, ".herdr-bots", "bots")]]) {
  test(`${source} Supervisor acknowledges assignments and follow-ups before formal delivery`, () => {
    const rules = read(dir, "supervisor", "AGENTS.md");
    assert.match(rules, /\[TASK_FOLLOWUP\].*board task reply --task-id <id> --message/);
    assert.match(rules, /board task reply --task-id <id> --result/);
    assert.match(rules, /event_id.*--ack <eventId>/);
    assert.match(rules, /\[TASK_DIGEST\].*board task use <id>/);
    assert.match(rules, /board ask.*--field/);
    for (const command of ["board task run", "board task team", "board close"]) assert.ok(rules.includes(command), command);
  });
  test(`${source} router uses the Handler source and target workspace separately`, () => {
    const router = read(dir, "router", "AGENTS.md");
    assert.match(router, /spawn=false/);
    assert.match(router, /board task handlers --json[\s\S]*workspaces\[\][\s\S]*ownHandlers[\s\S]*defaultFallbackHandlers/);
    assert.match(router, /board task handoff [^\n`]*--workspace <defaultWorkspace> --cwd <targetWorkspace>/);
  });
}

test("packaged setup help lists Handler flags only on the Board entry", () => {
  for (const entry of ["board", "bots"]) {
    const help = spawnSync(process.execPath, [join(skill, "scripts", entry + ".mjs"), "setup", "--help"], { encoding: "utf8" });
    assert.equal(help.status, 0, help.stderr);
    const text = help.stdout.replace(/\s+/g, " ");
    checkAssignmentRoles(text, entry);
    if (entry === "board") checkHandlers(text, entry);
    else assert.doesNotMatch(text, /--with-(router|supervisor)/);
  }
});

function checkHandlers(text: string, label: string) {
  assert.match(text, /--with-supervisor.*resident.*delivery.*coordination.*review/i, label);
  assert.match(text, /--with-router.*per-task.*routing/i, label);
}

function checkAssignmentRoles(text: string, label: string) {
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

test("published guides distinguish Handler capabilities and assignment roles", () => {
  for (const [label, text] of Object.entries({
    "public Skill": guides["public Skill"],
    "setup guide": read(skill, "references", "install-and-setup.md"),
    "authoring guide": read(skill, "references", "authoring-bots.md"),
    "README.en.md": read(PACKAGE_ROOT, "README.en.md"),
  })) {
    checkHandlers(text, label);
    checkAssignmentRoles(text, label);
    assert.match(text, /board(?:\.mjs)? setup/, label);
    assert.doesNotMatch(text, /bots(?:\.mjs)? setup [^`\n]*--with-(router|supervisor)/, label);
  }
  const zh = read(PACKAGE_ROOT, "README.md");
  assert.match(zh, /board(?:\.mjs)? setup/);
  assert.doesNotMatch(zh, /bots(?:\.mjs)? setup [^`\n]*--with-(router|supervisor)/);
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
    "bots-cli": read(assets, "bots-cli", "SKILL.md"),
  })) {
    for (const marker of ["sessionProfile", "sessionRulesPath", "bots --skill --all"]) {
      assert.ok(text.includes(marker), `${label} missing ${marker}`);
    }
  }
});

test("published delivery guidance distinguishes queued work from an unknown outcome", () => {
  for (const [label, text] of Object.entries({
    ...guides,
    "bots-cli": read(assets, "bots-cli", "SKILL.md"),
    "bots --skill --all": cli.stdout,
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
  for (const [label, text] of Object.entries({
    ...guides,
    "README.md": read(PACKAGE_ROOT, "README.md"),
    "README.en.md": read(PACKAGE_ROOT, "README.en.md"),
  })) {
    assert.match(text, /board task create [^\n`]* --handler <name>/, label);
    assert.doesNotMatch(text, /\[--handler|routes automatically|自动路由|routing`?\/`?working/i, label);
    assert.match(text, /board task ls [^\n`]*--all/, label);
    assert.match(text, /board task handoff [^\n`]*--workspace [^\n`]*--cwd /, label);
  }
});

test("Board session rules keep switching, binding and starter reports in the applicable sections", () => {
  const rules = read(assets, "board-session-rules.md");
  const sections = new Map(rules.split(/^## /m).slice(1).map(block => {
    const [title, ...body] = block.split("\n");
    return [title.trim(), body.join("\n")];
  }));
  const resident = sections.get("Resident Owner") ?? "";
  const dedicated = sections.get("Per-task Owner") ?? "";
  const owner = sections.get("Task Owner") ?? "";
  const worker = sections.get("Task Worker") ?? "";
  assert.match(sections.get("User decisions") ?? "", /board ask.*--field.*--spec.*\[BOARD_REPLY\]/);
  assert.match(resident, /\[TASK_DIGEST\]/);
  assert.match(resident, /board task use --clear.*board ask --no-task/);
  assert.match(resident, /stale.*--task-id/);
  assert.match(dedicated, /board ask.*\$BOTS_TASK_ID/);
  assert.match(owner, /board task ls`.*your.*by default/i);
  assert.match(owner, /board task ls --all`.*all Owners/i);
  assert.match(owner, /board task reply --task-id <id> --message.*--result.*--blocked/);
  assert.match(owner, /--ack <eventId>/);
  assert.match(owner, /board task done.*board task handoff/);
  assert.match(sections.get("Binding Workers") ?? "", /board task run <bot>.*board task team <team>.*board close/);
  assert.match(worker, /board ask.*\$BOTS_TASK_ID.*starter.*board reply --result.*board reply --blocked/);
  assert.doesNotMatch(worker, /board task (handoff|reply|done|use)|board close/);
  assert.doesNotMatch(owner + resident + dedicated, /board reply|board task (run|team)/);
  assert.doesNotMatch(dedicated + owner, /TASK_DIGEST|--no-task/);
});

test("published guides document explicit v3 migration, protocol 2 negotiation and scoped artifacts", () => {
  const boardCli = read(assets, "board-cli", "SKILL.md");
  const docs = {
    "Board guide": guides["Board guide"],
    "public Skill": guides["public Skill"],
    "board-cli": boardCli,
    "README.md": read(PACKAGE_ROOT, "README.md"),
    "README.en.md": read(PACKAGE_ROOT, "README.en.md"),
  };
  for (const [label, text] of Object.entries(docs)) {
    for (const stale of ["首次访问存储也会迁移", "首次读库迁移", "First store access also migrates", "First access can initialize SQLite"]) {
      assert.ok(!text.includes(stale), `${label} still documents implicit migration: ${stale}`);
    }
    for (const marker of ["--task-id", "assetScope", "scoped-assets", "link", "409"]) {
      assert.ok(text.includes(marker), `${label} missing ${marker}`);
    }
  }
  for (const [label, text] of Object.entries({
    "Board guide": guides["Board guide"],
    "board-cli": boardCli,
    "README.md": docs["README.md"],
    "README.en.md": docs["README.en.md"],
  })) {
    for (const marker of ["--dry-run --json", "--fingerprint", "sourceFingerprint", "conflicts", "orphans", "estimatedChanges", "protocolMajor", "revision"]) {
      assert.ok(text.includes(marker), `${label} missing ${marker}`);
    }
  }
  const adr8 = read(PACKAGE_ROOT, "docs", "adr", "0008-monorepo-and-board-decoupling.md");
  assert.match(adr8, /ADR 0009 修订/);
  assert.ok(!adr8.includes("首次打开存储"));
  const agents = read(PACKAGE_ROOT, "AGENTS.md");
  assert.ok(agents.includes("ADR 0009") && !agents.includes("首次读库迁移"));
});

test("published task guidance distinguishes direct Worker asks from Owner decisions and starter reports", () => {
  for (const [label, text] of Object.entries({
    ...guides,
    "session rules": read(assets, "board-session-rules.md"),
    "team guide": read(skill, "references", "teams.md"),
  })) {
    for (const marker of ["board reply", "board ask --task-id", "resident", "per-task", "$BOTS_TASK_ID", "[BOARD_REPLY]", "[RESULT]", "[BLOCKED]"]) {
      assert.ok(text.includes(marker), `${label} missing ${marker}`);
    }
    assert.match(text, /running (?:bound )?Workers?[^.\n]*epoch/i, label);
    assert.doesNotMatch(text, /workers and stale epochs are rejected|bypassing the owner|unauthorized, worker/i, label);
  }
});
