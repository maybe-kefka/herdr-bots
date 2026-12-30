import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PACKAGE_ROOT } from "@herdr-bots/bots/workspace";
import {
  buildCmdLauncherContent, buildCmdLauncherHelperContent, launcherFiles, materializeRuntimeCli, WINDOWS_LAUNCHER_HELPER,
} from "@herdr-bots/bots/runner";

const ASCII = /^[\x00-\x7F]*$/;

test("Windows runtime launchers are pure ASCII and carry Unicode and percent paths out of band", () => {
  const nodePath = "C:\\Users\\张三\\Program Files\\node 100% %pair%\\node.exe";
  const cliPath = "C:\\Users\\张三\\Projects\\workspace 100% %pair%\\.herdr-bots\\runtime\\bin\\..\\bots.mjs";
  const files = launcherFiles({ platform: "win32", nodePath, cliPath });
  assert.deepEqual(files.map(file => file.name).sort(), ["bots", "bots.cmd", WINDOWS_LAUNCHER_HELPER].sort());

  const bots = files.find(file => file.name === "bots")!;
  const cmd = files.find(file => file.name === "bots.cmd")!;
  const helper = files.find(file => file.name === WINDOWS_LAUNCHER_HELPER)!;
  assert.match(bots.content, /^#!\/bin\/sh\nexec /);
  assert.ok(bots.content.includes("/c/Users/张三/Program Files/node 100% %pair%/node.exe"));
  assert.ok(bots.content.includes("/c/Users/张三/Projects/workspace 100% %pair%/.herdr-bots/runtime/bin/../bots.mjs"));
  assert.equal(bots.content.includes("C:\\Users"), false);

  assert.match(cmd.content, ASCII);
  assert.match(cmd.content, /\r\n/);
  const cmdLines = cmd.content.split("\r\n").filter(Boolean);
  assert.equal(cmdLines.length, 4);
  assert.equal(cmdLines[0], "@echo off");
  assert.equal(cmdLines[1], "setlocal DisableDelayedExpansion");
  assert.ok(cmdLines[2].includes(`"%~dp0${WINDOWS_LAUNCHER_HELPER}"`));
  assert.ok(cmdLines[2].includes(" %*"));
  assert.equal(cmdLines[2].includes("exit /b"), false, "powershell line must end before a separate exit line");
  assert.ok(cmdLines[2].includes("WindowsPowerShell"));
  assert.equal(cmdLines[3], "exit /b %ERRORLEVEL%");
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

  const marker = /HERDR_BOTS_ARGS_[0-9a-f]{16}/.exec(cmd.content)?.[0];
  assert.ok(marker);
  assert.equal(cmd.content.split(marker).length - 1, 1);
  assert.ok(helper.content.includes("HERDR_BOTS_ARGS_[0-9a-f]{16}"));
  assert.ok(helper.content.includes("[regex]::Match"));

  assert.equal(buildCmdLauncherContent(nodePath, cliPath), cmd.content);
  assert.equal(buildCmdLauncherHelperContent(nodePath, cliPath), helper.content);
  assert.notEqual(buildCmdLauncherContent(nodePath, `${cliPath}.moved`), cmd.content);

  const unix = launcherFiles({ platform: "linux", nodePath: "/usr/bin/node", cliPath: "/opt/skill/scripts/bots.mjs" });
  assert.deepEqual(unix.map(file => file.name), ["bots"]);
  assert.ok(unix[0].content.includes("/usr/bin/node"));
  assert.ok(unix[0].content.includes("/opt/skill/scripts/bots.mjs"));
});

test("runtime shim generator reuses the code-page-independent Windows launchers", (t: TestContext) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "hb-runtime-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const host = join(root, "workspace 中文 100% %pair%");
  const skill = join(host, ".agents", "skills", "herdr-bots");
  cpSync(join(PACKAGE_ROOT, "skills", "herdr-bots"), skill, { recursive: true });
  const entry = join(host, ".herdr-bots", "runtime", "bin");
  const cli = join(skill, "scripts", "bots.mjs");
  const node = process.execPath;
  const written = materializeRuntimeCli(entry, { platform: "win32", nodePath: node, entryPath: cli });
  assert.deepEqual(written.map(p => p.slice(entry.length + 1)).sort(),
    ["bots", "bots.cmd", WINDOWS_LAUNCHER_HELPER].sort());
  assert.match(readFileSync(join(entry, "bots.cmd"), "utf8"), ASCII);
  assert.equal(readFileSync(join(entry, "bots.cmd"), "utf8"), buildCmdLauncherContent(node, cli));
  assert.equal(readFileSync(join(entry, WINDOWS_LAUNCHER_HELPER), "utf8"), buildCmdLauncherHelperContent(node, cli));
  assert.equal(readFileSync(join(entry, "bots"), "utf8"), launcherFiles({ platform: "win32", nodePath: node, cliPath: cli })[0].content);

  const board = join(skill, "scripts", "board.mjs");
  materializeRuntimeCli(entry, { platform: "win32", nodePath: node, entryPath: cli, extraBinShims: { board } });
  for (const [name, target] of [["bots", cli], ["board", board]]) {
    const cmd = readFileSync(join(entry, `${name}.cmd`), "utf8");
    const helperName = `herdr-${name}-launcher.ps1`;
    const helper = readFileSync(join(entry, helperName), "utf8");
    for (const content of [cmd, helper]) {
      assert.match(content, ASCII);
      assert.match(content, /\r\n/);
      assert.doesNotMatch(content, /\bchcp\b/i);
    }
    assert.ok(cmd.includes(`"%~dp0${helperName}"`));
    assert.match(cmd, /HERDR_BOTS_ARGS_[0-9a-f]{16} %\*\r\nexit \/b %ERRORLEVEL%/);
    const paths = Array.from(helper.matchAll(/FromBase64String\('([^']+)'\)/g),
      match => Buffer.from(match[1], "base64").toString("utf8"));
    assert.deepEqual(paths, [node, target]);
    const result = spawnSync(paths[0], [paths[1], "--help"], { cwd: host, encoding: "utf8", timeout: 10000 });
    assert.equal(result.status, 0, result.stderr);
    assert.ok(result.stdout.startsWith(`Usage: ${name} `));
  }
  assert.equal(existsSync(join(host, "node_modules")), false);

  const unixDir = join(root, "unix runtime");
  const unixWritten = materializeRuntimeCli(unixDir, {
    platform: "linux", nodePath: "/usr/bin/node", entryPath: "/tmp/entry.mjs",
  });
  assert.deepEqual(unixWritten.map(p => p.slice(unixDir.length + 1)), ["bots"]);
  assert.equal(existsSync(join(unixDir, "bots.cmd")), false);
  assert.equal(existsSync(join(unixDir, WINDOWS_LAUNCHER_HELPER)), false);
});

test("Windows regression script stays ASCII, syntax-valid and can run only on Windows", () => {
  const scriptPath = join(PACKAGE_ROOT, "test", "windows-regression.mjs");
  const script = readFileSync(scriptPath, "utf8");
  assert.match(script, ASCII);
  for (const marker of [
    "herdr-bots-launcher.ps1", "PAIR_ENV_SHOULD_NOT_BE_EXPANDED", "npm", "--install-links",
    "herdr-bots", "scripts/bots.mjs", "runtime", "powershell.exe", "summary.json", "--evidence-dir",
    "USERPROFILE", "LOCALAPPDATA", "packagedSkill", "cmdCodePage", "uninstall", "context.promptFiles[0].path",
    "prepareEvidenceDir", "cleanupSandbox", "hb-win-regression-evidence-",
    "fail 42", "fail 3", "HB_AFTER_FAIL", "PS_PARENT_OK",
  ]) {
    assert.ok(script.includes(marker), `windows regression script missing ${marker}`);
  }
  assert.equal(script.includes("scripts/install.mjs"), false, "regression must not use removed project installer");
  assert.equal(script.includes("scripts/install.sh"), false, "regression must not use removed project installer");
  assert.equal(script.includes("rmSync(logsDir"), false, "regression must not delete existing evidence logs");
  const syntax = spawnSync(process.execPath, ["--check", scriptPath], { encoding: "utf8" });
  assert.equal(syntax.status, 0, syntax.stderr);
  const help = spawnSync(process.execPath, [scriptPath, "--help"], { encoding: "utf8" });
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /Node\.js >= 22\.19/);
  assert.match(help.stdout, /--evidence-dir/);
});
