import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  hasGlobalBinRecord, installGlobal, installProject, platformHomeFromEnv, uninstallGlobal, uninstallProject,
} from "./core/global-install.js";

declare const __HERDR_BOTS_VERSION__: string | undefined;

interface ParsedOptions {
  global: boolean;
  home: string | null;
  binDir: string | null;
  uninstall: boolean;
  help: boolean;
}

function programName(): string {
  return process.env.HERDR_BOTS_INSTALL_NAME?.trim() || "install.mjs";
}

function fail(message: string): never {
  console.error(`${programName()}: ${message}`);
  process.exit(1);
}

function quoteArg(value: string): string {
  if (/^[a-zA-Z0-9_./:=+-]+$/.test(value)) return value;
  return `'${value.replace(/'/g, "'\\''")}'`;
}

function helpText(name: string): string {
  return [
    `Usage: ${name} [--home <project> | -g|--global] [--bin-dir <dir>] [--uninstall]`,
    "",
    "Project skills link to <project>/.herdr-bots/bin/bots.",
    "User skills and --global copy the CLI to a user-owned directory and create",
    "${HERDR_BOTS_BIN_DIR:-$HOME/.local/bin}/bots (plus bots.cmd on Windows).",
    "",
    "--uninstall removes only entries and dedicated assets owned by herdr-bots.",
  ].join("\n");
}

function parseArgs(argv: string[]): ParsedOptions {
  const parsed: ParsedOptions = { global: false, home: null, binDir: null, uninstall: false, help: false };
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

function detectScope(skillDir: string, cwd: string, env: NodeJS.ProcessEnv, platform: NodeJS.Platform) {
  const home = platformHomeFromEnv(env, platform);
  const slash = (value: string) => value.replace(/\\/g, "/").replace(/\/+$/, "");
  const skill = slash(resolve(skillDir));
  const suffix = "/skills/herdr-bots";
  const root = skill.endsWith(suffix) ? skill.slice(0, -suffix.length) : skill;
  const homeRoot = slash(home);
  const compare = (value: string) => platform === "win32" ? value.toLowerCase() : value;
  const userRoots = [".agents", ".claude", ".gemini", ".gemini/antigravity", ".codex", ".pi/agent"]
    .map(base => compare(`${homeRoot}/${base}`));
  if (userRoots.includes(compare(root))) return { scope: "global" as const };
  if (root === skill) return { scope: "project" as const, projectHome: cwd };
  if (/\/\.pi\/agent$/i.test(root)) return { scope: "project" as const, projectHome: root.slice(0, -"/.pi/agent".length) };
  if (/\/\.gemini\/antigravity$/i.test(root)) {
    return { scope: "project" as const, projectHome: root.slice(0, -"/.gemini/antigravity".length) };
  }
  if (/\/(?:\.agents|\.claude|\.gemini|\.codex)$/i.test(root)) {
    return { scope: "project" as const, projectHome: root.slice(0, root.lastIndexOf("/")) };
  }
  return { scope: "project" as const, projectHome: root };
}

function main(): void {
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
  const scriptPath = process.argv[1] ? resolve(process.argv[1]) : fileURLToPath(import.meta.url);
  const skillDir = dirname(dirname(scriptPath));
  const version = typeof __HERDR_BOTS_VERSION__ === "string" && __HERDR_BOTS_VERSION__ ? __HERDR_BOTS_VERSION__ : "0.0.0";
  const detected = detectScope(skillDir, cwd, env, platform);

  try {
    if (opts.uninstall) {
      const hasBinHint = opts.binDir !== null || Boolean(env.HERDR_BOTS_BIN_DIR?.trim());
      if (opts.global || (!opts.home && detected.scope === "global") ||
          (!opts.home && hasBinHint && hasGlobalBinRecord({ binDir: opts.binDir ?? undefined, env, platform, cwd }))) {
        const result = uninstallGlobal({ binDir: opts.binDir ?? undefined, env, platform, cwd });
        if (result.status === "blocked") {
          for (const note of result.notes) console.error(note);
          for (const path of result.protected) console.error(`Protected: ${path}`);
          process.exitCode = 1;
          return;
        }
        if (result.status === "nothing") {
          const notes = result.notes.length ? result.notes : [`No owned herdr-bots installation found in ${result.binDir}.`];
          for (const note of notes) console.log(note);
          return;
        }
        console.log(`Removed herdr-bots global launchers from ${result.binDir}`);
        for (const path of result.removed) console.log(`  removed ${path}`);
        for (const path of result.missing) console.log(`  already missing ${path}`);
        if (result.installRootRemoved) console.log(`Removed copied CLI assets: ${result.installRoot}`);
        else if (result.removed.includes(result.manifestFile)) {
          console.log(`Removed copied CLI assets under ${result.installRoot}.`);
        }
        for (const note of result.notes) console.log(note);
        return;
      }
      const projectHome = opts.home ?? (detected.scope === "project" ? detected.projectHome : cwd);
      const result = uninstallProject({
        skillDir, projectHome, binDir: opts.binDir ?? undefined, env, platform, cwd, nodePath: process.execPath,
      });
      if (result.status === "blocked") {
        for (const note of result.notes) console.error(note);
        for (const path of result.protected) console.error(`Protected: ${path}`);
        process.exitCode = 1;
        return;
      }
      if (result.status === "nothing") {
        const notes = result.notes.length ? result.notes : [`No owned herdr-bots project launcher found in ${result.binDir}.`];
        for (const note of notes) console.log(note);
        return;
      }
      console.log(`Removed herdr-bots project launcher: ${result.removed.join(", ")}`);
      return;
    }

    if (opts.global || (!opts.home && detected.scope === "global")) {
      const result = installGlobal({
        skillDir, version, binDir: opts.binDir ?? undefined, env, platform, cwd, nodePath: process.execPath,
      });
      console.log(`Installed bots ${result.version} (global) from ${result.sourceSkillDir}`);
      console.log(`  CLI assets: ${result.installRoot} (copied; keeps working after the source Skill is removed or moved)`);
      for (const launcher of result.launchers) console.log(`  Launcher: ${launcher} -> ${result.cliPath}`);
      for (const link of result.migratedOldLinks) console.log(`  Migrated old official link: ${link}`);
      const script = platform === "win32" ? "install.mjs" : "install.sh";
      const defaultBin = resolve(result.home, ".local", "bin");
      const binFlag = result.binDir === defaultBin ? "" : ` --bin-dir ${quoteArg(result.binDir)}`;
      const installerPath = quoteArg(join(result.sourceSkillDir, "scripts", script));
      console.log(`Update: rerun ${installerPath} --global${binFlag} (or node scripts/install.mjs --global${binFlag}).`);
      console.log(`Uninstall: run "bots uninstall --global${binFlag}" or rerun the installer with --uninstall --global${binFlag}.`);
      console.log(`Add ${result.binDir} to PATH if it is not already listed.`);
      return;
    }

    const projectHome = opts.home ?? (detected.scope === "project" ? detected.projectHome : cwd);
    const result = installProject({
      skillDir, projectHome, binDir: opts.binDir ?? undefined, env, platform, cwd, nodePath: process.execPath,
    });
    console.log(`Installed bots ${result.version} (project): ${result.launchers.join(", ")} -> ${result.bundlePath}`);
    for (const link of result.migratedOldLinks) console.log(`  Migrated old official link: ${link}`);
    if (result.binDir === join(result.projectHome, ".herdr-bots", "bin")) {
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
