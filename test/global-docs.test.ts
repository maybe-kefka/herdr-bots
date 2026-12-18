import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createProgram } from "../dist/cli.js";
import { PACKAGE_ROOT } from "../dist/core/paths.js";
import { BOTS_SKILL_MANUAL } from "../dist/core/skill-manual.js";

function optionFlags(cmd: { options: Array<{ short?: string; long?: string }> }): Set<string> {
  return new Set(cmd.options.flatMap(option => [option.short, option.long].filter((v): v is string => Boolean(v))));
}

test("every home-capable command supports -g/--global and uninstall is exposed", () => {
  const program = createProgram();
  let homeCommands = 0;
  function visit(command: any) {
    const flags = optionFlags(command);
    if (flags.has("--home")) {
      homeCommands += 1;
      assert.ok(flags.has("-g") && flags.has("--global"), `${command.name()} exposes --home without -g/--global`);
    }
    if (command.name() === "uninstall") {
      assert.ok(flags.has("-g") && flags.has("--global"));
      assert.ok(flags.has("--bin-dir"));
    }
    for (const child of command.commands) visit(child);
  }
  visit(program);
  assert.ok(homeCommands >= 15, `expected home-capable commands, got ${homeCommands}`);
  const help = spawnSync(process.execPath, [join(PACKAGE_ROOT, "bin", "bots.js"), "--help"], { encoding: "utf8" });
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /uninstall/);
});

test("manual, Skill docs, bilingual README and parity docs explain entry, personal and project workspaces", () => {
  const skill = join(PACKAGE_ROOT, "skills", "herdr-bots");
  for (const file of [
    join(skill, "SKILL.md"),
    join(skill, "references", "install-and-setup.md"),
    join(skill, "scripts", "assets", "bots-cli", "SKILL.md"),
  ]) {
    const text = readFileSync(file, "utf8");
    for (const marker of ["-g/--global", "~/.herdr-bots", "install.mjs", "bots.cmd", "uninstall"]) {
      assert.ok(text.includes(marker), `${file} missing ${marker}`);
    }
  }
  for (const file of [
    join(skill, "SKILL.md"),
    join(skill, "references", "install-and-setup.md"),
    join(skill, "scripts", "assets", "bots-cli", "SKILL.md"),
  ]) {
    const text = readFileSync(file, "utf8");
    for (const marker of ["herdr-bots-launcher.ps1", "code-page", "console"]) {
      assert.ok(text.includes(marker), `${file} missing ${marker}`);
    }
  }
  const manual = BOTS_SKILL_MANUAL;
  for (const marker of [
    "bots uninstall -g", "install.mjs", "~/.herdr-bots/", "personal workspace", "bots.cmd",
    "do not hand-write launchers", "-g|--global", "HERDR_BOTS_BIN_DIR", "herdr-bots-launcher.ps1", "%%",
  ]) {
    assert.ok(manual.includes(marker), `bots --skill missing ${marker}`);
  }
  const setupGuide = readFileSync(join(skill, "references", "install-and-setup.md"), "utf8");
  for (const marker of [
    "--uninstall", "manifest.json", "Modified", "modified", "hand-written", "rerun",
    "caller’s cwd", "skipped", "shared-bot writes", "herdr-bots-launcher.ps1", "code-page independent",
    "Update (cmd)", "Update (.cmd file)", "Update (PowerShell)", "%%", "active code page",
  ]) {
    assert.ok(setupGuide.toLowerCase().includes(marker.toLowerCase()), `setup guide missing ${marker}`);
  }
  const readmeZh = readFileSync(join(PACKAGE_ROOT, "README.md"), "utf8");
  const readmeEn = readFileSync(join(PACKAGE_ROOT, "README.en.md"), "utf8");
  for (const marker of ["bots uninstall -g", "install.mjs", "bots.cmd", "~/.herdr-bots", "-g", "--global", "不要手写启动器", "herdr-bots-launcher.ps1", "%%"]) {
    assert.ok(readmeZh.includes(marker), `README.md missing ${marker}`);
  }
  for (const marker of ["bots uninstall -g", "install.mjs", "bots.cmd", "~/.herdr-bots", "-g", "--global", "do not hand-write launchers", "herdr-bots-launcher.ps1", "%%"]) {
    assert.ok(readmeEn.includes(marker), `README.en.md missing ${marker}`);
  }
  const agents = readFileSync(join(PACKAGE_ROOT, "AGENTS.md"), "utf8");
  for (const marker of ["scripts/install.mjs", "global-install.test.ts", "个人工作区", "herdr-bots-launcher.ps1"]) {
    assert.ok(agents.includes(marker), `AGENTS.md missing ${marker}`);
  }
  const paradigm = readFileSync(join(PACKAGE_ROOT, "docs", "PARADIGM.md"), "utf8");
  for (const marker of ["global executable entry", "personal workspace", "project workspace", "bots.cmd", "herdr-bots-launcher.ps1"]) {
    assert.ok(paradigm.includes(marker), `PARADIGM.md missing ${marker}`);
  }
  assert.equal(
    readFileSync(join(skill, "scripts", "assets", "bots-cli", "SKILL.md"), "utf8"),
    readFileSync(join(PACKAGE_ROOT, "assets", "bots-cli", "SKILL.md"), "utf8"),
  );
  assert.equal(existsSync(join(skill, "scripts", "install.mjs")), true);
});
