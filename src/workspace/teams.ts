import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { BotMode, BotSource, BotsPaths, PromptFileEntry, TeamMember } from "../types.js";
import { assertCanWriteTracked } from "./docs-store.js";
import { readJsoncFile } from "./jsonc.js";
import { loadConfig, roleOverrides } from "../config/local-config.js";
import type { LoadedConfig } from "../config/types.js";
import { parseBotRef } from "./peers.js";
import { getBot, LOCAL_INSTRUCTIONS } from "./registry.js";
import { isToolName, isToolPathEntry } from "./tool-names.js";
import { assertControlledToolPath, resolveControlledToolPath } from "./tool-paths.js";

interface Role {
  bot: string;
  mode: BotMode;
  spawn: string[];
  skills: string[];
  roleSkills: string[];
  tools: string[];
}
export type { RoleKey, TeamMember } from "../types.js";

function checkName(name: unknown, kind: string): asserts name is string {
  if (typeof name !== "string" || !/^[a-z0-9][a-z0-9_-]*$/.test(name)) {
    throw new Error(`Invalid ${kind} name: ${String(name)}`);
  }
}

function fields(raw: unknown, where: string, allowed?: string[]) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error(`${where}: expected an object`);
  const extra = allowed && Object.keys(raw).find(k => !allowed.includes(k));
  if (extra !== undefined) throw new Error(`${where}: unknown property "${extra}"`);
  return raw as Record<string, unknown>;
}

function names(value: unknown, field: string): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error(`${field}: expected an array`);
  for (const item of value) checkName(item, field);
  return [...new Set(value)];
}

function discoverRoleSkills(teamDir: string, role: string): string[] {
  assertControlledToolPath(teamDir, join(teamDir, "roles", role), `Invalid role directory for ${role}`);
  const skillsDir = join(teamDir, "roles", role, "skills");
  assertControlledToolPath(teamDir, skillsDir, `Invalid role skills directory for ${role}`);
  if (!existsSync(skillsDir)) return [];
  if (!statSync(skillsDir).isDirectory()) {
    throw new Error(`Invalid role skills directory for ${role}: ${skillsDir}`);
  }
  const result: string[] = [];
  for (const entry of readdirSync(skillsDir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
    const skillDir = join(skillsDir, entry.name);
    assertControlledToolPath(skillsDir, skillDir, `Invalid role skill for ${role}.${entry.name}`);
    const info = statSync(skillDir, { throwIfNoEntry: false });
    if (!info?.isDirectory()) continue;
    const skillFile = join(skillDir, "SKILL.md");
    if (!statSync(skillFile, { throwIfNoEntry: false })?.isFile()) continue;
    assertControlledToolPath(skillDir, skillFile, `Invalid role skill for ${role}.${entry.name}`);
    result.push(entry.name);
  }
  return result.sort((a, b) => a.localeCompare(b));
}

function toolRefs(value: unknown, field: string, teamDir: string): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error(`${field}: expected an array`);
  for (const item of value) {
    if (typeof item !== "string" || !item.trim() || item !== item.trim() || item.includes("\0")) {
      throw new Error(`${field}: expected non-empty tool names or paths without NUL`);
    }
    if (isToolPathEntry(item)) resolveControlledToolPath(teamDir, item, `${field}: invalid tool path`);
    else if (!isToolName(item)) throw new Error(`${field}: invalid tool "${item}"`);
  }
  return [...new Set(value as string[])];
}

function root(paths: BotsPaths, source: BotSource) {
  return join(paths.metaDir, source === "local" ? "teams.local" : "teams");
}

export function teamNames(paths: BotsPaths) {
  const result = new Set<string>();
  for (const source of ["shared", "local"] as const) {
    const dir = root(paths, source);
    if (!existsSync(dir)) continue;
    for (const item of readdirSync(dir, { withFileTypes: true })) {
      if (item.isDirectory() && !item.name.startsWith(".") && existsSync(join(dir, item.name, "team.jsonc"))) {
        result.add(item.name);
      }
    }
  }
  return [...result].sort();
}

export function loadTeam(paths: BotsPaths, name: string, config = loadConfig(paths.home)) {
  checkName(name, "team");
  const source = existsSync(join(root(paths, "local"), name, "team.jsonc")) ? "local" : "shared";
  const dir = join(root(paths, source), name);
  const file = join(dir, "team.jsonc");
  if (!existsSync(file)) throw new Error(`Unknown team "${name}". Run bots team ls.`);
  const raw = fields(readJsoncFile(file), file, ["$schema", "description", "leader", "roles"]);
  const { leader, description = "" } = raw;
  checkName(leader, "leader");
  if (typeof description !== "string") throw new Error(`${file}: invalid description`);
  const definitions = fields(raw.roles, `${file} roles`);
  if (!Object.hasOwn(definitions, leader)) throw new Error(`${file}: unknown leader "${leader}"`);
  const roles: Record<string, Role> = Object.create(null);
  for (const layer of config.layers) {
    for (const id of Object.keys(layer.roles ?? {})) {
      const [teamName, key] = id.split("/");
      if (teamName !== name) continue;
      if (!Object.hasOwn(definitions, key)) throw new Error(`${layer.file}: unknown role ${name}.${key}`);
    }
  }
  for (const [role, value] of Object.entries(definitions)) {
    checkName(role, "role");
    const where = `${file} roles.${role}`;
    const spec = fields(value, where, ["bot", "mode", "spawn", "skills", "tools"]);
    if (typeof spec.bot !== "string" || !spec.bot.trim()) throw new Error(`${where}: expected a bot reference`);
    let bot = spec.bot;
    for (const { entry } of roleOverrides(config, { team: name, role })) bot = entry.bot ?? bot;
    // 路径型成员引用固定相对团队工作区，避免成员切换工作树后解析到别处。
    const ref = parseBotRef(bot, { homeOpts: paths.home, callerCwd: paths.home });
    const member = getBot(ref.botName, ref.targetHome);
    const mode = spec.mode ?? member.mode;
    if (mode !== "rw" && mode !== "ro") throw new Error(`${where}: invalid mode`);
    if (mode === "rw" && member.mode === "ro") throw new Error(`${where}: cannot widen read-only bot ${bot}`);
    const spawn = names(spec.spawn, where + ".spawn");
    if (spawn.length && member.spawn === "forbidden") throw new Error(`${where}: spawn forbidden for ${bot}`);
    for (const child of spawn) {
      if (!Object.hasOwn(definitions, child)) throw new Error(`${where}: unknown child role ${child}`);
    }
    const skills = names(spec.skills, where + ".skills");
    for (const skill of skills) {
      const skillDir = join(dir, "skills", skill);
      assertControlledToolPath(dir, skillDir, `${where}: invalid skill path`);
      const path = join(skillDir, "SKILL.md");
      assertControlledToolPath(skillDir, path, `${where}: invalid skill path`);
      if (!statSync(path, { throwIfNoEntry: false })?.isFile()) throw new Error(`${where}: missing ${path}`);
    }
    const roleSkills = discoverRoleSkills(dir, role);
    const tools = toolRefs(spec.tools, where + ".tools", dir);
    roles[role] = { bot, mode, spawn, skills, roleSkills, tools };
  }
  const visited = new Set<string>();
  function visit(key: string) {
    if (visited.has(key)) return;
    visited.add(key);
    roles[key].spawn.forEach(visit);
  }
  visit(leader);
  const orphan = Object.keys(roles).find(role => !visited.has(role));
  if (orphan) throw new Error(`${file}: role ${orphan} is unreachable from ${leader}`);
  return { name, dir, source, description, leader, roles };
}

export function buildTeamMember(
  team: ReturnType<typeof loadTeam>,
  role: string,
  runId: string,
): TeamMember {
  const member = team.roles[role];
  if (!member) throw new Error(`Unknown role ${team.name}.${role}`);
  const promptFiles: PromptFileEntry[] = [];
  for (const layer of ["team", "role"] as const) {
    const dir = layer === "team" ? team.dir : join(team.dir, "roles", role);
    const label = layer === "team" ? `Team ${team.name}` : `Role ${role}`;
    const shared = join(dir, "AGENTS.md");
    const local = join(dir, LOCAL_INSTRUCTIONS);
    if (existsSync(shared)) promptFiles.push({ layer, label, path: shared });
    if (existsSync(local)) promptFiles.push({ layer: `${layer}-local`, label: `${label} local`, path: local });
  }
  const roleSkillPaths = (member.roleSkills ?? []).map(skill => join(team.dir, "roles", role, "skills", skill));
  const sharedSkillPaths = member.skills.map(skill => join(team.dir, "skills", skill));
  const skillPaths = [...roleSkillPaths, ...sharedSkillPaths];
  return { ...member, team: team.name, dir: team.dir, role, runId, promptFiles, roleSkillPaths, skillPaths };
}

export function resolveMember(paths: BotsPaths, config: LoadedConfig, teamName?: string, requestedRole?: string): TeamMember {
  const inherited = !teamName;
  const name = teamName ?? process.env.BOTS_CURRENT_TEAM;
  if (!name) throw new Error("--role requires a team session. Preview with bots team resolve <team> --role <role>.");
  const team = loadTeam(paths, name, config);
  const role = requestedRole ?? team.leader;
  if (!team.roles[role]) throw new Error(`Unknown role ${name}.${role}`);
  const runId = inherited ? process.env.BOTS_TEAM_RUN_ID : randomUUID();
  if (!runId || !/^[a-f0-9-]{36}$/.test(runId)) throw new Error("Invalid team run ID");
  if (inherited) {
    const parent = process.env.BOTS_CURRENT_ROLE ?? "";
    const allowed = process.env.BOTS_TEAM_SPAWN?.split(",") ?? [];
    if (paths.home !== process.env.HERDR_BOTS_HOME || !team.roles[parent]?.spawn.includes(role) || !allowed.includes(role)) {
      throw new Error(`Team ${name}: ${parent} cannot spawn ${role}`);
    }
  }
  return buildTeamMember(team, role, runId);
}

export function initTeam(paths: BotsPaths, name: string, bot: string, local: boolean) {
  checkName(name, "team");
  if (!local) assertCanWriteTracked(process.cwd(), paths.home, `creating shared team "${name}"`);
  const ref = parseBotRef(bot, { homeOpts: paths.home, callerCwd: paths.home });
  getBot(ref.botName, ref.targetHome);
  const base = root(paths, local ? "local" : "shared");
  const dir = join(base, name);
  mkdirSync(base, { recursive: true });
  mkdirSync(dir);
  const config = { $schema: "../../runtime/schemas/team.schema.json", leader: "leader", roles: { leader: { bot, spawn: [], skills: [], tools: [] } } };
  writeFileSync(join(dir, "team.jsonc"), JSON.stringify(config, null, 2) + "\n");
  writeFileSync(join(dir, "AGENTS.md"), `# ${name}\n\nFollow the target project's instructions and the assigned role.\n`);
  mkdirSync(join(dir, "roles/leader"), { recursive: true });
  writeFileSync(join(dir, "roles/leader/AGENTS.md"), "# Leader\n\nCoordinate this team's work and verify the result.\n");
  mkdirSync(join(dir, "skills"));
  return dir;
}
