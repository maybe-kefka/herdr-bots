import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync,
  rmSync, symlinkSync, readlinkSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, relative } from "node:path";
import { PACKAGE_ROOT } from "@herdr-bots/bots/workspace";

const skillSource = join(PACKAGE_ROOT, "skills", "herdr-bots");
const rootVersion = JSON.parse(readFileSync(join(PACKAGE_ROOT, "package.json"), "utf8")).version as string;

function findNpmCli(): string {
  const candidates: string[] = [];
  const execDir = dirname(process.execPath);
  const realDir = dirname(realpathSync(process.execPath));
  if (process.env.npm_execpath && process.env.npm_execpath.endsWith(".js") && existsSync(process.env.npm_execpath)) {
    candidates.push(process.env.npm_execpath);
  }
  for (const dir of [execDir, realDir]) {
    candidates.push(join(dir, "node_modules", "npm", "bin", "npm-cli.js"));
    candidates.push(join(dir, "..", "lib", "node_modules", "npm", "bin", "npm-cli.js"));
    candidates.push(join(dir, "..", "lib", "node_modules", "npm", "bin", "npm-cli.js"));
  }
  const found = candidates.find(candidate => existsSync(candidate));
  if (!found) throw new Error(`npm-cli.js not found; tried:\n${candidates.join("\n")}`);
  return found;
}

const npmCli = findNpmCli();

function entries(root: string, current = root): string[] {
  if (!existsSync(root)) return [];
  return readdirSync(current, { withFileTypes: true }).flatMap(entry => {
    const full = join(current, entry.name);
    if (entry.isDirectory()) return entries(root, full);
    return [relative(root, full)];
  }).sort();
}

function sandbox(t: TestContext) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), "hb-npm-")));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const root = join(base, "npm sandbox 中文 100% %pair%");
  const home = join(root, "home");
  const prefix = join(root, "npm prefix 中文 100% %pair%");
  const cache = join(root, "cache");
  const temp = join(root, "temp");
  for (const dir of [home, prefix, cache, temp]) mkdirSync(dir, { recursive: true });
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(npm_config_|MISE_|HERDR_BOTS_|BOTS_)/i.test(key)) continue;
    env[key] = value;
  }
  Object.assign(env, {
    HOME: home,
    USERPROFILE: home,
    XDG_CONFIG_HOME: join(home, ".config"),
    XDG_CACHE_HOME: join(home, ".cache"),
    TMPDIR: temp,
    TMP: temp,
    TEMP: temp,
    pair: "NPM_SHOULD_NOT_EXPAND",
    npm_config_prefix: prefix,
    npm_config_cache: cache,
    npm_config_userconfig: join(home, ".npmrc"),
    npm_config_globalconfig: join(root, "globalnpmrc"),
    npm_config_offline: "true",
    npm_config_audit: "false",
    npm_config_fund: "false",
    npm_config_update_notifier: "false",
    npm_config_registry: "http://127.0.0.1:9",
    npm_config_loglevel: "error",
    PATH: [dirname(process.execPath), "/usr/bin", "/bin"].join(":"),
  });
  let seq = 0;
  function copySkill(host = join(root, `host ${seq++}`)) {
    const dir = join(host, ".agents", "skills", "herdr-bots");
    cpSync(skillSource, dir, { recursive: true });
    return dir;
  }
  function npm(args: string[], options: { cwd?: string; env?: NodeJS.ProcessEnv } = {}) {
    return spawnSync(process.execPath, [npmCli, ...args], {
      cwd: options.cwd ?? root,
      env: options.env ?? env,
      encoding: "utf8",
      timeout: 120000,
    });
  }
  function installedBin() {
    return join(prefix, "bin", "bots");
  }
  function installedPackage() {
    return join(prefix, "lib", "node_modules", "herdr-bots");
  }
  function runInstalled(args: string[] = ["--version"], options: { cwd?: string; env?: NodeJS.ProcessEnv } = {}) {
    return spawnSync(installedBin(), args, {
      cwd: options.cwd ?? home,
      env: options.env ?? env,
      encoding: "utf8",
      timeout: 30000,
    });
  }
  return { base, root, home, prefix, cache, temp, env, copySkill, npm, installedBin, installedPackage, runInstalled };
}

function installLinks(sb: ReturnType<typeof sandbox>, label: string, source: string) {
  const res = sb.npm(["install", "-g", "--install-links", source]);
  assert.equal(res.status, 0, `${label}: ${res.stderr}`);
  return res;
}

test("Skill package manifest is minimal, private, version-synced and ships no installer scripts", () => {
  const packageFile = join(skillSource, "package.json");
  assert.equal(existsSync(packageFile), true, "skills/herdr-bots/package.json is required");
  const pkg = JSON.parse(readFileSync(packageFile, "utf8"));
  assert.equal(pkg.name, "herdr-bots");
  assert.equal(pkg.private, true);
  assert.equal(pkg.version, rootVersion);
  assert.deepEqual(pkg.bin, { bots: "./scripts/bots.mjs" });
  assert.equal("scripts" in pkg, false, "the Skill package must not define install hooks");
  assert.equal("dependencies" in pkg, false);
  assert.equal("devDependencies" in pkg, false);
  assert.equal("optionalDependencies" in pkg, false);
  assert.equal(existsSync(join(skillSource, "scripts", "install.sh")), false);
  assert.equal(existsSync(join(skillSource, "scripts", "install.mjs")), false);
  assert.equal(existsSync(join(PACKAGE_ROOT, "packages", "cli", "src", "install.ts")), false);
  assert.equal(existsSync(join(PACKAGE_ROOT, "packages", "bots", "src", "core", "global-install.ts")), false);
  assert.equal(existsSync(join(PACKAGE_ROOT, "packages", "cli", "src", "commands", "uninstall.ts")), false);
  assert.equal(existsSync(join(PACKAGE_ROOT, "packages", "bots", "src", "runner", "launchers.ts")), true);
});

test("isolated offline npm --install-links reproduces the global lifecycle and preserves user data", t => {
  const sb = sandbox(t);
  const personal = join(sb.home, ".herdr-bots");
  mkdirSync(join(personal, "bots.local", "helper"), { recursive: true });
  writeFileSync(join(personal, "config.local.jsonc"), "{ // personal config\n}\n");
  writeFileSync(join(personal, "bots.local", "helper", "AGENTS.local.md"), "private memory\n");
  const source = sb.copySkill();

  installLinks(sb, "initial install", source);
  assert.equal(lstatSync(sb.installedPackage()).isDirectory(), true, "install-links must copy instead of symlink");
  assert.equal(lstatSync(sb.installedPackage()).isSymbolicLink(), false);
  let run = sb.runInstalled();
  assert.equal(run.status, 0, run.stderr);
  assert.equal(run.stdout.trim(), rootVersion);
  run = sb.runInstalled(["--skill"]);
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /# bots manual \(herdr-bots\)/);
  assert.match(run.stdout, /--install-links/);
  assert.match(run.stdout, /npm uninstall -g herdr-bots/);

  // Reinstall from an updated local Skill refreshes copied files even with the same version.
  const marker = "# NPM_UPDATE_MARKER\n";
  writeFileSync(join(source, "SKILL.md"), `${readFileSync(join(source, "SKILL.md"), "utf8")}\n${marker}`, "utf8");
  const pkgFile = join(source, "package.json");
  const pkg = JSON.parse(readFileSync(pkgFile, "utf8"));
  pkg.version = "9.9.9-local";
  writeFileSync(pkgFile, `${JSON.stringify(pkg, null, 2)}\n`, "utf8");
  const repeat = sb.npm(["install", "-g", "--install-links", source]);
  assert.equal(repeat.status, 0, repeat.stderr);
  assert.equal(readFileSync(join(sb.installedPackage(), "SKILL.md"), "utf8").includes(marker), true);
  assert.equal(JSON.parse(readFileSync(join(sb.installedPackage(), "package.json"), "utf8")).version, "9.9.9-local");
  assert.equal(sb.runInstalled().status, 0);

  const uninstall = sb.npm(["uninstall", "-g", "herdr-bots"]);
  assert.equal(uninstall.status, 0, uninstall.stderr);
  assert.equal(existsSync(sb.installedBin()), false);
  assert.equal(existsSync(sb.installedPackage()), false);
  assert.deepEqual(entries(sb.prefix), [], `unexpected npm prefix residue: ${entries(sb.prefix).join(", ")}`);
  assert.equal(readFileSync(join(personal, "config.local.jsonc"), "utf8"), "{ // personal config\n}\n");
  assert.equal(readFileSync(join(personal, "bots.local", "helper", "AGENTS.local.md"), "utf8"), "private memory\n");
  assert.equal(existsSync(join(source, "scripts", "bots.mjs")), true);
  const again = sb.npm(["uninstall", "-g", "herdr-bots"]);
  assert.equal(again.status, 0, again.stderr);
  assert.equal(readFileSync(join(source, "scripts", "bots.mjs"), "utf8").length > 0, true);
});

test("global bots survives deletion of the host Skill and uninstalls cleanly", t => {
  const sb = sandbox(t);
  const host = join(sb.root, "host project");
  const source = sb.copySkill(host);
  const manifest = '{"name":"host-project","private":true}\n';
  writeFileSync(join(host, "package.json"), manifest);
  const checkHost = () => {
    assert.equal(readFileSync(join(host, "package.json"), "utf8"), manifest);
    assert.equal(existsSync(join(host, "package-lock.json")), false);
    assert.equal(existsSync(join(host, "node_modules")), false);
  };
  const install = sb.npm(["install", "-g", "--install-links", source], { cwd: host });
  assert.equal(install.status, 0, install.stderr);
  assert.deepEqual(readdirSync(join(sb.prefix, "bin")), ["bots"]);
  checkHost();
  rmSync(source, { recursive: true });
  const run = sb.runInstalled(["--version"], { cwd: host });
  assert.equal(run.status, 0, run.stderr);
  assert.equal(run.stdout.trim(), rootVersion);
  const uninstall = sb.npm(["uninstall", "-g", "herdr-bots"], { cwd: host });
  assert.equal(uninstall.status, 0, uninstall.stderr);
  assert.equal(existsSync(sb.installedPackage()), false);
  assert.deepEqual(entries(sb.prefix), []);
  checkHost();
});

test("a copied Skill in a linked worktree runs its own bots without replacing the host launchers", t => {
  const sb = sandbox(t);
  const host = join(sb.root, "main");
  const checkout = join(sb.root, "linked worktree");
  mkdirSync(host);
  // An orphan worktree exercises Git's real layout with an empty history.
  for (const args of [["init", "-q"], ["worktree", "add", "--orphan", "-b", "linked", checkout]]) {
    const git = spawnSync("git", args, {
      cwd: host, env: { HOME: sb.home, PATH: process.env.PATH }, encoding: "utf8", timeout: 10000,
    });
    assert.ifError(git.error);
    assert.equal(git.status, 0, git.stderr);
  }
  const meta = join(host, ".herdr-bots");
  const runtime = join(meta, "runtime");
  const mainBin = join(runtime, "bin");
  const coreBin = join(runtime, "bin-core");
  const env = { ...sb.env, PATH: [mainBin, coreBin, sb.env.PATH].join(delimiter) };
  const entry = join(sb.copySkill(checkout), "scripts", "bots.mjs");
  function bots(...args: string[]) {
    const result = spawnSync(process.execPath, [entry, ...args, "--home", host], {
      cwd: checkout, env, encoding: "utf8", timeout: 10000,
    });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout;
  }
  bots("setup", "--with-implementer");
  for (const bin of [mainBin, coreBin]) {
    mkdirSync(bin, { recursive: true });
    writeFileSync(join(bin, "bots"), "original bots\n");
  }
  writeFileSync(join(mainBin, "board"), "original board\n");
  mkdirSync(join(meta, "adapters"), { recursive: true });
  const probe = `
    console.log(process.env.PATH);
    require("node:child_process").execFileSync("bots", ["--version"], { stdio: "inherit" });
  `;
  writeFileSync(join(meta, "adapters", "probe.mjs"), `export default {
    name: "probe", binary: process.execPath, capabilities: [],
    build: ({ context }) => ({ args: ["-e", ${JSON.stringify(probe)}, context.promptFiles[0].path] }),
  };`);
  const args = ["implementer", "--cli", "probe", "--no-repo"];
  const plan = JSON.parse(bots("resolve", ...args, "--json"));
  const path: string[] = plan.childEnvVars.PATH.split(delimiter);
  const bin = path[0];
  assert.equal(dirname(bin), join(runtime, "bin-alt"));
  assert.match(bin, /[\\/][0-9a-f]{12}$/);
  assert.equal(existsSync(dirname(bin)), false);
  assert.equal(path.includes(mainBin), false);
  assert.equal(path.includes(coreBin), false);
  assert.deepEqual(bots("run", ...args).trim().split(/\r?\n/), [plan.childEnvVars.PATH, rootVersion]);
  assert.deepEqual(readdirSync(bin), ["bots"]);
  assert.ok(readFileSync(join(bin, "bots"), "utf8").includes(entry));
  for (const dir of [mainBin, coreBin]) assert.equal(readFileSync(join(dir, "bots"), "utf8"), "original bots\n");
  assert.equal(readFileSync(join(mainBin, "board"), "utf8"), "original board\n");
  for (const dir of [host, checkout]) assert.equal(existsSync(join(dir, "node_modules")), false);
});

test("packed tarball survives source deletion and uninstalls cleanly", t => {
  const sb = sandbox(t);
  const tarSource = sb.copySkill();
  const pack = sb.npm(["pack", "--pack-destination", sb.root], { cwd: tarSource });
  assert.equal(pack.status, 0, pack.stderr);
  const tgzName = pack.stdout.trim().split(/\r?\n/).pop()!;
  const tgz = join(sb.root, tgzName);
  assert.equal(existsSync(tgz), true, `pack output: ${pack.stdout}`);
  const installTgz = sb.npm(["install", "-g", tgz]);
  assert.equal(installTgz.status, 0, installTgz.stderr);
  rmSync(tarSource, { recursive: true, force: true });
  const run = sb.runInstalled();
  assert.equal(run.status, 0, run.stderr);
  assert.equal(run.stdout.trim(), rootVersion);
  const uninstall = sb.npm(["uninstall", "-g", "herdr-bots"]);
  assert.equal(uninstall.status, 0, uninstall.stderr);
  assert.deepEqual(entries(sb.prefix), []);
});

test("plain local directory install links the source and documents dangling-bin cleanup risk", t => {
  const sb = sandbox(t);
  const source = sb.copySkill();
  const install = sb.npm(["install", "-g", source]);
  assert.equal(install.status, 0, install.stderr);
  if (!lstatSync(sb.installedPackage()).isSymbolicLink()) {
    t.diagnostic("npm copied the local directory instead of symlinking it");
    return;
  }
  assert.equal(sb.runInstalled().status, 0);
  renameSync(source, `${source}-moved`);
  assert.notEqual(sb.runInstalled().status, 0, "linked entry breaks after moving the source directory");
  const uninstall = sb.npm(["uninstall", "-g", "herdr-bots"]);
  assert.equal(uninstall.status, 0, uninstall.stderr);
  assert.equal(existsSync(sb.installedPackage()), false);
  // npm 11 can leave a dangling bin symlink when the linked source was moved/deleted before uninstall.
  // If a future npm cleans it up, that is safe too; a regular file would be unexpected residue.
  let remainingBin = false;
  try {
    const stat = lstatSync(sb.installedBin());
    remainingBin = true;
    assert.equal(stat.isSymbolicLink(), true, "uninstall left a non-symlink bin file behind");
  } catch {
    remainingBin = false;
  }
  t.diagnostic(remainingBin ? "npm left the documented dangling bin symlink" : "npm removed the bin link cleanly");
});

test("partial npm conflicts: fresh conflicts abort cleanly, reinstall can overwrite an edited launcher", t => {
  // Combined fresh conflict: hand-written regular bin + foreign package directory.
  const combined = sandbox(t);
  const sourceA = combined.copySkill();
  mkdirSync(join(combined.prefix, "bin"), { recursive: true });
  mkdirSync(combined.installedPackage(), { recursive: true });
  writeFileSync(combined.installedBin(), "#!/bin/sh\necho user-owned\n", "utf8");
  writeFileSync(join(combined.installedPackage(), "keep.txt"), "keep\n", "utf8");
  let result = combined.npm(["install", "-g", "--install-links", sourceA]);
  assert.notEqual(result.status, 0);
  assert.match(`${result.stdout}\n${result.stderr}`, /EEXIST/i);
  assert.equal(readFileSync(combined.installedBin(), "utf8"), "#!/bin/sh\necho user-owned\n");
  assert.equal(readFileSync(join(combined.installedPackage(), "keep.txt"), "utf8"), "keep\n");

  // Fresh conflict with a foreign symlink (including a dangling target) preserves the link and adds no package.
  const foreignLink = sandbox(t);
  const sourceB = foreignLink.copySkill();
  mkdirSync(join(foreignLink.prefix, "bin"), { recursive: true });
  const otherTarget = join(foreignLink.root, "other", "bots.mjs");
  mkdirSync(join(foreignLink.root, "other"), { recursive: true });
  writeFileSync(otherTarget, "// foreign\n", "utf8");
  symlinkSync(otherTarget, foreignLink.installedBin());
  result = foreignLink.npm(["install", "-g", "--install-links", sourceB]);
  assert.notEqual(result.status, 0);
  assert.match(`${result.stdout}\n${result.stderr}`, /EEXIST/i);
  assert.equal(readlinkSync(foreignLink.installedBin()), otherTarget);
  assert.equal(existsSync(foreignLink.installedPackage()), false);
  rmSync(foreignLink.installedBin());
  symlinkSync(join(foreignLink.root, "missing", "bots.mjs"), foreignLink.installedBin());
  result = foreignLink.npm(["install", "-g", "--install-links", sourceB]);
  assert.notEqual(result.status, 0);
  assert.match(`${result.stdout}\n${result.stderr}`, /EEXIST/i);
  assert.equal(readlinkSync(foreignLink.installedBin()), join(foreignLink.root, "missing", "bots.mjs"));
  assert.equal(existsSync(foreignLink.installedPackage()), false);

  // Partial update risk: with an existing npm-owned package, a hand-replaced launcher is overwritten on reinstall.
  const update = sandbox(t);
  const sourceC = update.copySkill();
  installLinks(update, "update setup", sourceC);
  rmSync(update.installedBin());
  writeFileSync(update.installedBin(), "#!/bin/sh\necho user-edited\n", "utf8");
  result = update.npm(["install", "-g", "--install-links", sourceC]);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(lstatSync(update.installedBin()).isSymbolicLink(), true,
    "npm 11 overwrites an edited launcher when the package is already installed");
  assert.equal(readFileSync(update.installedBin(), "utf8").includes("echo user-edited"), false);
  assert.equal(update.runInstalled().status, 0);
});

test("hand-written global launcher is protected; npm package-directory replacement is verified as a risk", t => {
  const sb = sandbox(t);
  const source = sb.copySkill();
  mkdirSync(join(sb.prefix, "bin"), { recursive: true });
  const handwritten = sb.installedBin();
  writeFileSync(handwritten, "#!/bin/sh\necho user-owned\n", "utf8");
  const protectedInstall = sb.npm(["install", "-g", "--install-links", source]);
  assert.notEqual(protectedInstall.status, 0);
  assert.match(`${protectedInstall.stdout}\n${protectedInstall.stderr}`, /EEXIST|already exists/i);
  assert.equal(readFileSync(handwritten, "utf8"), "#!/bin/sh\necho user-owned\n");
  assert.equal(existsSync(sb.installedPackage()), false);
  rmSync(handwritten);

  const foreign = join(sb.installedPackage(), "keep.txt");
  mkdirSync(sb.installedPackage(), { recursive: true });
  writeFileSync(foreign, "user-owned\n", "utf8");
  const overwrite = sb.npm(["install", "-g", "--install-links", source]);
  assert.equal(overwrite.status, 0, overwrite.stderr);
  assert.equal(existsSync(foreign), false, "npm replaces a foreign package directory; preflight backup is required");
  assert.equal(JSON.parse(readFileSync(join(sb.installedPackage(), "package.json"), "utf8")).name, "herdr-bots");
  const uninstall = sb.npm(["uninstall", "-g", "herdr-bots"]);
  assert.equal(uninstall.status, 0, uninstall.stderr);
  assert.deepEqual(entries(sb.prefix), []);
});
