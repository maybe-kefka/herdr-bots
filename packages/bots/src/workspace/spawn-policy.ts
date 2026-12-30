import type {
  BotSpawnPolicy, EffectiveSpawnPolicy, LocalSpawnMap, LocalSpawnPolicy,
} from "../types.js";
import { isPersonalWorkspace, isSamePath } from "./paths.js";

export const SPAWN_BOT_NAME_RE = /^[a-z0-9][a-z0-9_-]*$/;
export const SPAWN_TEAM_REF_RE = /^team:[a-z0-9][a-z0-9_-]*$/;

export function isTeamSpawnRef(entry: string): entry is `team:${string}` {
  return entry.startsWith("team:");
}

export function validateSpawnEntry(entry: unknown, where: string): string {
  if (typeof entry !== "string" || !entry.trim() || entry !== entry.trim()) {
    throw new Error(`${where}: expected a non-empty bot name or team:<name> reference`);
  }
  if (entry.startsWith("team:")) {
    if (!SPAWN_TEAM_REF_RE.test(entry)) {
      throw new Error(`${where}: invalid team reference "${entry}"`);
    }
    return entry;
  }
  if (!SPAWN_BOT_NAME_RE.test(entry)) {
    throw new Error(`${where}: invalid bot name "${entry}"`);
  }
  return entry;
}

function validateEntries(value: unknown, where: string): string[] {
  if (!Array.isArray(value)) throw new Error(`${where}: expected an array of bot names or team:<name> references`);
  const seen = new Set<string>();
  const result: string[] = [];
  for (const entry of value) {
    const valid = validateSpawnEntry(entry, where);
    if (seen.has(valid)) throw new Error(`${where}: duplicate spawn target "${valid}"`);
    seen.add(valid);
    result.push(valid);
  }
  return result;
}

export function parseBotSpawnPolicy(value: unknown, where: string): BotSpawnPolicy {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    if (value === "allowed" || value === "forbidden") {
      throw new Error(
        `${where}: legacy spawn value "${value}" is no longer supported; use true, false, "self", "global" or an allowlist array`
      );
    }
    if (value === "self" || value === "global") return value;
    throw new Error(`${where}: invalid spawn policy "${value}"; expected true, false, "self", "global" or an allowlist array`);
  }
  if (Array.isArray(value)) return validateEntries(value, where);
  throw new Error(`${where}: expected true, false, "self", "global" or an allowlist array`);
}

export function isLocalSpawnMap(value: LocalSpawnPolicy): value is LocalSpawnMap {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseLocalSpawnPolicy(value: unknown, where: string): LocalSpawnPolicy {
  if (typeof value === "boolean" || typeof value === "string" || Array.isArray(value)) {
    return parseBotSpawnPolicy(value, where);
  }
  if (!value || typeof value !== "object") {
    throw new Error(`${where}: expected a spawn policy or a workspace map`);
  }
  const entries = value as Record<string, unknown>;
  const result: LocalSpawnMap = Object.create(null);
  for (const [key, rule] of Object.entries(entries)) {
    if (!key || key !== key.trim() || key.includes("\0") || /[\x00-\x1f\x7f]/.test(key)) {
      throw new Error(`${where}: invalid workspace key "${key}"`);
    }
    if (key === "__proto__" || key === "prototype" || key === "constructor") {
      throw new Error(`${where}: reserved workspace key "${key}"`);
    }
    if (rule === "*") {
      result[key] = "*";
      continue;
    }
    if (!Array.isArray(rule)) {
      throw new Error(`${where}.${key}: expected "*" or an array of bot names / team:<name> references`);
    }
    result[key] = validateEntries(rule, `${where}.${key}`);
  }
  return result;
}

export function spawnMapRule(value: string[] | "*"): BotSpawnPolicy {
  if (value === "*") return true;
  return value.length === 0 ? false : [...value];
}

export function isSpawnDisabled(policy: BotSpawnPolicy | undefined): boolean {
  return policy === undefined || policy === false || (Array.isArray(policy) && policy.length === 0);
}

export function formatSpawnPolicy(policy: BotSpawnPolicy): string {
  if (policy === false) return "false";
  if (policy === true) return "true";
  if (Array.isArray(policy)) return policy.length === 0 ? "false" : "allowlist";
  return policy;
}

export function isEffectiveSpawnDisabled(policy: EffectiveSpawnPolicy): boolean {
  return isSpawnDisabled(policy.current)
    && policy.portableExternal !== true && policy.portableExternal !== "global"
    && Object.values(policy.external).every(rule => rule.length === 0);
}

export function formatEffectiveSpawnLabel(policy: EffectiveSpawnPolicy): string {
  if (!isSpawnDisabled(policy.current)) return formatSpawnPolicy(policy.current);
  if (Object.keys(policy.external).length > 0) return "allowlist";
  return isEffectiveSpawnDisabled(policy) ? "false" : "allowlist";
}

export function serializeEffectiveSpawnPolicy(policy: EffectiveSpawnPolicy): string {
  const external: Record<string, string[] | "*"> = {};
  for (const key of Object.keys(policy.external).sort()) external[key] = policy.external[key];
  return JSON.stringify({
    v: 1,
    callerHome: policy.callerHome,
    current: policy.current,
    portableExternal: policy.portableExternal,
    external,
  });
}

export function parseEffectiveSpawnPolicy(serialized: string, where: string): EffectiveSpawnPolicy {
  let raw: unknown;
  try {
    raw = JSON.parse(serialized);
  } catch {
    throw new Error(`${where}: invalid spawn policy encoding`);
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error(`${where}: invalid spawn policy encoding`);
  }
  const record = raw as Record<string, unknown>;
  if (record.v !== 1 || typeof record.callerHome !== "string" || !record.callerHome) {
    throw new Error(`${where}: invalid spawn policy encoding`);
  }
  const current = parseBotSpawnPolicy(record.current, `${where}.current`);
  const portableExternal = record.portableExternal === null
    ? null
    : parseBotSpawnPolicy(record.portableExternal, `${where}.portableExternal`);
  if (!record.external || typeof record.external !== "object" || Array.isArray(record.external)) {
    throw new Error(`${where}: invalid spawn policy external map`);
  }
  const external: Record<string, string[] | "*"> = {};
  for (const [home, value] of Object.entries(record.external as Record<string, unknown>)) {
    if (!home || home.includes("\0")) throw new Error(`${where}: invalid spawn policy external home`);
    if (value === "*") {
      external[home] = "*";
      continue;
    }
    external[home] = validateEntries(value, `${where}.external["${home}"]`);
  }
  return { callerHome: record.callerHome, current, portableExternal, external };
}

function matchesRule(rule: BotSpawnPolicy, targetKey: string, targetHome: string, current: boolean): boolean {
  if (rule === false) return false;
  if (rule === true) return true;
  if (rule === "self") return current;
  if (rule === "global") return isPersonalWorkspace(targetHome);
  return rule.length > 0 && rule.includes(targetKey);
}

function externalRule(policy: EffectiveSpawnPolicy, targetHome: string): string[] | "*" | null {
  for (const [home, rule] of Object.entries(policy.external)) {
    if (isSamePath(home, targetHome)) return rule;
  }
  return null;
}

/** Evaluate whether an effective policy allows spawning targetKey (bot name or team:<name>) in targetHome. */
export function evaluateEffectiveSpawnPolicy(
  policy: EffectiveSpawnPolicy,
  targetHome: string,
  targetKey: string,
): boolean {
  if (isSamePath(targetHome, policy.callerHome)) {
    return matchesRule(policy.current, targetKey, targetHome, true);
  }
  const explicit = externalRule(policy, targetHome);
  if (explicit !== null) {
    if (explicit === "*") return true;
    return explicit.includes(targetKey);
  }
  if (policy.portableExternal === null) return false;
  return matchesRule(
    policy.portableExternal === true || policy.portableExternal === "global"
      ? policy.portableExternal
      : false,
    targetKey,
    targetHome,
    false,
  );
}
