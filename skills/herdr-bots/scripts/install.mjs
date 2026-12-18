#!/usr/bin/env node

// src/install.ts
import { dirname as dirname2, join as join2, resolve as resolve2 } from "node:path";
import { fileURLToPath } from "node:url";

// src/core/global-install.ts
import { createHash, randomUUID } from "node:crypto";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmdirSync,
  rmSync,
  statSync,
  symlinkSync,
  unlinkSync,
  writeFileSync
} from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, relative, resolve, sep, win32 } from "node:path";
import { spawnSync } from "node:child_process";
var GLOBAL_PRODUCT = "herdr-bots";
var GLOBAL_SCHEMA_VERSION = 1;
var WINDOWS_LAUNCHER_HELPER = "herdr-bots-launcher.ps1";
function toPosixPath(value) {
  return value.split(sep).join("/");
}
function slash(value) {
  return value.replace(/\\/g, "/");
}
function samePath(a, b) {
  const left = resolve(a);
  const right = resolve(b);
  if (left === right) return true;
  try {
    return realpathSync(left) === realpathSync(right);
  } catch {
    return false;
  }
}
function platformHomeFromEnv(env = process.env, platform = process.platform) {
  if (platform === "win32") {
    const fromEnv2 = env.USERPROFILE?.trim() || env.HOME?.trim();
    return fromEnv2 ? resolve(fromEnv2) : homedir();
  }
  const fromEnv = env.HOME?.trim();
  return fromEnv ? resolve(fromEnv) : homedir();
}
function dataRootFor(home, platform) {
  if (platform === "win32") return resolve(home, "AppData", "Local", "herdr-bots", "global");
  if (platform === "darwin") return resolve(home, "Library", "Application Support", "herdr-bots", "global");
  return resolve(home, ".local", "share", "herdr-bots", "global");
}
function resolveGlobalLayout(options = {}) {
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
    binDir
  };
}
function sha256(data) {
  return createHash("sha256").update(data).digest("hex");
}
function fileHash(filePath) {
  return sha256(readFileSync(filePath));
}
function shellQuote(value) {
  if (/^[a-zA-Z0-9_./:=+-]+$/.test(value)) return value;
  return `'${value.replace(/'/g, "'\\''")}'`;
}
function launcherMarker(nodePath, cliPath) {
  return `HERDR_BOTS_ARGS_${sha256(`${nodePath}\0${cliPath}`).slice(0, 16)}`;
}
function psSingleQuote(value) {
  return `'${value.replaceAll("'", "''")}'`;
}
function encodePowerShellCommand(script) {
  return Buffer.from(script, "utf16le").toString("base64");
}
function buildLauncherContent(nodePath, cliPath) {
  return `#!/bin/sh
exec ${shellQuote(nodePath)} ${shellQuote(cliPath)} "$@"
`;
}
function buildCmdLauncherBody(marker) {
  const powershell = `"%SystemRoot%\\System32\\WindowsPowerShell\\v1.0\\powershell.exe"`;
  const args = `-NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "%~dp0${WINDOWS_LAUNCHER_HELPER}" ${marker} %*`;
  return `${powershell} ${args} & exit /b`;
}
function buildCmdLauncherContent(nodePath, cliPath) {
  const marker = launcherMarker(nodePath, cliPath);
  return `@echo off\r
setlocal DisableDelayedExpansion\r
${buildCmdLauncherBody(marker)}\r
`;
}
function buildCmdLauncherHelperContent(nodePath, cliPath) {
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
    `$arguments = '"' + $cli + '"'`,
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
    "}"
  ];
  return `${lines.join("\r\n")}\r
`;
}
function launcherFiles(platform, nodePath, cliPath) {
  const files = [{ name: "bots", content: buildLauncherContent(nodePath, cliPath) }];
  if (platform === "win32") {
    files.push({ name: "bots.cmd", content: buildCmdLauncherContent(nodePath, cliPath) });
    files.push({
      name: WINDOWS_LAUNCHER_HELPER,
      content: buildCmdLauncherHelperContent(nodePath, cliPath),
      internal: true
    });
  }
  return files;
}
function escapeCmdFilePercent(value) {
  return value.replaceAll("%", "%%");
}
function formatPowerShellHint(script, binDir, uninstall) {
  return `node ${psSingleQuote(script)}${uninstall ? " --uninstall" : ""} --global --bin-dir ${psSingleQuote(binDir)}`;
}
function formatCmdFileHint(script, binDir, uninstall) {
  return `node "${escapeCmdFilePercent(script)}"${uninstall ? " --uninstall" : ""} --global --bin-dir "${escapeCmdFilePercent(binDir)}"`;
}
function formatCmdPromptHint(script, binDir, uninstall) {
  const command = `& node ${psSingleQuote(script)}${uninstall ? " --uninstall" : ""} --global --bin-dir ${psSingleQuote(binDir)}; exit $LASTEXITCODE`;
  return `powershell.exe -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -EncodedCommand ${encodePowerShellCommand(command)}`;
}
function formatGlobalInstallHints(options) {
  const platform = options.platform ?? process.platform;
  const script = platform === "win32" ? win32.join(options.sourceSkillDir, "scripts", "install.mjs") : join(options.sourceSkillDir, "scripts", "install.mjs");
  if (platform !== "win32") {
    const binArg = ` --bin-dir ${shellQuote(options.binDir)}`;
    return {
      update: `node ${shellQuote(script)} --global${binArg}`,
      uninstall: `node ${shellQuote(script)} --uninstall --global${binArg}`
    };
  }
  const hints = {
    update: formatPowerShellHint(script, options.binDir, false),
    uninstall: formatPowerShellHint(script, options.binDir, true),
    windows: {
      cmdPrompt: {
        update: formatCmdPromptHint(script, options.binDir, false),
        uninstall: formatCmdPromptHint(script, options.binDir, true)
      },
      cmdFile: {
        update: formatCmdFileHint(script, options.binDir, false),
        uninstall: formatCmdFileHint(script, options.binDir, true)
      },
      powershell: {
        update: formatPowerShellHint(script, options.binDir, false),
        uninstall: formatPowerShellHint(script, options.binDir, true)
      }
    }
  };
  return hints;
}
function formatGlobalHintLines(hints, platform) {
  if (platform === "win32" && hints.windows) {
    return [
      `Update (cmd): ${hints.windows.cmdPrompt.update}`,
      `Uninstall (cmd): ${hints.windows.cmdPrompt.uninstall}`,
      `Update (.cmd file): ${hints.windows.cmdFile.update}`,
      `Uninstall (.cmd file): ${hints.windows.cmdFile.uninstall}`,
      `Update (PowerShell): ${hints.windows.powershell.update}`,
      `Uninstall (PowerShell): ${hints.windows.powershell.uninstall}`
    ];
  }
  return [`Update: ${hints.update}`, `Uninstall: ${hints.uninstall}`];
}
function pathStatus(targetPath) {
  const link = lstatSync(targetPath, { throwIfNoEntry: false });
  if (!link) return "missing";
  const stat = statSync(targetPath, { throwIfNoEntry: false });
  return stat?.isDirectory() ? "dir" : "blocked";
}
function symlinkHash(targetPath) {
  return sha256(`symlink:${readlinkSync(targetPath)}`);
}
function ownedEntryHash(targetPath) {
  const stat = lstatSync(targetPath, { throwIfNoEntry: false });
  if (!stat) return null;
  if (stat.isSymbolicLink()) return symlinkHash(targetPath);
  if (stat.isFile()) return fileHash(targetPath);
  return null;
}
function atomicWrite(filePath, content, mode = 420) {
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
var MutationTransaction = class {
  snapshots = /* @__PURE__ */ new Map();
  track(filePath) {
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
      this.snapshots.set(key, { kind: "file", content: readFileSync(key), mode: stat.mode & 511 });
      return;
    }
    this.snapshots.set(key, { kind: "missing" });
  }
  rollback() {
    const errors = [];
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
          const mode = snapshot.mode ?? 420;
          if (stat?.isFile() && readFileSync(key).equals(snapshot.content)) {
            if ((stat.mode & 511) !== mode) chmodSync(key, mode);
            continue;
          }
          mkdirSync(dirname(key), { recursive: true });
          atomicWrite(key, snapshot.content, mode);
          continue;
        }
        if (stat?.isSymbolicLink() && readlinkSync(key) === snapshot.target) continue;
        mkdirSync(dirname(key), { recursive: true });
        const temp = `${key}.${randomUUID()}.restore.tmp`;
        try {
          symlinkSync(snapshot.target, temp);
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
};
function errorWithRollback(err, rollbackErrors) {
  const message = err instanceof Error ? err.message : String(err);
  return new Error(
    rollbackErrors.length ? `${message}
Rollback incomplete: ${rollbackErrors.join("; ")}` : message
  );
}
function walkFiles(root, current, out) {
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
function collectInstalledFiles(skillDir) {
  const files = /* @__PURE__ */ new Map();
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
function isKnownOldOfficialLink(linkPath) {
  try {
    if (!lstatSync(linkPath).isSymbolicLink()) return false;
    const raw = readlinkSync(linkPath);
    const target = slash(resolve(dirname(linkPath), raw)).toLowerCase();
    return /(?:^|\/)herdr-bots\/scripts\/bots\.mjs$/.test(target);
  } catch {
    return false;
  }
}
function validateManifest(raw, file) {
  const fail2 = (reason) => {
    throw new Error(`Invalid install manifest ${file}: ${reason}`);
  };
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) fail2("expected an object");
  const data = raw;
  if (data.product !== GLOBAL_PRODUCT) fail2("unexpected product ownership");
  if (data.schemaVersion !== GLOBAL_SCHEMA_VERSION) fail2("unsupported schema version");
  if (typeof data.version !== "string" || typeof data.sourceSkillDir !== "string" || typeof data.updatedAt !== "string" || typeof data.platform !== "string") fail2("missing metadata");
  const files = data.files;
  if (!files || typeof files !== "object" || Array.isArray(files) || Object.entries(files).some(
    ([rel, value]) => typeof value !== "string" || !rel || rel.startsWith("/") || rel.includes("\\") || rel.split("/").some((segment) => !segment || segment === "." || segment === ".." || segment.includes(":"))
  )) fail2("invalid files list");
  const bins = data.bins;
  if (!bins || typeof bins !== "object" || Array.isArray(bins)) fail2("invalid bins list");
  for (const [dir, record] of Object.entries(bins)) {
    if (!dir || !record || typeof record !== "object" || Array.isArray(record)) fail2("invalid bin record");
    const entries = record.entries;
    if (!Array.isArray(entries)) fail2("invalid bin entries");
    for (const entry of entries) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) fail2("invalid entry");
      const item = entry;
      if (typeof item.name !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(item.name) || typeof item.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(item.sha256)) fail2("invalid entry");
    }
  }
  return data;
}
function readGlobalManifest(file) {
  if (!existsSync(file)) return null;
  if (!statSync(file).isFile()) throw new Error(`Install manifest is not a file: ${file}`);
  let raw;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (err) {
    throw new Error(`Invalid install manifest ${file}: ${err instanceof Error ? err.message : String(err)}`);
  }
  return validateManifest(raw, file);
}
function preflightInstallRoot(installRoot, manifestFile, existing) {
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
      `Conflict: ${installRoot} already contains unmanaged files. Inspect or back up its contents, then remove the directory before installing.`
    );
  }
  if (existing && !existsSync(manifestFile)) {
    throw new Error(`Conflict: missing install manifest ${manifestFile}. Inspect and back up ${installRoot} before reinstalling.`);
  }
}
function checkNoBlockingParent(filePath) {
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
function installGlobal(options) {
  const env = options.env ?? process.env;
  const platform = options.platform ?? process.platform;
  const cwd = options.cwd ?? process.cwd();
  const nodePath = options.nodePath ?? process.execPath;
  const skillDir = resolve(options.skillDir);
  const version = options.version ?? "0.0.0";
  const layout = resolveGlobalLayout({ ...options, env, platform, cwd });
  let existing;
  try {
    existing = readGlobalManifest(layout.manifestFile);
  } catch (err) {
    throw new Error(
      `${err instanceof Error ? err.message : String(err)} Inspect and back up ${layout.installRoot} before reinstalling.`
    );
  }
  preflightInstallRoot(layout.installRoot, layout.manifestFile, existing);
  const files = collectInstalledFiles(skillDir);
  const newHashes = Object.fromEntries([...files.entries()].map(([rel, data]) => [rel, sha256(data)]));
  const staleManaged = [];
  if (existing) {
    for (const [rel, oldHash] of Object.entries(existing.files)) {
      const dest = join(layout.installRoot, ...rel.split("/"));
      const stat = lstatSync(dest, { throwIfNoEntry: false });
      if (!stat) continue;
      if (!stat.isFile() || fileHash(dest) !== oldHash) {
        throw new Error(
          `Conflict: modified managed file ${dest} differs from the installed manifest. Back up your changes or remove the installation before updating.`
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
  const oldEntries = new Map(oldBin.map((entry) => [entry.name, entry.sha256]));
  const migratedOldLinks = [];
  const replaceEntries = [];
  const removeEntries = [];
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
            `Conflict: ${dest} exists and is not owned by the current herdr-bots install. Back up or move the file, then rerun the installer.`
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
    if (desired.some((item) => item.name === entry.name)) continue;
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
  const transaction = new MutationTransaction();
  for (const rel of files.keys()) transaction.track(join(layout.installRoot, ...rel.split("/")));
  for (const rel of staleManaged) transaction.track(join(layout.installRoot, ...rel.split("/")));
  for (const item of replaceEntries) transaction.track(item.dest);
  for (const dest of removeEntries) transaction.track(dest);
  transaction.track(layout.manifestFile);
  const existingDirs = /* @__PURE__ */ new Set([...snapshotDirectories(layout.installRoot), ...snapshotDirectories(layout.binDir)]);
  try {
    mkdirSync(layout.installRoot, { recursive: true });
    for (const [rel, data] of files) {
      const dest = join(layout.installRoot, ...rel.split("/"));
      const mode = rel === "scripts/bots.mjs" ? 493 : 420;
      atomicWrite(dest, data, mode);
    }
    for (const rel of staleManaged) rmSync(join(layout.installRoot, ...rel.split("/")), { force: true });
    mkdirSync(layout.binDir, { recursive: true });
    for (const dest of removeEntries) rmSync(dest, { force: true });
    for (const item of replaceEntries) {
      if (lstatSync(item.dest, { throwIfNoEntry: false })?.isSymbolicLink()) unlinkSync(item.dest);
      atomicWrite(item.dest, item.content, 493);
    }
    const bins = { ...existing?.bins ?? {} };
    bins[layout.binDir] = {
      entries: replaceEntries.map((item) => ({ name: item.name, sha256: item.sha256 }))
    };
    const manifest = {
      product: GLOBAL_PRODUCT,
      schemaVersion: GLOBAL_SCHEMA_VERSION,
      version,
      sourceSkillDir: skillDir,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
      platform,
      files: newHashes,
      bins
    };
    atomicWrite(layout.manifestFile, `${JSON.stringify(manifest, null, 2)}
`);
    const verify = spawnSync(nodePath, [layout.cliPath, "--version"], { env, encoding: "utf8" });
    if (verify.error || verify.status !== 0) {
      throw new Error(
        `Installed files at ${layout.installRoot} could not be verified: ` + (verify.error?.message || verify.stderr || `exit ${verify.status}`)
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
    launchers: replaceEntries.filter((item) => !item.internal).map((item) => item.dest),
    updated: Boolean(existing),
    migratedOldLinks
  };
}
function snapshotDirectories(root) {
  const dirs = /* @__PURE__ */ new Set();
  if (!lstatSync(root, { throwIfNoEntry: false })) return dirs;
  if (!statSync(root, { throwIfNoEntry: false })?.isDirectory()) return dirs;
  function walk(dir) {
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
function pruneCreatedEmptyDirectories(root, existing) {
  if (!existsSync(root)) return;
  function visit(dir) {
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
function pruneManagedDirectories(root, files) {
  const rootAbs = resolve(root);
  const dirs = /* @__PURE__ */ new Set([rootAbs]);
  for (const rel of Object.keys(files)) {
    let current = dirname(join(rootAbs, ...rel.split("/")));
    while (current !== rootAbs && current.startsWith(rootAbs)) {
      dirs.add(current);
      const parent = dirname(current);
      if (parent === current) break;
      current = parent;
    }
  }
  const depth = (value) => value.split(/[\\/]+/).filter(Boolean).length;
  const sorted = [...dirs].sort((a, b) => depth(b) - depth(a) || b.length - a.length);
  for (const dir of sorted) {
    try {
      rmdirSync(dir);
    } catch {
    }
  }
}
function hasGlobalBinRecord(options = {}) {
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
function uninstallGlobal(options = {}) {
  const env = options.env ?? process.env;
  const platform = options.platform ?? process.platform;
  const cwd = options.cwd ?? process.cwd();
  const layout = resolveGlobalLayout({ ...options, env, platform, cwd });
  const result = {
    status: "nothing",
    binDir: layout.binDir,
    installRoot: layout.installRoot,
    manifestFile: layout.manifestFile,
    removed: [],
    missing: [],
    protected: [],
    installRootRemoved: false,
    notes: []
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
            `Left unrecognized ${dest} untouched (not verified as owned by herdr-bots). Back up or remove a hand-written launcher manually before reinstalling.`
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
      `Install manifest is not a regular file: ${layout.manifestFile}. Inspect and back up ${layout.installRoot} before manual cleanup.`
    );
    return result;
  }
  let manifest;
  try {
    manifest = readGlobalManifest(layout.manifestFile);
  } catch (err) {
    result.status = "blocked";
    result.protected.push(layout.manifestFile);
    result.notes.push(
      `${err instanceof Error ? err.message : String(err)} Inspect and back up ${layout.installRoot} before manual cleanup.`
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
          `Left unrecognized ${dest} untouched because it is not recorded as owned. Back up or remove a hand-written launcher manually before reinstalling.`
        );
      }
    }
    if (legacyRemoved) result.status = "removed";
    else result.notes.push(`No owned herdr-bots launchers recorded for ${layout.binDir}.`);
    return result;
  }
  const verifiedEntries = [];
  const verifiedFiles = [];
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
      atomicWrite(layout.manifestFile, `${JSON.stringify({ ...manifest, bins: remainingBins }, null, 2)}
`);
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
      result.notes.push(rootLink?.isSymbolicLink() ? `Kept directory link ${layout.installRoot} in place.` : `Kept unmanaged files or directories in ${layout.installRoot}.`);
    }
    result.status = "removed";
    return result;
  } catch (err) {
    const rollbackErrors = transaction.rollback();
    throw errorWithRollback(err, rollbackErrors);
  }
}
function normalizeProjectHome(input, cwd) {
  let project = resolve(cwd, input);
  project = project.replace(/[\\/]+$/, "");
  if (basename(project) === ".herdr-bots") project = dirname(project);
  return project;
}
function resolveProjectBinDir(projectHome, options) {
  if (options.binDir?.trim()) return resolve(options.cwd ?? process.cwd(), options.binDir.trim());
  return join(projectHome, ".herdr-bots", "bin");
}
function updateProjectIgnore(binDir) {
  if (!/[\\/]\.herdr-bots[\\/]bin$/.test(binDir)) return false;
  const ignore = join(dirname(binDir), ".gitignore");
  const existing = existsSync(ignore) ? readFileSync(ignore, "utf8") : "";
  if (/^\s*bin\/\s*$/m.test(existing)) return false;
  const sep2 = existing.length > 0 && !existing.endsWith("\n") ? "\n" : "";
  mkdirSync(dirname(ignore), { recursive: true });
  writeFileSync(ignore, `${existing}${sep2}bin/
`, "utf8");
  return true;
}
function projectManifestFile(binDir) {
  return join(binDir, ".herdr-bots-install.json");
}
function validateProjectManifest(raw, file) {
  const fail2 = (reason) => {
    throw new Error(`Invalid project install manifest ${file}: ${reason}`);
  };
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) fail2("expected an object");
  const data = raw;
  if (data.product !== GLOBAL_PRODUCT) fail2("unexpected product ownership");
  if (data.schemaVersion !== GLOBAL_SCHEMA_VERSION) fail2("unsupported schema version");
  if (data.scope !== "project") fail2("unexpected scope");
  if (typeof data.sourceSkillDir !== "string" || typeof data.updatedAt !== "string" || typeof data.binDir !== "string") fail2("missing metadata");
  if (!Array.isArray(data.entries)) fail2("invalid entries");
  for (const entry of data.entries) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) fail2("invalid entry");
    const item = entry;
    if (typeof item.name !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(item.name) || typeof item.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(item.sha256)) fail2("invalid entry");
  }
  return data;
}
function readProjectManifest(file) {
  const stat = lstatSync(file, { throwIfNoEntry: false });
  if (!stat) return null;
  if (!stat.isFile()) throw new Error(`Invalid project install manifest ${file}: expected a regular file`);
  let raw;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (err) {
    throw new Error(`Invalid project install manifest ${file}: ${err instanceof Error ? err.message : String(err)}`);
  }
  return validateProjectManifest(raw, file);
}
function installProject(options) {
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
  let existing;
  try {
    existing = readProjectManifest(manifestFile);
  } catch (err) {
    throw new Error(
      `${err instanceof Error ? err.message : String(err)} Inspect and back up ${binDir} before reinstalling.`
    );
  }
  const oldEntries = new Map((existing?.entries ?? []).map((entry) => [entry.name, entry.sha256]));
  const desired = platform === "win32" ? launcherFiles(platform, nodePath, bundlePath) : [{ name: "bots", symlink: true }];
  const replace = [];
  const removeEntries = [];
  for (const item of desired) {
    const dest = join(binDir, item.name);
    const stat = lstatSync(dest, { throwIfNoEntry: false });
    const oldHash = oldEntries.get(item.name);
    if (stat) {
      if (stat.isSymbolicLink()) {
        const rawTarget = resolve(dirname(dest), readlinkSync(dest));
        const currentHash = symlinkHash(dest);
        if (oldHash && currentHash === oldHash) {
        } else if (samePath(rawTarget, bundlePath)) {
        } else if (platform !== "win32" && oldHash && currentHash !== oldHash) {
          throw new Error(
            `Conflict: modified managed launcher ${dest}. Back up your changes or remove the installation manually.`
          );
        } else {
          throw new Error(
            `Conflict: ${dest} is a symlink to ${rawTarget} and is not owned by this herdr-bots project install. Back up or remove it, then rerun the installer.`
          );
        }
      } else if (stat.isFile()) {
        const currentHash = fileHash(dest);
        if (oldHash && currentHash === oldHash) {
        } else if (!oldHash && item.content !== void 0 && readFileSync(dest, "utf8") === item.content) {
        } else {
          throw new Error(
            `Conflict: ${dest} exists and is not owned by this herdr-bots project install. Back up or move the file, then rerun the installer.`
          );
        }
      } else {
        throw new Error(
          `Conflict: ${dest} exists and is not a managed launcher. Back up or move it, then rerun the installer.`
        );
      }
    }
    const nextHash = item.symlink ? sha256(`symlink:${bundlePath}`) : sha256(item.content);
    replace.push({ ...item, dest, sha256: nextHash });
  }
  for (const [name, oldHash] of oldEntries) {
    if (desired.some((item) => item.name === name)) continue;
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
  const originalMode = statSync(bundlePath).mode & 511;
  try {
    if (platform !== "win32") chmodSync(bundlePath, 493);
    mkdirSync(binDir, { recursive: true });
    for (const dest of removeEntries) rmSync(dest, { force: true });
    for (const item of replace) {
      if (lstatSync(item.dest, { throwIfNoEntry: false })) rmSync(item.dest, { force: true });
      if (item.symlink) symlinkSync(bundlePath, item.dest);
      else atomicWrite(item.dest, item.content, 493);
    }
    const manifest = {
      product: GLOBAL_PRODUCT,
      schemaVersion: GLOBAL_SCHEMA_VERSION,
      scope: "project",
      sourceSkillDir: skillDir,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
      binDir,
      entries: replace.map((item) => ({ name: item.name, sha256: item.sha256 }))
    };
    atomicWrite(manifestFile, `${JSON.stringify(manifest, null, 2)}
`);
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
      launchers: replace.filter((item) => !item.internal).map((item) => item.dest),
      updated: Boolean(existing),
      migratedOldLinks: []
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
function uninstallProject(options) {
  const platform = options.platform ?? process.platform;
  const cwd = options.cwd ?? process.cwd();
  const nodePath = options.nodePath ?? process.execPath;
  const skillDir = resolve(options.skillDir);
  const projectHome = normalizeProjectHome(options.projectHome, cwd);
  const binDir = resolveProjectBinDir(projectHome, { binDir: options.binDir, cwd });
  const bundlePath = resolve(skillDir, "scripts", "bots.mjs");
  const result = {
    status: "nothing",
    binDir,
    removed: [],
    missing: [],
    protected: [],
    notes: []
  };
  const manifestFile = projectManifestFile(binDir);
  let manifest = null;
  try {
    manifest = readProjectManifest(manifestFile);
  } catch (err) {
    result.status = "blocked";
    result.protected.push(manifestFile);
    result.notes.push(
      `${err instanceof Error ? err.message : String(err)} Inspect and back up ${binDir} before manual cleanup.`
    );
    return result;
  }
  if (manifest) {
    const verifiedEntries = [];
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
    const transaction2 = new MutationTransaction();
    for (const dest of verifiedEntries) transaction2.track(dest);
    transaction2.track(manifestFile);
    try {
      for (const dest of verifiedEntries) unlinkSync(dest);
      result.removed.push(...verifiedEntries);
      rmSync(manifestFile, { force: true });
      result.removed.push(manifestFile);
      result.status = "removed";
      return result;
    } catch (err) {
      const rollbackErrors = transaction2.rollback();
      throw errorWithRollback(err, rollbackErrors);
    }
  }
  const expected = launcherFiles(platform, nodePath, bundlePath);
  const verified = [];
  for (const name of expected.map((item) => item.name)) {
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
      const match = expected.find((item) => item.name === name && item.content === readFileSync(dest, "utf8"));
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

// src/install.ts
function programName() {
  return process.env.HERDR_BOTS_INSTALL_NAME?.trim() || "install.mjs";
}
function fail(message) {
  console.error(`${programName()}: ${message}`);
  process.exit(1);
}
function helpText(name) {
  return [
    `Usage: ${name} [--home <project> | -g|--global] [--bin-dir <dir>] [--uninstall]`,
    "",
    "Project skills link to <project>/.herdr-bots/bin/bots.",
    "User skills and --global copy the CLI to a user-owned directory and create",
    "${HERDR_BOTS_BIN_DIR:-$HOME/.local/bin}/bots (plus bots.cmd on Windows).",
    "",
    "--uninstall removes only entries and dedicated assets owned by herdr-bots."
  ].join("\n");
}
function parseArgs(argv) {
  const parsed = { global: false, home: null, binDir: null, uninstall: false, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--global" || arg === "-g") parsed.global = true;
    else if (arg === "--uninstall" || arg === "uninstall") parsed.uninstall = true;
    else if (arg === "--home") {
      const value = argv[++i];
      if (!value) fail("missing value for --home");
      parsed.home = value;
    } else if (arg === "--bin-dir") {
      const value = argv[++i];
      if (!value) fail("missing value for --bin-dir");
      parsed.binDir = value;
    } else if (arg === "-h" || arg === "--help") parsed.help = true;
    else fail(`unknown option '${arg}'`);
  }
  if (parsed.home !== null && parsed.global) fail("choose either --home or --global");
  return parsed;
}
function detectScope(skillDir, cwd, env, platform) {
  const home = platformHomeFromEnv(env, platform);
  const slash2 = (value) => value.replace(/\\/g, "/").replace(/\/+$/, "");
  const skill = slash2(resolve2(skillDir));
  const suffix = "/skills/herdr-bots";
  const root = skill.endsWith(suffix) ? skill.slice(0, -suffix.length) : skill;
  const homeRoot = slash2(home);
  const compare = (value) => platform === "win32" ? value.toLowerCase() : value;
  const userRoots = [".agents", ".claude", ".gemini", ".gemini/antigravity", ".codex", ".pi/agent"].map((base) => compare(`${homeRoot}/${base}`));
  if (userRoots.includes(compare(root))) return { scope: "global" };
  if (root === skill) return { scope: "project", projectHome: cwd };
  if (/\/\.pi\/agent$/i.test(root)) return { scope: "project", projectHome: root.slice(0, -"/.pi/agent".length) };
  if (/\/\.gemini\/antigravity$/i.test(root)) {
    return { scope: "project", projectHome: root.slice(0, -"/.gemini/antigravity".length) };
  }
  if (/\/(?:\.agents|\.claude|\.gemini|\.codex)$/i.test(root)) {
    return { scope: "project", projectHome: root.slice(0, root.lastIndexOf("/")) };
  }
  return { scope: "project", projectHome: root };
}
function main() {
  const major = Number(process.versions.node.split(".")[0]);
  if (!Number.isFinite(major) || major < 20) fail("Error: Node.js >= 20 is required on PATH.");
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(helpText(programName()));
    return;
  }
  const env = process.env;
  const platform = process.platform;
  const cwd = process.cwd();
  const scriptPath = process.argv[1] ? resolve2(process.argv[1]) : fileURLToPath(import.meta.url);
  const skillDir = dirname2(dirname2(scriptPath));
  const version = "0.1.0" ? "0.1.0" : "0.0.0";
  const detected = detectScope(skillDir, cwd, env, platform);
  try {
    if (opts.uninstall) {
      const hasBinHint = opts.binDir !== null || Boolean(env.HERDR_BOTS_BIN_DIR?.trim());
      if (opts.global || !opts.home && detected.scope === "global" || !opts.home && hasBinHint && hasGlobalBinRecord({ binDir: opts.binDir ?? void 0, env, platform, cwd })) {
        const result3 = uninstallGlobal({ binDir: opts.binDir ?? void 0, env, platform, cwd });
        if (result3.status === "blocked") {
          for (const note of result3.notes) console.error(note);
          for (const path of result3.protected) console.error(`Protected: ${path}`);
          process.exitCode = 1;
          return;
        }
        if (result3.status === "nothing") {
          const notes = result3.notes.length ? result3.notes : [`No owned herdr-bots installation found in ${result3.binDir}.`];
          for (const note of notes) console.log(note);
          return;
        }
        console.log(`Removed herdr-bots global launchers from ${result3.binDir}`);
        for (const path of result3.removed) console.log(`  removed ${path}`);
        for (const path of result3.missing) console.log(`  already missing ${path}`);
        if (result3.installRootRemoved) console.log(`Removed copied CLI assets: ${result3.installRoot}`);
        else if (result3.removed.includes(result3.manifestFile)) {
          console.log(`Removed copied CLI assets under ${result3.installRoot}.`);
        }
        for (const note of result3.notes) console.log(note);
        return;
      }
      const projectHome2 = opts.home ?? (detected.scope === "project" ? detected.projectHome : cwd);
      const result2 = uninstallProject({
        skillDir,
        projectHome: projectHome2,
        binDir: opts.binDir ?? void 0,
        env,
        platform,
        cwd,
        nodePath: process.execPath
      });
      if (result2.status === "blocked") {
        for (const note of result2.notes) console.error(note);
        for (const path of result2.protected) console.error(`Protected: ${path}`);
        process.exitCode = 1;
        return;
      }
      if (result2.status === "nothing") {
        const notes = result2.notes.length ? result2.notes : [`No owned herdr-bots project launcher found in ${result2.binDir}.`];
        for (const note of notes) console.log(note);
        return;
      }
      console.log(`Removed herdr-bots project launcher: ${result2.removed.join(", ")}`);
      return;
    }
    if (opts.global || !opts.home && detected.scope === "global") {
      const result2 = installGlobal({
        skillDir,
        version,
        binDir: opts.binDir ?? void 0,
        env,
        platform,
        cwd,
        nodePath: process.execPath
      });
      console.log(`Installed bots ${result2.version} (global) from ${result2.sourceSkillDir}`);
      console.log(`  CLI assets: ${result2.installRoot} (copied; keeps working after the source Skill is removed or moved)`);
      for (const launcher of result2.launchers) console.log(`  Launcher: ${launcher} -> ${result2.cliPath}`);
      for (const link of result2.migratedOldLinks) console.log(`  Migrated old official link: ${link}`);
      const hints = formatGlobalInstallHints({
        sourceSkillDir: result2.sourceSkillDir,
        binDir: result2.binDir,
        platform
      });
      for (const line of formatGlobalHintLines(hints, platform)) console.log(line);
      console.log(`Add ${result2.binDir} to PATH if it is not already listed.`);
      return;
    }
    const projectHome = opts.home ?? (detected.scope === "project" ? detected.projectHome : cwd);
    const result = installProject({
      skillDir,
      projectHome,
      binDir: opts.binDir ?? void 0,
      env,
      platform,
      cwd,
      nodePath: process.execPath
    });
    console.log(`Installed bots ${result.version} (project): ${result.launchers.join(", ")} -> ${result.bundlePath}`);
    for (const link of result.migratedOldLinks) console.log(`  Migrated old official link: ${link}`);
    if (result.binDir === join2(result.projectHome, ".herdr-bots", "bin")) {
      console.log(`From ${result.projectHome} run: ./.herdr-bots/bin/bots setup --with-console --with-coordinator`);
      console.log("Launched agents can use bots directly. Use --global for an optional user-wide install.");
    } else {
      console.log(`Run ${result.launchers[0]} --help or add ${result.binDir} to PATH.`);
    }
  } catch (err) {
    fail(err instanceof Error ? err.message : String(err));
  }
}
main();
