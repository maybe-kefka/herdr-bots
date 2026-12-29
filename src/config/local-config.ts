import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, isAbsolute, resolve } from "node:path";
import { parseTree } from "jsonc-parser";
import type { BotDefinition, BotSpawnPolicy, EffectiveSpawnPolicy, HomeInput, LocalSettings, TrustPolicy } from "../types.js";
import type { BoardConfigLayer, BotOverride, ConfigDocument, EffectiveSettings, LaunchConfig, LaunchSettings, Layer, LoadedConfig, RoleKey, RoleOverride, SkillSelection } from "./types.js";
import { collectLaunches } from "./launch.js";
import { parseJsonc } from "../workspace/jsonc.js";
import { expandTilde, isSamePath, normalizeHomePath, resolveBotsPaths } from "../workspace/paths.js";
import { isInsideBotsHome } from "../workspace/repo-docs.js";
import { normalizeBoardHost, normalizeBoardPort, normalizeBoardPublicUrl } from "./board-address.js";
import { isToolName } from "../workspace/tool-names.js";
import { isLocalSpawnMap, parseLocalSpawnPolicy, spawnMapRule } from "../workspace/spawn-policy.js";

export type { BoardConfigLayer, EffectiveSettings, LaunchConfig, LoadedConfig, LocalSettings, RoleKey, SettingsInput, SkillSelection } from "./types.js";

const scopes = ["cwd", "bot", "repo"] as const;
type Scope = (typeof scopes)[number];

const skillName = /^[^\s./\\:*?"<>|\x00-\x1f][^/\\:*?"<>|\x00-\x1f]*$/u;
const peerAlias = /^[^\s:/\\\x00-\x1f\x7f]+$/u;
const reservedPeerAliases = new Set(["__proto__", "prototype", "constructor", ".", ".."]);

export const launchName = /^[a-z0-9][a-z0-9_-]*$/;
const roleId = /^[a-z0-9][a-z0-9_-]*\/[a-z0-9][a-z0-9_-]*$/;

export function checkEnv(value: unknown, label: string): asserts value is Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${label}: expected an environment object`);
  const names = new Set<string>();
  for (const [name, v] of Object.entries(value)) {
    const upper = name.toUpperCase();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) || names.has(upper) ||
        /^(?:BOTS_|HC_|HERDR_BOTS_|LD_|DYLD_|PI_CODING_AGENT_|(?:HOME|PATH|USERPROFILE|NODE_OPTIONS|NODE_PATH|CODEX_HOME|CLAUDE_CONFIG_DIR|GEMINI_HOME|XDG_CONFIG_HOME|__PROTO__)$)/.test(upper)) {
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

function configPeerBase(file: string): string {
  const dir = dirname(file);
  return basename(dir) === ".herdr-bots" ? dirname(dir) : dir;
}

function resolveSpawnPathTarget(target: string, baseDir: string): string {
  const expanded = expandTilde(target.trim());
  const abs = isAbsolute(expanded) ? expanded : resolve(baseDir, expanded);
  return normalizeHomePath(abs);
}

function looksLikeWorkspacePath(spec: string): boolean {
  return (
    spec.startsWith(".") || spec.startsWith("/") || spec.startsWith("~") ||
    spec.includes("/") || spec.includes("\\") || /^[A-Za-z]:[\\/]/.test(spec)
  );
}

function spawnConfigPeers(config: LoadedConfig): Record<string, string> {
  const workspaceHome = normalizeHomePath(configPeerBase(config.file));
  const out: Record<string, string> = {};
  const peersFile = resolve(dirname(config.file), "peers.jsonc");
  if (existsSync(peersFile)) {
    const raw = parseJsonc<Record<string, unknown>>(readFileSync(peersFile, "utf8"), peersFile);
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      throw new Error(`Invalid peers config (${peersFile}): expected a JSON object.`);
    }
    const map = raw.peers && typeof raw.peers === "object" && !Array.isArray(raw.peers)
      ? (raw.peers as Record<string, unknown>) : raw;
    for (const [alias, target] of Object.entries(map)) {
      if (alias === "peers" || (map === raw && alias === "$schema")) continue;
      if (typeof target !== "string" || !target.trim()) {
        throw new Error(`Invalid peer target for "${alias}" in ${peersFile}: expected non-empty string.`);
      }
      out[alias] = resolveSpawnPathTarget(target, workspaceHome);
    }
  }
  for (const layer of config.layers) {
    if (!layer.peers) continue;
    for (const [alias, target] of Object.entries(layer.peers)) {
      out[alias] = resolveSpawnPathTarget(target, configPeerBase(layer.file));
    }
  }
  return out;
}

function resolveSpawnMapKey(
  key: string,
  layerFile: string,
  workspaceHome: string,
  peers: Record<string, string>,
): string {
  if (key === ".") return workspaceHome;
  if (key === "global") return normalizeHomePath(expandTilde("~"));
  if (Object.hasOwn(peers, key)) return normalizeHomePath(peers[key]);
  if (looksLikeWorkspacePath(key)) return resolveSpawnPathTarget(key, configPeerBase(layerFile));
  const available = Object.keys(peers).join(", ") || "(none)";
  throw new Error(`Unknown peer alias "${key}" in spawn map (${layerFile}). Available peers: ${available}`);
}

export function resolveEffectiveSpawnPolicy(
  config: LoadedConfig,
  bot: BotDefinition,
  ref: string,
): { policy: EffectiveSpawnPolicy; source?: { file: string; key: string } } {
  const workspaceHome = normalizeHomePath(configPeerBase(config.file));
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
    if (!peers) peers = spawnConfigPeers(config);
    for (const [key, value] of Object.entries(spawn)) {
      if (key === ".") {
        current = spawnMapRule(value);
        continue;
      }
      const home = resolveSpawnMapKey(key, file, workspaceHome, peers);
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

function parseConfig(file: string, content?: string): ConfigDocument {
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
      if (key === "board") {
        if (typeof value !== "boolean") invalid(prefix + key, "expected a boolean");
        continue;
      }
      if (key !== "skills" && key !== "context" && key !== "tools") invalid(prefix + key, "unknown setting");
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
  function boardValue<T>(key: string, read: () => T): T {
    try {
      return read();
    } catch (error) {
      invalid(key, error instanceof Error ? error.message : String(error));
    }
  }
  function boardLayer(value: unknown, key: string, file: string): BoardConfigLayer {
    const entry = object(value, key);
    const result: BoardConfigLayer = {};
    for (const [name, field] of Object.entries(entry)) {
      const at = `${key}.${name}`;
      if (name === "host") {
        result.host = boardValue(at, () => normalizeBoardHost(field));
      } else if (name === "port") {
        result.port = boardValue(at, () => normalizeBoardPort(field));
      } else if (name === "publicUrl") {
        result.publicUrl = boardValue(at, () => normalizeBoardPublicUrl(field));
      } else if (name === "defaultWorkspace") {
        if (field === null) {
          result.defaultWorkspace = null;
        } else if (typeof field !== "string" || !field || field !== field.trim() || /[\x00-\x1f\x7f]/.test(field)) {
          invalid(at, "expected a non-empty directory path without surrounding whitespace or null");
        } else {
          result.defaultWorkspace = normalizeHomePath(resolve(dirname(file), expandTilde(field)));
        }
      } else {
        invalid(at, "unknown setting");
      }
    }
    return result;
  }
  function launchRef(value: unknown, key: string): LaunchConfig | string {
    if (typeof value !== "string") return launch(value, key);
    if (!launchName.test(value)) invalid(key, "expected a launch name");
    return value;
  }
  function launch(value: unknown, key: string): LaunchConfig {
    const entry = object(value, key);
    if (typeof entry.cli !== "string" || !entry.cli.trim()) invalid(key, 'missing "cli"');
    for (const [name, field] of Object.entries(entry)) {
      const at = `${key}.${name}`;
      if (name === "fallback") {
        if (!Array.isArray(field)) invalid(at, "expected an array");
        field.forEach((item, i) => launchRef(item, `${at}[${i}]`));
      } else if (name === "env") {
        checkEnv(field, `Invalid config (${file}) ${at}`);
      } else if (name === "args") {
        if (!Array.isArray(field) || field.some(v => typeof v !== "string" || v.includes("\0"))) {
          invalid(at, "expected an array of argument strings");
        }
        for (const arg of field) {
          const flag = arg.split("=", 1)[0];
          if (managedFlags.has(flag) || /^-[acCmps].+/.test(flag)) invalid(at, `managed argument "${flag}"`);
        }
      } else if (name === "command") {
        if (typeof field !== "string" || !field.trim() || /[\r\n\0]/.test(field)) invalid(at, "expected an executable name or path");
      } else if (!["cli", "provider", "model", "thinking"].includes(name)) {
        invalid(at, "unknown launch setting");
      } else if ((name === "cli" || field !== null) && (typeof field !== "string" || field.includes("\0"))) {
        invalid(at, "expected a string");
      }
    }
    return entry as unknown as LaunchConfig;
  }
  function override(raw: Record<string, unknown>, key: string): LaunchSettings {
    const { launch: binding, ...rest } = raw;
    const result: LaunchSettings = settings(rest, key + ".");
    if (binding !== undefined) result.launch = launchRef(binding, key + ".launch");
    return result;
  }

  const source = content === undefined ? readFileSync(file, "utf8") : content;
  const input = parseJsonc(source, file);
  const { $schema, extends: parents, launches, bots, roles, defaults, trustedRoots, peers, board, ...unknown } = object(input, "root");
  if ($schema !== undefined && typeof $schema !== "string") invalid("$schema", "expected a string");
  const doc: ConfigDocument = {};
  if (trustedRoots !== undefined) {
    if (!Array.isArray(trustedRoots) || trustedRoots.some(root =>
      typeof root !== "string" || !root.trim() || root !== root.trim() || root.includes("\0")
    )) invalid("trustedRoots", "expected a list of non-empty directory paths");
    doc.trustedRoots = trustedRoots;
  }
  if (board !== undefined) {
    if (hasProtoKey(source, "board")) invalid("board.__proto__", "reserved property");
    doc.board = boardLayer(board, "board", file);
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
  for (const key of Object.keys(unknown)) invalid(key, "unknown setting");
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

export function resolveBoardConfig(config: LoadedConfig): BoardConfigLayer {
  const result: BoardConfigLayer = {};
  for (const layer of config.layers) {
    const entry = layer.board;
    if (!entry) continue;
    if (Object.hasOwn(entry, "host")) result.host = entry.host;
    if (Object.hasOwn(entry, "port")) result.port = entry.port;
    if (Object.hasOwn(entry, "publicUrl")) result.publicUrl = entry.publicUrl;
    if (Object.hasOwn(entry, "defaultWorkspace")) result.defaultWorkspace = entry.defaultWorkspace;
  }
  return result;
}

export function roleOverrides(config: LoadedConfig, { team, role }: RoleKey) {
  return config.layers.flatMap(layer => {
    const entry = layer.roles?.[team + "/" + role];
    return entry ? [{ entry, file: layer.file, key: `roles.${team}/${role}` }] : [];
  });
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
  let board: boolean | null = bot.board;
  const roots = trustedRoots(config);
  if (roots.file) sources.trustedRoots = { file: roots.file, key: "trustedRoots" };
  const spawnResolved = resolveEffectiveSpawnPolicy(config, bot, ref);
  if (spawnResolved.source) sources.spawn = spawnResolved.source;
  const overrides = [
    ...config.layers.map(layer => ({ entry: layer.defaults, file: layer.file, key: "defaults" })),
    ...config.layers.map(layer => ({ entry: layer.bots?.[ref], file: layer.file, key: `bots.${ref}` })),
    ...(role ? roleOverrides(config, role) : []),
  ];
  for (const { entry, file, key: prefix } of overrides) {
    if (!entry) continue;
    if (entry.trust !== undefined) {
      trust = entry.trust;
      sources.trust = { file, key: `${prefix}.trust` };
    }
    if (entry.board !== undefined) {
      board = entry.board;
      sources.board = { file, key: `${prefix}.board` };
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
    context, skills, tools, trust, board,
    spawn: spawnResolved.policy,
    trustedRoots: roots.paths,
    sources,
  };
}
