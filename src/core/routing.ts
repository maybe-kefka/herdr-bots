import { existsSync } from "node:fs";
import { dirname, isAbsolute, resolve } from "node:path";
import type { HomeInput, LoadedRouting, ResolvedRoute, RouteEntry, RouteOverrides } from "../types.js";
import { readJsoncFile } from "./jsonc.js";
import { expandTilde, resolveBotsPaths } from "./paths.js";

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
  for (const section of ["routes", "bots"] as const) {
    for (const [key, value] of Object.entries(routing[section])) {
      visit(normalizeEntry(value, `${section}.${key}`));
    }
  }
  return names;
}

function loadRoutingFileRecursive(filePath: string, visited = new Set<string>()): LoadedRouting {
  const abs = resolve(filePath);
  if (visited.has(abs)) {
    throw new Error(`Circular "extends" detected in routing config: ${abs}`);
  }
  if (!existsSync(abs)) {
    throw new Error(`Routing file not found: ${abs}`);
  }
  visited.add(abs);

  const raw = readJsoncFile<Record<string, unknown>>(abs);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error(`Invalid routing config (${abs}): expected a JSON object.`);
  }

  let mergedRoutes: Record<string, unknown> = {};
  let mergedBots: Record<string, unknown> = {};
  const chain: string[] = [];

  if (raw.extends !== undefined) {
    const parents = Array.isArray(raw.extends) ? raw.extends : [raw.extends];
    for (const parentSpec of parents) {
      if (typeof parentSpec !== "string" || !parentSpec.trim()) {
        throw new Error(`Invalid "extends" entry in ${abs}: expected non-empty string path.`);
      }
      const expanded = expandTilde(parentSpec.trim());
      const parentAbs = isAbsolute(expanded) ? expanded : resolve(dirname(abs), expanded);
      const parentLoaded = loadRoutingFileRecursive(parentAbs, new Set(visited));
      mergedRoutes = { ...mergedRoutes, ...parentLoaded.routes };
      mergedBots = { ...mergedBots, ...parentLoaded.bots };
      chain.push(...parentLoaded.chain);
    }
  }

  if (raw.routes && typeof raw.routes === "object" && !Array.isArray(raw.routes)) {
    mergedRoutes = { ...mergedRoutes, ...(raw.routes as Record<string, unknown>) };
  }
  if (raw.bots && typeof raw.bots === "object" && !Array.isArray(raw.bots)) {
    mergedBots = { ...mergedBots, ...(raw.bots as Record<string, unknown>) };
  }

  chain.push(abs);
  return {
    file: abs,
    chain,
    routes: mergedRoutes,
    bots: mergedBots,
  };
}

export function loadModelRouting(homeOpts?: HomeInput): LoadedRouting {
  const paths = resolveBotsPaths(homeOpts);
  if (!existsSync(paths.routingFile)) {
    throw new Error(
      `Local routing file not found: ${paths.routingFile}\n` +
        `Run "bots setup --home ${paths.home}" or copy ${paths.routingExampleFile}`
    );
  }
  return loadRoutingFileRecursive(paths.routingFile);
}

export function resolveRoute({
  botName,
  taskType,
  overrides = {},
  fallbackIndex = null,
  homeOpts,
  fallbackHomeOpts = null,
}: {
  botName?: string;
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
    let config: LoadedRouting;
    try {
      config = loadModelRouting(homeOpts);
    } catch (err) {
      if (fallbackHomeOpts) {
        config = loadModelRouting(fallbackHomeOpts);
      } else {
        throw err;
      }
    }
    routingFile = config.file;

    if (botName && config.bots[botName]) {
      base = normalizeEntry(config.bots[botName], `bots.${botName}`);
      matchedBy = `bots.${botName}`;
    } else if (taskType && config.routes[taskType]) {
      base = normalizeEntry(config.routes[taskType], `routes.${taskType}`);
      matchedBy = `routes.${taskType}`;
    } else {
      const available = Object.keys(config.routes).join(", ") || "(none)";
      throw new Error(
        `No route found for bot="${botName ?? ""}" taskType="${taskType ?? ""}" in ${config.file}. ` +
          `Available task types: ${available}`
      );
    }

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
