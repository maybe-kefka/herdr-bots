import { createHash } from "node:crypto";
import {
  chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, readlinkSync, realpathSync,
  renameSync, rmdirSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync,
} from "node:fs";
import { randomUUID } from "node:crypto";
import { homedir } from "node:os";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { spawnSync } from "node:child_process";

export const GLOBAL_PRODUCT = "herdr-bots";
export const GLOBAL_SCHEMA_VERSION = 1;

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

export function toPosixPath(value: string): string {
  return value.split(sep).join("/").replace(/\\/g, "/");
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

export function defaultUserBinDir(env: NodeJS.ProcessEnv = process.env, home = platformHomeFromEnv(env)): string {
  const override = env.HERDR_BOTS_BIN_DIR?.trim();
  return override ? resolve(override) : resolve(home, ".local", "bin");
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

function cmdQuote(value: string): string {
  return `"${value.replaceAll("%", "%%")}"`;
}

export function buildLauncherContent(_platform: NodeJS.Platform, nodePath: string, cliPath: string): string {
  return `#!/bin/sh\nexec ${shellQuote(nodePath)} ${shellQuote(cliPath)} "$@"\n`;
}

export function buildCmdLauncherContent(nodePath: string, cliPath: string): string {
  return `@echo off\r\n${cmdQuote(nodePath)} ${cmdQuote(cliPath)} %*\r\n`;
}

export function launcherFiles(platform: NodeJS.Platform, nodePath: string, cliPath: string): { name: string; content: string }[] {
  const files = [{ name: "bots", content: buildLauncherContent(platform, nodePath, cliPath) }];
  if (platform === "win32") {
    files.push({ name: "bots.cmd", content: buildCmdLauncherContent(nodePath, cliPath) });
  }
  return files;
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
      if (typeof item.name !== "string" || !item.name || item.name.includes("/") || item.name.includes("\\") ||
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
  const rootStat = lstatSync(installRoot, { throwIfNoEntry: false });
  if (!rootStat) {
    if (existing) throw new Error(`Existing install manifest has no install directory: ${installRoot}`);
    return;
  }
  if (!rootStat.isDirectory()) {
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
    const stat = lstatSync(current, { throwIfNoEntry: false });
    if (stat && !stat.isDirectory()) {
      throw new Error(`Conflict: ${current} is not a directory. Inspect and back up the path before installing.`);
    }
    if (!stat) break;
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
  const existing = readGlobalManifest(layout.manifestFile);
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
  if (lstatSync(layout.binDir, { throwIfNoEntry: false }) &&
      !lstatSync(layout.binDir).isDirectory()) {
    throw new Error(`Conflict: launcher directory ${layout.binDir} is not a directory. Inspect or back it up first.`);
  }

  const desired = launcherFiles(platform, nodePath, layout.cliPath);
  const oldBin = existing?.bins[layout.binDir]?.entries ?? [];
  const oldEntries = new Map(oldBin.map(entry => [entry.name, entry.sha256]));
  const migratedOldLinks: string[] = [];
  const replaceEntries: { name: string; content: string; sha256: string; dest: string }[] = [];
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

  // Apply only after every target has been verified.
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

  return {
    scope: "global",
    version,
    home: layout.home,
    binDir: layout.binDir,
    installRoot: layout.installRoot,
    manifestFile: layout.manifestFile,
    cliPath: layout.cliPath,
    sourceSkillDir: skillDir,
    launchers: replaceEntries.map(item => item.dest),
    updated: Boolean(existing),
    migratedOldLinks,
  };
}

function pruneEmptyDirectories(root: string): void {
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
    if (empty) {
      try {
        rmdirSync(dir);
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }
  if (existsSync(root)) visit(root);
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
    result.notes.push(`Install manifest is not a regular file: ${layout.manifestFile}`);
    return result;
  }
  let manifest: GlobalManifest;
  try {
    manifest = readGlobalManifest(layout.manifestFile)!;
  } catch (err) {
    result.status = "blocked";
    result.protected.push(layout.manifestFile);
    result.notes.push(err instanceof Error ? err.message : String(err));
    return result;
  }

  const binKey = layout.binDir;
  const binRecord = manifest.bins[binKey];
  if (!binRecord) {
    result.notes.push(`No owned herdr-bots launchers recorded for ${layout.binDir}.`);
    for (const name of ["bots", "bots.cmd"]) {
      const dest = join(layout.binDir, name);
      if (lstatSync(dest, { throwIfNoEntry: false })) {
        result.notes.push(`Left unrecognized ${dest} untouched because it is not recorded as owned.`);
      }
    }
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
  pruneEmptyDirectories(layout.installRoot);
  result.installRootRemoved = !existsSync(layout.installRoot);
  result.status = "removed";
  return result;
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
  if (platform !== "win32") chmodSync(bundlePath, 0o755);
  if (lstatSync(binDir, { throwIfNoEntry: false }) && !lstatSync(binDir).isDirectory()) {
    throw new Error(`Conflict: launcher directory ${binDir} is not a directory.`);
  }

  const migratedOldLinks: string[] = [];
  const launchers: string[] = [];
  const updated = existsSync(join(binDir, "bots"));
  mkdirSync(binDir, { recursive: true });

  if (platform === "win32") {
    const desired = launcherFiles(platform, nodePath, bundlePath);
    for (const item of desired) {
      const dest = join(binDir, item.name);
      const stat = lstatSync(dest, { throwIfNoEntry: false });
      if (stat?.isSymbolicLink() && isKnownOldOfficialLink(dest)) {
        migratedOldLinks.push(dest);
      } else if (stat && (!stat.isFile() || readFileSync(dest, "utf8") !== item.content)) {
        throw new Error(
          `Conflict: ${dest} exists and differs from the herdr-bots launcher. Back up or move it before installing.`
        );
      }
    }
    for (const item of desired) {
      const dest = join(binDir, item.name);
      if (lstatSync(dest, { throwIfNoEntry: false })?.isSymbolicLink()) unlinkSync(dest);
      atomicWrite(dest, item.content, 0o755);
      launchers.push(dest);
    }
  } else {
    const dest = join(binDir, "bots");
    const stat = lstatSync(dest, { throwIfNoEntry: false });
    if (stat) {
      if (stat.isSymbolicLink()) {
        if (!isKnownOldOfficialLink(dest)) {
          const target = resolve(dirname(dest), readlinkSync(dest));
          if (!samePath(target, bundlePath)) {
            // Existing project links are refreshed only when they point at a herdr-bots bundle.
            throw new Error(
              `Conflict: ${dest} is a symlink to ${target}. Back up or remove it before installing.`
            );
          }
        } else {
          migratedOldLinks.push(dest);
        }
        unlinkSync(dest);
      } else if (stat.isFile() && readFileSync(dest, "utf8") === buildLauncherContent(platform, nodePath, bundlePath)) {
        rmSync(dest);
      } else {
        throw new Error(
          `Conflict: ${dest} exists and is not a herdr-bots launcher. Back up or move it before installing.`
        );
      }
    }
    symlinkSync(bundlePath, dest);
    launchers.push(dest);
  }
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
    launchers,
    updated,
    migratedOldLinks,
  };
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
  const expected = launcherFiles(platform, nodePath, bundlePath);
  const candidates = ["bots", "bots.cmd"];
  const verified: string[] = [];
  for (const name of candidates) {
    const dest = join(binDir, name);
    const stat = lstatSync(dest, { throwIfNoEntry: false });
    if (!stat) continue;
    if (stat.isSymbolicLink()) {
      const raw = readlinkSync(dest);
      const target = resolve(dirname(dest), raw);
      if (samePath(target, bundlePath)) {
        verified.push(dest);
      } else if (isKnownOldOfficialLink(dest)) {
        verified.push(dest);
      } else {
        result.protected.push(dest);
        result.notes.push(`Protected foreign symlink: ${dest}`);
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
    result.notes.push("Project uninstall refused without deleting anything.");
    return result;
  }
  if (verified.length === 0) {
    result.notes.push(`No owned herdr-bots project launcher found in ${binDir}.`);
    return result;
  }
  for (const dest of verified) {
    unlinkSync(dest);
    result.removed.push(dest);
  }
  result.status = "removed";
  return result;
}
