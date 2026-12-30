import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { parseTree } from "jsonc-parser";
import type { BotDefinition, BotSpawnPolicy, EffectiveSpawnPolicy, HomeInput, LocalSettings, TrustPolicy } from "../types.js";
import type { BotOverride, ConfigDocument, EffectiveSettings, LaunchConfig, LaunchSettings, Layer, LoadedConfig, RoleKey, RoleOverride, SkillSelection } from "./types.js";
import { collectLaunches } from "./launch.js";
import { parseJsonc } from "../workspace/jsonc.js";
import { expandTilde, isSamePath, normalizeHomePath, resolveBotsPaths } from "../workspace/paths.js";
import { configPeerBase, resolveConfigPeers, resolvePeerHome } from "../workspace/peer-resolution.js";
import { isInsideBotsHome } from "../workspace/repo-docs.js";
import { configExtension } from "./extensions.js";
import { runtimeEntries } from "./runtime-entries.js";
import { isToolName } from "../workspace/tool-names.js";
import { isLocalSpawnMap, parseLocalSpawnPolicy, spawnMapRule } from "../workspace/spawn-policy.js";

export type { EffectiveSettings, LaunchConfig, LoadedConfig, LocalSettings, RoleKey, SettingsInput, SkillSelection } from "./types.js";

const scopes = ["cwd", "bot", "repo"] as const;
type Scope = (typeof scopes)[number];

const skillName = /^[^\s./\\:*?"<>|\x00-\x1f][^/\\:*?"<>|\x00-\x1f]*$/u;
const peerAlias = /^[^\s:/\\\x00-\x1f\x7f]+$/u;
const reservedPeerAliases = new Set(["__proto__", "prototype", "constructor", ".", ".."]);

export const launchName = /^[a-z0-9][a-z0-9_-]*$/;
const roleId = /^[a-z0-9][a-z0-9_-]*\/[a-z0-9][a-z0-9_-]*$/;

export function checkEnv(value: unknown, label: string, options: { host?: boolean } = {}): asserts value is Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${label}: expected an environment object`);
  const names = new Set<string>();
  for (const [name, v] of Object.entries(value)) {
    const upper = name.toUpperCase();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) || names.has(upper) ||
        (upper.startsWith("BOTS_") && (!options.host || /^BOTS_(?:CURRENT_|TEAM_|PARENT_|SESSION_|LAUNCH_)/.test(upper))) ||
        /^(?:HC_|HERDR_BOTS_|LD_|DYLD_|PI_CODING_AGENT_|(?:HOME|PATH|USERPROFILE|NODE_OPTIONS|NODE_PATH|CODEX_HOME|CLAUDE_CONFIG_DIR|GEMINI_HOME|XDG_CONFIG_HOME|__PROTO__)$)/.test(upper)) {
      throw new Error(`${label}: invalid, repeated or reserved variable "${name}"`);
    }
    if (typeof v !== "string" || v.includes("\0")) throw new Error(`${label}.${name}: expected a string without NUL`);
    names.add(upper);
  }
}

// 与模型、信任、工具权限、上下文注入和会话/目录隔离相关的参数由适配器生成。
const managedFlags = new Set([
  "--", "--cli", "--provider", "--model", "-m", "--thinking", "--effort", "--mode", "--sandbox", "-s",
  "--dangerously-skip-permissions", "--dangerously-bypass-approvals-and-sandbox", "--dangerously-bypass-hook-trust",
  "--approve", "--no-approve", "-na", "--ask-for-approval", "-a", "--full-auto", "--yolo",
  "--tools", "--exclude-tools",
  "--agent-dir", "--session", "--session-dir", "--session-id", "--resume", "--continue", "--fork",
  "--no-session", "--no-daemon", "--cd", "-C", "--add-dir", "--config", "-c", "--settings",
  "--append-system-prompt", "--prompt", "--print", "-p", "--no-context-files", "--no-skills", "--skill",
]);

// jsonc-parser 建对象时会忽略 __proto__ 键，需从语法树确认并拒绝该保留名。
function hasProtoKey(source: string, property: string): boolean {
  const root = parseTree(source);
  if (!root || root.type !== "object" || !root.children) return false;
  return root.children
    .filter(child => child.type === "property" && child.children?.[0]?.value === property)
    .some(child => {
      const node = child.children?.[1];
      return node?.type === "object" && Boolean(node.children?.some(entry =>
        entry.type === "property" && entry.children?.[0]?.value === "__proto__"
      ));
    });
}

function resolveSpawnMapKey(key: string, layerFile: string, peers: Record<string, string>): string {
  if (key === "global") return normalizeHomePath("~");
  const home = resolvePeerHome(key, peers, configPeerBase(layerFile));
  if (home !== undefined) return home;
  const available = Object.keys(peers).join(", ") || "(none)";
  throw new Error(`Unknown peer alias "${key}" in spawn map (${layerFile}). Available peers: ${available}`);
}

export function resolveEffectiveSpawnPolicy(
  config: LoadedConfig,
  bot: BotDefinition,
  ref: string,
): { policy: EffectiveSpawnPolicy; source?: { file: string; key: string } } {
  const workspaceHome = configPeerBase(config.file);
  let current: BotSpawnPolicy = bot.spawn;
  let portableExternal: BotSpawnPolicy | null = bot.spawn;
  const external: Record<string, string[] | "*"> = {};
  let source: { file: string; key: string } | undefined;
  let peers: Record<string, string> | null = null;
  for (const { bots, file } of config.layers) {
    const spawn = bots?.[ref]?.spawn;
    if (spawn === undefined) continue;
    source = { file, key: `bots.${ref}.spawn` };
    if (!isLocalSpawnMap(spawn)) {
      current = spawn;
      portableExternal = spawn;
      for (const key of Object.keys(external)) delete external[key];
      continue;
    }
    portableExternal = null;
    peers ??= resolveConfigPeers(config);
    for (const [key, value] of Object.entries(spawn)) {
      if (key === ".") {
        current = spawnMapRule(value);
        continue;
      }
      const home = resolveSpawnMapKey(key, file, peers);
      if (isSamePath(home, workspaceHome)) {
        current = spawnMapRule(value);
        continue;
      }
      external[home] = value === "*" ? "*" : [...value];
    }
  }
  return {
    policy: { callerHome: workspaceHome, current, portableExternal, external },
    ...(source ? { source } : {}),
  };
}

function hasProtoAnywhere(node: unknown): boolean {
  if (!node || typeof node !== "object") return false;
  const record = node as { type?: unknown; value?: unknown; children?: unknown[] };
  if (record.type === "property" && record.children?.[0] && typeof record.children[0] === "object" && (record.children[0] as { value?: unknown }).value === "__proto__") {
    return true;
  }
  if (Array.isArray(record.children)) return record.children.some(hasProtoAnywhere);
  return false;
}

interface ExtensionKeys {
  booleanSettings?: string[];
  sections?: Record<string, string[]>;
}

function isExtensionKeys(value: unknown): value is ExtensionKeys {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const name = (key: unknown) => typeof key === "string" && key.length > 0 && key === key.trim() &&
    !key.includes("\0") && key !== "__proto__" && key !== "constructor" && key !== "prototype";
  const names = (keys: unknown) => Array.isArray(keys) && keys.every(name);
  if (Object.keys(value).some(key => key !== "booleanSettings" && key !== "sections")) return false;
  if ("booleanSettings" in value && !names(value.booleanSettings)) return false;
  if (!("sections" in value)) return true;
  const sections = value.sections;
  return sections !== null && typeof sections === "object" && !Array.isArray(sections) &&
    Object.entries(sections).every(([key, fields]) => name(key) && names(fields));
}

function readExtensionKeys(): ExtensionKeys {
  // Only the local distribution declares extension keys. A document's $schema is editor metadata.
  const file = resolve(runtimeEntries().assetsRoot, "config-extensions.json");
  if (!existsSync(file)) return {};
  let value: unknown;
  try {
    value = JSON.parse(readFileSync(file, "utf8"));
  } catch (cause) {
    throw new Error(`Invalid config (${file}): cannot read extension declarations as JSON`, { cause });
  }
  if (!isExtensionKeys(value)) throw new Error(`Invalid config (${file}): invalid extension declarations`);
  return value;
}

function parseConfig(file: string, content?: string): ConfigDocument {
  let extensionKeys: ExtensionKeys | undefined;
  function invalid(key: string, reason: string): never {
    throw new Error(`Invalid config (${file}) ${key}: ${reason}`);
  }
  function object(value: unknown, key: string): Record<string, unknown> {
    if (!value || typeof value !== "object" || Array.isArray(value)) invalid(key, "expected an object");
    return value as Record<string, unknown>;
  }
  function settings(raw: Record<string, unknown>, prefix: string): LocalSettings {
    for (const [key, value] of Object.entries(raw)) {
      if (key === "trust") {
        if (value !== "inherit" && value !== "always" && value !== "never") {
          invalid(prefix + key, "expected inherit, always or never");
        }
        continue;
      }
      if (configExtension()?.setting?.(key, value, reason => invalid(prefix + key, reason))) continue;
      if (key !== "skills" && key !== "context" && key !== "tools") {
        extensionKeys ??= readExtensionKeys();
        if (!Array.isArray(extensionKeys.booleanSettings) || !extensionKeys.booleanSettings.includes(key)) {
          invalid(prefix + key, "unknown setting");
        }
        if (typeof value !== "boolean") invalid(prefix + key, "expected a boolean");
        delete raw[key];
        continue;
      }
      const section = prefix + key;
      const allowedScopes = key === "tools" ? ["bot", "repo"] : [...scopes];
      for (const [scope, selection] of Object.entries(object(value, section))) {
        const field = `${section}.${scope}`;
        if (!allowedScopes.includes(scope)) {
          invalid(field, key === "tools" ? "expected bot or repo" : "expected cwd, bot or repo");
        }
        if (typeof selection === "boolean") continue;
        if (key === "context") invalid(field, "expected a boolean");
        if (!Array.isArray(selection) || selection.some((name) =>
          typeof name !== "string" || name !== name.trim() ||
          (key === "tools" ? !isToolName(name) : !skillName.test(name))
        )) {
          invalid(field, key === "tools"
            ? "expected a boolean or a list of tool names"
            : "expected a boolean or a list of skill directory names");
        }
      }
    }
    return raw;
  }
  function launchRef(value: unknown, key: string): LaunchConfig | string {
    if (typeof value !== "string") return launch(value, key);
    if (!launchName.test(value)) invalid(key, "expected a launch name");
    return value;
  }
  function launch(value: unknown, key: string): LaunchConfig {
    const entry = object(value, key);
    if (typeof entry.cli !== "string" || !entry.cli.trim()) invalid(key, 'missing "cli"');
    const result: LaunchConfig = { cli: entry.cli };
    for (const [name, field] of Object.entries(entry)) {
      const at = `${key}.${name}`;
      if (name === "fallback") {
        if (!Array.isArray(field)) invalid(at, "expected an array");
        result.fallback = field.map((item: unknown, i) => launchRef(item, `${at}[${i}]`));
      } else if (name === "env") {
        checkEnv(field, `Invalid config (${file}) ${at}`);
        result.env = field;
      } else if (name === "args") {
        if (!Array.isArray(field) || !field.every((v: unknown): v is string => typeof v === "string" && !v.includes("\0"))) {
          invalid(at, "expected an array of argument strings");
        }
        for (const arg of field) {
          const flag = arg.split("=", 1)[0];
          if (managedFlags.has(flag) || /^-[acCmps].+/.test(flag)) invalid(at, `managed argument "${flag}"`);
        }
        result.args = field;
      } else if (name === "command") {
        if (typeof field !== "string" || !field.trim() || /[\r\n\0]/.test(field)) invalid(at, "expected an executable name or path");
        result.command = field;
      } else if (name === "cli") {
        if (result.cli.includes("\0")) invalid(at, "expected a string");
      } else if (name === "provider" || name === "model" || name === "thinking") {
        if (field !== null && (typeof field !== "string" || field.includes("\0"))) invalid(at, "expected a string");
        result[name] = field;
      } else {
        invalid(at, "unknown launch setting");
      }
    }
    return result;
  }
  function override(raw: Record<string, unknown>, key: string): LaunchSettings {
    const { launch: binding, ...rest } = raw;
    const result: LaunchSettings = settings(rest, key + ".");
    if (binding !== undefined) result.launch = launchRef(binding, key + ".launch");
    return result;
  }

  const source = content === undefined ? readFileSync(file, "utf8") : content;
  const input = parseJsonc(source, file);
  const { $schema, extends: parents, launches, bots, roles, defaults, trustedRoots, peers, ...unknown } = object(input, "root");
  if ($schema !== undefined && typeof $schema !== "string") invalid("$schema", "expected a string");
  const doc: ConfigDocument = {};
  if (trustedRoots !== undefined) {
    if (!Array.isArray(trustedRoots) || trustedRoots.some(root =>
      typeof root !== "string" || !root.trim() || root !== root.trim() || root.includes("\0")
    )) invalid("trustedRoots", "expected a list of non-empty directory paths");
    doc.trustedRoots = trustedRoots;
  }
  if (peers !== undefined) {
    const entries = object(peers, "peers");
    const resolved: Record<string, string> = {};
    if (hasProtoKey(source, "peers")) invalid("peers.__proto__", "invalid peer alias");
    for (const [alias, target] of Object.entries(entries)) {
      const field = "peers." + alias;
      if (!peerAlias.test(alias) || reservedPeerAliases.has(alias)) invalid(field, "invalid peer alias");
      if (typeof target !== "string" || !target.trim() || target.includes("\0")) {
        invalid(field, "expected a non-empty path string without NUL");
      }
      resolved[alias] = target;
    }
    doc.peers = resolved;
  }
  for (const [key, value] of Object.entries(unknown)) {
    const hasProto = hasProtoKey(source, key);
    const fields = configExtension()?.section?.(key, value, { file, hasProtoKey: hasProto, invalid });
    if (fields) {
      Object.assign(doc, fields);
      continue;
    }
    extensionKeys ??= readExtensionKeys();
    const allowed = extensionKeys.sections?.[key];
    if (!Array.isArray(allowed)) invalid(key, "unknown setting");
    if (hasProto) invalid(`${key}.__proto__`, "reserved property");
    for (const name of Object.keys(object(value, key))) {
      if (!allowed.includes(name)) invalid(`${key}.${name}`, "unknown setting");
    }
  }
  if (parents !== undefined) {
    for (const path of Array.isArray(parents) ? parents : [parents]) {
      if (typeof path !== "string" || !path.trim()) invalid("extends", "expected non-empty file paths");
    }
    doc.extends = parents as string | string[];
  }
  if (launches !== undefined) {
    doc.launches = Object.fromEntries(Object.entries(object(launches, "launches")).map(([key, value]) => {
      if (!launchName.test(key)) invalid("launches." + key, "invalid launch name");
      return [key, launch(value, "launches." + key)];
    }));
  }
  if (defaults !== undefined) doc.defaults = override(object(defaults, "defaults"), "defaults");
  if (bots !== undefined) {
    doc.bots = Object.fromEntries(Object.entries(object(bots, "bots")).map(([key, value]) => {
      const field = "bots." + key;
      const { spawn, ...rest } = object(value, field);
      const entry: BotOverride = override(rest, field);
      if (spawn !== undefined) {
        const at = field + ".spawn";
        if (hasProtoAnywhere(parseTree(source))) invalid(at, "reserved property __proto__");
        try {
          entry.spawn = parseLocalSpawnPolicy(spawn, at);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          invalid(at, message.startsWith(at + ": ") ? message.slice(at.length + 2) : message);
        }
      }
      return [key, entry];
    }));
  }
  if (roles !== undefined) {
    doc.roles = Object.fromEntries(Object.entries(object(roles, "roles")).map(([id, value]) => {
      const field = "roles." + id;
      if (!roleId.test(id)) invalid(field, "expected team/role");
      const { bot, ...rest } = object(value, field);
      const entry: RoleOverride = override(rest, field);
      if (bot !== undefined) {
        if (typeof bot !== "string" || !bot.trim()) invalid(field + ".bot", "expected a bot reference");
        entry.bot = bot;
      }
      return [id, entry];
    }));
  }
  return doc;
}

function collect(file: string, layers: Layer[], visiting = new Set<string>(), content?: string): void {
  if (visiting.has(file)) throw new Error(`Circular "extends" detected in config: ${file}`);
  visiting.add(file);
  const doc = parseConfig(file, content);
  const parents = doc.extends ?? [];
  for (const spec of Array.isArray(parents) ? parents : [parents]) {
    const path = resolve(dirname(file), expandTilde(spec.trim()));
    if (!existsSync(path)) throw new Error(`Config file not found: ${path} (extended by ${file})`);
    collect(path, layers, visiting);
  }
  visiting.delete(file);
  layers.push({ ...doc, file });
}

export function loadConfig(homeOpts?: HomeInput, candidate?: string): LoadedConfig {
  const { localConfigFile: file } = resolveBotsPaths(homeOpts);
  const layers: Layer[] = [];
  if (candidate !== undefined || existsSync(file)) collect(file, layers, new Set(), candidate);
  return { file, layers, ...collectLaunches(layers) };
}

export function roleOverrides(config: LoadedConfig, { team, role }: RoleKey) {
  return config.layers.flatMap(layer => {
    const entry = layer.roles?.[team + "/" + role];
    return entry ? [{ entry, file: layer.file, key: `roles.${team}/${role}` }] : [];
  });
}

export function resolveSettingLayers(config: LoadedConfig, ref?: string, role?: RoleKey) {
  const overrides = [
    ...config.layers.map(layer => ({ entry: layer.defaults, file: layer.file, key: "defaults" })),
    ...(ref ? config.layers.map(layer => ({ entry: layer.bots?.[ref], file: layer.file, key: `bots.${ref}` })) : []),
    ...(role ? roleOverrides(config, role) : []),
  ];
  return { overrides };
}

export function trustedRoots(config: LoadedConfig) {
  const layer = [...config.layers].reverse().find(layer => layer.trustedRoots !== undefined);
  return {
    file: layer?.file,
    paths: layer?.trustedRoots?.map(root => resolve(dirname(layer.file), expandTilde(root))) ?? [],
  };
}

export function resolveSettings(config: LoadedConfig, bot: BotDefinition, ref: string, cwd: string, role?: RoleKey): EffectiveSettings {
  const context = { cwd: bot.inheritCwdContext, bot: true, repo: true };
  const skills: Record<Scope, SkillSelection> = {
    cwd: bot.inheritCwdContext && !isInsideBotsHome(cwd, bot.home), bot: true, repo: true,
  };
  const tools: EffectiveSettings["tools"] = { bot: true, repo: true };
  const sources: EffectiveSettings["sources"] = {};
  let trust: TrustPolicy = "inherit";
  const { overrides } = resolveSettingLayers(config, ref, role);
  const roots = trustedRoots(config);
  if (roots.file) sources.trustedRoots = { file: roots.file, key: "trustedRoots" };
  const spawnResolved = resolveEffectiveSpawnPolicy(config, bot, ref);
  if (spawnResolved.source) sources.spawn = spawnResolved.source;
  for (const { entry, file, key: prefix } of overrides) {
    if (!entry) continue;
    if (entry.trust !== undefined) {
      trust = entry.trust;
      sources.trust = { file, key: `${prefix}.trust` };
    }
    for (const scope of scopes) {
      for (const key of ["context", "skills"] as const) {
        if (entry[key]?.[scope] === undefined) continue;
        const field = `${key}.${scope}`;
        sources[field] = { file, key: `${prefix}.${field}` };
      }
    }
    for (const scope of ["bot", "repo"] as const) {
      if (entry.tools?.[scope] === undefined) continue;
      const field = `tools.${scope}`;
      sources[field] = { file, key: `${prefix}.${field}` };
    }
    Object.assign(context, entry.context);
    Object.assign(skills, entry.skills);
    Object.assign(tools, entry.tools);
  }
  return {
    chain: config.layers.map((layer) => layer.file),
    context, skills, tools, trust,
    ...configExtension()?.effective?.({ config, bot, ref, role, sources }),
    spawn: spawnResolved.policy,
    trustedRoots: roots.paths,
    sources,
  };
}
