import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { PACKAGE_ROOT } from "../dist/core/paths.js";
import {
  buildCmdLauncherContent, buildCmdLauncherHelperContent, formatGlobalHintLines, formatGlobalInstallHints,
  installGlobal, installProject, launcherFiles, uninstallGlobal, uninstallProject, WINDOWS_LAUNCHER_HELPER,
} from "../dist/core/global-install.js";
import { materializeRuntimeCli } from "../dist/core/runner.js";

const sourceSkill = join(PACKAGE_ROOT, "skills", "herdr-bots");
const ASCII = /^[\x00-\x7F]*$/;

function sha256(value: string | Buffer): string {
  return createHash("sha256").update(value).digest("hex");
}

function sandbox(t: TestContext, rootName = "win sandbox") {
  const base = realpathSync(mkdtempSync(join(tmpdir(), "hb-winlaunch-")));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const root = join(base, `${rootName} 中文 100% %pair%`);
  mkdirSync(root, { recursive: true });
  const user = join(root, "user home");
  mkdirSync(user, { recursive: true });
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    HOME: user,
    USERPROFILE: user,
    LOCALAPPDATA: join(user, "AppData", "Local"),
    APPDATA: join(user, "AppData", "Roaming"),
  };
  for (const key of ["HERDR_BOTS_HOME", "HERDR_BOTS_BIN_DIR"]) delete env[key];
  for (const key of Object.keys(env)) if (key.startsWith("BOTS_")) delete env[key];
  env.pair = "SHOULD_NOT_EXPAND";
  let seq = 0;
  function copySkill(parent = root) {
    const dir = join(parent, `skill source ${++seq} 中文 100% %pair%`, "herdr-bots");
    mkdirSync(dirname(dir), { recursive: true });
    cpSync(sourceSkill, dir, { recursive: true });
    return dir;
  }
  return { base, root, user, env, copySkill };
}

test("Windows launchers are pure ASCII and carry Unicode and percent paths out of band", () => {
  const nodePath = "C:\\Users\\张三\\Program Files\\node 100% %pair%\\node.exe";
  const cliPath = "C:\\Users\\张三\\AppData\\Local\\herdr-bots\\global\\scripts\\bots.mjs";
  const files = launcherFiles("win32", nodePath, cliPath);
  assert.deepEqual(files.map(file => file.name).sort(), ["bots", "bots.cmd", WINDOWS_LAUNCHER_HELPER].sort());

  const bots = files.find(file => file.name === "bots")!;
  const cmd = files.find(file => file.name === "bots.cmd")!;
  const helper = files.find(file => file.name === WINDOWS_LAUNCHER_HELPER)!;
  assert.equal(cmd.internal, undefined);
  assert.equal(helper.internal, true);
  assert.match(bots.content, /^#!\/bin\/sh\nexec /);
  assert.ok(bots.content.includes(cliPath));
  assert.ok(bots.content.includes(nodePath));

  assert.match(cmd.content, ASCII);
  assert.match(cmd.content, /\r\n/);
  const cmdLines = cmd.content.split("\r\n").filter(Boolean);
  assert.ok(cmdLines.length >= 3);
  assert.match(cmdLines[0], /^@echo off$/);
  assert.match(cmdLines[1], /^setlocal DisableDelayedExpansion$/);
  assert.ok(cmdLines[cmdLines.length - 1].includes(`"%~dp0${WINDOWS_LAUNCHER_HELPER}"`));
  assert.ok(cmdLines[cmdLines.length - 1].includes(" %* & exit /b"));
  assert.ok(cmdLines[cmdLines.length - 1].includes("powershell.exe"));
  assert.ok(cmdLines[cmdLines.length - 1].includes("-EncodedCommand") === false);
  assert.ok(cmd.content.includes("windowsPowerShell") || cmd.content.includes("WindowsPowerShell"));
  assert.equal(cmd.content.includes(nodePath), false);
  assert.equal(cmd.content.includes(cliPath), false);
  assert.equal(cmd.content.includes("chcp"), false);

  assert.match(helper.content, ASCII);
  assert.match(helper.content, /\r\n/);
  assert.ok(helper.content.includes(Buffer.from(nodePath, "utf8").toString("base64")));
  assert.ok(helper.content.includes(Buffer.from(cliPath, "utf8").toString("base64")));
  assert.ok(helper.content.includes("Environment]::CommandLine"));
  assert.ok(helper.content.includes("ProcessStartInfo"));
  assert.ok(helper.content.includes("ExitCode"));
  assert.equal(helper.content.includes("chcp"), false);

  const marker = /HERDR_BOTS_ARGS_[0-9a-f]{16}/.exec(helper.content)?.[0];
  assert.ok(marker, "helper embeds an ASCII argument marker");
  assert.ok(cmd.content.includes(marker), "cmd forwards the same argument marker");
  assert.equal(helper.content.split(marker).length - 1, 1, "helper embeds the marker as its search key");
  assert.equal(cmd.content.split(marker).length - 1, 1);

  assert.equal(buildCmdLauncherContent(nodePath, cliPath), cmd.content);
  assert.equal(buildCmdLauncherHelperContent(nodePath, cliPath), helper.content);
  // Deterministic for the same target paths and different for a moved target.
  assert.equal(buildCmdLauncherContent(nodePath, cliPath), cmd.content);
  assert.notEqual(buildCmdLauncherContent(nodePath, `${cliPath}.moved`), cmd.content);
});

test("Windows installs manage the helper as an internal manifest entry across upgrade and uninstall", t => {
  const { root, env, copySkill } = sandbox(t);
  const skillA = copySkill();
  const bin = join(root, "Program Files", "bots bin 中文 100% %pair%");
  const dataRoot = join(env.USERPROFILE!, "AppData", "Local", "herdr-bots", "global");
  const manifestFile = join(dataRoot, "manifest.json");
  const installed = installGlobal({
    skillDir: skillA, version: "0.1.0", binDir: bin, env, platform: "win32", nodePath: process.execPath,
  });
  const helper = join(bin, WINDOWS_LAUNCHER_HELPER);
  assert.deepEqual(installed.launchers.map(p => p.slice(bin.length + 1)).sort(), ["bots", "bots.cmd"]);
  assert.equal(existsSync(join(bin, "bots")), true);
  assert.equal(existsSync(join(bin, "bots.cmd")), true);
  assert.equal(existsSync(helper), true);
  const manifest = JSON.parse(readFileSync(manifestFile, "utf8"));
  const entries = manifest.bins[bin].entries as Array<{ name: string; sha256: string }>;
  assert.deepEqual(entries.map(entry => entry.name), ["bots", "bots.cmd", WINDOWS_LAUNCHER_HELPER]);
  assert.equal(entries.find(entry => entry.name === WINDOWS_LAUNCHER_HELPER)!.sha256,
    sha256(readFileSync(helper, "utf8")));

  // Simulate the previous release's two-entry manifest and literal launchers.
  const oldBots = "#!/bin/sh\nexec old-node old-cli \"$@\"\n";
  const oldCmd = `@echo off\r\n"${process.execPath}" "${join(dataRoot, "scripts", "bots.mjs")}" %*\r\n`;
  writeFileSync(join(bin, "bots"), oldBots);
  writeFileSync(join(bin, "bots.cmd"), oldCmd);
  rmSync(helper);
  manifest.bins[bin].entries = [
    { name: "bots", sha256: sha256(oldBots) },
    { name: "bots.cmd", sha256: sha256(oldCmd) },
  ];
  writeFileSync(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`);

  const upgraded = installGlobal({
    skillDir: skillA, version: "0.1.0", binDir: bin, env, platform: "win32", nodePath: process.execPath,
  });
  assert.equal(upgraded.updated, true);
  assert.deepEqual(upgraded.launchers.map(p => p.slice(bin.length + 1)).sort(), ["bots", "bots.cmd"]);
  assert.equal(existsSync(helper), true);
  assert.match(readFileSync(join(bin, "bots.cmd"), "utf8"), ASCII);
  const upgradedManifest = JSON.parse(readFileSync(manifestFile, "utf8"));
  assert.deepEqual(upgradedManifest.bins[bin].entries.map((entry: { name: string }) => entry.name),
    ["bots", "bots.cmd", WINDOWS_LAUNCHER_HELPER]);

  // Modified internal helper blocks both update and uninstall without deleting anything.
  const helperContent = readFileSync(helper, "utf8");
  writeFileSync(helper, `${helperContent}# user change\n`);
  assert.throws(() => installGlobal({
    skillDir: skillA, version: "0.1.0", binDir: bin, env, platform: "win32", nodePath: process.execPath,
  }), /Conflict: .*herdr-bots-launcher\.ps1|not owned/i);
  assert.equal(readFileSync(helper, "utf8"), `${helperContent}# user change\n`);
  assert.equal(existsSync(join(dataRoot, "manifest.json")), true);
  const blocked = uninstallGlobal({ binDir: bin, env, platform: "win32" });
  assert.equal(blocked.status, "blocked");
  assert.ok(blocked.protected.includes(helper));
  assert.equal(existsSync(join(bin, "bots")), true);
  assert.equal(existsSync(join(bin, "bots.cmd")), true);
  assert.equal(existsSync(helper), true);
  assert.equal(existsSync(join(dataRoot, "scripts", "bots.mjs")), true);

  writeFileSync(helper, helperContent);
  const removed = uninstallGlobal({ binDir: bin, env, platform: "win32" });
  assert.equal(removed.status, "removed");
  assert.equal(existsSync(join(bin, "bots")), false);
  assert.equal(existsSync(join(bin, "bots.cmd")), false);
  assert.equal(existsSync(helper), false);
  assert.equal(existsSync(manifestFile), false);
  assert.equal(existsSync(dataRoot), false);
});

test("Windows project launchers track the helper through upgrade and uninstall", t => {
  const { root, env, copySkill } = sandbox(t);
  const skillA = copySkill();
  const project = join(root, "project 中文 100% %pair%");
  mkdirSync(project);
  const bin = join(project, ".herdr-bots", "bin");
  const manifestFile = join(bin, ".herdr-bots-install.json");
  const first = installProject({
    skillDir: skillA, projectHome: project, env, platform: "win32", nodePath: process.execPath,
  });
  const helper = join(bin, WINDOWS_LAUNCHER_HELPER);
  assert.deepEqual(first.launchers.map(p => p.slice(bin.length + 1)).sort(), ["bots", "bots.cmd"]);
  assert.equal(existsSync(helper), true);
  const manifest = JSON.parse(readFileSync(manifestFile, "utf8"));
  assert.deepEqual(manifest.entries.map((entry: { name: string }) => entry.name),
    ["bots", "bots.cmd", WINDOWS_LAUNCHER_HELPER]);

  // Previous release project manifest with only the two public entries can upgrade.
  const oldBots = `#!/bin/sh\nexec old "${join(skillA, "scripts", "bots.mjs")}" "$@"\n`;
  const oldCmd = `@echo off\r\n"${process.execPath}" "${join(skillA, "scripts", "bots.mjs")}" %*\r\n`;
  writeFileSync(join(bin, "bots"), oldBots);
  writeFileSync(join(bin, "bots.cmd"), oldCmd);
  rmSync(helper);
  manifest.entries = [
    { name: "bots", sha256: sha256(oldBots) },
    { name: "bots.cmd", sha256: sha256(oldCmd) },
  ];
  writeFileSync(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`);
  const upgraded = installProject({
    skillDir: skillA, projectHome: project, env, platform: "win32", nodePath: process.execPath,
  });
  assert.equal(upgraded.updated, true);
  assert.deepEqual(upgraded.launchers.map(p => p.slice(bin.length + 1)).sort(), ["bots", "bots.cmd"]);
  assert.equal(existsSync(helper), true);
  assert.match(readFileSync(join(bin, "bots.cmd"), "utf8"), ASCII);

  const originalHelper = readFileSync(helper, "utf8");
  writeFileSync(helper, `${originalHelper}# change\n`);
  const blocked = uninstallProject({
    skillDir: skillA, projectHome: project, env, platform: "win32", nodePath: process.execPath,
  });
  assert.equal(blocked.status, "blocked");
  assert.equal(existsSync(join(bin, "bots.cmd")), true);
  writeFileSync(helper, originalHelper);
  const removed = uninstallProject({
    skillDir: skillA, projectHome: project, env, platform: "win32", nodePath: process.execPath,
  });
  assert.equal(removed.status, "removed");
  assert.equal(existsSync(join(bin, "bots")), false);
  assert.equal(existsSync(join(bin, "bots.cmd")), false);
  assert.equal(existsSync(helper), false);
  assert.equal(existsSync(manifestFile), false);
});

test("Windows hints cover interactive cmd, batch .cmd and PowerShell with distinct quoting", () => {
  const sourceSkillDir = "C:\\Users\\O'Brien 张三\\100% %pair%\\skill dir\\herdr-bots";
  const binDir = "C:\\Tools\\中文 100% %pair%\\bin dir";
  const hints = formatGlobalInstallHints({ sourceSkillDir, binDir, platform: "win32" });
  assert.ok(hints.windows, "win32 hints expose all three shells");

  const psUpdate = hints.windows!.powershell.update;
  const psUninstall = hints.windows!.powershell.uninstall;
  assert.equal(psUpdate,
    "node 'C:\\Users\\O''Brien 张三\\100% %pair%\\skill dir\\herdr-bots\\scripts\\install.mjs' --global --bin-dir 'C:\\Tools\\中文 100% %pair%\\bin dir'");
  assert.equal(psUninstall,
    "node 'C:\\Users\\O''Brien 张三\\100% %pair%\\skill dir\\herdr-bots\\scripts\\install.mjs' --uninstall --global --bin-dir 'C:\\Tools\\中文 100% %pair%\\bin dir'");
  assert.equal(psUpdate.includes("%%"), false);
  assert.equal(psUninstall.includes("%%"), false);

  const batchUpdate = hints.windows!.cmdFile.update;
  const batchUninstall = hints.windows!.cmdFile.uninstall;
  assert.equal(batchUpdate,
    'node "C:\\Users\\O\'Brien 张三\\100%% %%pair%%\\skill dir\\herdr-bots\\scripts\\install.mjs" --global --bin-dir "C:\\Tools\\中文 100%% %%pair%%\\bin dir"');
  assert.equal(batchUninstall,
    'node "C:\\Users\\O\'Brien 张三\\100%% %%pair%%\\skill dir\\herdr-bots\\scripts\\install.mjs" --uninstall --global --bin-dir "C:\\Tools\\中文 100%% %%pair%%\\bin dir"');
  assert.equal(batchUpdate.replaceAll("%%", "").includes("%"), false);
  assert.equal(batchUninstall.replaceAll("%%", "").includes("%"), false);

  for (const command of [hints.windows!.cmdPrompt.update, hints.windows!.cmdPrompt.uninstall]) {
    assert.match(command, ASCII);
    assert.match(command, /^powershell\.exe -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -EncodedCommand [A-Za-z0-9+/=]+$/);
    assert.equal(command.includes("%"), false);
    const encoded = command.split(" ").pop()!;
    const script = Buffer.from(encoded, "base64").toString("utf16le");
    assert.ok(script.includes("C:\\Users\\O''Brien 张三\\100% %pair%\\skill dir\\herdr-bots\\scripts\\install.mjs"));
    assert.ok(script.includes("C:\\Tools\\中文 100% %pair%\\bin dir"));
    assert.ok(script.includes("exit $LASTEXITCODE"));
    assert.equal(script.includes("%%pair%%"), false);
  }
  assert.ok(Buffer.from(hints.windows!.cmdPrompt.uninstall.split(" ").pop()!, "base64")
    .toString("utf16le").includes("--uninstall --global"));

  const lines = formatGlobalHintLines(hints, "win32");
  assert.deepEqual(lines.map(line => line.split(":")[0]), [
    "Update (cmd)", "Uninstall (cmd)", "Update (.cmd file)", "Uninstall (.cmd file)",
    "Update (PowerShell)", "Uninstall (PowerShell)",
  ]);
  assert.ok(lines[2].includes("100%% %%pair%%"));
  assert.ok(lines[4].includes("100% %pair%"));

  const posix = formatGlobalInstallHints({ sourceSkillDir: "/tmp/skill source", binDir: "/tmp/bin dir", platform: "linux" });
  assert.equal(posix.windows, undefined);
  assert.ok(posix.update.includes("'/tmp/skill source/scripts/install.mjs'"));
  assert.deepEqual(formatGlobalHintLines(posix, "linux"), [
    `Update: ${posix.update}`,
    `Uninstall: ${posix.uninstall}`,
  ]);
});

test("Windows regression script stays ASCII, syntax-valid and runnable only on Windows", () => {
  const scriptPath = join(PACKAGE_ROOT, "test", "windows-regression.mjs");
  const script = readFileSync(scriptPath, "utf8");
  assert.match(script, ASCII);
  for (const marker of [
    "herdr-bots-launcher.ps1", "PAIR_ENV_SHOULD_NOT_BE_EXPANDED", "uninstall -g", "powershell.exe",
    "summary.json", "--evidence-dir", "USERPROFILE", "LOCALAPPDATA", "packagedSkill",
  ]) {
    assert.ok(script.includes(marker), `windows regression script missing ${marker}`);
  }
  const syntax = spawnSync(process.execPath, ["--check", scriptPath], { encoding: "utf8" });
  assert.equal(syntax.status, 0, syntax.stderr);
  const help = spawnSync(process.execPath, [scriptPath, "--help"], { encoding: "utf8" });
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /Node\.js >= 20/);
  assert.match(help.stdout, /--evidence-dir/);
});

test("runtime shim generator reuses the code-page-independent Windows launchers", t => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "hb-runtime-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const entry = join(root, "workspace 中文 100% %pair%", ".herdr-bots", "runtime", "bin");
  const cli = join(root, "workspace 中文 100% %pair%", "skill", "scripts", "bots.mjs");
  const node = "C:\\Program Files\\中文 100% %pair%\\node.exe";
  const written = materializeRuntimeCli(entry, { platform: "win32", nodePath: node, entryPath: cli });
  assert.deepEqual(written.map(p => p.slice(entry.length + 1)).sort(), ["bots", "bots.cmd", WINDOWS_LAUNCHER_HELPER].sort());
  assert.match(readFileSync(join(entry, "bots.cmd"), "utf8"), ASCII);
  assert.equal(readFileSync(join(entry, "bots.cmd"), "utf8"),
    buildCmdLauncherContent(node, cli));
  assert.equal(readFileSync(join(entry, WINDOWS_LAUNCHER_HELPER), "utf8"),
    buildCmdLauncherHelperContent(node, cli));
  assert.equal(readFileSync(join(entry, "bots"), "utf8"),
    launcherFiles("win32", node, cli)[0].content);

  const unixDir = join(root, "unix runtime");
  const unixWritten = materializeRuntimeCli(unixDir, { platform: "linux", nodePath: "/usr/bin/node", entryPath: "/tmp/entry.mjs" });
  assert.deepEqual(unixWritten.map(p => p.slice(unixDir.length + 1)), ["bots"]);
  assert.equal(existsSync(join(unixDir, "bots.cmd")), false);
  assert.equal(existsSync(join(unixDir, WINDOWS_LAUNCHER_HELPER)), false);
});
