import { loadConfig, type RoleKey, type LoadedConfig } from "./local-config.js";
import type { HomeInput, LoadedRouting, ResolvedRoute, RouteEntry, RouteOverrides } from "../types.js";

function normalizeProvider(provider: unknown): string | null {
  if (!provider || typeof provider !== "string") return null;
  const trimmed = provider.trim();
  if (!trimmed || trimmed === "default" || trimmed === "默认") return null;
  return trimmed;
}

function normalizeEntry(entry: unknown, label: string): RouteEntry {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
    throw new Error(`Invalid route entry (${label}): expected an object.`);
  }
  const obj = entry as Record<string, unknown>;
  if (typeof obj.cli !== "string" || !obj.cli.trim()) {
    throw new Error(`Invalid route entry (${label}): missing "cli".`);
  }
  return {
    cli: obj.cli.trim(),
    provider: normalizeProvider(obj.provider),
    model: typeof obj.model === "string" && obj.model.trim() ? obj.model.trim() : null,
    thinking: typeof obj.thinking === "string" && obj.thinking.trim() ? obj.thinking.trim() : null,
    fallback: Array.isArray(obj.fallback)
      ? obj.fallback.map((fb, idx) => normalizeEntry(fb, `${label}.fallback[${idx}]`))
      : [],
  };
}

export function configuredClis(routing: LoadedRouting): Set<string> {
  const names = new Set<string>();
  function visit(entry: RouteEntry) {
    names.add(entry.cli);
    entry.fallback.forEach(visit);
  }
  for (const section of ["routes", "bots", "roles"] as const) {
    for (const [key, value] of Object.entries(routing[section])) {
      visit(normalizeEntry(value, `${section}.${key}`));
    }
  }
  return names;
}

export function loadModelRouting(homeOpts?: HomeInput, config = loadConfig(homeOpts)): LoadedRouting {
  const routes: Record<string, unknown> = Object.create(null);
  const bots: Record<string, unknown> = Object.create(null);
  const roles: Record<string, unknown> = Object.create(null);
  const sources: Record<string, string> = {};
  for (const layer of config.layers) {
    for (const [team, section] of Object.entries(layer.teams ?? {})) {
      for (const [role, entry] of Object.entries(section.roles)) {
        if (!entry.route) continue;
        const key = `teams.${team}.roles.${role}`;
        roles[key] = entry.route;
        sources[key] = layer.file;
      }
    }
    for (const [name, entry] of Object.entries(layer.routes ?? {})) {
      routes[name] = entry;
      sources[`routes.${name}`] = layer.file;
    }
    for (const [name, entry] of Object.entries(layer.bots ?? {})) {
      if (!entry.route) continue;
      bots[name] = entry.route;
      sources[`bots.${name}`] = layer.file;
    }
  }
  return { file: config.file, chain: config.layers.map((layer) => layer.file), routes, bots, roles, sources };
}

export function resolveRoute({
  botName,
  role,
  botRef,
  config,
  taskType,
  overrides = {},
  fallbackIndex = null,
  homeOpts,
  fallbackHomeOpts = null,
}: {
  botName?: string;
  role?: RoleKey;
  botRef?: string;
  config?: LoadedConfig;
  taskType?: string;
  overrides?: RouteOverrides;
  fallbackIndex?: number | null;
  homeOpts?: HomeInput;
  fallbackHomeOpts?: HomeInput | null;
}): ResolvedRoute {
  const hasFullExplicit = Boolean(overrides.cli && overrides.model);
  let base: RouteEntry;
  let matchedBy = "explicit";
  let routingFile: string | null = null;

  if (!hasFullExplicit) {
    let routing = loadModelRouting(homeOpts, config);
    const roleKey = role && `teams.${role.team}.roles.${role.role}`;
    const roleRoute = roleKey && routing.roles[roleKey];
    if (!roleRoute && fallbackHomeOpts && !Object.keys(routing.routes).length && !Object.keys(routing.bots).length) {
      routing = loadModelRouting(fallbackHomeOpts);
    }
    const key = botRef && routing.bots[botRef] ? botRef : botName;
    if (roleKey && roleRoute) {
      matchedBy = roleKey;
      base = normalizeEntry(roleRoute, matchedBy);
    } else if (key && routing.bots[key]) {
      matchedBy = `bots.${key}`;
      base = normalizeEntry(routing.bots[key], matchedBy);
    } else if (taskType && routing.routes[taskType]) {
      matchedBy = `routes.${taskType}`;
      base = normalizeEntry(routing.routes[taskType], matchedBy);
    } else {
      const available = Object.keys(routing.routes).join(", ") || "(none)";
      throw new Error(
        `No route found for bot="${botName ?? ""}" taskType="${taskType ?? ""}" in ${routing.file}. ` +
          `Available task types: ${available}`
      );
    }
    routingFile = routing.sources[matchedBy];

    if (fallbackIndex !== null && fallbackIndex !== undefined) {
      const idx = Number(fallbackIndex);
      if (!Number.isInteger(idx) || idx < 0 || idx >= base.fallback.length) {
        throw new Error(
          `Fallback index ${fallbackIndex} out of range for ${matchedBy} (available: ${base.fallback.length}).`
        );
      }
      base = base.fallback[idx];
      matchedBy = `${matchedBy}.fallback[${idx}]`;
    }
  } else {
    base = {
      cli: overrides.cli!,
      provider: null,
      model: overrides.model!,
      thinking: null,
      fallback: [],
    };
  }

  const cli = overrides.cli ?? base.cli;
  const cliChanged = Boolean(overrides.cli && overrides.cli !== base.cli);

  return {
    cli,
    provider:
      overrides.provider !== undefined
        ? normalizeProvider(overrides.provider)
        : cliChanged
          ? null
          : base.provider,
    model: overrides.model ?? (cliChanged ? null : base.model),
    thinking: overrides.thinking ?? base.thinking,
    fallback: base.fallback ?? [],
    matchedBy,
    routingFile,
  };
}
