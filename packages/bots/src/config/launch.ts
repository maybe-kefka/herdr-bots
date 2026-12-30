import { dirname, isAbsolute, resolve } from "node:path";
import type { RoleKey } from "../types.js";
import type { LaunchConfig, LoadedConfig } from "./types.js";
import { expandTilde } from "../workspace/paths.js";
import type { LaunchEntry, LaunchOverrides, ResolvedLaunch } from "../types.js";

function normalizeProvider(provider?: string | null): string | null {
  const value = provider?.trim();
  return !value || value === "default" || value === "默认" ? null : value;
}

type ConfigPath = (string | number)[];

function normalize(entry: LaunchConfig, file: string, path: ConfigPath, fallback: LaunchEntry[]): LaunchEntry {
  const envKeys = Object.keys(entry.env ?? {});
  const command = entry.command && expandTilde(entry.command);
  return {
    cli: entry.cli.trim(),
    provider: normalizeProvider(entry.provider),
    model: entry.model?.trim() || null,
    thinking: entry.thinking?.trim() || null,
    fallback,
    ...(command && { command: !isAbsolute(command) && /[/\\]/.test(command) ? resolve(dirname(file), command) : command }),
    ...(entry.args?.length && { args: entry.args }),
    // 启动计划可序列化。环境值只在实际启动目标进程时读取。
    ...(envKeys.length && { envKeys, envSource: { file, path: [...path, "env"] } }),
  };
}

export function configuredCommands(config: LoadedConfig): Map<string, Set<string | undefined>> {
  const commands = new Map<string, Set<string | undefined>>();
  function visit(entry: LaunchEntry) {
    if (!commands.has(entry.cli)) commands.set(entry.cli, new Set());
    commands.get(entry.cli)!.add(entry.command);
    entry.fallback.forEach(visit);
  }
  config.launches.forEach(visit);
  return commands;
}

export function collectLaunches(layers: LoadedConfig["layers"]) {
  const bindings = new Map<string, { entry: LaunchConfig | string; file: string; path: string[] }>();
  const definitions = new Map<string, { entry: LaunchConfig; file: string }>();
  for (const { file, defaults, bots, roles, launches } of layers) {
    for (const [name, entry] of Object.entries(launches ?? {})) definitions.set(name, { entry, file });
    function bind(path: string[], entry?: LaunchConfig | string) {
      if (entry) bindings.set(path.join("."), { entry, file, path: [...path, "launch"] });
    }
    bind(["defaults"], defaults?.launch);
    for (const [ref, bot] of Object.entries(bots ?? {})) bind(["bots", ref], bot.launch);
    for (const [id, role] of Object.entries(roles ?? {})) bind(["roles", id], role.launch);
  }
  const namedLaunches = new Map<string, ResolvedLaunch>();
  const visiting = new Set<string>();

  function expand(entry: LaunchConfig | string, file: string, path: ConfigPath): LaunchEntry {
    if (typeof entry === "string") return named(entry, file, path);
    const fallback = (entry.fallback ?? []).map((item, index) => expand(item, file, [...path, "fallback", index]));
    return normalize(entry, file, path, fallback);
  }

  function named(name: string, file: string, path: ConfigPath): ResolvedLaunch {
    const cached = namedLaunches.get(name);
    if (cached) return cached;
    const definition = definitions.get(name);
    if (!definition || visiting.has(name)) {
      const key = path.map((part, i) => typeof part === "number" ? `[${part}]` : (i ? "." : "") + part).join("");
      const reason = definition
        ? `circular launch reference: ${[...visiting, name].join(" -> ")}`
        : `unknown launch "${name}"`;
      throw new Error(`Invalid config (${file}) ${key}: ${reason}`);
    }
    visiting.add(name);
    const launch = {
      ...expand(definition.entry, definition.file, ["launches", name]),
      name, matchedBy: "launches." + name, sourceFile: definition.file,
    };
    visiting.delete(name);
    namedLaunches.set(name, launch);
    return launch;
  }

  for (const [name, { file }] of definitions) named(name, file, ["launches", name]);
  const launches = new Map<string, ResolvedLaunch>();
  for (const [matchedBy, { entry, file, path }] of bindings) {
    const launch = expand(entry, file, path);
    launches.set(matchedBy, { ...launch, matchedBy, sourceFile: launch.sourceFile ?? file });
  }
  return { launches, namedLaunches };
}

export function resolveLaunch(config: LoadedConfig, {
  role, botRef, overrides = {}, fallbackIndex = null,
}: {
  role?: RoleKey;
  botRef?: string;
  overrides?: LaunchOverrides;
  fallbackIndex?: number | null;
} = {}): ResolvedLaunch {
  const { launches, namedLaunches } = config;
  let base: ResolvedLaunch | undefined;
  if (overrides.launch !== undefined) {
    if (overrides.cli !== undefined) throw new Error("Choose either --launch or --cli.");
    const named = namedLaunches.get(overrides.launch);
    if (!named) throw new Error(`Unknown launch "${overrides.launch}". Define it in launches or check --launch.`);
    base = { ...named, matchedBy: "explicit" };
  } else {
    base = (role && launches.get(`roles.${role.team}/${role.role}`))
      ?? (botRef ? launches.get("bots." + botRef) : undefined)
      ?? launches.get("defaults");
  }
  if (fallbackIndex !== null) {
    const next = base?.fallback[fallbackIndex];
    if (!base || !next) throw new Error(`Fallback index ${fallbackIndex} out of range for ${base?.matchedBy ?? "defaults"} (available: ${base?.fallback.length ?? 0}).`);
    base = { ...next, sourceFile: next.sourceFile ?? base.sourceFile, matchedBy: `${base.matchedBy}.fallback[${fallbackIndex}]` };
  }
  if (overrides.cli && overrides.cli !== base?.cli) {
    base = { ...normalize({ cli: overrides.cli }, config.file, [], []), matchedBy: "explicit", sourceFile: null };
  }
  if (!base) throw new Error(`No launch found for "${botRef ?? "defaults"}" in ${config.file}. Set defaults.launch or a specific launch.`);
  return {
    ...base,
    provider: overrides.provider !== undefined ? normalizeProvider(overrides.provider) : base.provider,
    model: overrides.model ?? base.model,
    thinking: overrides.thinking ?? base.thinking,
  };
}
