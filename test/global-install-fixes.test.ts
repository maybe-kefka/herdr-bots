import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, realpathSync, rmSync,
  statSync, symlinkSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { PACKAGE_ROOT } from "../dist/core/paths.js";
import * as installCore from "../dist/core/global-install.js";

const sourceSkill = join(PACKAGE_ROOT, "skills", "herdr-bots");

function sandbox(t: TestContext, userDirName = "user home") {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "hb-fix-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const user = join(root, userDirName);
  mkdirSync(user, { recursive: true });
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    HOME: user,
    USERPROFILE: user,
    PATH: [dirname(process.execPath), "/usr/bin", "/bin"].join(":"),
  };
  delete env.HERDR_BOTS_HOME;
  delete env.HERDR_BOTS_BIN_DIR;
  for (const key of Object.keys(env)) if (key.startsWith("BOTS_")) delete env[key];
  let seq = 0;
  function copySkill() {
    const dir = join(root, `skill source ${++seq}`, "herdr-bots");
    mkdirSync(dirname(dir), { recursive: true });
    cpSync(sourceSkill, dir, { recursive: true });
    for (const script of ["bots.mjs", "install.mjs"]) chmodSync(join(dir, "scripts", script), 0o755);
    return dir;
  }
  function node(skill: string, args: string[], options: { cwd?: string; env?: NodeJS.ProcessEnv } = {}) {
    return spawnSync(process.execPath, [join(skill, "scripts", "install.mjs"), ...args], {
      cwd: options.cwd ?? root, env: options.env ?? env, encoding: "utf8", timeout: 30000,
    });
  }
  const dataRoot = join(user, ".local", "share", "herdr-bots", "global");
  const manifestFile = join(dataRoot, "manifest.json");
  const bin = join(user, ".local", "bin");
  return { root, user, env, copySkill, node, dataRoot, manifestFile, bin };
}

test("global install hints execute with spaces and custom bin-dir on POSIX and Windows quoting", t => {
  const { root, env, copySkill, node, dataRoot, bin } = sandbox(t);
  const skill = copySkill();
  const custom = join(root, "custom bin with spaces");
  const installed = node(skill, ["--global", "--bin-dir", custom]);
  assert.equal(installed.status, 0, installed.stderr);
  const updateMatch = /^Update: (.+)$/m.exec(installed.stdout);
  const uninstallMatch = /^Uninstall: (.+)$/m.exec(installed.stdout);
  assert.ok(updateMatch, installed.stdout);
  assert.ok(uninstallMatch, installed.stdout);
  assert.match(updateMatch[1], /^node /);
  assert.match(uninstallMatch[1], /^node /);
  assert.ok(updateMatch[1].includes("--bin-dir"));
  assert.ok(uninstallMatch[1].includes("--bin-dir"));

  // The printed commands are directly executable in a shell with spaces in both paths.
  writeFileSync(join(skill, "SKILL.md"), "# Updated marker\n");
  const updated = spawnSync("sh", ["-c", updateMatch[1]], { cwd: root, env, encoding: "utf8", timeout: 30000 });
  assert.equal(updated.status, 0, updated.stderr);
  assert.equal(readFileSync(join(dataRoot, "SKILL.md"), "utf8"), "# Updated marker\n");
  const uninstalled = spawnSync("sh", ["-c", uninstallMatch[1]], { cwd: root, env, encoding: "utf8", timeout: 30000 });
  assert.equal(uninstalled.status, 0, uninstalled.stderr);
  assert.equal(existsSync(join(custom, "bots")), false);
  assert.equal(existsSync(join(dataRoot, "scripts", "bots.mjs")), false);
  assert.equal(existsSync(bin), false);

  const formatHints = (installCore as unknown as {
    formatGlobalInstallHints?: (options: { sourceSkillDir: string; binDir: string; platform?: NodeJS.Platform }) =>
      { update: string; uninstall: string };
  }).formatGlobalInstallHints;
  assert.equal(typeof formatHints, "function");
  const windows = formatHints!({
    sourceSkillDir: "C:\\Users\\Some User\\skill dir",
    binDir: "C:\\Tools\\bots bin",
    platform: "win32",
  });
  assert.equal(
    windows.update,
    'node "C:\\Users\\Some User\\skill dir\\scripts\\install.mjs" --global --bin-dir "C:\\Tools\\bots bin"'
  );
  assert.equal(
    windows.uninstall,
    'node "C:\\Users\\Some User\\skill dir\\scripts\\install.mjs" --uninstall --global --bin-dir "C:\\Tools\\bots bin"'
  );
  const posix = formatHints!({ sourceSkillDir: "/tmp/skill source", binDir: "/tmp/bin dir", platform: "linux" });
  assert.match(posix.update, /^node '/);
  assert.ok(posix.update.includes("'/tmp/skill source/scripts/install.mjs'"));
  assert.ok(posix.update.includes("--bin-dir '/tmp/bin dir'"));
});

test("foreign conflicts keep another bin record and give safe migration guidance", t => {
  const { root, copySkill, node, dataRoot, manifestFile, bin } = sandbox(t);
  const skill = copySkill();
  assert.equal(node(skill, ["--global"]).status, 0);
  const otherBin = join(root, "other bin");
  mkdirSync(otherBin);
  const foreign = join(otherBin, "bots");
  writeFileSync(foreign, "#!/bin/sh\necho foreign\n");
  const conflict = node(skill, ["--global", "--bin-dir", otherBin]);
  assert.equal(conflict.status, 1);
  assert.match(conflict.stderr, /Conflict/);
  assert.match(conflict.stderr, /Back up or move/i);
  assert.equal(readFileSync(foreign, "utf8"), "#!/bin/sh\necho foreign\n");
  const manifest = JSON.parse(readFileSync(manifestFile, "utf8"));
  assert.deepEqual(Object.keys(manifest.bins), [bin]);
  assert.equal(existsSync(join(otherBin, "bots.cmd")), false);

  const foreignUninstall = node(skill, ["--uninstall", "--global", "--bin-dir", otherBin]);
  assert.equal(foreignUninstall.status, 0, foreignUninstall.stderr);
  assert.match(foreignUninstall.stdout, /unrecognized|not recorded/i);
  assert.match(foreignUninstall.stdout, /Back up or remove|hand-written/i);
  assert.equal(readFileSync(foreign, "utf8"), "#!/bin/sh\necho foreign\n");
  assert.equal(existsSync(join(bin, "bots")), true);
  assert.equal(existsSync(join(dataRoot, "scripts", "bots.mjs")), true);
  assert.equal(existsSync(manifestFile), true);
});

test("project install conflicts do not chmod the source bundle or touch existing files", t => {
  const { root, env, copySkill, node } = sandbox(t);
  const skill = copySkill();
  const bundle = join(skill, "scripts", "bots.mjs");
  chmodSync(bundle, 0o644);
  const project = join(root, "conflicting project");
  const bin = join(project, ".herdr-bots", "bin");
  mkdirSync(bin, { recursive: true });
  const foreign = join(bin, "bots");
  writeFileSync(foreign, "foreign project launcher");
  const result = node(skill, ["--home", project]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Conflict/);
  assert.match(result.stderr, /Back up or move/i);
  assert.equal(statSync(bundle).mode & 0o777, 0o644);
  assert.equal(readFileSync(foreign, "utf8"), "foreign project launcher");
  assert.equal(existsSync(join(bin, ".herdr-bots-install.json")), false);

  // A post-preflight verification failure rolls back project launchers, manifest and bundle mode.
  const cleanProject = join(root, "clean project");
  mkdirSync(cleanProject);
  const installed = installCore.installProject({
    skillDir: skill, projectHome: cleanProject, env, platform: "linux", nodePath: process.execPath,
  });
  assert.equal(installed.launchers.length, 1);
  const stateBefore = readFileSync(join(cleanProject, ".herdr-bots", "bin", ".herdr-bots-install.json"), "utf8");
  const targetBefore = readlinkSync(join(cleanProject, ".herdr-bots", "bin", "bots"));
  const updatedSkill = copySkill();
  const updatedBundle = join(updatedSkill, "scripts", "bots.mjs");
  chmodSync(updatedBundle, 0o600);
  assert.throws(() => installCore.installProject({
    skillDir: updatedSkill, projectHome: cleanProject, env, platform: "linux",
    nodePath: join(root, "no such node"),
  }), /verify|ENOENT|no such file/i);
  assert.equal(readFileSync(join(cleanProject, ".herdr-bots", "bin", ".herdr-bots-install.json"), "utf8"), stateBefore);
  assert.equal(readlinkSync(join(cleanProject, ".herdr-bots", "bin", "bots")), targetBefore);
  assert.equal(statSync(updatedBundle).mode & 0o777, 0o600);
});

test("failed updates roll back managed files and allow a clean retry", t => {
  const { env, copySkill, node, dataRoot, manifestFile, bin } = sandbox(t);
  const skillA = copySkill();
  const originalSkill = readFileSync(join(skillA, "SKILL.md"), "utf8");
  const originalGuide = readFileSync(join(skillA, "references", "how-to-adapt-new-cli.md"), "utf8");
  const originalSession = readFileSync(join(skillA, "scripts/assets/session-rules.md"), "utf8");
  assert.equal(node(skillA, ["--global"]).status, 0);
  const skillB = copySkill();
  writeFileSync(join(skillB, "SKILL.md"), `${originalSkill}\nnew version marker\n`);
  writeFileSync(join(skillB, "references", "how-to-adapt-new-cli.md"), `${originalGuide}\nnew guide marker\n`);
  writeFileSync(join(skillB, "scripts/assets/session-rules.md"), `${originalSession}\nnew session marker\n`);
  const lockedDir = join(dataRoot, "scripts", "assets", "templates", "console");
  chmodSync(lockedDir, 0o555);
  try {
    const failed = node(skillB, ["--global"]);
    assert.equal(failed.status, 1);
    assert.match(failed.stderr, /EACCES|permission denied/i);
    const manifest = JSON.parse(readFileSync(manifestFile, "utf8"));
    assert.equal(manifest.sourceSkillDir, skillA);
    assert.equal(readFileSync(join(dataRoot, "SKILL.md"), "utf8"), originalSkill);
    assert.equal(readFileSync(join(dataRoot, "references", "how-to-adapt-new-cli.md"), "utf8"), originalGuide);
    assert.equal(readFileSync(join(dataRoot, "scripts/assets/session-rules.md"), "utf8"), originalSession);
    const launcher = spawnSync(join(bin, "bots"), ["--version"], { env, encoding: "utf8" });
    assert.equal(launcher.status, 0, launcher.stderr);
  } finally {
    chmodSync(lockedDir, 0o755);
  }
  const retry = node(skillB, ["--global"]);
  assert.equal(retry.status, 0, retry.stderr);
  assert.equal(JSON.parse(readFileSync(manifestFile, "utf8")).sourceSkillDir, skillB);
  assert.equal(readFileSync(join(dataRoot, "SKILL.md"), "utf8"), `${originalSkill}\nnew version marker\n`);
});

test("multi-entry install/update verification failures and uninstall failures roll back consistently", t => {
  const formatHints = installCore as unknown as {
    installGlobal: typeof import("../dist/core/global-install.js").installGlobal;
    uninstallGlobal: typeof import("../dist/core/global-install.js").uninstallGlobal;
  };
  const { root, env, copySkill, user } = sandbox(t);
  const skillA = copySkill();
  const skillB = copySkill();
  const originalSkill = readFileSync(join(skillA, "SKILL.md"), "utf8");
  writeFileSync(join(skillB, "SKILL.md"), `${originalSkill}\nnew version\n`);
  const winBin = join(root, "win bin with spaces");
  mkdirSync(winBin, { recursive: true });
  const nodeA = join(root, "node a", "node");
  const nodeMissing = join(root, "missing node", "node");
  mkdirSync(dirname(nodeA), { recursive: true });
  symlinkSync(process.execPath, nodeA);

  const first = formatHints.installGlobal({
    skillDir: skillA, version: "0.1.0", binDir: winBin, env, platform: "win32", nodePath: nodeA,
  });
  const dataRoot = join(user, "AppData", "Local", "herdr-bots", "global");
  const manifestFile = join(dataRoot, "manifest.json");
  const originalBots = readFileSync(join(winBin, "bots"), "utf8");
  assert.equal(first.launchers.length, 2);

  // Post-write verification failure rolls back both launchers, copied files and the manifest.
  assert.throws(() => formatHints.installGlobal({
    skillDir: skillB, version: "0.1.0", binDir: winBin, env, platform: "win32", nodePath: nodeMissing,
  }), /verify|ENOENT|no such file/i);
  assert.equal(JSON.parse(readFileSync(manifestFile, "utf8")).sourceSkillDir, skillA);
  assert.equal(readFileSync(join(dataRoot, "SKILL.md"), "utf8"), originalSkill);
  assert.equal(readFileSync(join(winBin, "bots"), "utf8"), originalBots);
  assert.equal(existsSync(join(winBin, "bots.cmd")), true);

  // Fresh multi-entry install failure removes both launchers/assets and can be retried.
  const { env: env2, copySkill: copySkill2, user: user2 } = (() => {
    const user2 = join(root, "user two");
    mkdirSync(user2, { recursive: true });
    return {
      user: user2,
      env: { ...env, HOME: user2, USERPROFILE: user2 },
      copySkill: copySkill,
    };
  })();
  const freshBin = join(root, "fresh win bin");
  assert.throws(() => formatHints.installGlobal({
    skillDir: copySkill2(), version: "0.1.0", binDir: freshBin, env: env2, platform: "win32", nodePath: nodeMissing,
  }), /verify|ENOENT|no such file/i);
  assert.equal(existsSync(join(freshBin, "bots")), false);
  assert.equal(existsSync(join(freshBin, "bots.cmd")), false);
  assert.equal(existsSync(join(user2, "AppData", "Local", "herdr-bots", "global", "manifest.json")), false);
  const freshRetry = formatHints.installGlobal({
    skillDir: skillA, version: "0.1.0", binDir: freshBin, env: env2, platform: "win32", nodePath: nodeA,
  });
  assert.equal(freshRetry.launchers.length, 2);

  // Mid-deletion failure restores both launchers and every managed file before retry.
  const lockedDir = join(dataRoot, "scripts", "assets", "templates", "coordinator");
  chmodSync(lockedDir, 0o555);
  try {
    assert.throws(() => formatHints.uninstallGlobal({
      binDir: winBin, env, platform: "win32",
    }), /EACCES|permission denied/i);
    assert.equal(existsSync(join(winBin, "bots")), true);
    assert.equal(existsSync(join(winBin, "bots.cmd")), true);
    assert.equal(existsSync(manifestFile), true);
    assert.equal(readFileSync(join(dataRoot, "SKILL.md"), "utf8"), originalSkill);
    assert.equal(existsSync(join(dataRoot, "scripts", "bots.mjs")), true);
    const launcher = spawnSync(join(winBin, "bots"), ["--version"], { env, encoding: "utf8" });
    assert.equal(launcher.status, 0, launcher.stderr);
  } finally {
    chmodSync(lockedDir, 0o755);
  }
  const removed = formatHints.uninstallGlobal({ binDir: winBin, env, platform: "win32" });
  assert.equal(removed.status, "removed");
  assert.equal(existsSync(join(winBin, "bots")), false);
  assert.equal(existsSync(join(winBin, "bots.cmd")), false);
  assert.equal(existsSync(manifestFile), false);
  assert.equal(lstatSync(winBin).isDirectory(), true);
});
