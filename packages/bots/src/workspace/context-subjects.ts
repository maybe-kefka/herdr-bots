import { existsSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import type {
  BotDefinition,
  HomeInput,
  SettingsInput,
  PromptFileEntry,
  RepoContext,
  SkillSelection,
  TeamMember,
} from "../types.js";
import { runtimeEntries, sessionRulesPath } from "./paths.js";
import { readSessionRules } from "./session-rules.js";
import {
  assertControlledSubjectEntry,
  assertControlledToolPath,
  resolveControlledToolPath,
} from "./tool-paths.js";
import { isToolPathEntry } from "./tool-names.js";

export type ContextSubjectKind = "repo" | "bot" | "team" | "role";

export interface ContextSubjectInstructions {
  readonly shared: string | null;
  readonly local: string | null;
}

/** 四主体共同具备的最小目录契约，不承载任何单一主体专有字段。 */
export interface ContextSubjectBase {
  readonly id: string;
  readonly dir: string;
  readonly instructions: ContextSubjectInstructions;
  readonly skillsDir: string | null;
  readonly toolsDir: string | null;
}

export interface RepoContextSubject extends ContextSubjectBase {
  readonly kind: "repo";
  readonly contextEnabled: boolean;
  readonly skillFilter: SkillSelection | undefined;
  readonly toolFilter: SkillSelection | undefined;
}

export interface BotContextSubject extends ContextSubjectBase {
  readonly kind: "bot";
  readonly contextEnabled: boolean;
  readonly extraSkillPaths: readonly string[];
  readonly extraToolPaths: readonly string[];
  readonly skillFilter: SkillSelection | undefined;
  readonly toolFilter: SkillSelection | undefined;
}

export interface TeamContextSubject extends ContextSubjectBase {
  readonly kind: "team";
  readonly selectedSkills: readonly string[];
  readonly selectedTools: readonly string[];
}

export interface RoleContextSubject extends ContextSubjectBase {
  readonly kind: "role";
  readonly team: string;
  readonly role: string;
  readonly extraToolPaths: readonly string[];
}

export type ContextSubject = RepoContextSubject | BotContextSubject | TeamContextSubject | RoleContextSubject;

export interface StandaloneContextSubjectStack {
  readonly mode: "standalone";
  readonly repo: RepoContextSubject | null;
  readonly bot: BotContextSubject;
}

export interface TeamContextSubjectStack {
  readonly mode: "team";
  readonly repo: RepoContextSubject | null;
  readonly bot: BotContextSubject;
  readonly team: TeamContextSubject;
  readonly role: RoleContextSubject;
}

export type ContextSubjectStack = StandaloneContextSubjectStack | TeamContextSubjectStack;

export type AutoSkillSourceSpec = {
  readonly mode: "auto";
  readonly roots: readonly string[];
  readonly filter?: SkillSelection;
};

export type SelectSkillSourceSpec = {
  readonly mode: "select";
  readonly dir: string;
  readonly names: readonly string[];
};

export type SkillSourceSpec = AutoSkillSourceSpec | SelectSkillSourceSpec;

export type AutoToolSourceSpec = {
  readonly mode: "auto";
  readonly dir: string;
  readonly extraPaths: readonly string[];
  readonly filter?: SkillSelection;
};

export type SelectToolSourceSpec = {
  readonly mode: "select";
  readonly dir: string;
  readonly names: readonly string[];
};

export type ToolSourceSpec = AutoToolSourceSpec | SelectToolSourceSpec;

export function assertNever(value: never, message = "Unexpected subject variant"): never {
  throw new Error(`${message}: ${JSON.stringify(value)}`);
}

export interface InspectContextSubjectDirOptions {
  readonly kind: ContextSubjectKind;
  readonly id?: string;
  /** Controlled boundary the subject directory and its children must stay inside. */
  readonly rootDir?: string;
  readonly legacyMemory?: boolean;
}

export interface ContextSubjectDirInspection {
  readonly dir: string;
  readonly instructions: ContextSubjectInstructions;
  readonly skillsDir: string | null;
  readonly toolsDir: string | null;
}

function isFile(target: string): boolean {
  return statSync(target, { throwIfNoEntry: false })?.isFile() ?? false;
}

function isDir(target: string): boolean {
  return statSync(target, { throwIfNoEntry: false })?.isDirectory() ?? false;
}

/**
 * 统一探测四主体的 AGENTS.md、AGENTS.local.md、skills/ 与 tools/。
 * 任何存在项的符号链接若逃逸受控边界即失败关闭；Bot 兼容 legacy memory.local.md。
 */
export function inspectContextSubjectDir(dir: string, options: InspectContextSubjectDirOptions): ContextSubjectDirInspection {
  const full = resolve(dir);
  const root = options.rootDir;
  const dirLabel = `Invalid ${options.kind} directory${options.id ? ` for ${options.id}` : ""}`;
  if (options.kind === "role") {
    // Role roots must resolve to the expected roles/<role> entry (not a symlink to another role).
    if (root) assertControlledSubjectEntry(root, full, dirLabel);
    else assertControlledSubjectEntry(dirname(full), full, dirLabel);
  } else if (root) {
    assertControlledToolPath(root, full, dirLabel);
  }
  if (!existsSync(full)) {
    return { dir: full, instructions: { shared: null, local: null }, skillsDir: null, toolsDir: null };
  }
  const boundary = options.kind === "role" ? full : root ?? full;
  const checked = (target: string, label: string): string => {
    assertControlledToolPath(boundary, target, `Invalid ${options.kind} ${label}`);
    return target;
  };
  const sharedPath = join(full, "AGENTS.md");
  const localPath = join(full, "AGENTS.local.md");
  const legacyPath = join(full, "memory.local.md");
  const shared = isFile(sharedPath) ? checked(sharedPath, "AGENTS.md") : null;
  let local = isFile(localPath) ? checked(localPath, "AGENTS.local.md") : null;
  if (!existsSync(localPath) && (options.legacyMemory ?? options.kind === "bot") && isFile(legacyPath)) {
    local = checked(legacyPath, "memory.local.md");
  }
  const skills = join(full, "skills");
  const tools = join(full, "tools");
  return {
    dir: full,
    instructions: { shared, local },
    skillsDir: isDir(skills) ? checked(skills, "skills directory") : null,
    toolsDir: isDir(tools) ? checked(tools, "tools directory") : null,
  };
}

export interface BuildContextSubjectStackOptions {
  readonly bot: BotDefinition;
  readonly cwd?: string;
  readonly repoContext?: RepoContext | null;
  readonly settings?: SettingsInput;
  readonly team?: TeamMember | null;
  readonly homeOpts?: HomeInput;
}

function buildRepoContextSubject(repoContext: RepoContext, settings: SettingsInput): RepoContextSubject {
  const inspection = inspectContextSubjectDir(repoContext.dir, { kind: "repo", id: repoContext.encoded });
  return {
    kind: "repo",
    id: repoContext.encoded,
    dir: inspection.dir,
    instructions: inspection.instructions,
    skillsDir: inspection.skillsDir,
    toolsDir: inspection.toolsDir,
    contextEnabled: settings.context?.repo !== false,
    skillFilter: settings.skills?.repo,
    toolFilter: settings.tools?.repo,
  };
}

function buildBotContextSubject(bot: BotDefinition, settings: SettingsInput): BotContextSubject {
  const inspection = inspectContextSubjectDir(bot.dir, { kind: "bot", id: bot.name });
  const localSkills = inspection.skillsDir;
  const extraSkillPaths = bot.skillPaths.filter((entry) => entry !== localSkills && entry !== bot.skillsDir);
  return {
    kind: "bot",
    id: bot.name,
    dir: inspection.dir,
    instructions: inspection.instructions,
    skillsDir: inspection.skillsDir,
    toolsDir: inspection.toolsDir,
    contextEnabled: settings.context?.bot !== false,
    extraSkillPaths,
    extraToolPaths: bot.toolPaths,
    skillFilter: settings.skills?.bot,
    toolFilter: settings.tools?.bot,
  };
}

/** 从已解析的身份组成判别联合主体栈；独立模式无 team/role，团队模式两者齐备。 */
export function buildContextSubjectStack(options: BuildContextSubjectStackOptions): ContextSubjectStack {
  const settings = options.settings ?? {};
  const repo = options.repoContext ? buildRepoContextSubject(options.repoContext, settings) : null;
  const bot = buildBotContextSubject(options.bot, settings);
  if (!options.team) return { mode: "standalone", repo, bot };
  const team = options.team;
  const teamInspection = inspectContextSubjectDir(team.dir, { kind: "team", id: team.team });
  const teamSubject: TeamContextSubject = {
    kind: "team",
    id: team.team,
    dir: teamInspection.dir,
    instructions: teamInspection.instructions,
    skillsDir: teamInspection.skillsDir,
    toolsDir: teamInspection.toolsDir,
    selectedSkills: [...team.skills],
    selectedTools: team.tools.filter((entry) => !isToolPathEntry(entry)),
  };
  const roleDir = join(team.dir, "roles", team.role);
  const roleInspection = inspectContextSubjectDir(roleDir, {
    kind: "role",
    id: `${team.team}/${team.role}`,
    rootDir: team.dir,
  });
  const extraToolPaths = team.tools
    .filter((entry) => isToolPathEntry(entry))
    .map((entry) => resolveControlledToolPath(team.dir, entry, `Invalid role tool path for ${team.team}.${team.role}`));
  const roleSubject: RoleContextSubject = {
    kind: "role",
    id: `${team.team}/${team.role}`,
    dir: roleInspection.dir,
    instructions: roleInspection.instructions,
    skillsDir: roleInspection.skillsDir,
    toolsDir: roleInspection.toolsDir,
    team: team.team,
    role: team.role,
    extraToolPaths,
  };
  return { mode: "team", repo, bot, team: teamSubject, role: roleSubject };
}

function roleSkillRoots(skillsDir: string, rootDir: string): string[] {
  if (!isDir(skillsDir)) return [];
  const names: string[] = [];
  for (const entry of readdirSync(skillsDir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
    const skillDir = join(skillsDir, entry.name);
    assertControlledToolPath(rootDir, skillDir, `Invalid role skill path for ${entry.name}`);
    if (!isDir(skillDir)) continue;
    const skillFile = join(skillDir, "SKILL.md");
    if (!isFile(skillFile)) continue;
    assertControlledToolPath(rootDir, skillFile, `Invalid role skill path for ${entry.name}`);
    names.push(entry.name);
  }
  return names.sort((a, b) => a.localeCompare(b)).map((name) => join(skillsDir, name));
}

export function skillSourceSpec(subject: RepoContextSubject): AutoSkillSourceSpec;
export function skillSourceSpec(subject: BotContextSubject): AutoSkillSourceSpec;
export function skillSourceSpec(subject: TeamContextSubject): SelectSkillSourceSpec;
export function skillSourceSpec(subject: RoleContextSubject, rootDir?: string): AutoSkillSourceSpec;
export function skillSourceSpec(subject: ContextSubject, rootDir?: string): SkillSourceSpec;
export function skillSourceSpec(subject: ContextSubject, rootDir?: string): SkillSourceSpec {
  switch (subject.kind) {
    case "repo": {
      const roots = subject.skillsDir
        ? [subject.skillsDir]
        : Array.isArray(subject.skillFilter)
          ? [join(subject.dir, "skills")]
          : [];
      return { mode: "auto", roots, filter: subject.skillFilter ?? false };
    }
    case "bot": {
      const roots = [...(subject.skillsDir ? [subject.skillsDir] : []), ...subject.extraSkillPaths];
      return { mode: "auto", roots, filter: subject.skillFilter ?? false };
    }
    case "team":
      return {
        mode: "select",
        dir: subject.skillsDir ?? join(subject.dir, "skills"),
        names: subject.selectedSkills,
      };
    case "role": {
      const roots = subject.skillsDir ? roleSkillRoots(subject.skillsDir, rootDir ?? subject.dir) : [];
      return { mode: "auto", roots, filter: true };
    }
    default:
      return assertNever(subject, "Unknown skill subject kind");
  }
}

export function toolSourceSpec(subject: RepoContextSubject): AutoToolSourceSpec;
export function toolSourceSpec(subject: BotContextSubject): AutoToolSourceSpec;
export function toolSourceSpec(subject: TeamContextSubject): SelectToolSourceSpec;
export function toolSourceSpec(subject: RoleContextSubject): AutoToolSourceSpec;
export function toolSourceSpec(subject: ContextSubject): ToolSourceSpec;
export function toolSourceSpec(subject: ContextSubject): ToolSourceSpec {
  switch (subject.kind) {
    case "repo":
      return {
        mode: "auto",
        dir: subject.toolsDir ?? join(subject.dir, "tools"),
        extraPaths: [],
        ...(subject.toolFilter !== undefined ? { filter: subject.toolFilter } : {}),
      };
    case "bot":
      return {
        mode: "auto",
        dir: subject.toolsDir ?? join(subject.dir, "tools"),
        extraPaths: subject.extraToolPaths,
        ...(subject.toolFilter !== undefined ? { filter: subject.toolFilter } : {}),
      };
    case "team":
      return {
        mode: "select",
        dir: subject.toolsDir ?? join(subject.dir, "tools"),
        names: subject.selectedTools,
      };
    case "role":
      return { mode: "auto", dir: subject.toolsDir ?? join(subject.dir, "tools"), extraPaths: subject.extraToolPaths, filter: true };
    default:
      return assertNever(subject, "Unknown tool subject kind");
  }
}

function pushInstructions(
  prompts: PromptFileEntry[],
  subject: ContextSubject,
  layers: { shared: PromptFileEntry["layer"]; local: PromptFileEntry["layer"]; label: string },
  enabled = true,
): void {
  if (!enabled) return;
  if (subject.instructions.shared) {
    prompts.push({ kind: "file", layer: layers.shared, label: layers.label, path: subject.instructions.shared });
  }
  if (subject.instructions.local) {
    prompts.push({ kind: "file", layer: layers.local, label: `${layers.label} local`, path: subject.instructions.local });
  }
}

/** 按 session → bot → repo → team → role 产出统一提示清单，同主体 shared 在 local 之前。 */
export function collectSubjectPrompts(stack: ContextSubjectStack): PromptFileEntry[] {
  const prompts: PromptFileEntry[] = [
    runtimeEntries().sessionRulesFile
      ? { kind: "file", layer: "session", label: "Session rules", path: sessionRulesPath() }
      : { kind: "memory", layer: "session", label: "Session rules", path: sessionRulesPath(), rendered: readSessionRules().source },
  ];
  pushInstructions(prompts, stack.bot, { shared: "bot", local: "bot-memory", label: "Bot Persona" }, stack.bot.contextEnabled);
  if (stack.repo) {
    pushInstructions(
      prompts,
      stack.repo,
      { shared: "repo", local: "repo-local", label: "Target Repo Local Memory (Secondary to Target Repo Docs)" },
      stack.repo.contextEnabled,
    );
  }
  if (stack.mode === "team") {
    pushInstructions(prompts, stack.team, { shared: "team", local: "team-local", label: `Team ${stack.team.id}` });
    pushInstructions(prompts, stack.role, { shared: "role", local: "role-local", label: `Role ${stack.role.role}` });
  }
  return prompts;
}
