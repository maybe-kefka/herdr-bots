import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { runtimeEntries } from "../config/runtime-entries.js";
import { isPersonalWorkspace, resolveBotsPaths } from "../workspace/paths.js";
import { migrateBotInstructions } from "../workspace/registry.js";
import { initBot } from "./init.js";

export function setupHome({
  homeDir,
  extendsConfig = null,
  migrate = false,
  ignoreRepos = false,
  withSupervisor = false,
  withRouter = false,
  withCoordinator = false,
  withImplementer = false,
  withInspector = false,
}: {
  homeDir?: string;
  extendsConfig?: string | null;
  migrate?: boolean;
  ignoreRepos?: boolean;
  withSupervisor?: boolean;
  withRouter?: boolean;
  withCoordinator?: boolean;
  withImplementer?: boolean;
  withInspector?: boolean;
} = {}) {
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

  const { assetsRoot } = runtimeEntries();
  cpSync(join(assetsRoot, "schemas"), join(paths.runtimeDir, "schemas"), { recursive: true });
  cpSync(join(assetsRoot, "types"), join(paths.runtimeDir, "types"), { recursive: true });
  const createdLocalConfig = !existsSync(paths.localConfigFile);
  if (createdLocalConfig) {
    const binding = extendsConfig
      ? `"extends": ${JSON.stringify(extendsConfig)}`
      : '"defaults": { "launch": { "cli": "pi" } }';
    const config = `{\n  "$schema": "./runtime/schemas/config.schema.json",\n  ${binding}\n}\n`;
    writeFileSync(paths.localConfigFile, config, { flag: "wx", mode: 0o600 });
  }

  function scaffold(name: "coordinator" | "supervisor" | "router" | "implementer" | "inspector"): boolean {
    if (existsSync(join(paths.botsDir, name))) return false;
    initBot(name, {
      homeOpts: targetHome,
      callerCwd: isPersonalWorkspace(targetHome) ? paths.metaDir : targetHome,
      template: name,
    });
    return true;
  }

  const createdSupervisor = withSupervisor && scaffold("supervisor");
  const createdRouter = withRouter && scaffold("router");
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
    ...(withSupervisor ? { createdSupervisor } : {}),
    ...(withRouter ? { createdRouter } : {}),
    createdCoordinator,
    ...(withImplementer ? { createdImplementer } : {}),
    ...(withInspector ? { createdInspector } : {}),
    updatedGitignore,
  };
}
