import { dirname, isAbsolute, resolve } from "node:path";
import type { LaunchConfig, RoleKey, LoadedConfig } from "./local-config.js";
import { expandTilde } from "./paths.js";
import type { LaunchEntry, LaunchOverrides, ResolvedLaunch } from "../types.js";

function normalizeProvider(provider?: string | null): string | null {
  const value = provider?.trim();
  return !value || value === "default" || value === "默认" ? null : value;
}

function normalize(entry: LaunchConfig, file: string, path: (string | number)[]): LaunchEntry {
  const envKeys = Object.keys(entry.env ?? {});
  const command = entry.command && expandTilde(entry.command);
  return {
    cli: entry.cli.trim(),
    provider: normalizeProvider(entry.provider),
    model: entry.model?.trim() || null,
    thinking: entry.thinking?.trim() || null,
    fallback: (entry.fallback ?? []).map((item, index) => normalize(item, file, [...path, "fallback", index])),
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
  const profiles = new Map<string, { entry: LaunchConfig; file: string }>();
  for (const { file, defaults, bots, roles, profiles: definitions } of layers) {
    for (const [name, entry] of Object.entries(definitions ?? {})) profiles.set(name, { entry, file });
    function bind(path: string[], entry?: LaunchConfig | string) {
      if (entry) bindings.set(path.join("."), { entry, file, path: [...path, "launch"] });
    }
    bind(["defaults"], defaults?.launch);
    for (const [ref, bot] of Object.entries(bots ?? {})) bind(["bots", ref], bot.launch);
    for (const [id, role] of Object.entries(roles ?? {})) bind(["roles", id], role.launch);
  }
  const launches = new Map<string, ResolvedLaunch>();
  for (const [matchedBy, { entry, file, path }] of bindings) {
    if (typeof entry === "string") {
      const profile = profiles.get(entry);
      if (!profile) throw new Error(`Invalid config (${file}) ${matchedBy}.launch: unknown profile "${entry}"`);
      launches.set(matchedBy, {
        ...normalize(profile.entry, profile.file, ["profiles", entry]),
        matchedBy, profile: entry, sourceFile: profile.file,
      });
    } else {
      launches.set(matchedBy, { ...normalize(entry, file, path), matchedBy, sourceFile: file });
    }
  }
  return launches;
}

export function resolveLaunch(config: LoadedConfig, {
  role, botRef, overrides = {}, fallbackIndex = null,
}: {
  role?: RoleKey;
  botRef?: string;
  overrides?: LaunchOverrides;
  fallbackIndex?: number | null;
} = {}): ResolvedLaunch {
  const { launches } = config;
  let base = (role && launches.get(`roles.${role.team}/${role.role}`))
    ?? (botRef ? launches.get("bots." + botRef) : undefined)
    ?? launches.get("defaults");
  if (fallbackIndex !== null) {
    const next = base?.fallback[fallbackIndex];
    if (!base || !next) throw new Error(`Fallback index ${fallbackIndex} out of range for ${base?.matchedBy ?? "defaults"} (available: ${base?.fallback.length ?? 0}).`);
    base = { ...next, sourceFile: base.sourceFile, matchedBy: `${base.matchedBy}.fallback[${fallbackIndex}]` };
  }
  if (overrides.cli && overrides.cli !== base?.cli) {
    base = { ...normalize({ cli: overrides.cli }, config.file, []), matchedBy: "explicit", sourceFile: null };
  }
  if (!base) throw new Error(`No launch found for "${botRef ?? "defaults"}" in ${config.file}. Set defaults.launch or a specific launch.`);
  return {
    ...base,
    provider: overrides.provider !== undefined ? normalizeProvider(overrides.provider) : base.provider,
    model: overrides.model ?? base.model,
    thinking: overrides.thinking ?? base.thinking,
  };
}
