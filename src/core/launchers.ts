import { createHash } from "node:crypto";

export const WINDOWS_LAUNCHER_HELPER = "herdr-bots-launcher.ps1";

export interface LauncherFile {
  name: string;
  content: string;
  internal?: boolean;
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

function buildCmdLauncherBody(marker: string): string {
  const powershell = `"%SystemRoot%\\System32\\WindowsPowerShell\\v1.0\\powershell.exe"`;
  const args = `-NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "%~dp0${WINDOWS_LAUNCHER_HELPER}" ${marker} %*`;
  return `${powershell} ${args} & exit /b`;
}

export function buildCmdLauncherContent(nodePath: string, cliPath: string): string {
  const marker = launcherMarker(nodePath, cliPath);
  return `@echo off\r\nsetlocal DisableDelayedExpansion\r\n${buildCmdLauncherBody(marker)}\r\n`;
}

export function buildCmdLauncherHelperContent(nodePath: string, cliPath: string): string {
  const marker = launcherMarker(nodePath, cliPath);
  const nodeEncoded = Buffer.from(nodePath, "utf8").toString("base64");
  const cliEncoded = Buffer.from(cliPath, "utf8").toString("base64");
  const lines = [
    "$ErrorActionPreference = 'Stop'",
    `$node = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${nodeEncoded}'))`,
    `$cli = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${cliEncoded}'))`,
    `$marker = '${marker}'`,
    "$commandLine = [Environment]::CommandLine",
    "$index = $commandLine.IndexOf($marker, [StringComparison]::Ordinal)",
    "if ($index -lt 0) { [Console]::Error.WriteLine('herdr-bots launcher: missing argument marker'); exit 1 }",
    "$rest = $commandLine.Substring($index + $marker.Length)",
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

export function launcherFiles(platform: NodeJS.Platform, nodePath: string, cliPath: string): LauncherFile[] {
  const files: LauncherFile[] = [{
    name: "bots",
    content: buildLauncherContent(shellLauncherPath(nodePath, platform), shellLauncherPath(cliPath, platform)),
  }];
  if (platform === "win32") {
    files.push({ name: "bots.cmd", content: buildCmdLauncherContent(nodePath, cliPath) });
    files.push({
      name: WINDOWS_LAUNCHER_HELPER,
      content: buildCmdLauncherHelperContent(nodePath, cliPath),
      internal: true,
    });
  }
  return files;
}
