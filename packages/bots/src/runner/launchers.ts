import { createHash } from "node:crypto";
import { isAbsolute } from "node:path";

export const WINDOWS_LAUNCHER_HELPER = "herdr-bots-launcher.ps1";

export interface LauncherFile {
  name: string;
  content: string;
}

function sha256(data: Buffer | string): string {
  return createHash("sha256").update(data).digest("hex");
}

function shellQuote(value: string): string {
  if (/^[a-zA-Z0-9_./:=+-]+$/.test(value)) return value;
  return `'${value.replace(/'/g, "'\\''")}'`;
}

function launcherMarker(nodePath: string, cliPath: string): string {
  return `HERDR_BOTS_ARGS_${sha256(`${nodePath}\0${cliPath}`).slice(0, 16)}`;
}

function shellLauncherPath(value: string, platform: NodeJS.Platform): string {
  if (platform !== "win32") return value;
  const normalized = value.replace(/\\/g, "/");
  const drive = /^([A-Za-z]):\/(.*)$/.exec(normalized);
  return drive ? `/${drive[1].toLowerCase()}/${drive[2]}` : normalized;
}

export function buildLauncherContent(nodePath: string, cliPath: string): string {
  return `#!/bin/sh\nexec ${shellQuote(nodePath)} ${shellQuote(cliPath)} "$@"\n`;
}

function buildCmdLauncherInvocation(marker: string, helper: string): string {
  const powershell = `"%SystemRoot%\\System32\\WindowsPowerShell\\v1.0\\powershell.exe"`;
  const args = `-NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "%~dp0${helper}" ${marker} %*`;
  return `${powershell} ${args}`;
}

export function buildCmdLauncherContent(nodePath: string, cliPath: string, helper = WINDOWS_LAUNCHER_HELPER): string {
  const marker = launcherMarker(nodePath, cliPath);
  return `@echo off\r\nsetlocal DisableDelayedExpansion\r\n${buildCmdLauncherInvocation(marker, helper)}\r\nexit /b %ERRORLEVEL%\r\n`;
}

export function buildCmdLauncherHelperContent(nodePath: string, cliPath: string): string {
  const nodeEncoded = Buffer.from(nodePath, "utf8").toString("base64");
  const cliEncoded = Buffer.from(cliPath, "utf8").toString("base64");
  const lines = [
    "$ErrorActionPreference = 'Stop'",
    `$node = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${nodeEncoded}'))`,
    `$cli = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${cliEncoded}'))`,
    "$commandLine = [Environment]::CommandLine",
    "$match = [regex]::Match($commandLine, 'HERDR_BOTS_ARGS_[0-9a-f]{16}')",
    "if (-not $match.Success) { [Console]::Error.WriteLine('herdr-bots launcher: missing argument marker'); exit 1 }",
    "$rest = $commandLine.Substring($match.Index + $match.Length)",
    "if ($rest.StartsWith(' ')) { $rest = $rest.Substring(1) }",
    "$arguments = '\"' + $cli + '\"'",
    "if ($rest.Length -gt 0) { $arguments = $arguments + ' ' + $rest }",
    "$startInfo = New-Object System.Diagnostics.ProcessStartInfo",
    "$startInfo.FileName = $node",
    "$startInfo.Arguments = $arguments",
    "$startInfo.WorkingDirectory = [Environment]::CurrentDirectory",
    "$startInfo.UseShellExecute = $false",
    "$startInfo.CreateNoWindow = $false",
    "try {",
    "  $process = [System.Diagnostics.Process]::Start($startInfo)",
    "  $process.WaitForExit()",
    "  exit $process.ExitCode",
    "} catch {",
    "  [Console]::Error.WriteLine('herdr-bots launcher: ' + $_.Exception.Message)",
    "  exit 1",
    "}",
  ];
  return `${lines.join("\r\n")}\r\n`;
}

export function validateBinShims(shims: Readonly<Record<string, string>>): void {
  for (const [name, entry] of Object.entries(shims)) {
    if (!/^[a-z][a-z0-9_-]*$/.test(name) || /^(bots|hc|node|env|con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(name) ||
        !isAbsolute(entry) || entry.includes("\0")) {
      throw new Error(`Invalid runtime command or entry for "${name}".`);
    }
  }
}

export function launcherFiles(options: {
  platform: NodeJS.Platform;
  nodePath: string;
  cliPath: string;
  name?: string;
}): LauncherFile[] {
  const { platform, nodePath, cliPath, name = "bots" } = options;
  const files: LauncherFile[] = [{
    name,
    content: buildLauncherContent(shellLauncherPath(nodePath, platform), shellLauncherPath(cliPath, platform)),
  }];
  if (platform === "win32") {
    const helper = name === "bots" ? WINDOWS_LAUNCHER_HELPER : `herdr-${name}-launcher.ps1`;
    files.push({ name: `${name}.cmd`, content: buildCmdLauncherContent(nodePath, cliPath, helper) });
    files.push({ name: helper, content: buildCmdLauncherHelperContent(nodePath, cliPath) });
  }
  return files;
}
