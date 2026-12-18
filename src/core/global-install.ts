import { createHash, randomUUID } from "node:crypto";
import {
  chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, readlinkSync, realpathSync,
  renameSync, rmdirSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, relative, resolve, sep, win32 } from "node:path";
import { spawnSync } from "node:child_process";

export const GLOBAL_PRODUCT = "herdr-bots";
export const GLOBAL_SCHEMA_VERSION = 1;
export const WINDOWS_LAUNCHER_HELPER = "herdr-bots-launcher.ps1";

export interface GlobalContextOptions {
  home?: string;
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  cwd?: string;
  binDir?: string;
}

export interface GlobalLayout {
  home: string;
  installRoot: string;
  manifestFile: string;
  cliPath: string;
  binDir: string;
}

interface ManifestEntry {
  name: string;
  sha256: string;
}

interface GlobalManifest {
  product: typeof GLOBAL_PRODUCT;
  schemaVersion: typeof GLOBAL_SCHEMA_VERSION;
  version: string;
  sourceSkillDir: string;
  updatedAt: string;
  platform: string;
  files: Record<string, string>;
  bins: Record<string, { entries: ManifestEntry[] }>;
}

export interface GlobalInstallOptions extends GlobalContextOptions {
  skillDir: string;
  version?: string;
  nodePath?: string;
}

export interface GlobalInstallResult {
  scope: "global";
  version: string;
  home: string;
  binDir: string;
  installRoot: string;
  manifestFile: string;
  cliPath: string;
  sourceSkillDir: string;
  launchers: string[];
  updated: boolean;
  migratedOldLinks: string[];
}

export interface GlobalUninstallOptions extends GlobalContextOptions {}

export interface GlobalUninstallResult {
  status: "removed" | "nothing" | "blocked";
  binDir: string;
  installRoot: string;
  manifestFile: string;
  removed: string[];
  missing: string[];
  protected: string[];
  installRootRemoved: boolean;
  notes: string[];
}

export interface ProjectInstallOptions extends GlobalContextOptions {
  skillDir: string;
  projectHome: string;
  version?: string;
  nodePath?: string;
}

export interface ProjectInstallResult {
  scope: "project";
  version: string;
  projectHome: string;
  binDir: string;
  bundlePath: string;
  launchers: string[];
  updated: boolean;
  migratedOldLinks: string[];
}

export interface ProjectUninstallOptions extends GlobalContextOptions {
  skillDir: string;
  projectHome: string;
  nodePath?: string;
}

export interface ProjectUninstallResult {
  status: "removed" | "nothing" | "blocked";
  binDir: string;
  removed: string[];
  missing: string[];
  protected: string[];
  notes: string[];
}

interface ProjectManifest {
  product: typeof GLOBAL_PRODUCT;
  schemaVersion: typeof GLOBAL_SCHEMA_VERSION;
  scope: "project";
  sourceSkillDir: string;
  updatedAt: string;
  binDir: string;
  entries: ManifestEntry[];
}

export function toPosixPath(value: string): string {
  return value.split(sep).join("/");
}

function slash(value: string): string {
  return value.replace(/\\/g, "/");
}

function samePath(a: string, b: string): boolean {
  const left = resolve(a);
  const right = resolve(b);
  if (left === right) return true;
  try {
    return realpathSync(left) === realpathSync(right);
  } catch {
    return false;
  }
}

export function platformHomeFromEnv(env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform): string {
  if (platform === "win32") {
    const fromEnv = env.USERPROFILE?.trim() || env.HOME?.trim();
    return fromEnv ? resolve(fromEnv) : homedir();
  }
  const fromEnv = env.HOME?.trim();
  return fromEnv ? resolve(fromEnv) : homedir();
}

function dataRootFor(home: string, platform: NodeJS.Platform): string {
  if (platform === "win32") return resolve(home, "AppData", "Local", "herdr-bots", "global");
  if (platform === "darwin") return resolve(home, "Library", "Application Support", "herdr-bots", "global");
  return resolve(home, ".local", "share", "herdr-bots", "global");
}

export function resolveGlobalLayout(options: GlobalContextOptions = {}): GlobalLayout {
  const env = options.env ?? process.env;
  const platform = options.platform ?? process.platform;
  const cwd = options.cwd ?? process.cwd();
  const home = resolve(options.home ?? platformHomeFromEnv(env, platform));
  const installRoot = dataRootFor(home, platform);
  const explicitBin = options.binDir?.trim() || env.HERDR_BOTS_BIN_DIR?.trim();
  const binDir = explicitBin ? resolve(cwd, explicitBin) : resolve(home, ".local", "bin");
  return {
    home,
    installRoot,
    manifestFile: join(installRoot, "manifest.json"),
    cliPath: join(installRoot, "scripts", "bots.mjs"),
    binDir,
  };
}

function sha256(data: Buffer | string): string {
  return createHash("sha256").update(data).digest("hex");
}

function fileHash(filePath: string): string {
  return sha256(readFileSync(filePath));
}

function shellQuote(value: string): string {
  if (/^[a-zA-Z0-9_./:=+-]+$/.test(value)) return value;
  return `'${value.replace(/'/g, "'\\''")}'`;
}

export interface LauncherFile {
  name: string;
  content: string;
  internal?: boolean;
}

export interface GlobalInstallHints {
  update: string;
  uninstall: string;
  windows?: {
    cmdPrompt: { update: string; uninstall: string };
    cmdFile: { update: string; uninstall: string };
    powershell: { update: string; uninstall: string };
  };
}

function launcherMarker(nodePath: string, cliPath: string): string {
  return `HERDR_BOTS_ARGS_${sha256(`${nodePath}\0${cliPath}`).slice(0, 16)}`;
}

function psSingleQuote(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

function encodePowerShellCommand(script: string): string {
  return Buffer.from(script, "utf16le").toString("base64");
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
  const files: LauncherFile[] = [{ name: "bots", content: buildLauncherContent(nodePath, cliPath) }];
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

function escapeCmdFilePercent(value: string): string {
  return value.replaceAll("%", "%%");
}

function formatPowerShellHint(script: string, binDir: string, uninstall: boolean): string {
  return `node ${psSingleQuote(script)}${uninstall ? " --uninstall" : ""} --global --bin-dir ${psSingleQuote(binDir)}`;
}

function formatCmdFileHint(script: string, binDir: string, uninstall: boolean): string {
  return `node "${escapeCmdFilePercent(script)}"${uninstall ? " --uninstall" : ""} --global --bin-dir "${escapeCmdFilePercent(binDir)}"`;
}

function formatCmdPromptHint(script: string, binDir: string, uninstall: boolean): string {
  const command = `& node ${psSingleQuote(script)}${uninstall ? " --uninstall" : ""} --global --bin-dir ${psSingleQuote(binDir)}; exit $LASTEXITCODE`;
  return `powershell.exe -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -EncodedCommand ${encodePowerShellCommand(command)}`;
}

export function formatGlobalInstallHints(options: {
  sourceSkillDir: string;
  binDir: string;
  platform?: NodeJS.Platform;
}): GlobalInstallHints {
  const platform = options.platform ?? process.platform;
  const script = platform === "win32"
    ? win32.join(options.sourceSkillDir, "scripts", "install.mjs")
    : join(options.sourceSkillDir, "scripts", "install.mjs");
  if (platform !== "win32") {
    const binArg = ` --bin-dir ${shellQuote(options.binDir)}`;
    return {
      update: `node ${shellQuote(script)} --global${binArg}`,
      uninstall: `node ${shellQuote(script)} --uninstall --global${binArg}`,
    };
  }
  const hints: GlobalInstallHints = {
    update: formatPowerShellHint(script, options.binDir, false),
    uninstall: formatPowerShellHint(script, options.binDir, true),
    windows: {
      cmdPrompt: {
        update: formatCmdPromptHint(script, options.binDir, false),
        uninstall: formatCmdPromptHint(script, options.binDir, true),
      },
      cmdFile: {
        update: formatCmdFileHint(script, options.binDir, false),
        uninstall: formatCmdFileHint(script, options.binDir, true),
      },
      powershell: {
        update: formatPowerShellHint(script, options.binDir, false),
        uninstall: formatPowerShellHint(script, options.binDir, true),
      },
    },
  };
  return hints;
}

export function formatGlobalHintLines(hints: GlobalInstallHints, platform: NodeJS.Platform): string[] {
  if (platform === "win32" && hints.windows) {
    return [
      `Update (cmd): ${hints.windows.cmdPrompt.update}`,
      `Uninstall (cmd): ${hints.windows.cmdPrompt.uninstall}`,
      `Update (.cmd file): ${hints.windows.cmdFile.update}`,
      `Uninstall (.cmd file): ${hints.windows.cmdFile.uninstall}`,
      `Update (PowerShell): ${hints.windows.powershell.update}`,
      `Uninstall (PowerShell): ${hints.windows.powershell.uninstall}`,
    ];
  }
  return [`Update: ${hints.update}`, `Uninstall: ${hints.uninstall}`];
}

function pathStatus(targetPath: string): "missing" | "dir" | "blocked" {
  const link = lstatSync(targetPath, { throwIfNoEntry: false });
  if (!link) return "missing";
  const stat = statSync(targetPath, { throwIfNoEntry: false });
  return stat?.isDirectory() ? "dir" : "blocked";
}

function symlinkHash(targetPath: string): string {
  return sha256(`symlink:${readlinkSync(targetPath)}`);
}

function ownedEntryHash(targetPath: string): string | null {
  const stat = lstatSync(targetPath, { throwIfNoEntry: false });
  if (!stat) return null;
  if (stat.isSymbolicLink()) return symlinkHash(targetPath);
  if (stat.isFile()) return fileHash(targetPath);
  return null;
}

function atomicWrite(filePath: string, content: string | Buffer, mode = 0o644): void {
  mkdirSync(dirname(filePath), { recursive: true });
  const temp = `${filePath}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temp, content, { mode, flag: "wx" });
    if (process.platform !== "win32") chmodSync(temp, mode);
    renameSync(temp, filePath);
  } finally {
    rmSync(temp, { force: true });
  }
}

interface PathSnapshot {
  kind: "missing" | "file" | "symlink";
  content?: Buffer;
  mode?: number;
  target?: string;
}

class MutationTransaction {
  private readonly snapshots = new Map<string, PathSnapshot>();

  track(filePath: string): void {
    const key = resolve(filePath);
    if (this.snapshots.has(key)) return;
    const stat = lstatSync(key, { throwIfNoEntry: false });
    if (!stat) {
      this.snapshots.set(key, { kind: "missing" });
      return;
    }
    if (stat.isSymbolicLink()) {
      this.snapshots.set(key, { kind: "symlink", target: readlinkSync(key) });
      return;
    }
    if (stat.isFile()) {
      this.snapshots.set(key, { kind: "file", content: readFileSync(key), mode: stat.mode & 0o777 });
      return;
    }
    this.snapshots.set(key, { kind: "missing" });
  }

  rollback(): string[] {
    const errors: string[] = [];
    for (const [key, snapshot] of [...this.snapshots.entries()].reverse()) {
      try {
        const stat = lstatSync(key, { throwIfNoEntry: false });
        if (snapshot.kind === "missing") {
          if (!stat) continue;
          if (stat.isDirectory()) {
            errors.push(`${key}: unexpected directory at managed file path`);
            continue;
          }
          rmSync(key, { force: true });
          continue;
        }
        if (stat?.isDirectory()) {
          errors.push(`${key}: unexpected directory at managed file path`);
          continue;
        }
        if (snapshot.kind === "file") {
          const mode = snapshot.mode ?? 0o644;
          if (stat?.isFile() && readFileSync(key).equals(snapshot.content!)) {
            if ((stat.mode & 0o777) !== mode) chmodSync(key, mode);
            continue;
          }
          mkdirSync(dirname(key), { recursive: true });
          atomicWrite(key, snapshot.content!, mode);
          continue;
        }
        if (stat?.isSymbolicLink() && readlinkSync(key) === snapshot.target) continue;
        mkdirSync(dirname(key), { recursive: true });
        const temp = `${key}.${randomUUID()}.restore.tmp`;
        try {
          symlinkSync(snapshot.target!, temp);
          renameSync(temp, key);
        } finally {
          rmSync(temp, { force: true });
        }
      } catch (err) {
        errors.push(`${key}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    return errors;
  }
}

function errorWithRollback(err: unknown, rollbackErrors: string[]): Error {
  const message = err instanceof Error ? err.message : String(err);
  return new Error(
    rollbackErrors.length
      ? `${message}\nRollback incomplete: ${rollbackErrors.join("; ")}`
      : message
  );
}

function walkFiles(root: string, current: string, out: Map<string, Buffer>): void {
  if (!existsSync(current)) return;
  const entries = readdirSync(current, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const full = join(current, entry.name);
    if (entry.isDirectory()) {
      walkFiles(root, full, out);
    } else if (entry.isFile()) {
      const rel = toPosixPath(relative(root, full));
      out.set(rel, readFileSync(full));
    } else if (entry.isSymbolicLink()) {
      const stat = statSync(full, { throwIfNoEntry: false });
      if (stat?.isFile()) {
        const rel = toPosixPath(relative(root, full));
        out.set(rel, readFileSync(full));
      }
    }
  }
}

export function collectInstalledFiles(skillDir: string): Map<string, Buffer> {
  const files = new Map<string, Buffer>();
  const bundle = join(skillDir, "scripts", "bots.mjs");
  if (!statSync(bundle, { throwIfNoEntry: false })?.isFile()) {
    throw new Error(`Bundled CLI not found at ${bundle}`);
  }
  files.set("scripts/bots.mjs", readFileSync(bundle));
  walkFiles(skillDir, join(skillDir, "scripts", "adapters"), files);
  walkFiles(skillDir, join(skillDir, "scripts", "assets"), files);
  walkFiles(skillDir, join(skillDir, "references"), files);
  const skillFile = join(skillDir, "SKILL.md");
  if (statSync(skillFile, { throwIfNoEntry: false })?.isFile()) {
    files.set("SKILL.md", readFileSync(skillFile));
  }
  return new Map([...files.entries()].sort(([a], [b]) => a.localeCompare(b)));
}

function isKnownOldOfficialLink(linkPath: string): boolean {
  try {
    if (!lstatSync(linkPath).isSymbolicLink()) return false;
    const raw = readlinkSync(linkPath);
    const target = slash(resolve(dirname(linkPath), raw)).toLowerCase();
    return /(?:^|\/)herdr-bots\/scripts\/bots\.mjs$/.test(target);
  } catch {
    return false;
  }
}

function validateManifest(raw: unknown, file: string): GlobalManifest {
  const fail = (reason: string): never => {
    throw new Error(`Invalid install manifest ${file}: ${reason}`);
  };
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) fail("expected an object");
  const data = raw as Record<string, unknown>;
  if (data.product !== GLOBAL_PRODUCT) fail("unexpected product ownership");
  if (data.schemaVersion !== GLOBAL_SCHEMA_VERSION) fail("unsupported schema version");
  if (typeof data.version !== "string" || typeof data.sourceSkillDir !== "string" ||
      typeof data.updatedAt !== "string" || typeof data.platform !== "string") fail("missing metadata");
  const files = data.files;
  if (!files || typeof files !== "object" || Array.isArray(files) ||
      Object.entries(files as Record<string, unknown>).some(([rel, value]) =>
        typeof value !== "string" || !rel || rel.startsWith("/") || rel.includes("\\") ||
        rel.split("/").some(segment => !segment || segment === "." || segment === ".." || segment.includes(":"))
      )) fail("invalid files list");
  const bins = data.bins;
  if (!bins || typeof bins !== "object" || Array.isArray(bins)) fail("invalid bins list");
  for (const [dir, record] of Object.entries(bins as Record<string, unknown>)) {
    if (!dir || !record || typeof record !== "object" || Array.isArray(record)) fail("invalid bin record");
    const entries = (record as Record<string, unknown>).entries;
    if (!Array.isArray(entries)) fail("invalid bin entries");
    for (const entry of entries as unknown[]) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) fail("invalid entry");
      const item = entry as Record<string, unknown>;
      if (typeof item.name !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(item.name) ||
          typeof item.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(item.sha256)) fail("invalid entry");
    }
  }
  return data as unknown as GlobalManifest;
}

function readGlobalManifest(file: string): GlobalManifest | null {
  if (!existsSync(file)) return null;
  if (!statSync(file).isFile()) throw new Error(`Install manifest is not a file: ${file}`);
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (err) {
    throw new Error(`Invalid install manifest ${file}: ${err instanceof Error ? err.message : String(err)}`);
  }
  return validateManifest(raw, file);
}

function preflightInstallRoot(installRoot: string, manifestFile: string, existing: GlobalManifest | null): void {
  const rootStatus = pathStatus(installRoot);
  if (rootStatus === "missing") {
    if (existing) throw new Error(`Existing install manifest has no install directory: ${installRoot}`);
    return;
  }
  if (rootStatus !== "dir") {
    throw new Error(`Conflict: ${installRoot} exists and is not a directory. Back up or remove it before installing.`);
  }
  if (!existing && readdirSync(installRoot).length > 0) {
    throw new Error(
      `Conflict: ${installRoot} already contains unmanaged files. Inspect or back up its contents, ` +
        `then remove the directory before installing.`
    );
  }
  if (existing && !existsSync(manifestFile)) {
    throw new Error(`Conflict: missing install manifest ${manifestFile}. Inspect and back up ${installRoot} before reinstalling.`);
  }
}

function checkNoBlockingParent(filePath: string): void {
  let current = dirname(filePath);
  while (current && current !== dirname(current)) {
    const link = lstatSync(current, { throwIfNoEntry: false });
    if (!link) break;
    const stat = statSync(current, { throwIfNoEntry: false });
    if (!stat?.isDirectory()) {
      throw new Error(`Conflict: ${current} is not a directory. Inspect and back up the path before installing.`);
    }
    current = dirname(current);
  }
}

export function installGlobal(options: GlobalInstallOptions): GlobalInstallResult {
  const env = options.env ?? process.env;
  const platform = options.platform ?? process.platform;
  const cwd = options.cwd ?? process.cwd();
  const nodePath = options.nodePath ?? process.execPath;
  const skillDir = resolve(options.skillDir);
  const version = options.version ?? "0.0.0";
  const layout = resolveGlobalLayout({ ...options, env, platform, cwd });
  let existing: GlobalManifest | null;
  try {
    existing = readGlobalManifest(layout.manifestFile);
  } catch (err) {
    throw new Error(
      `${err instanceof Error ? err.message : String(err)} ` +
        `Inspect and back up ${layout.installRoot} before reinstalling.`
    );
  }
  preflightInstallRoot(layout.installRoot, layout.manifestFile, existing);

  const files = collectInstalledFiles(skillDir);
  const newHashes = Object.fromEntries([...files.entries()].map(([rel, data]) => [rel, sha256(data)]));

  const staleManaged: string[] = [];
  if (existing) {
    for (const [rel, oldHash] of Object.entries(existing.files)) {
      const dest = join(layout.installRoot, ...rel.split("/"));
      const stat = lstatSync(dest, { throwIfNoEntry: false });
      if (!stat) continue;
      if (!stat.isFile() || fileHash(dest) !== oldHash) {
        throw new Error(
          `Conflict: modified managed file ${dest} differs from the installed manifest. ` +
            `Back up your changes or remove the installation before updating.`
        );
      }
      if (!Object.hasOwn(newHashes, rel)) staleManaged.push(rel);
    }
  }
  for (const rel of files.keys()) {
    if (existing && Object.hasOwn(existing.files, rel)) continue;
    const dest = join(layout.installRoot, ...rel.split("/"));
    if (lstatSync(dest, { throwIfNoEntry: false })) {
      throw new Error(
        `Conflict: unmanaged file exists at ${dest}. Inspect and back up ${layout.installRoot} before installing.`
      );
    }
    checkNoBlockingParent(dest);
  }
  if (pathStatus(layout.binDir) === "blocked") {
    throw new Error(`Conflict: launcher directory ${layout.binDir} is not a directory. Inspect or back it up first.`);
  }

  const desired = launcherFiles(platform, nodePath, layout.cliPath);
  const oldBin = existing?.bins[layout.binDir]?.entries ?? [];
  const oldEntries = new Map(oldBin.map(entry => [entry.name, entry.sha256]));
  const migratedOldLinks: string[] = [];
  const replaceEntries: { name: string; content: string; sha256: string; dest: string; internal?: boolean }[] = [];
  const removeEntries: string[] = [];
  for (const item of desired) {
    const dest = join(layout.binDir, item.name);
    const contentHash = sha256(item.content);
    const stat = lstatSync(dest, { throwIfNoEntry: false });
    if (stat) {
      if (stat.isSymbolicLink() && isKnownOldOfficialLink(dest)) {
        migratedOldLinks.push(dest);
      } else if (stat.isFile()) {
        const oldHash = oldEntries.get(item.name);
        if (!oldHash || fileHash(dest) !== oldHash) {
          throw new Error(
            `Conflict: ${dest} exists and is not owned by the current herdr-bots install. ` +
              `Back up or move the file, then rerun the installer.`
          );
        }
      } else {
        throw new Error(
          `Conflict: ${dest} exists and is not a managed launcher. Back up or move it, then rerun the installer.`
        );
      }
    }
    replaceEntries.push({ ...item, sha256: contentHash, dest });
  }
  for (const entry of oldBin) {
    if (desired.some(item => item.name === entry.name)) continue;
    const dest = join(layout.binDir, entry.name);
    const stat = lstatSync(dest, { throwIfNoEntry: false });
    if (!stat) continue;
    if (stat.isFile() && fileHash(dest) === entry.sha256) {
      removeEntries.push(dest);
    } else {
      throw new Error(
        `Conflict: modified managed launcher ${dest}. Back up your changes or remove the installation manually.`
      );
    }
  }

  // Apply only after every target has been verified, rolling back on any write or verification failure.
  const transaction = new MutationTransaction();
  for (const rel of files.keys()) transaction.track(join(layout.installRoot, ...rel.split("/")));
  for (const rel of staleManaged) transaction.track(join(layout.installRoot, ...rel.split("/")));
  for (const item of replaceEntries) transaction.track(item.dest);
  for (const dest of removeEntries) transaction.track(dest);
  transaction.track(layout.manifestFile);
  const existingDirs = new Set([...snapshotDirectories(layout.installRoot), ...snapshotDirectories(layout.binDir)]);
  try {
    mkdirSync(layout.installRoot, { recursive: true });
    for (const [rel, data] of files) {
      const dest = join(layout.installRoot, ...rel.split("/"));
      const mode = rel === "scripts/bots.mjs" ? 0o755 : 0o644;
      atomicWrite(dest, data, mode);
    }
    for (const rel of staleManaged) rmSync(join(layout.installRoot, ...rel.split("/")), { force: true });
    mkdirSync(layout.binDir, { recursive: true });
    for (const dest of removeEntries) rmSync(dest, { force: true });
    for (const item of replaceEntries) {
      if (lstatSync(item.dest, { throwIfNoEntry: false })?.isSymbolicLink()) unlinkSync(item.dest);
      atomicWrite(item.dest, item.content, 0o755);
    }

    const bins: GlobalManifest["bins"] = { ...(existing?.bins ?? {}) };
    bins[layout.binDir] = {
      entries: replaceEntries.map(item => ({ name: item.name, sha256: item.sha256 })),
    };
    const manifest: GlobalManifest = {
      product: GLOBAL_PRODUCT,
      schemaVersion: GLOBAL_SCHEMA_VERSION,
      version,
      sourceSkillDir: skillDir,
      updatedAt: new Date().toISOString(),
      platform,
      files: newHashes,
      bins,
    };
    atomicWrite(layout.manifestFile, `${JSON.stringify(manifest, null, 2)}\n`);

    const verify = spawnSync(nodePath, [layout.cliPath, "--version"], { env, encoding: "utf8" });
    if (verify.error || verify.status !== 0) {
      throw new Error(
        `Installed files at ${layout.installRoot} could not be verified: ` +
          (verify.error?.message || verify.stderr || `exit ${verify.status}`)
      );
    }
  } catch (err) {
    const rollbackErrors = transaction.rollback();
    pruneCreatedEmptyDirectories(layout.installRoot, existingDirs);
    pruneCreatedEmptyDirectories(layout.binDir, existingDirs);
    throw errorWithRollback(err, rollbackErrors);
  }

  return {
    scope: "global",
    version,
    home: layout.home,
    binDir: layout.binDir,
    installRoot: layout.installRoot,
    manifestFile: layout.manifestFile,
    cliPath: layout.cliPath,
    sourceSkillDir: skillDir,
    launchers: replaceEntries.filter(item => !item.internal).map(item => item.dest),
    updated: Boolean(existing),
    migratedOldLinks,
  };
}

function snapshotDirectories(root: string): Set<string> {
  const dirs = new Set<string>();
  if (!lstatSync(root, { throwIfNoEntry: false })) return dirs;
  if (!statSync(root, { throwIfNoEntry: false })?.isDirectory()) return dirs;
  function walk(dir: string): void {
    dirs.add(resolve(dir));
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.isDirectory()) walk(join(dir, entry.name));
    }
  }
  walk(root);
  return dirs;
}

function pruneCreatedEmptyDirectories(root: string, existing: Set<string>): void {
  if (!existsSync(root)) return;
  function visit(dir: string): boolean {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return false;
    }
    let empty = true;
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (!visit(join(dir, entry.name))) empty = false;
      } else {
        empty = false;
      }
    }
    if (!empty || existing.has(resolve(dir))) return false;
    try {
      if (lstatSync(dir).isSymbolicLink()) return false;
      rmdirSync(dir);
      return true;
    } catch {
      return false;
    }
  }
  visit(root);
}

function pruneManagedDirectories(root: string, files: Record<string, string>): void {
  const rootAbs = resolve(root);
  const dirs = new Set<string>([rootAbs]);
  for (const rel of Object.keys(files)) {
    let current = dirname(join(rootAbs, ...rel.split("/")));
    while (current !== rootAbs && current.startsWith(rootAbs)) {
      dirs.add(current);
      const parent = dirname(current);
      if (parent === current) break;
      current = parent;
    }
  }
  const depth = (value: string) => value.split(/[\\/]+/).filter(Boolean).length;
  const sorted = [...dirs].sort((a, b) => depth(b) - depth(a) || b.length - a.length);
  for (const dir of sorted) {
    try {
      rmdirSync(dir);
    } catch {
      // Keep non-empty directories and symlinked install roots in place.
    }
  }
}

export function hasGlobalBinRecord(options: GlobalContextOptions = {}): boolean {
  const env = options.env ?? process.env;
  const platform = options.platform ?? process.platform;
  const cwd = options.cwd ?? process.cwd();
  const layout = resolveGlobalLayout({ ...options, env, platform, cwd });
  if (!existsSync(layout.manifestFile)) return false;
  try {
    const manifest = readGlobalManifest(layout.manifestFile);
    return Boolean(manifest && Object.hasOwn(manifest.bins, layout.binDir));
  } catch {
    return true;
  }
}

export function uninstallGlobal(options: GlobalUninstallOptions = {}): GlobalUninstallResult {
  const env = options.env ?? process.env;
  const platform = options.platform ?? process.platform;
  const cwd = options.cwd ?? process.cwd();
  const layout = resolveGlobalLayout({ ...options, env, platform, cwd });
  const result: GlobalUninstallResult = {
    status: "nothing",
    binDir: layout.binDir,
    installRoot: layout.installRoot,
    manifestFile: layout.manifestFile,
    removed: [],
    missing: [],
    protected: [],
    installRootRemoved: false,
    notes: [],
  };

  if (!existsSync(layout.manifestFile)) {
    for (const name of ["bots", "bots.cmd"]) {
      const dest = join(layout.binDir, name);
      if (isKnownOldOfficialLink(dest)) {
        unlinkSync(dest);
        result.removed.push(dest);
      }
    }
    if (result.removed.length > 0) {
      result.status = "removed";
    } else {
      result.notes.push(`No owned herdr-bots global installation found for ${layout.binDir}.`);
      for (const name of ["bots", "bots.cmd"]) {
        const dest = join(layout.binDir, name);
        if (lstatSync(dest, { throwIfNoEntry: false })) {
          result.notes.push(
            `Left unrecognized ${dest} untouched (not verified as owned by herdr-bots). ` +
              `Back up or remove a hand-written launcher manually before reinstalling.`
          );
        }
      }
    }
    return result;
  }

  const manifestStat = lstatSync(layout.manifestFile);
  if (!manifestStat.isFile()) {
    result.status = "blocked";
    result.protected.push(layout.manifestFile);
    result.notes.push(
      `Install manifest is not a regular file: ${layout.manifestFile}. ` +
        `Inspect and back up ${layout.installRoot} before manual cleanup.`
    );
    return result;
  }
  let manifest: GlobalManifest;
  try {
    manifest = readGlobalManifest(layout.manifestFile)!;
  } catch (err) {
    result.status = "blocked";
    result.protected.push(layout.manifestFile);
    result.notes.push(
      `${err instanceof Error ? err.message : String(err)} ` +
        `Inspect and back up ${layout.installRoot} before manual cleanup.`
    );
    return result;
  }

  const binKey = layout.binDir;
  const binRecord = manifest.bins[binKey];
  if (!binRecord) {
    let legacyRemoved = false;
    for (const name of ["bots", "bots.cmd"]) {
      const dest = join(layout.binDir, name);
      if (isKnownOldOfficialLink(dest)) {
        unlinkSync(dest);
        result.removed.push(dest);
        legacyRemoved = true;
      } else if (lstatSync(dest, { throwIfNoEntry: false })) {
        result.notes.push(
          `Left unrecognized ${dest} untouched because it is not recorded as owned. ` +
            `Back up or remove a hand-written launcher manually before reinstalling.`
        );
      }
    }
    if (legacyRemoved) result.status = "removed";
    else result.notes.push(`No owned herdr-bots launchers recorded for ${layout.binDir}.`);
    return result;
  }

  const verifiedEntries: string[] = [];
  const verifiedFiles: string[] = [];
  for (const entry of binRecord.entries) {
    const dest = join(layout.binDir, entry.name);
    const stat = lstatSync(dest, { throwIfNoEntry: false });
    if (!stat) {
      result.missing.push(dest);
      continue;
    }
    if (!stat.isFile() || fileHash(dest) !== entry.sha256) {
      result.protected.push(dest);
      result.notes.push(`Protected modified or foreign launcher: ${dest}`);
    } else {
      verifiedEntries.push(dest);
    }
  }
  for (const [rel, expectedHash] of Object.entries(manifest.files)) {
    const dest = join(layout.installRoot, ...rel.split("/"));
    const stat = lstatSync(dest, { throwIfNoEntry: false });
    if (!stat) {
      result.missing.push(dest);
      continue;
    }
    if (!stat.isFile() || fileHash(dest) !== expectedHash) {
      result.protected.push(dest);
      result.notes.push(`Protected modified managed file: ${dest}`);
    } else {
      verifiedFiles.push(dest);
    }
  }
  if (result.protected.length > 0) {
    result.status = "blocked";
    result.notes.push("Uninstall refused without deleting anything. Back up or remove conflicting files manually, then retry.");
    return result;
  }

  const transaction = new MutationTransaction();
  for (const dest of verifiedEntries) transaction.track(dest);
  for (const dest of verifiedFiles) transaction.track(dest);
  transaction.track(layout.manifestFile);
  try {
    for (const dest of verifiedEntries) unlinkSync(dest);
    result.removed.push(...verifiedEntries);
    const remainingBins = { ...manifest.bins };
    delete remainingBins[binKey];
    if (Object.keys(remainingBins).length > 0) {
      atomicWrite(layout.manifestFile, `${JSON.stringify({ ...manifest, bins: remainingBins }, null, 2)}\n`);
      result.status = "removed";
      return result;
    }

    for (const dest of verifiedFiles) rmSync(dest, { force: true });
    result.removed.push(...verifiedFiles);
    rmSync(layout.manifestFile, { force: true });
    result.removed.push(layout.manifestFile);
    pruneManagedDirectories(layout.installRoot, manifest.files);
    result.installRootRemoved = !existsSync(layout.installRoot);
    if (!result.installRootRemoved) {
      const rootLink = lstatSync(layout.installRoot, { throwIfNoEntry: false });
      result.notes.push(rootLink?.isSymbolicLink()
        ? `Kept directory link ${layout.installRoot} in place.`
        : `Kept unmanaged files or directories in ${layout.installRoot}.`);
    }
    result.status = "removed";
    return result;
  } catch (err) {
    const rollbackErrors = transaction.rollback();
    throw errorWithRollback(err, rollbackErrors);
  }
}

function normalizeProjectHome(input: string, cwd: string): string {
  let project = resolve(cwd, input);
  project = project.replace(/[\\/]+$/, "");
  if (basename(project) === ".herdr-bots") project = dirname(project);
  return project;
}

function resolveProjectBinDir(projectHome: string, options: { binDir?: string; cwd?: string }): string {
  if (options.binDir?.trim()) return resolve(options.cwd ?? process.cwd(), options.binDir.trim());
  return join(projectHome, ".herdr-bots", "bin");
}

function updateProjectIgnore(binDir: string): boolean {
  if (!/[\\/]\.herdr-bots[\\/]bin$/.test(binDir)) return false;
  const ignore = join(dirname(binDir), ".gitignore");
  const existing = existsSync(ignore) ? readFileSync(ignore, "utf8") : "";
  if (/^\s*bin\/\s*$/m.test(existing)) return false;
  const sep = existing.length > 0 && !existing.endsWith("\n") ? "\n" : "";
  mkdirSync(dirname(ignore), { recursive: true });
  writeFileSync(ignore, `${existing}${sep}bin/\n`, "utf8");
  return true;
}

function projectManifestFile(binDir: string): string {
  return join(binDir, ".herdr-bots-install.json");
}

function validateProjectManifest(raw: unknown, file: string): ProjectManifest {
  const fail = (reason: string): never => {
    throw new Error(`Invalid project install manifest ${file}: ${reason}`);
  };
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) fail("expected an object");
  const data = raw as Record<string, unknown>;
  if (data.product !== GLOBAL_PRODUCT) fail("unexpected product ownership");
  if (data.schemaVersion !== GLOBAL_SCHEMA_VERSION) fail("unsupported schema version");
  if (data.scope !== "project") fail("unexpected scope");
  if (typeof data.sourceSkillDir !== "string" || typeof data.updatedAt !== "string" ||
      typeof data.binDir !== "string") fail("missing metadata");
  if (!Array.isArray(data.entries)) fail("invalid entries");
  for (const entry of data.entries as unknown[]) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) fail("invalid entry");
    const item = entry as Record<string, unknown>;
    if (typeof item.name !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(item.name) ||
        typeof item.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(item.sha256)) fail("invalid entry");
  }
  return data as unknown as ProjectManifest;
}

function readProjectManifest(file: string): ProjectManifest | null {
  const stat = lstatSync(file, { throwIfNoEntry: false });
  if (!stat) return null;
  if (!stat.isFile()) throw new Error(`Invalid project install manifest ${file}: expected a regular file`);
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (err) {
    throw new Error(`Invalid project install manifest ${file}: ${err instanceof Error ? err.message : String(err)}`);
  }
  return validateProjectManifest(raw, file);
}

export function installProject(options: ProjectInstallOptions): ProjectInstallResult {
  const env = options.env ?? process.env;
  const platform = options.platform ?? process.platform;
  const cwd = options.cwd ?? process.cwd();
  const nodePath = options.nodePath ?? process.execPath;
  const skillDir = resolve(options.skillDir);
  const projectHome = normalizeProjectHome(options.projectHome, cwd);
  const binDir = resolveProjectBinDir(projectHome, { binDir: options.binDir, cwd });
  const bundlePath = resolve(skillDir, "scripts", "bots.mjs");
  if (!statSync(bundlePath, { throwIfNoEntry: false })?.isFile()) {
    throw new Error(`Bundled CLI not found at ${bundlePath}`);
  }
  if (pathStatus(binDir) === "blocked") {
    throw new Error(`Conflict: launcher directory ${binDir} is not a directory. Inspect or back it up first.`);
  }

  const manifestFile = projectManifestFile(binDir);
  let existing: ProjectManifest | null;
  try {
    existing = readProjectManifest(manifestFile);
  } catch (err) {
    throw new Error(
      `${err instanceof Error ? err.message : String(err)} ` +
        `Inspect and back up ${binDir} before reinstalling.`
    );
  }
  const oldEntries = new Map((existing?.entries ?? []).map(entry => [entry.name, entry.sha256]));
  const desired: Array<{ name: string; content?: string; symlink?: boolean; internal?: boolean }> = platform === "win32"
    ? launcherFiles(platform, nodePath, bundlePath)
    : [{ name: "bots", symlink: true }];
  const replace: Array<{ name: string; dest: string; content?: string; symlink?: boolean; sha256: string; internal?: boolean }> = [];
  const removeEntries: string[] = [];

  for (const item of desired) {
    const dest = join(binDir, item.name);
    const stat = lstatSync(dest, { throwIfNoEntry: false });
    const oldHash = oldEntries.get(item.name);
    if (stat) {
      if (stat.isSymbolicLink()) {
        const rawTarget = resolve(dirname(dest), readlinkSync(dest));
        const currentHash = symlinkHash(dest);
        if (oldHash && currentHash === oldHash) {
          // Managed symlink from an earlier install; refresh even if the Skill moved.
        } else if (samePath(rawTarget, bundlePath)) {
          // Legacy project link pointing at the current Skill bundle.
        } else if (platform !== "win32" && oldHash && currentHash !== oldHash) {
          throw new Error(
            `Conflict: modified managed launcher ${dest}. Back up your changes or remove the installation manually.`
          );
        } else {
          throw new Error(
            `Conflict: ${dest} is a symlink to ${rawTarget} and is not owned by this herdr-bots project install. ` +
              `Back up or remove it, then rerun the installer.`
          );
        }
      } else if (stat.isFile()) {
        const currentHash = fileHash(dest);
        if (oldHash && currentHash === oldHash) {
          // Managed launcher from an earlier install; refresh even if Node or the Skill path changed.
        } else if (!oldHash && item.content !== undefined && readFileSync(dest, "utf8") === item.content) {
          // Unmanifested launcher identical to the current generated content.
        } else {
          throw new Error(
            `Conflict: ${dest} exists and is not owned by this herdr-bots project install. ` +
              `Back up or move the file, then rerun the installer.`
          );
        }
      } else {
        throw new Error(
          `Conflict: ${dest} exists and is not a managed launcher. Back up or move it, then rerun the installer.`
        );
      }
    }
    const nextHash = item.symlink
      ? sha256(`symlink:${bundlePath}`)
      : sha256(item.content!);
    replace.push({ ...item, dest, sha256: nextHash });
  }
  for (const [name, oldHash] of oldEntries) {
    if (desired.some(item => item.name === name)) continue;
    const dest = join(binDir, name);
    const stat = lstatSync(dest, { throwIfNoEntry: false });
    if (!stat) continue;
    if (ownedEntryHash(dest) === oldHash) removeEntries.push(dest);
    else {
      throw new Error(
        `Conflict: modified managed launcher ${dest}. Back up your changes or remove the installation manually.`
      );
    }
  }

  const transaction = new MutationTransaction();
  for (const item of replace) transaction.track(item.dest);
  for (const dest of removeEntries) transaction.track(dest);
  transaction.track(manifestFile);
  const ignoreFile = /[\\/]\.herdr-bots[\\/]bin$/.test(binDir) ? join(dirname(binDir), ".gitignore") : null;
  if (ignoreFile) transaction.track(ignoreFile);
  const existingDirs = snapshotDirectories(binDir);
  const originalMode = statSync(bundlePath).mode & 0o777;
  try {
    if (platform !== "win32") chmodSync(bundlePath, 0o755);
    mkdirSync(binDir, { recursive: true });
    for (const dest of removeEntries) rmSync(dest, { force: true });
    for (const item of replace) {
      if (lstatSync(item.dest, { throwIfNoEntry: false })) rmSync(item.dest, { force: true });
      if (item.symlink) symlinkSync(bundlePath, item.dest);
      else atomicWrite(item.dest, item.content!, 0o755);
    }
    const manifest: ProjectManifest = {
      product: GLOBAL_PRODUCT,
      schemaVersion: GLOBAL_SCHEMA_VERSION,
      scope: "project",
      sourceSkillDir: skillDir,
      updatedAt: new Date().toISOString(),
      binDir,
      entries: replace.map(item => ({ name: item.name, sha256: item.sha256 })),
    };
    atomicWrite(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`);
    updateProjectIgnore(binDir);
    const versionRun = spawnSync(nodePath, [bundlePath, "--version"], { env, encoding: "utf8" });
    if (versionRun.error || versionRun.status !== 0) {
      throw new Error(
        `Installed project CLI could not be verified: ` + (versionRun.error?.message || versionRun.stderr || `exit ${versionRun.status}`)
      );
    }
    return {
      scope: "project",
      version: versionRun.stdout.trim(),
      projectHome,
      binDir,
      bundlePath,
      launchers: replace.filter(item => !item.internal).map(item => item.dest),
      updated: Boolean(existing),
      migratedOldLinks: [],
    };
  } catch (err) {
    const rollbackErrors = transaction.rollback();
    if (platform !== "win32") {
      try {
        chmodSync(bundlePath, originalMode);
      } catch (chmodErr) {
        rollbackErrors.push(`restore mode ${bundlePath}: ${chmodErr instanceof Error ? chmodErr.message : String(chmodErr)}`);
      }
    }
    pruneCreatedEmptyDirectories(binDir, existingDirs);
    throw errorWithRollback(err, rollbackErrors);
  }
}

export function uninstallProject(options: ProjectUninstallOptions): ProjectUninstallResult {
  const platform = options.platform ?? process.platform;
  const cwd = options.cwd ?? process.cwd();
  const nodePath = options.nodePath ?? process.execPath;
  const skillDir = resolve(options.skillDir);
  const projectHome = normalizeProjectHome(options.projectHome, cwd);
  const binDir = resolveProjectBinDir(projectHome, { binDir: options.binDir, cwd });
  const bundlePath = resolve(skillDir, "scripts", "bots.mjs");
  const result: ProjectUninstallResult = {
    status: "nothing",
    binDir,
    removed: [],
    missing: [],
    protected: [],
    notes: [],
  };
  const manifestFile = projectManifestFile(binDir);
  let manifest: ProjectManifest | null = null;
  try {
    manifest = readProjectManifest(manifestFile);
  } catch (err) {
    result.status = "blocked";
    result.protected.push(manifestFile);
    result.notes.push(
      `${err instanceof Error ? err.message : String(err)} ` +
        `Inspect and back up ${binDir} before manual cleanup.`
    );
    return result;
  }
  if (manifest) {
    const verifiedEntries: string[] = [];
    for (const entry of manifest.entries) {
      const dest = join(binDir, entry.name);
      const stat = lstatSync(dest, { throwIfNoEntry: false });
      if (!stat) {
        result.missing.push(dest);
        continue;
      }
      if (ownedEntryHash(dest) !== entry.sha256) {
        result.protected.push(dest);
        result.notes.push(`Protected modified or foreign launcher: ${dest}`);
      } else {
        verifiedEntries.push(dest);
      }
    }
    if (result.protected.length > 0) {
      result.status = "blocked";
      result.notes.push("Project uninstall refused without deleting anything. Back up or remove conflicting files manually, then retry.");
      return result;
    }
    const transaction = new MutationTransaction();
    for (const dest of verifiedEntries) transaction.track(dest);
    transaction.track(manifestFile);
    try {
      for (const dest of verifiedEntries) unlinkSync(dest);
      result.removed.push(...verifiedEntries);
      rmSync(manifestFile, { force: true });
      result.removed.push(manifestFile);
      result.status = "removed";
      return result;
    } catch (err) {
      const rollbackErrors = transaction.rollback();
      throw errorWithRollback(err, rollbackErrors);
    }
  }

  const expected = launcherFiles(platform, nodePath, bundlePath);
  const verified: string[] = [];
  for (const name of expected.map(item => item.name)) {
    const dest = join(binDir, name);
    const stat = lstatSync(dest, { throwIfNoEntry: false });
    if (!stat) continue;
    if (stat.isSymbolicLink()) {
      const raw = readlinkSync(dest);
      const target = resolve(dirname(dest), raw);
      if (samePath(target, bundlePath)) {
        verified.push(dest);
      } else {
        result.protected.push(dest);
        result.notes.push(
          `Protected foreign symlink: ${dest} -> ${target}. Back up or remove it manually if it is an older launcher.`
        );
      }
    } else if (stat.isFile()) {
      const match = expected.find(item => item.name === name && item.content === readFileSync(dest, "utf8"));
      if (match) verified.push(dest);
      else {
        result.protected.push(dest);
        result.notes.push(`Protected modified or foreign launcher: ${dest}`);
      }
    } else {
      result.protected.push(dest);
      result.notes.push(`Protected non-file launcher path: ${dest}`);
    }
  }
  if (result.protected.length > 0) {
    result.status = "blocked";
    result.notes.push("Project uninstall refused without deleting anything. Back up or remove conflicting files manually, then retry.");
    return result;
  }
  if (verified.length === 0) {
    result.notes.push(`No owned herdr-bots project launcher found in ${binDir}.`);
    return result;
  }
  const transaction = new MutationTransaction();
  for (const dest of verified) transaction.track(dest);
  try {
    for (const dest of verified) {
      unlinkSync(dest);
      result.removed.push(dest);
    }
    result.status = "removed";
    return result;
  } catch (err) {
    const rollbackErrors = transaction.rollback();
    throw errorWithRollback(err, rollbackErrors);
  }
}
