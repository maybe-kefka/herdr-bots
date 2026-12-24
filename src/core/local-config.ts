import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { parseTree } from "jsonc-parser";
import type { BotDefinition, HomeInput, ResolvedLaunch, TrustPolicy } from "../types.js";
import { collectLaunches } from "./launch.js";
import { parseJsonc } from "./jsonc.js";
import { expandTilde, resolveBotsPaths } from "./paths.js";
import { isInsideBotsHome } from "./repo-docs.js";

const scopes = ["cwd", "bot", "repo"] as const;
type Scope = (typeof scopes)[number];
export type SkillSelection = boolean | string[];
export interface LocalSettings {
  trust?: TrustPolicy;
  board?: boolean | null;
  context?: Partial<Record<Scope, boolean>>;
  skills?: Partial<Record<Scope, SkillSelection>>;
}

export interface EffectiveSettings {
  chain: string[];
  trust: TrustPolicy;
  board: boolean | null;
  trustedRoots: string[];
  context: Record<Scope, boolean>;
  skills: Record<Scope, SkillSelection>;
  sources: Record<string, { file: string; key: string }>;
}

export interface BoardConfigLayer {
  host?: string;
  port?: number;
  publicUrl?: string | null;
}

export interface BoardConfigSource {
  file: string;
  key: string;
}

export interface WorkspaceBoardConfig {
  host?: string;
  port?: number;
  publicUrl?: string | null;
  sources: {
    host?: BoardConfigSource;
    port?: BoardConfigSource;
    publicUrl?: BoardConfigSource;
  };
}

export interface LaunchConfig {
  cli: string;
  model?: string | null;
  provider?: string | null;
  thinking?: string | null;
  command?: string;
  env?: Record<string, string>;
  args?: string[];
  fallback?: Array<LaunchConfig | string>;
}

interface BotOverride extends LocalSettings {
  launch?: LaunchConfig | string;
}
interface RoleOverride extends BotOverride {
  bot?: string;
}
export interface RoleKey {
  team: string;
  role: string;
}
interface ConfigDocument {
  trustedRoots?: string[];
  peers?: Record<string, string>;
  board?: BoardConfigLayer;
  extends?: string | string[];
  launches?: Record<string, LaunchConfig>;
  defaults?: BotOverride;
  bots?: Record<string, BotOverride>;
  roles?: Record<string, RoleOverride>;
}
interface Layer extends ConfigDocument {
  file: string;
}
export interface LoadedConfig {
  file: string;
  layers: Layer[];
  launches: Map<string, ResolvedLaunch>;
  namedLaunches: Map<string, ResolvedLaunch>;
}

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
  const node = root.children
    .find(child => child.type === "property" && child.children?.[0]?.value === property)?.children?.[1];
  if (!node || node.type !== "object" || !node.children) return false;
  return node.children.some(child => child.type === "property" && child.children?.[0]?.value === "__proto__");
}

const boardHost = /^[^\s\x00-\x1f\x7f]+$/u;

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
  function boardLayer(value: unknown, key: string): BoardConfigLayer {
    const entry = object(value, key);
    const result: BoardConfigLayer = {};
    for (const [name, field] of Object.entries(entry)) {
      const at = `${key}.${name}`;
      if (name === "host") {
        if (typeof field !== "string" || !boardHost.test(field) || (field.startsWith("iface:") && field.length === "iface:".length)) {
          invalid(at, "expected a non-empty host or iface:<name>");
        }
        result.host = field;
      } else if (name === "port") {
        if (typeof field !== "number" || !Number.isInteger(field) || field < 0 || field > 65535) {
          invalid(at, "expected an integer from 0 to 65535");
        }
        result.port = field;
      } else if (name === "publicUrl") {
        if (field === null) {
          result.publicUrl = null;
        } else {
          if (typeof field !== "string" || !field || /[\s\x00-\x1f\x7f]/.test(field)) {
            invalid(at, "expected an http(s) URL or null");
          }
          let parsed: URL;
          try { parsed = new URL(field); } catch { invalid(at, "expected an http(s) URL or null"); }
          if (parsed.protocol !== "http:" && parsed.protocol !== "https:") invalid(at, "expected an http(s) URL or null");
          result.publicUrl = field;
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
  function override(raw: Record<string, unknown>, key: string): BotOverride {
    const { launch: binding, ...rest } = raw;
    const result: BotOverride = settings(rest, key + ".");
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
    doc.board = boardLayer(board, "board");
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
      return [key, override(object(value, field), field)];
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

export function resolveBoardConfig(config: LoadedConfig): WorkspaceBoardConfig {
  const result: WorkspaceBoardConfig = { sources: {} };
  for (const layer of config.layers) {
    const entry = layer.board;
    if (!entry) continue;
    if (Object.hasOwn(entry, "host")) {
      result.host = entry.host;
      result.sources.host = { file: layer.file, key: "board.host" };
    }
    if (Object.hasOwn(entry, "port")) {
      result.port = entry.port;
      result.sources.port = { file: layer.file, key: "board.port" };
    }
    if (Object.hasOwn(entry, "publicUrl")) {
      result.publicUrl = entry.publicUrl;
      result.sources.publicUrl = { file: layer.file, key: "board.publicUrl" };
    }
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
  const sources: EffectiveSettings["sources"] = {};
  let trust: TrustPolicy = "inherit";
  let board: boolean | null = bot.board;
  const roots = trustedRoots(config);
  if (roots.file) sources.trustedRoots = { file: roots.file, key: "trustedRoots" };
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
    Object.assign(context, entry.context);
    Object.assign(skills, entry.skills);
  }
  return { chain: config.layers.map((layer) => layer.file), context, skills, trust, board, trustedRoots: roots.paths, sources };
}
