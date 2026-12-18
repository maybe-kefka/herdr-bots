import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, realpathSync,
  rmSync, symlinkSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { PACKAGE_ROOT } from "../dist/core/paths.js";
import { installGlobal, installProject, uninstallGlobal, uninstallProject } from "../dist/core/global-install.js";

const sourceSkill = join(PACKAGE_ROOT, "skills", "herdr-bots");

function sandbox(t: TestContext) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "hb-global-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const user = join(root, "user home");
  const bin = join(user, ".local", "bin");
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
  const dataRoot = join(user, ".local", "share", "herdr-bots", "global");
  const manifestFile = join(dataRoot, "manifest.json");
  let seq = 0;
  function copySkill(parent = root) {
    const dir = join(parent, `skill source ${++seq}`, "herdr-bots");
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
  function bash(skill: string, args: string[], options: { cwd?: string; env?: NodeJS.ProcessEnv } = {}) {
    return spawnSync("bash", [join(skill, "scripts", "install.sh"), ...args], {
      cwd: options.cwd ?? root, env: options.env ?? env, encoding: "utf8", timeout: 30000,
    });
  }
  function runBin(path: string, args: string[], options: { cwd?: string; env?: NodeJS.ProcessEnv } = {}) {
    return spawnSync(path, args, {
      cwd: options.cwd ?? root, env: options.env ?? env, encoding: "utf8", timeout: 30000,
    });
  }
  function manifest() {
    return JSON.parse(readFileSync(manifestFile, "utf8"));
  }
  return { root, user, bin, env, dataRoot, manifestFile, copySkill, node, bash, runBin, manifest };
}

test("project and global Node installers preserve logical path scope and compatible options", t => {
  const { root, user, env, copySkill, node, bash, runBin } = sandbox(t);
  const skill = copySkill();
  // Logical path through a symlink stays project-local.
  const project = join(root, "project with spaces");
  mkdirSync(join(project, ".agents", "skills"), { recursive: true });
  symlinkSync(skill, join(project, ".agents", "skills", "herdr-bots"));
  const logical = join(project, ".agents", "skills", "herdr-bots");
  const localRes = node(logical, [], { cwd: root });
  assert.equal(localRes.status, 0, localRes.stderr);
  assert.match(localRes.stdout, /\.\/\.herdr-bots\/bin\/bots setup/);
  assert.match(localRes.stdout, /--global/);
  const localBin = join(project, ".herdr-bots", "bin", "bots");
  assert.equal(lstatSync(localBin).isSymbolicLink(), true);
  assert.equal(readlinkSync(localBin), join(logical, "scripts", "bots.mjs"));
  assert.equal(existsSync(join(user, ".local", "bin", "bots")), false);

  // User skill locations default to global scope.
  const userSkill = join(user, ".claude", "skills", "herdr-bots");
  mkdirSync(dirname(userSkill), { recursive: true });
  cpSync(skill, userSkill, { recursive: true });
  const userRes = bash(userSkill, []);
  assert.equal(userRes.status, 0, userRes.stderr);
  assert.match(userRes.stdout, /Installed bots/);
  assert.match(userRes.stdout, new RegExp(userSkill.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.match(userRes.stdout, /Update|update/);
  const globalLauncher = join(user, ".local", "bin", "bots");
  assert.equal(lstatSync(globalLauncher).isFile(), true);
  assert.equal(existsSync(join(user, ".local", "bin", "bots.cmd")), false);
  assert.equal(runBin(globalLauncher, ["--version"]).status, 0);

  // Options and overrides remain compatible.
  const custom = join(root, "custom bin with spaces");
  const globalRes = node(skill, ["--global", "--bin-dir", custom]);
  assert.equal(globalRes.status, 0, globalRes.stderr);
  assert.match(globalRes.stdout, /--bin-dir/);
  assert.ok(globalRes.stdout.includes(custom));
  assert.equal(existsSync(join(custom, "bots")), true);
  const envBin = join(root, "env bin");
  const envRes = node(skill, ["--global"], { env: { ...env, HERDR_BOTS_BIN_DIR: envBin } });
  assert.equal(envRes.status, 0, envRes.stderr);
  assert.equal(existsSync(join(envBin, "bots")), true);
  const projectBin = join(root, "project bin");
  const projectRes = node(skill, ["--home", join(root, "other project"), "--bin-dir", projectBin]);
  assert.equal(projectRes.status, 0, projectRes.stderr);
  assert.equal(lstatSync(join(projectBin, "bots")).isSymbolicLink(), true);
  const conflict = node(skill, ["--home", join(root, "other project"), "--global"]);
  assert.equal(conflict.status, 1);
  assert.match(conflict.stderr, /choose either --home or --global/i);
});

test("global install copies a self-contained CLI that survives source deletion and updates repeatably", t => {
  const { root, user, bin, env, dataRoot, manifestFile, copySkill, node, runBin, manifest } = sandbox(t);
  const first = copySkill();
  const installed = node(first, ["--global"]);
  assert.equal(installed.status, 0, installed.stderr);
  assert.match(installed.stdout, new RegExp(first.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.match(installed.stdout, /Uninstall|uninstall/);
  const launcher = join(bin, "bots");
  const initial = runBin(launcher, ["--version"]);
  assert.equal(initial.status, 0, initial.stderr);
  const version = initial.stdout.trim();
  assert.match(version, /^\d+\.\d+\.\d+$/);
  assert.equal(existsSync(manifestFile), true);
  assert.equal(manifest().sourceSkillDir, first);
  const cliPath = join(dataRoot, "scripts", "bots.mjs");
  assert.equal(existsSync(cliPath), true);
  assert.equal(existsSync(join(dataRoot, "references", "how-to-adapt-new-cli.md")), true);
  assert.equal(existsSync(join(dataRoot, "scripts", "adapters", "pi.mjs")), true);
  assert.equal(existsSync(join(dataRoot, "scripts", "assets", "session-rules.md")), true);
  const firstHash = manifest().files["scripts/assets/config.example.jsonc"];

  // Removing the temporary source must not break the installed entry.
  rmSync(first, { recursive: true, force: true });
  const afterDelete = runBin(launcher, ["--version"]);
  assert.equal(afterDelete.status, 0, afterDelete.stderr);
  assert.equal(afterDelete.stdout.trim(), version);
  // The installed CLI can still initialize a workspace in an unrelated directory.
  const workspace = join(root, "detached project");
  mkdirSync(workspace);
  const setup = runBin(launcher, ["setup", "--json"], { cwd: workspace });
  assert.equal(setup.status, 0, setup.stderr);
  assert.equal(existsSync(join(workspace, ".herdr-bots", "config.local.jsonc")), true);

  // Re-installing from an updated skill replaces managed files and source metadata.
  const second = copySkill();
  writeFileSync(join(second, "scripts", "assets", "config.example.jsonc"), "// updated example\n");
  writeFileSync(join(second, "references", "extra-guide.md"), "# Extra\n");
  const updated = node(second, ["--global"]);
  assert.equal(updated.status, 0, updated.stderr);
  assert.equal(manifest().sourceSkillDir, second);
  assert.notEqual(manifest().files["scripts/assets/config.example.jsonc"], firstHash);
  assert.equal(readFileSync(join(dataRoot, "scripts", "assets", "config.example.jsonc"), "utf8"), "// updated example\n");
  assert.equal(existsSync(join(dataRoot, "references", "extra-guide.md")), true);
  assert.equal(runBin(launcher, ["--version"]).status, 0);
  const repeat = node(second, ["--global"]);
  assert.equal(repeat.status, 0, repeat.stderr);
  assert.equal(manifest().sourceSkillDir, second);
  assert.equal(runBin(launcher, ["--version"]).stdout.trim(), version);
  // User-level scope never creates or edits a personal workspace.
  assert.equal(existsSync(join(user, ".herdr-bots")), false);
});

test("installer conflicts fail closed and explain safe migration", t => {
  const { root, user, env, dataRoot, copySkill, node, bash } = sandbox(t);
  const skill = copySkill();
  const bin = join(root, "conflict bin");
  mkdirSync(bin);
  const foreign = join(bin, "bots");
  writeFileSync(foreign, "#!/bin/sh\necho user launcher\n");
  const res = node(skill, ["--global", "--bin-dir", bin]);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /conflict|conflict/i);
  assert.match(res.stderr, /backup|back up|inspect/i);
  assert.equal(readFileSync(foreign, "utf8"), "#!/bin/sh\necho user launcher\n");
  assert.equal(existsSync(dataRoot), false);
  assert.equal(existsSync(join(user, ".herdr-bots")), false);
  // The same failure happens through the Bash entrypoint and leaves no partial state.
  const bashRes = bash(skill, ["--global", "--bin-dir", bin]);
  assert.equal(bashRes.status, 1);
  assert.equal(readFileSync(foreign, "utf8"), "#!/bin/sh\necho user launcher\n");
  assert.equal(existsSync(dataRoot), false);
});

test("global install migrates known old official symlinks and protects foreign links", t => {
  const { root, env, copySkill, node, runBin } = sandbox(t);
  const skill = copySkill();
  const bin = join(root, "old bin");
  mkdirSync(bin);
  const oldTarget = join(skill, "scripts", "bots.mjs");
  symlinkSync(oldTarget, join(bin, "bots"));
  const res = node(skill, ["--global", "--bin-dir", bin]);
  assert.equal(res.status, 0, res.stderr);
  assert.equal(lstatSync(join(bin, "bots")).isFile(), true);
  assert.equal(existsSync(oldTarget), true);
  assert.equal(runBin(join(bin, "bots"), ["--version"], { env }).status, 0);

  const foreignBin = join(root, "foreign link bin");
  mkdirSync(foreignBin);
  const target = join(root, "elsewhere", "bots.mjs");
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, "console.log('foreign')\n");
  symlinkSync(target, join(foreignBin, "bots"));
  const blocked = node(skill, ["--global", "--bin-dir", foreignBin]);
  assert.equal(blocked.status, 1);
  assert.equal(readlinkSync(join(foreignBin, "bots")), target);
});

test("Windows install creates bots and bots.cmd pointing to the same copied CLI", t => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "hb-win-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const user = join(root, "win user");
  const bin = join(root, "Program Files", "bots bin");
  mkdirSync(user, { recursive: true });
  mkdirSync(dirname(bin), { recursive: true });
  cpSync(sourceSkill, join(root, "win source", "herdr-bots"), { recursive: true });
  const skill = join(root, "win source", "herdr-bots");
  const env = { ...process.env, HOME: user, USERPROFILE: user };
  delete env.HERDR_BOTS_BIN_DIR;
  const result = installGlobal({
    skillDir: skill, version: "0.1.0", binDir: bin, env, platform: "win32", nodePath: process.execPath,
  });
  const cliPath = join(user, "AppData", "Local", "herdr-bots", "global", "scripts", "bots.mjs");
  assert.equal(result.cliPath, cliPath);
  assert.deepEqual(result.launchers.map(p => p.slice(bin.length + 1)).sort(), ["bots", "bots.cmd"]);
  const bots = readFileSync(join(bin, "bots"), "utf8");
  const cmd = readFileSync(join(bin, "bots.cmd"), "utf8");
  const helper = readFileSync(join(bin, "herdr-bots-launcher.ps1"), "utf8");
  assert.ok(bots.includes(cliPath));
  assert.ok(bots.includes(process.execPath));
  assert.match(cmd, /^[\x00-\x7F]*$/);
  assert.match(cmd, /\r\n/);
  assert.ok(cmd.includes("herdr-bots-launcher.ps1"));
  assert.ok(cmd.includes("%* & exit /b"));
  assert.ok(helper.includes(Buffer.from(cliPath, "utf8").toString("base64")));
  assert.ok(helper.includes(Buffer.from(process.execPath, "utf8").toString("base64")));
  assert.equal(existsSync(join(user, "AppData", "Local", "herdr-bots", "global", "manifest.json")), true);

  const blockedBin = join(root, "win partial");
  mkdirSync(blockedBin);
  writeFileSync(join(blockedBin, "bots.cmd"), "foreign");
  assert.throws(
    () => installGlobal({
      skillDir: skill, version: "0.1.0", binDir: blockedBin, env, platform: "win32", nodePath: process.execPath,
    }),
    /conflict|Conflict/
  );
  assert.equal(existsSync(join(blockedBin, "bots")), false);
  assert.equal(readFileSync(join(blockedBin, "bots.cmd"), "utf8"), "foreign");

  const uninstalled = uninstallGlobal({ binDir: bin, env, platform: "win32" });
  assert.equal(uninstalled.status, "removed");
  assert.equal(existsSync(join(bin, "bots")), false);
  assert.equal(existsSync(join(bin, "bots.cmd")), false);
  assert.equal(existsSync(join(bin, "herdr-bots-launcher.ps1")), false);
  assert.equal(existsSync(join(user, "AppData", "Local", "herdr-bots", "global")), false);
});

test("uninstall removes only verified global entries and dedicated assets", t => {
  const { root, user, bin, env, dataRoot, manifestFile, copySkill, node, runBin, manifest } = sandbox(t);
  const skill = copySkill();
  const install = node(skill, ["--global"]);
  assert.equal(install.status, 0, install.stderr);
  const personal = join(user, ".herdr-bots");
  mkdirSync(join(personal, "bots.local", "helper"), { recursive: true });
  writeFileSync(join(personal, "config.local.jsonc"), "{ // user config\n }");
  writeFileSync(join(personal, "bots.local", "helper", "AGENTS.local.md"), "private memory\n");
  const sourceBefore = readFileSync(join(skill, "scripts", "bots.mjs"), "utf8");
  // Unmanaged extra files under the install root are preserved.
  writeFileSync(join(dataRoot, "keep-me.txt"), "keep");
  const uninstall = runBin(join(bin, "bots"), ["uninstall", "-g"]);
  assert.equal(uninstall.status, 0, uninstall.stderr);
  assert.equal(existsSync(join(bin, "bots")), false);
  assert.equal(existsSync(join(dataRoot, "scripts", "bots.mjs")), false);
  assert.equal(existsSync(manifestFile), false);
  assert.equal(readFileSync(join(dataRoot, "keep-me.txt"), "utf8"), "keep");
  assert.equal(readFileSync(join(personal, "config.local.jsonc"), "utf8"), "{ // user config\n }");
  assert.equal(readFileSync(join(personal, "bots.local", "helper", "AGENTS.local.md"), "utf8"), "private memory\n");
  assert.equal(readFileSync(join(skill, "scripts", "bots.mjs"), "utf8"), sourceBefore);

  // Second uninstall is idempotent and reports nothing owned.
  const again = runBin(join(skill, "scripts", "bots.mjs"), ["uninstall", "--global"], { env });
  assert.equal(again.status, 0, again.stderr);
  assert.match(again.stdout, /No owned|Nothing|No global/i);

  // Installer uninstall also honours --bin-dir and HERDR_BOTS_BIN_DIR.
  rmSync(join(dataRoot, "keep-me.txt"));
  const custom = join(root, "custom uninstall bin");
  const installed = node(skill, ["--global", "--bin-dir", custom]);
  assert.equal(installed.status, 0, installed.stderr);
  const manifestData = manifest();
  assert.ok(Object.hasOwn(manifestData.bins, custom));
  const viaInstaller = node(skill, ["--uninstall", "--global", "--bin-dir", custom]);
  assert.equal(viaInstaller.status, 0, viaInstaller.stderr);
  assert.equal(existsSync(join(custom, "bots")), false);
  assert.equal(existsSync(join(dataRoot, "scripts", "bots.mjs")), false);
  // Env destination works as well, including installer scope auto-detection.
  const envBin = join(root, "env uninstall bin");
  const installEnv = node(skill, ["--global"], { env: { ...env, HERDR_BOTS_BIN_DIR: envBin } });
  assert.equal(installEnv.status, 0, installEnv.stderr);
  const uninstallEnv = node(skill, ["--uninstall"], { env: { ...env, HERDR_BOTS_BIN_DIR: envBin } });
  assert.equal(uninstallEnv.status, 0, uninstallEnv.stderr);
  assert.equal(existsSync(join(envBin, "bots")), false);
  assert.equal(existsSync(join(dataRoot, "scripts", "bots.mjs")), false);
});

test("uninstall refuses modified or foreign targets without partial deletion", t => {
  const { root, bin, env, dataRoot, manifestFile, copySkill, node, runBin } = sandbox(t);
  const skill = copySkill();
  const install = node(skill, ["--global"]);
  assert.equal(install.status, 0, install.stderr);
  const launcher = join(bin, "bots");
  const originalLauncher = readFileSync(launcher, "utf8");
  writeFileSync(launcher, `${originalLauncher}# user edit\n`);
  const modified = runBin(launcher, ["--version"], { env });
  assert.equal(modified.status, 0);
  const updateRefused = node(skill, ["--global"]);
  assert.equal(updateRefused.status, 1);
  assert.match(updateRefused.stderr, /modified|conflict/i);
  assert.equal(readFileSync(launcher, "utf8"), `${originalLauncher}# user edit\n`);
  const refused = node(skill, ["--uninstall", "--global"]);
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /modified|protected|conflict/i);
  assert.match(refused.stderr, new RegExp(launcher.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.equal(readFileSync(launcher, "utf8"), `${originalLauncher}# user edit\n`);
  assert.equal(existsSync(join(dataRoot, "scripts", "bots.mjs")), true);
  assert.equal(existsSync(manifestFile), true);

  // Restore launcher, modify a managed asset instead; preflight still removes nothing.
  writeFileSync(launcher, originalLauncher);
  const asset = join(dataRoot, "scripts", "assets", "session-rules.md");
  const originalAsset = readFileSync(asset, "utf8");
  writeFileSync(asset, `${originalAsset}\nuser change\n`);
  const assetRefused = node(skill, ["--uninstall", "--global"]);
  assert.equal(assetRefused.status, 1);
  assert.match(assetRefused.stderr, /modified|protected|conflict/i);
  assert.equal(existsSync(launcher), true);
  assert.equal(readFileSync(asset, "utf8"), `${originalAsset}\nuser change\n`);
  assert.equal(existsSync(join(dataRoot, "scripts", "bots.mjs")), true);

  // Restore asset, then remove the launcher to simulate an already-missing target.
  writeFileSync(asset, originalAsset);
  rmSync(launcher);
  const missing = node(skill, ["--uninstall", "--global"]);
  assert.equal(missing.status, 0, missing.stderr);
  assert.equal(existsSync(join(dataRoot, "scripts", "bots.mjs")), false);
  assert.equal(existsSync(manifestFile), false);

  // Foreign same-name files are never removed without a matching manifest.
  const foreignBin = join(root, "foreign bin");
  mkdirSync(foreignBin);
  const foreignFile = join(foreignBin, "bots");
  writeFileSync(foreignFile, "foreign launcher");
  const noManifest = node(skill, ["--uninstall", "--global", "--bin-dir", foreignBin]);
  assert.equal(noManifest.status, 0, noManifest.stderr);
  assert.match(noManifest.stdout, /Left unrecognized|untouched/);
  assert.equal(readFileSync(foreignFile, "utf8"), "foreign launcher");
});

test("uninstaller recognizes old official links without touching their skill target", t => {
  const { root, copySkill, node } = sandbox(t);
  const skill = copySkill();
  const other = copySkill();
  const bin = join(root, "legacy bin");
  mkdirSync(bin);
  const target = join(other, "scripts", "bots.mjs");
  symlinkSync(target, join(bin, "bots"));
  const result = node(skill, ["--uninstall", "--global", "--bin-dir", bin]);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(existsSync(join(bin, "bots")), false);
  assert.equal(existsSync(target), true);
});

test("bots uninstall requires an explicit global scope and supports --bin-dir", t => {
  const { root, bin, copySkill, node, runBin } = sandbox(t);
  const skill = copySkill();
  const cli = join(skill, "scripts", "bots.mjs");
  const missingScope = runBin(process.execPath, [cli, "uninstall"]);
  assert.equal(missingScope.status, 1);
  assert.match(missingScope.stderr, /global/i);
  const custom = join(root, "uninstall custom");
  assert.equal(node(skill, ["--global", "--bin-dir", custom]).status, 0);
  const removed = runBin(process.execPath, [cli, "uninstall", "--global", "--bin-dir", custom]);
  assert.equal(removed.status, 0, removed.stderr);
  assert.equal(existsSync(join(custom, "bots")), false);
  assert.equal(existsSync(join(bin, "bots")), false);
});

test("uninstall rejects a manifest that escapes the install root", t => {
  const { root, bin, env, dataRoot, manifestFile, copySkill, node } = sandbox(t);
  const skill = copySkill();
  assert.equal(node(skill, ["--global"]).status, 0);
  const outside = join(root, "outside.txt");
  writeFileSync(outside, "keep");
  const manifest = JSON.parse(readFileSync(manifestFile, "utf8"));
  manifest.files["../../outside.txt"] = "bad";
  writeFileSync(manifestFile, JSON.stringify(manifest));
  const result = node(skill, ["--uninstall", "--global"]);
  assert.equal(result.status, 1);
  assert.equal(readFileSync(outside, "utf8"), "keep");
  assert.equal(existsSync(join(bin, "bots")), true);
  assert.equal(existsSync(join(dataRoot, "scripts", "bots.mjs")), true);
});

test("installer follows symlinked launcher and copied-asset directories without replacing them", t => {
  const { root, user, env, copySkill, node, runBin } = sandbox(t);
  const skill = copySkill();
  const realBin = join(root, "dotfiles bin");
  mkdirSync(realBin);
  mkdirSync(join(user, ".local"), { recursive: true });
  symlinkSync(realBin, join(user, ".local", "bin"), "dir");
  const result = node(skill, ["--global"]);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(lstatSync(join(user, ".local", "bin")).isSymbolicLink(), true);
  assert.equal(existsSync(join(realBin, "bots")), true);
  assert.equal(runBin(join(realBin, "bots"), ["--version"]).status, 0);

  const user2 = join(root, "symlinked assets user");
  mkdirSync(user2, { recursive: true });
  const env2 = { ...env, HOME: user2, USERPROFILE: user2 };
  const realAssets = join(root, "external assets root");
  mkdirSync(realAssets);
  const shareParent = join(user2, ".local", "share", "herdr-bots");
  mkdirSync(shareParent, { recursive: true });
  const installLink = join(shareParent, "global");
  symlinkSync(realAssets, installLink, "dir");
  const installed = node(skill, ["--global"], { env: env2 });
  assert.equal(installed.status, 0, installed.stderr);
  const manifest = join(realAssets, "manifest.json");
  assert.equal(existsSync(manifest), true);
  const launcher = join(user2, ".local", "bin", "bots");
  assert.equal(runBin(launcher, ["--version"], { env: env2 }).status, 0);
  const uninstalled = runBin(launcher, ["uninstall", "-g"], { env: env2 });
  assert.equal(uninstalled.status, 0, uninstalled.stderr);
  assert.equal(lstatSync(installLink).isSymbolicLink(), true);
  assert.equal(existsSync(manifest), false);
  assert.equal(existsSync(join(realAssets, "scripts", "bots.mjs")), false);
  assert.equal(lstatSync(join(user, ".local", "bin")).isSymbolicLink(), true);
  assert.equal(existsSync(join(realBin, "bots")), true);
  assert.equal(existsSync(join(user, ".local", "share", "herdr-bots", "global", "manifest.json")), true);
});

test("project installs keep a manifest-based ownership record across Node and Skill moves", t => {
  const { root, env, copySkill, node } = sandbox(t);
  const skillA = copySkill();
  const skillB = copySkill();
  const project = join(root, "manifest project");
  mkdirSync(project);
  const nodeA = join(root, "node a", "node");
  const nodeB = join(root, "node b", "node");
  mkdirSync(dirname(nodeA), { recursive: true });
  mkdirSync(dirname(nodeB), { recursive: true });
  symlinkSync(process.execPath, nodeA);
  symlinkSync(process.execPath, nodeB);

  const first = installProject({
    skillDir: skillA, projectHome: project, env, platform: "win32", nodePath: nodeA,
  });
  const bin = join(project, ".herdr-bots", "bin");
  const manifestFile = join(bin, ".herdr-bots-install.json");
  assert.deepEqual(first.launchers.map(p => p.slice(bin.length + 1)).sort(), ["bots", "bots.cmd"]);
  assert.equal(existsSync(manifestFile), true);
  const firstBots = readFileSync(join(bin, "bots"), "utf8");
  const firstCmd = readFileSync(join(bin, "bots.cmd"), "utf8");
  const firstHelper = readFileSync(join(bin, "herdr-bots-launcher.ps1"), "utf8");
  assert.ok(firstBots.includes(nodeA) && firstBots.includes(join(skillA, "scripts", "bots.mjs")));
  assert.ok(firstHelper.includes(Buffer.from(nodeA, "utf8").toString("base64")));
  assert.ok(firstHelper.includes(Buffer.from(join(skillA, "scripts", "bots.mjs"), "utf8").toString("base64")));

  // Changing both the Node path and the Skill path still updates manifest-owned launchers.
  const updated = installProject({
    skillDir: skillB, projectHome: project, env, platform: "win32", nodePath: nodeB,
  });
  assert.equal(updated.updated, true);
  const secondBots = readFileSync(join(bin, "bots"), "utf8");
  const secondCmd = readFileSync(join(bin, "bots.cmd"), "utf8");
  const secondHelper = readFileSync(join(bin, "herdr-bots-launcher.ps1"), "utf8");
  assert.ok(secondBots.includes(nodeB) && secondBots.includes(join(skillB, "scripts", "bots.mjs")));
  assert.notEqual(secondCmd, firstCmd);
  assert.ok(secondHelper.includes(Buffer.from(nodeB, "utf8").toString("base64")));
  assert.ok(secondHelper.includes(Buffer.from(join(skillB, "scripts", "bots.mjs"), "utf8").toString("base64")));

  // Modified managed launchers are protected with zero deletion.
  writeFileSync(join(bin, "bots.cmd"), "foreign change");
  const blocked = uninstallProject({
    skillDir: skillB, projectHome: project, env, platform: "win32", nodePath: nodeB,
  });
  assert.equal(blocked.status, "blocked");
  assert.equal(readFileSync(join(bin, "bots.cmd"), "utf8"), "foreign change");
  assert.equal(existsSync(join(bin, "bots")), true);
  assert.equal(existsSync(manifestFile), true);

  writeFileSync(join(bin, "bots.cmd"), secondCmd);
  writeFileSync(join(bin, "keep.txt"), "keep");
  const removed = uninstallProject({
    skillDir: skillB, projectHome: project, env, platform: "win32", nodePath: nodeB,
  });
  assert.equal(removed.status, "removed");
  assert.equal(existsSync(join(bin, "bots")), false);
  assert.equal(existsSync(join(bin, "bots.cmd")), false);
  assert.equal(existsSync(join(bin, "herdr-bots-launcher.ps1")), false);
  assert.equal(existsSync(manifestFile), false);
  assert.equal(readFileSync(join(bin, "keep.txt"), "utf8"), "keep");

  // Unix project reruns are silent refreshes, while links to another Skill copy are protected.
  const unixProject = join(root, "unix project");
  mkdirSync(unixProject);
  const firstUnix = node(skillA, ["--home", unixProject]);
  assert.equal(firstUnix.status, 0, firstUnix.stderr);
  assert.doesNotMatch(firstUnix.stdout, /Migrated/);
  const secondUnix = node(skillA, ["--home", unixProject]);
  assert.equal(secondUnix.status, 0, secondUnix.stderr);
  assert.doesNotMatch(secondUnix.stdout, /Migrated/);
  const unixManifest = join(unixProject, ".herdr-bots", "bin", ".herdr-bots-install.json");
  assert.equal(existsSync(unixManifest), true);

  const foreignProject = join(root, "foreign project");
  mkdirSync(join(foreignProject, ".herdr-bots", "bin"), { recursive: true });
  const foreignLink = join(foreignProject, ".herdr-bots", "bin", "bots");
  symlinkSync(join(skillB, "scripts", "bots.mjs"), foreignLink);
  const rejected = node(skillA, ["--home", foreignProject]);
  assert.equal(rejected.status, 1);
  assert.match(rejected.stderr, /Conflict/);
  assert.equal(readlinkSync(foreignLink), join(skillB, "scripts", "bots.mjs"));
  const uninstallRefused = node(skillA, ["--uninstall", "--home", foreignProject]);
  assert.equal(uninstallRefused.status, 1);
  assert.match(uninstallRefused.stderr, /Protected|protected/);
  assert.equal(readlinkSync(foreignLink), join(skillB, "scripts", "bots.mjs"));
});

test("uninstall with a manifest for another bin dir still cleans known legacy official links", t => {
  const { root, env, copySkill, node, manifestFile } = sandbox(t);
  const skill = copySkill();
  assert.equal(node(skill, ["--global"]).status, 0);
  const otherBin = join(root, "legacy other bin");
  mkdirSync(otherBin);
  const target = join(skill, "scripts", "bots.mjs");
  symlinkSync(target, join(otherBin, "bots"));
  const cleaned = node(skill, ["--uninstall", "--global", "--bin-dir", otherBin]);
  assert.equal(cleaned.status, 0, cleaned.stderr);
  assert.equal(existsSync(join(otherBin, "bots")), false);
  assert.equal(existsSync(target), true);
  assert.equal(existsSync(manifestFile), true);
  assert.equal(existsSync(join(skill, "scripts", "bots.mjs")), true);
  const defaultBin = join(env.HOME!, ".local", "bin", "bots");
  assert.equal(existsSync(defaultBin), true);
});
