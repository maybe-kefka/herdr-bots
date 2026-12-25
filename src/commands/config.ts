import type { Command } from "commander";
import { randomUUID } from "node:crypto";
import { lstatSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { applyEdits, modify } from "jsonc-parser";
import { cancel, confirm, intro, isCancel, outro, password, select, text } from "@clack/prompts";
import { AdapterRegistry } from "../config/adapter-registry.js";
import { launchName, loadConfig, type LaunchConfig, type LoadedConfig } from "../config/local-config.js";
import { resolveBotsPaths } from "../workspace/paths.js";
import { resolveLaunch } from "../config/launch.js";
import { listBots } from "../workspace/registry.js";
import { loadTeam, teamNames } from "../workspace/teams.js";
import type { BotsPaths } from "../types.js";
import { addWorkspaceOption, workspaceHomeOpts } from "../workspace/cli-helpers.js";

function target(paths: BotsPaths, config: LoadedConfig, bot?: string, id?: string) {
  if (!id) return { path: bot ? ["bots", bot, "launch"] : ["defaults", "launch"], botRef: bot };
  const [team, role, ...extra] = id.split("/");
  if (!role || extra.length) throw new Error("Expected --role <team/role>.");
  const member = loadTeam(paths, team, config).roles[role];
  if (!member) throw new Error(`Unknown role ${id}`);
  return { path: ["roles", id, "launch"], botRef: member.bot, role: { team, role } };
}

function describe(paths: BotsPaths, config: LoadedConfig, bot?: string, id?: string) {
  const selected = target(paths, config, bot, id);
  const { envSource, ...launch } = resolveLaunch(config, selected);
  return { file: config.file, chain: config.layers.map(l => l.file), target: selected.path.join("."), launch };
}

function printSummary({ target, launch }: Pick<ReturnType<typeof describe>, "target" | "launch">) {
  const { matchedBy, sourceFile, name, ...settings } = launch;
  const via = target === matchedBy || target === matchedBy + ".launch" ? "" : " via " + matchedBy + ".launch";
  const reference = name && target !== "launches." + name ? " → launches." + name : "";
  console.log(target + via + reference);
  if (sourceFile) console.log(`Source: ${sourceFile}`);
  console.log(JSON.stringify(settings, (key, v) => {
    if (key === "envSource" || v === null || (Array.isArray(v) && !v.length)) return undefined;
    return v;
  }, 2));
}

export function editLaunch(paths: BotsPaths, before: string, path: string[], value: LaunchConfig | string) {
  const edits = modify(before, path, value, {
    formattingOptions: { insertSpaces: true, tabSize: 2, eol: before.includes("\r\n") ? "\r\n" : "\n" },
  });
  const after = applyEdits(before, edits);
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

const aborted = Symbol("cancelled");
async function ask<T>(answer: Promise<T | symbol>): Promise<T> {
  const value = await answer;
  if (isCancel(value)) throw aborted;
  return value;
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

async function edit(paths: BotsPaths, bot?: string, id?: string) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error("config --edit requires an interactive terminal.");
  const file = paths.localConfigFile;
  const before = readFileSync(file, "utf8");
  const config = loadConfig(paths.home, before);
  const local = config.layers.at(-1)!;
  let definition: string | undefined;
  intro(`Edit launch in ${file}`);
  if (!bot && !id) {
    const selection = await ask(select({
      message: "Choose a launch to configure",
      options: [
        { label: "Workspace default", value: "default" },
        { label: "Create named launch", value: "new" },
        ...launchOptions(config, true),
        ...listBots(paths.home).map(b => ({ label: "Bot · " + b.name, value: "bot:" + b.name })),
        ...teamNames(paths).flatMap(name => Object.keys(loadTeam(paths, name, config).roles)
          .map(role => ({ label: "Role · " + name + "/" + role, value: "role:" + name + "/" + role }))),
      ],
    }));
    if (selection === "new") {
      definition = await ask(text({ message: "Launch name", validate: name => validateNewLaunch(config, name) }));
    }
    if (selection.startsWith("launch:")) definition = selection.slice(7);
    if (selection.startsWith("bot:")) bot = selection.slice(4);
    if (selection.startsWith("role:")) id = selection.slice(5);
  }
  const path = definition ? ["launches", definition] : target(paths, config, bot, id).path;
  const old = definition ? local.launches?.[definition]
    : (id ? local.roles?.[id] : bot ? local.bots?.[bot] : local.defaults)?.launch;
  const choice = await ask(select({
    message: `Set ${path.join(".")} (replaces the whole launch)`,
    initialValue: typeof old === "string" ? "launch:" + old : old?.cli,
    options: [
      ...new AdapterRegistry(paths.metaDir).names.map(value => ({ label: value, value })),
      ...(definition ? [] : launchOptions(config)),
    ],
  }));
  let binding: LaunchConfig | string;
  if (choice.startsWith("launch:")) binding = choice.slice(7);
  else {
    const launch: LaunchConfig = typeof old === "object" && old.cli === choice ? { ...old } : { cli: choice };
    for (const field of ["model", "provider", "thinking", "command"] as const) {
      const value = (await ask(text({ message: field + " (optional)", initialValue: launch[field] ?? "", defaultValue: "" })) ?? "").trim();
      if (value) launch[field] = value;
      else delete launch[field];
    }
    const args = await ask(text({
      message: "Additional arguments as a JSON array (visible in process listings)",
      initialValue: JSON.stringify(launch.args ?? []),
      validate: raw => {
        try { const a = JSON.parse(raw); if (Array.isArray(a) && a.every(v => typeof v === "string")) return; } catch {}
        return 'Use an array of strings, e.g. ["--verbose"]';
      },
    }));
    const extra = JSON.parse(args);
    if (extra.length) launch.args = extra;
    else delete launch.args;
    const keys = Object.keys(launch.env ?? {});
    if (await ask(confirm({ message: `Replace environment variables (${keys.join(", ") || "none"})?`, initialValue: false }))) {
      const environment: Record<string, string> = Object.create(null);
      while (true) {
        const name = (await ask(text({ message: "Variable name (empty to finish)", defaultValue: "" })) ?? "").trim();
        if (!name) break;
        const value = await ask(password({ message: `${name} (stored in plain text in local config)`, mask: "*",
          validate: value => value ? undefined : "Enter a value",
        }));
        environment[name] = value;
      }
      if (Object.keys(environment).length) launch.env = environment;
      else delete launch.env;
    }
    binding = launch;
  }
  const { after, config: candidate } = editLaunch(paths, before, path, binding);
  if (definition) {
    printSummary({ target: path.join("."), launch: candidate.namedLaunches.get(definition)! });
  } else {
    printSummary(describe(paths, candidate, bot, id));
  }
  if (!(await ask(confirm({ message: "Save this launch?", initialValue: false })))) throw aborted;
  saveConfig(file, before, after);
  outro("Saved. Start a new session to use the change.");
}

export function registerConfigCommand(program: Command) {
  addWorkspaceOption(program.command("config [bot-ref]")
    .description("Inspect the default, bot or team launch. Use --edit for interactive changes."))
    .option("--role <team/role>", "Select a team role")
    .option("--edit", "Create, edit or select a launch interactively with confirmation")
    .option("--json", "Show the effective launch and source without environment values")
    .action(async (bot, opts) => {
      if (bot && opts.role) throw new Error("Choose a bot or --role.");
      if (opts.edit && opts.json) throw new Error("Choose --edit or --json.");
      const paths = resolveBotsPaths(workspaceHomeOpts(opts));
      if (opts.edit) {
        try { await edit(paths, bot, opts.role); }
        catch (error) { if (error !== aborted) throw error; cancel("No changes saved."); }
        return;
      }
      const config = loadConfig(paths.home);
      const summary = describe(paths, config, bot, opts.role);
      if (opts.json) return console.log(JSON.stringify(summary, null, 2));
      printSummary(summary);
      console.log("Use bots config --edit to configure a launch.");
    });
}
