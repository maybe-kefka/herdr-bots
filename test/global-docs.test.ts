import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createProgram } from "../dist/cli.js";
import { PACKAGE_ROOT } from "../dist/workspace/paths.js";
import { BOTS_SKILL_MANUAL } from "../dist/workspace/skill-manual.js";

function optionFlags(cmd: { options: Array<{ short?: string; long?: string }> }): Set<string> {
  return new Set(cmd.options.flatMap(option => [option.short, option.long].filter((v): v is string => Boolean(v))));
}

test("every home-capable command supports -g/--global and the removed uninstall command is absent", () => {
  const program = createProgram();
  let homeCommands = 0;
  function visit(command: any) {
    const flags = optionFlags(command);
    if (flags.has("--home")) {
      homeCommands += 1;
      assert.ok(flags.has("-g") && flags.has("--global"), `${command.name()} exposes --home without -g/--global`);
    }
    assert.notEqual(command.name(), "uninstall", "self-built bots uninstall command must be removed");
    for (const child of command.commands) visit(child);
  }
  visit(program);
  assert.ok(homeCommands >= 15, `expected home-capable commands, got ${homeCommands}`);
  const help = spawnSync(process.execPath, [join(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "bots.mjs"), "--help"], { encoding: "utf8" });
  assert.equal(help.status, 0, help.stderr);
  assert.doesNotMatch(help.stdout, /\buninstall\b/);
});

test("manual, Skill docs, bilingual README and parity docs explain direct Node, optional npm global and personal workspace", () => {
  const skill = join(PACKAGE_ROOT, "skills", "herdr-bots");
  const skillDocs = [
    join(skill, "SKILL.md"),
    join(skill, "references", "install-and-setup.md"),
    join(skill, "scripts", "assets", "bots-cli", "SKILL.md"),
  ];
  for (const file of skillDocs) {
    const text = readFileSync(file, "utf8");
    for (const marker of [
      "-g/--global", "~/.herdr-bots", "scripts/bots.mjs", "npm install -g --install-links",
      "npm uninstall -g herdr-bots", "bots.cmd", "herdr-bots-launcher.ps1", "code-page", "console", "runtime",
    ]) {
      assert.ok(text.includes(marker), `${file} missing ${marker}`);
    }
    for (const forbidden of [
      "install.sh", "install.mjs", "bots uninstall -g", "HERDR_BOTS_BIN_DIR",
      "official installer", "the installer", "安装脚本", "Optional project CLI link",
    ]) {
      assert.ok(!text.includes(forbidden), `${file} still documents removed ${forbidden}`);
    }
  }
  const manual = BOTS_SKILL_MANUAL;
  for (const marker of [
    "node .agents/skills/herdr-bots/scripts/bots.mjs", "~/.herdr-bots/", "personal workspace", "bots.cmd",
    "-g|--global", "npm install -g --install-links", "npm uninstall -g herdr-bots", "--force",
    "herdr-bots-launcher.ps1", "runtime/bin/bots", "workspace selection",
  ]) {
    assert.ok(manual.includes(marker), `bots --skill missing ${marker}`);
  }
  for (const forbidden of [
    "install.sh", "install.mjs", "bots uninstall -g", "HERDR_BOTS_BIN_DIR",
    "official installer", "the installer", "安装脚本",
  ]) {
    assert.ok(!manual.includes(forbidden), `bots --skill still contains removed ${forbidden}`);
  }
  const setupGuide = readFileSync(join(skill, "references", "install-and-setup.md"), "utf8");
  for (const marker of [
    "zero project install", "npm install -g --install-links", "npm uninstall -g herdr-bots", "npm prefix -g",
    "node_modules/herdr-bots", "EEXIST", "--force", "npm pack", ".herdr-bots/bin/bots", "migration",
    "caller’s cwd", "skipped", "shared-bot writes", "herdr-bots-launcher.ps1", "code-page-independent", "runtime/bin/bots",
  ]) {
    assert.ok(setupGuide.toLowerCase().includes(marker.toLowerCase()), `setup guide missing ${marker}`);
  }
  const readmeZh = readFileSync(join(PACKAGE_ROOT, "README.md"), "utf8");
  const readmeEn = readFileSync(join(PACKAGE_ROOT, "README.en.md"), "utf8");
  for (const marker of [
    "node .agents/skills/herdr-bots/scripts/bots.mjs", "npm install -g --install-links", "npm uninstall -g herdr-bots",
    "~/.herdr-bots", "-g", "--global", "bots.cmd", "herdr-bots-launcher.ps1", "不要手写启动器",
  ]) {
    assert.ok(readmeZh.includes(marker), `README.md missing ${marker}`);
  }
  for (const marker of [
    "node .agents/skills/herdr-bots/scripts/bots.mjs", "npm install -g --install-links", "npm uninstall -g herdr-bots",
    "~/.herdr-bots", "-g", "--global", "bots.cmd", "herdr-bots-launcher.ps1", "do not hand-write launchers",
  ]) {
    assert.ok(readmeEn.includes(marker), `README.en.md missing ${marker}`);
  }
  for (const text of [readmeZh, readmeEn]) {
    for (const forbidden of [
      "install.sh", "install.mjs", "bots uninstall -g", "herdr-bots-install", "HERDR_BOTS_BIN_DIR",
      "安装脚本", "the installer", "official installer",
    ]) {
      assert.ok(!text.includes(forbidden), `README still contains removed ${forbidden}`);
    }
  }
  for (const [text, marker] of [
    [readmeZh, "个人工作区位于"], [readmeEn, "The personal workspace lives at"],
  ] as const) {
    assert.equal(text.split(marker).length - 1, 1, `README repeats the personal workspace paragraph: ${marker}`);
  }
  const authoring = readFileSync(join(skill, "references", "authoring-bots.md"), "utf8");
  for (const forbidden of ["Optional project CLI link", "bin/bots"]) {
    assert.ok(!authoring.includes(forbidden), `authoring-bots.md still contains removed ${forbidden}`);
  }
  const agents = readFileSync(join(PACKAGE_ROOT, "AGENTS.md"), "utf8");
  for (const marker of [
    "skills/herdr-bots/scripts/bots.mjs", "skills/herdr-bots/package.json", "src/runner/launchers.ts",
    "src/workspace/", "src/config/", "src/runner/", "src/board/", "test/backend-architecture.test.ts",
    "test/skill-package.test.ts", "test/windows-regression.mjs", "个人工作区", "herdr-bots-launcher.ps1",
  ]) {
    assert.ok(agents.includes(marker), `AGENTS.md missing ${marker}`);
  }
  for (const forbidden of ["scripts/install.sh", "scripts/install.mjs", "global-install.test.ts", "global-install.ts"]) {
    assert.ok(!agents.includes(forbidden), `AGENTS.md still contains removed ${forbidden}`);
  }
  const paradigm = readFileSync(join(PACKAGE_ROOT, "docs", "PARADIGM.md"), "utf8");
  for (const marker of [
    "personal workspace", "project workspace", "npm install -g --install-links", "bots.cmd",
    "herdr-bots-launcher.ps1", "runtime shim", "direct Node",
  ]) {
    assert.ok(paradigm.includes(marker), `PARADIGM.md missing ${marker}`);
  }
  assert.equal(
    readFileSync(join(skill, "scripts", "assets", "bots-cli", "SKILL.md"), "utf8"),
    readFileSync(join(PACKAGE_ROOT, "assets", "bots-cli", "SKILL.md"), "utf8"),
  );
  assert.equal(existsSync(join(skill, "package.json")), true);
  assert.equal(existsSync(join(skill, "scripts", "install.mjs")), false);
  assert.equal(existsSync(join(skill, "scripts", "install.sh")), false);
});

test("skill frontmatter descriptions, session rules and templates surface board/ask triggers with delegation boundaries", () => {
  const skill = join(PACKAGE_ROOT, "skills", "herdr-bots");
  for (const file of [
    join(skill, "SKILL.md"),
    join(PACKAGE_ROOT, "assets", "bots-cli", "SKILL.md"),
    join(skill, "scripts", "assets", "bots-cli", "SKILL.md"),
  ]) {
    const text = readFileSync(file, "utf8");
    const descMatch = text.match(/^---\n[\s\S]*?^description:\s*(.+)$/m);
    assert.ok(descMatch, `${file} missing frontmatter description`);
    assert.match(descMatch[1], /\bboard\b/i, `${file} description missing board trigger`);
    assert.match(descMatch[1], /\bbots ask\b/i, `${file} description missing bots ask trigger`);
  }
  const sessionRules = readFileSync(join(PACKAGE_ROOT, "assets", "session-rules.md"), "utf8");
  for (const marker of ["bots ask", "[BOARD_REPLY]", "bots inbox", "[BLOCKED]"]) {
    assert.ok(sessionRules.includes(marker), `session-rules.md missing ${marker}`);
  }
  for (const template of ["console", "coordinator"]) {
    const text = readFileSync(join(PACKAGE_ROOT, "assets", "templates", template, "AGENTS.md"), "utf8");
    for (const marker of ["bots ask", "[BOARD_REPLY]", "bots inbox"]) {
      assert.ok(text.includes(marker), `templates/${template}/AGENTS.md missing ${marker}`);
    }
  }
});
