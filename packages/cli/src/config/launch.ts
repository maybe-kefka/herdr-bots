import { randomUUID } from "node:crypto";
import { lstatSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { launchName, loadConfig, type LaunchConfig, type LoadedConfig } from "@herdr-bots/bots/config";
import { editJsonc } from "@herdr-bots/bots/workspace";
import type { BotsPaths } from "@herdr-bots/bots/types";

export function editLaunch(paths: BotsPaths, before: string, path: string[], value: LaunchConfig | string) {
  const after = editJsonc(before, path, value);
  const config = loadConfig(paths.home, after);
  return { after, config };
}

export function saveConfig(file: string, before: string, after: string) {
  const temp = file + "." + randomUUID() + ".tmp";
  try {
    writeFileSync(temp, after, { mode: 0o600, flag: "wx" });
    if (!lstatSync(file).isFile() || readFileSync(file, "utf8") !== before) {
      throw new Error("Config changed or is a symlink. Review the file and try again.");
    }
    renameSync(temp, file);
  } finally {
    rmSync(temp, { force: true });
  }
}

export function validateNewLaunch(config: LoadedConfig, name: string) {
  if (!launchName.test(name)) return "Use lowercase letters, digits, _ or - and start with a letter or digit.";
  if (config.namedLaunches.has(name)) return `launches.${name} already exists.`;
}

export function launchOptions(config: LoadedConfig, editDefinitions = false) {
  return [...config.namedLaunches.keys()].sort().map(name => ({
    label: "launches." + name, value: "launch:" + name,
    ...(editDefinitions && { hint: config.namedLaunches.get(name)!.sourceFile === config.file ? "edit" : "override locally" }),
  }));
}
