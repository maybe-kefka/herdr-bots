import { randomUUID } from "node:crypto";
import { copyFileSync, existsSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import type { BotDefinition, BotsPaths, HomeInput } from "../types.js";
import { readJsoncFile } from "./jsonc.js";
import { expandTilde, resolveBotsPaths } from "./paths.js";
import { isInsideBotsHome } from "./repo-docs.js";

const scopes = ["cwd", "bot", "repo"] as const;
type Scope = (typeof scopes)[number];
export type SkillSelection = boolean | string[];
export interface LocalSettings {
  context?: Partial<Record<Scope, boolean>>;
  skills?: Partial<Record<Scope, SkillSelection>>;
}

export interface EffectiveSettings {
  chain: string[];
  context: Record<Scope, boolean>;
  skills: Record<Scope, SkillSelection>;
  sources: Record<string, { file: string; key: string }>;
}

interface BotOverride extends LocalSettings {
  route?: Record<string, unknown>;
}
interface ConfigDocument {
  extends?: string | string[];
  routes?: Record<string, Record<string, unknown>>;
  defaults?: LocalSettings;
  bots?: Record<string, BotOverride>;
}
interface Layer extends ConfigDocument {
  file: string;
}
export interface LoadedConfig {
  file: string;
  layers: Layer[];
  legacy: "active" | "ignored" | null;
  legacyDefaults: boolean;
}

const skillName = /^[^\s./\\:*?"<>|\x00-\x1f][^/\\:*?"<>|\x00-\x1f]*$/u;

function parseConfig(file: string) {
  function invalid(key: string, reason: string): never {
    throw new Error(`Invalid config (${file}) ${key}: ${reason}`);
  }
  function object(value: unknown, key: string): Record<string, unknown> {
    if (!value || typeof value !== "object" || Array.isArray(value)) invalid(key, "expected an object");
    return value as Record<string, unknown>;
  }
  function settings(raw: Record<string, unknown>, prefix: string): LocalSettings {
    for (const [key, value] of Object.entries(raw)) {
      if (key !== "skills" && key !== "context") invalid(prefix + key, "unknown setting");
      const section = prefix + key;
      for (const [scope, selection] of Object.entries(object(value, section))) {
        const field = `${section}.${scope}`;
        if (!scopes.some((name) => name === scope)) invalid(field, "expected cwd, bot or repo");
        if (typeof selection === "boolean") continue;
        if (key === "context") invalid(field, "expected a boolean");
        if (!Array.isArray(selection) || selection.some((name) =>
          typeof name !== "string" || !skillName.test(name) || name !== name.trim()
        )) invalid(field, "expected a boolean or a list of skill directory names");
      }
    }
    return raw;
  }
  function route(value: unknown, key: string): Record<string, unknown> {
    const entry = object(value, key);
    if (typeof entry.cli !== "string" || !entry.cli.trim()) invalid(key, 'missing "cli"');
    for (const [name, field] of Object.entries(entry)) {
      if (name === "fallback") {
        if (!Array.isArray(field)) invalid(`${key}.fallback`, "expected an array");
        field.forEach((item, i) => route(item, `${key}.fallback[${i}]`));
      } else if (!["cli", "provider", "model", "thinking"].includes(name)) {
        invalid(`${key}.${name}`, "unknown route setting");
      } else if (field !== null && typeof field !== "string") invalid(`${key}.${name}`, "expected a string");
    }
    return entry;
  }

  const { $schema, extends: parents, routes, bots, defaults, ...flat } = object(readJsoncFile(file), "root");
  if ($schema !== undefined && typeof $schema !== "string") invalid("$schema", "expected a string");
  const doc: ConfigDocument = {};
  if (parents !== undefined) {
    for (const path of Array.isArray(parents) ? parents : [parents]) {
      if (typeof path !== "string" || !path.trim()) invalid("extends", "expected non-empty file paths");
    }
    doc.extends = parents as string | string[];
  }
  if (routes !== undefined) {
    doc.routes = Object.fromEntries(Object.entries(object(routes, "routes")).map(([key, value]) =>
      [key, route(value, `routes.${key}`)]));
  }
  // 旧版 config.local.jsonc 把 context 和 skills 放在顶层。
  const legacyDefaults = Object.keys(flat).length > 0;
  if (legacyDefaults && defaults !== undefined) invalid("defaults", "move top-level context and skills into defaults");
  if (legacyDefaults) doc.defaults = settings(flat, "");
  if (defaults !== undefined) doc.defaults = settings(object(defaults, "defaults"), "defaults.");
  if (bots !== undefined) {
    doc.bots = Object.fromEntries(Object.entries(object(bots, "bots")).map(([key, value]) => {
      const field = `bots.${key}`;
      const entry = object(value, field);
      // 兼容 routing.jsonc 和任意文件名的旧版路由片段。
      if (Object.hasOwn(entry, "cli")) return [key, { route: route(entry, field) }];
      const { route: binding, ...rest } = entry;
      const override: BotOverride = settings(rest, `${field}.`);
      if (binding !== undefined) override.route = route(binding, `${field}.route`);
      return [key, override];
    }));
  }
  return { doc, legacyDefaults };
}

function collect(file: string, doc: ConfigDocument, layers: Layer[], visiting = new Set<string>()): void {
  if (visiting.has(file)) throw new Error(`Circular "extends" detected in config: ${file}`);
  visiting.add(file);
  const parents = doc.extends ?? [];
  for (const spec of Array.isArray(parents) ? parents : [parents]) {
    const path = resolve(dirname(file), expandTilde(spec.trim()));
    if (!existsSync(path)) throw new Error(`Config file not found: ${path} (extended by ${file})`);
    collect(path, parseConfig(path).doc, layers, visiting);
  }
  visiting.delete(file);
  layers.push({ ...doc, file });
}

export function loadConfig(homeOpts?: HomeInput): LoadedConfig {
  const { localConfigFile: file, routingFile } = resolveBotsPaths(homeOpts);
  const local = existsSync(file) ? parseConfig(file) : null;
  const doc = local?.doc;
  const hasRouting = doc?.extends !== undefined || doc?.routes !== undefined ||
    Object.values(doc?.bots ?? {}).some((bot) => bot.route);
  const legacy = existsSync(routingFile) ? (hasRouting ? "ignored" : "active") : null;
  const layers: Layer[] = [];
  if (legacy === "active") collect(routingFile, parseConfig(routingFile).doc, layers);
  if (doc) collect(file, doc, layers);
  return { file, layers, legacy, legacyDefaults: !!local?.legacyDefaults };
}

export function resolveSettings(config: LoadedConfig, bot: BotDefinition, ref: string, cwd: string): EffectiveSettings {
  const context = { cwd: bot.inheritCwdContext, bot: true, repo: true };
  const skills: Record<Scope, SkillSelection> = {
    cwd: bot.inheritCwdContext && !isInsideBotsHome(cwd, bot.home), bot: true, repo: true,
  };
  const sources: EffectiveSettings["sources"] = {};
  // 先合并所有默认值，再应用精确 Bot 引用的覆盖。数组按来源整体替换。
  for (const perBot of [false, true]) {
    for (const layer of config.layers) {
      const entry = perBot ? layer.bots?.[ref] : layer.defaults;
      if (!entry) continue;
      for (const scope of scopes) {
        for (const key of ["context", "skills"] as const) {
          if (entry[key]?.[scope] === undefined) continue;
          const field = `${key}.${scope}`;
          sources[field] = { file: layer.file, key: `${perBot ? `bots.${ref}` : "defaults"}.${field}` };
        }
      }
      Object.assign(context, entry.context);
      Object.assign(skills, entry.skills);
    }
  }
  return { chain: config.layers.map((layer) => layer.file), context, skills, sources };
}

export function migrateConfig(paths: BotsPaths): string | null {
  const config = loadConfig(paths.home);
  if (config.legacy !== "active" && !config.legacyDefaults) return null;
  const file = paths.localConfigFile;
  // 使用已经过校验的配置快照，保留相对继承路径和完整的路由条目。
  const local = config.layers.find((layer) => layer.file === file);
  const legacy = config.legacy === "active"
    ? config.layers.find((layer) => layer.file === paths.routingFile)
    : undefined;
  const bots: Record<string, BotOverride> = { ...legacy?.bots };
  for (const [name, value] of Object.entries(local?.bots ?? {})) {
    bots[name] = { ...bots[name], ...value };
  }
  const output: ConfigDocument = {
    extends: legacy?.extends ?? local?.extends,
    routes: legacy ? legacy.routes ?? {} : local?.routes,
    defaults: local?.defaults,
    bots,
  };
  const data = JSON.stringify({ $schema: "./runtime/schemas/config.schema.json", ...output }, null, 2);
  const id = randomUUID();
  const backup = existsSync(file) ? join(paths.runtimeDir, `config-${id}.local.jsonc`) : null;
  if (backup) copyFileSync(file, backup);
  const temp = `${file}.${id}`;
  try {
    writeFileSync(temp, `${data}\n`, { flag: "wx", mode: 0o600 });
    renameSync(temp, file);
  } finally {
    rmSync(temp, { force: true });
  }
  return backup;
}
