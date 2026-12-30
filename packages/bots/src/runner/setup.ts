import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isPersonalWorkspace, resolveBotsPaths, setupAssetsDir } from "../workspace/paths.js";
import { migrateBotInstructions } from "../workspace/registry.js";
import { initBot } from "./init.js";

export interface SetupOptions {
  homeDir?: string;
  extendsConfig?: string | null;
  migrate?: boolean;
  ignoreRepos?: boolean;
  withCoordinator?: boolean;
  withImplementer?: boolean;
  withInspector?: boolean;
}

export function setupHome(options: SetupOptions = {}) {
  return setupWithTemplates(options, () => ({}));
}

export function setupWithTemplates<T extends object>(
  options: SetupOptions, extra: (scaffold: (name: string) => boolean) => T,
) {
  const { homeDir, extendsConfig, migrate, ignoreRepos, withCoordinator = false, withImplementer = false, withInspector = false } = options;
  const paths = resolveBotsPaths({ homeDir: homeDir ?? process.cwd() });
  const targetHome = paths.home;

  mkdirSync(paths.botsDir, { recursive: true });
  mkdirSync(paths.runtimeDir, { recursive: true });

  const requiredIgnoreLines = ["bin/", "runtime/", "bots.local/", "teams.local/", "*.local.*"];
  if (ignoreRepos) {
    requiredIgnoreLines.push("repos/");
  }

  let updatedGitignore = false;
  const existingIgnore = existsSync(paths.gitignoreFile)
    ? readFileSync(paths.gitignoreFile, "utf8")
    : "";
  const existingLines = new Set(existingIgnore.split(/\r?\n/).map((l) => l.trim()));
  const toAppend = requiredIgnoreLines.filter((line) => !existingLines.has(line));
  if (toAppend.length > 0) {
    const sep = existingIgnore.length === 0 || existingIgnore.endsWith("\n") ? "" : "\n";
    writeFileSync(paths.gitignoreFile, `${existingIgnore}${sep}${toAppend.join("\n")}\n`, "utf8");
    updatedGitignore = true;
  }

  const assets = setupAssetsDir();
  for (const dir of ["schemas", "types"]) {
    cpSync(join(assets, dir), join(paths.runtimeDir, dir), { recursive: true });
  }
  const createdLocalConfig = !existsSync(paths.localConfigFile);
  if (createdLocalConfig) {
    const binding = extendsConfig
      ? `"extends": ${JSON.stringify(extendsConfig)}`
      : '"defaults": { "launch": { "cli": "pi" } }';
    const config = `{\n  "$schema": "./runtime/schemas/config.schema.json",\n  ${binding}\n}\n`;
    writeFileSync(paths.localConfigFile, config, { flag: "wx", mode: 0o600 });
  }

  function scaffold(name: string): boolean {
    if (existsSync(join(paths.botsDir, name))) return false;
    initBot(name, {
      homeOpts: targetHome,
      callerCwd: isPersonalWorkspace(targetHome) ? paths.metaDir : targetHome,
      template: name,
    });
    return true;
  }

  const additional = extra(scaffold);
  const createdCoordinator = withCoordinator && scaffold("coordinator");
  const createdImplementer = withImplementer && scaffold("implementer");
  const createdInspector = withInspector && scaffold("inspector");

  return {
    home: targetHome,
    metaDir: paths.metaDir,
    botsDir: paths.botsDir,
    gitignoreFile: paths.gitignoreFile,
    migratedInstructions: migrate ? migrateBotInstructions(paths) : [],
    localConfigFile: paths.localConfigFile,
    toolTypesFile: join(paths.runtimeDir, "types", "tool.d.ts"),
    createdLocalConfig,
    ...additional,
    createdCoordinator,
    ...(withImplementer ? { createdImplementer } : {}),
    ...(withInspector ? { createdInspector } : {}),
    updatedGitignore,
  };
}
