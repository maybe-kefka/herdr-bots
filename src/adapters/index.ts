import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import type {
  BotDefinition,
  BotMode,
  BuiltCliCommand,
  ComposedContext,
  ComposedPromptOptions,
  ComposedPromptPlan,
  HomeInput,
  PromptFileEntry,
  RepoContext,
  ResolvedLaunch,
  SkillIndexEntry,
  TeamMember,
} from "../types.js";
import { checkEnv, loadConfig, resolveSettings, type LocalSettings, type SkillSelection } from "../config/local-config.js";
import { ASSETS_DIR, resolveBotsPaths } from "../workspace/paths.js";
import { isInsideBotsHome } from "../workspace/repo-docs.js";
import { resolveProjectTrust } from "../config/project-trust.js";
import { AdapterRegistry } from "../config/adapter-registry.js";

export const SESSION_RULES_PATH = join(ASSETS_DIR, "session-rules.md");

export function readSessionRules(): string {
  const rules = readFileSync(SESSION_RULES_PATH, "utf8").trim();
  if (!rules) throw new Error(`Empty session rules: ${SESSION_RULES_PATH}`);
  return rules;
}

export interface AdapterBuildOptions {
  hasTaskEnvelope?: boolean;
  team?: TeamMember;
  settings?: LocalSettings & { trustedRoots?: string[] };
  mode?: BotMode;
  cwd?: string;
  repoContext?: RepoContext | null;
  sessionsDir?: string;
  ephemeral?: boolean;
  homeOpts?: HomeInput;
}

function isDir(targetPath: string | null | undefined): targetPath is string {
  return Boolean(targetPath && existsSync(targetPath) && statSync(targetPath).isDirectory());
}

function addUnique(list: string[], item: string | null | undefined): void {
  if (item && !list.includes(item)) {
    list.push(item);
  }
}

function hasSkillFile(directory: string): boolean {
  return statSync(join(directory, "SKILL.md"), { throwIfNoEntry: false })?.isFile() ?? false;
}

function parseSkillFrontmatter(text: string): Record<string, string> {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
  if (!match) return {};
  const fields: Record<string, string> = {};
  const lines = match[1].split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const kv = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(lines[i]);
    if (!kv) continue;
    const key = kv[1];
    let value = kv[2].trim();
    if (/^[>|][+-]?$/.test(value) || value === "") {
      const folded = value.startsWith(">");
      const parts: string[] = [];
      while (i + 1 < lines.length && /^\s+/.test(lines[i + 1])) {
        i++;
        const line = lines[i].trim();
        if (line) parts.push(line);
      }
      value = parts.join(folded || value === "" ? " " : "\n");
    } else if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    fields[key] = value.replace(/\s+/g, " ").trim();
  }
  return fields;
}

function discoverSkillIndex(skillPaths: string[]): SkillIndexEntry[] {
  const entries: SkillIndexEntry[] = [];
  const seen = new Set<string>();
  function addSkill(file: string, directory: string): void {
    const location = resolve(file);
    if (seen.has(location)) return;
    seen.add(location);
    let frontmatter: Record<string, string> = {};
    try {
      frontmatter = parseSkillFrontmatter(readFileSync(location, "utf8"));
    } catch {
      // A readable SKILL.md was expected from discovery; keep the entry visible if parsing fails.
    }
    const fallback = basename(directory);
    entries.push({
      name: frontmatter.name || fallback,
      description: frontmatter.description || fallback,
      location,
    });
  }
  for (const root of skillPaths) {
    const target = resolve(root);
    const info = statSync(target, { throwIfNoEntry: false });
    if (!info) continue;
    if (info.isFile()) {
      if (basename(target) === "SKILL.md") addSkill(target, dirname(target));
      continue;
    }
    if (!info.isDirectory()) continue;
    if (hasSkillFile(target)) {
      addSkill(join(target, "SKILL.md"), target);
      continue;
    }
    let children;
    try {
      children = readdirSync(target, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const child of children.sort((a, b) => a.name.localeCompare(b.name))) {
      if (!child.isDirectory()) continue;
      const directory = join(target, child.name);
      if (hasSkillFile(directory)) addSkill(join(directory, "SKILL.md"), directory);
    }
  }
  return entries;
}

const PROMPT_TAGS: Record<PromptFileEntry["layer"], string> = {
  session: "session_rules",
  bot: "bot_instructions",
  "bot-memory": "bot_local_memory",
  repo: "repo_memory",
  team: "team_instructions",
  "team-local": "team_local_instructions",
  role: "role_instructions",
  "role-local": "role_local_instructions",
};

function xmlEscape(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function renderComposedPrompt(plan: ComposedPromptPlan): string {
  const sections = plan.sources.map((source) => {
    const tag = PROMPT_TAGS[source.layer];
    const body = readFileSync(source.path, "utf8").trim();
    return `<${tag} source="${xmlEscape(source.path)}">\n${body}\n</${tag}>`;
  });
  let rendered = `<herdr_bots_context>\n${sections.join("\n")}\n</herdr_bots_context>\n`;
  if (plan.skills !== undefined) {
    const entries = plan.skills.map((skill) =>
      [
        "  <skill>",
        `    <name>${xmlEscape(skill.name)}</name>`,
        `    <description>${xmlEscape(skill.description)}</description>`,
        `    <location>${xmlEscape(skill.location)}</location>`,
        "  </skill>",
      ].join("\n")
    );
    rendered += [
      "<available_skills>",
      "Read a skill's SKILL.md only when a task matches its description; load skills progressively instead of loading every file up front.",
      ...entries,
      "</available_skills>",
      "",
    ].join("\n");
  }
  return rendered;
}

function addSkills(
  paths: string[],
  missing: string[],
  roots: string[],
  selection: SkillSelection = true
): void {
  if (!selection) return;
  if (selection === true) {
    for (const root of roots) addUnique(existsSync(root) ? paths : missing, root);
    return;
  }

  // bot.jsonc 允许同时指定技能集合、单个技能目录和 SKILL.md 文件。
  const pending = new Set(selection);
  for (const root of roots) {
    if (pending.size === 0) break;
    const directory = basename(root) === "SKILL.md" ? dirname(root) : root;
    if (hasSkillFile(directory)) {
      if (pending.delete(basename(directory))) addUnique(paths, root);
      continue;
    }
    for (const name of pending) {
      const dir = join(root, name);
      if (hasSkillFile(dir)) {
        addUnique(paths, dir);
        pending.delete(name);
      }
    }
  }
  for (const name of pending) addUnique(missing, roots.length ? join(roots[0], name) : name);
}

export function composeContext({
  bot,
  cwd,
  repoContext = null,
  settings = {},
  homeOpts,
}: {
  bot: BotDefinition;
  cwd?: string;
  repoContext?: RepoContext | null;
  settings?: LocalSettings;
  homeOpts?: HomeInput;
}): ComposedContext {
  const paths = resolveBotsPaths(homeOpts);
  // 所有调用方共用当前 CLI 的规则，独立于工作区上下文筛选和技能发现。
  const promptFiles: PromptFileEntry[] = [
    { layer: "session", label: "Session rules", path: SESSION_RULES_PATH },
  ];
  const skillPaths: string[] = [];
  const missingSkillPaths: string[] = [];

  if (settings.context?.bot !== false && bot.agentsFile) {
    promptFiles.push({ layer: "bot", label: "Bot Persona", path: bot.agentsFile });
  }
  if (settings.context?.bot !== false && bot.memoryFile) {
    promptFiles.push({ layer: "bot-memory", label: "Bot Local Instructions", path: bot.memoryFile });
  }
  if (settings.context?.repo !== false && repoContext?.agentsFile) {
    promptFiles.push({
      layer: "repo",
      label: "Target Repo Local Memory (Secondary to Target Repo Docs)",
      path: repoContext.agentsFile,
    });
  }

  if (bot.includeBotsSkill && isDir(paths.botsCliSkillDir)) {
    addUnique(skillPaths, paths.botsCliSkillDir);
  }

  addSkills(skillPaths, missingSkillPaths, bot.skillPaths, settings.skills?.bot);
  if (repoContext && (repoContext.skillsDir || Array.isArray(settings.skills?.repo))) {
    const dir = repoContext.skillsDir ?? join(repoContext.dir, "skills");
    addSkills(skillPaths, missingSkillPaths, [dir], settings.skills?.repo);
  }

  if (cwd) {
    const selection = settings.skills?.cwd ?? (bot.inheritCwdContext && !isInsideBotsHome(cwd, bot.home));
    const dir = join(cwd, ".agents", "skills");
    if (selection && (Array.isArray(selection) || isDir(dir))) {
      addSkills(skillPaths, missingSkillPaths, [dir], selection);
    }
  }

  return { promptFiles, skillPaths, missingSkillPaths };
}

export function planSinglePromptFile(
  bot: BotDefinition,
  promptFiles: PromptFileEntry[],
  homeOpts?: HomeInput,
  options: ComposedPromptOptions & { skillPaths?: string[] } = {}
): { path: string | null; composed: ComposedPromptPlan | null } {
  if (promptFiles.length === 0) {
    return { path: null, composed: null };
  }
  const includeSkills = Boolean(options.includeSkills);
  if (!options.always && !includeSkills && promptFiles.length === 1) {
    return { path: promptFiles[0].path, composed: null };
  }
  const paths = resolveBotsPaths(homeOpts);
  const hash = createHash("sha256")
    .update(JSON.stringify({
      bot: bot.name,
      layout: options.layout ?? "file",
      sources: promptFiles.map((f) => [f.layer, f.path]),
      skills: includeSkills ? options.skillPaths ?? [] : null,
    }))
    .digest("hex")
    .slice(0, 12);
  const outPath = options.layout === "agy"
    ? join(paths.composedDir, `agy-${hash}`, "AGENTS.md")
    : join(paths.composedDir, `composed-${bot.name}-${hash}.md`);
  const skills = includeSkills ? discoverSkillIndex(options.skillPaths ?? []) : undefined;
  return {
    path: outPath,
    composed: {
      outputPath: outPath,
      sources: promptFiles,
      ...(skills !== undefined ? { skills } : {}),
    },
  };
}

export async function buildCliCommand(
  bot: BotDefinition,
  launch: ResolvedLaunch,
  options: AdapterBuildOptions = {}
): Promise<BuiltCliCommand> {
  const { home, metaDir } = resolveBotsPaths(options.homeOpts ?? bot.home);
  const { adapter } = await new AdapterRegistry(metaDir).load(launch.cli);
  const cwd = options.cwd ?? bot.dir;
  const settings = options.settings ?? resolveSettings(loadConfig(home), bot, bot.name, cwd);
  const repoContext = options.repoContext ?? null;
  const context = composeContext({ bot, cwd, repoContext, settings, homeOpts: home });
  if (options.team) {
    context.promptFiles.push(...options.team.promptFiles);
    for (const path of options.team.skillPaths) addUnique(context.skillPaths, path);
  }
  const trust = resolveProjectTrust(adapter, cwd, settings.trust, settings.trustedRoots);
  const sessionRules = readSessionRules();
  const hasTaskEnvelope = Boolean(options.hasTaskEnvelope);
  const effectiveBot = { ...bot, inheritCwdContext: settings.context?.cwd ?? bot.inheritCwdContext };
  const sessionsDir = options.sessionsDir ?? bot.sessionsDir;
  const ephemeral = Boolean(options.ephemeral);
  const command = await adapter.build({
    hasTaskEnvelope,
    sessionRules,
    trust: trust.effective,
    team: options.team,
    bot: effectiveBot,
    launch,
    mode: options.mode ?? bot.mode,
    cwd,
    repoContext,
    sessionsDir,
    ephemeral,
    context,
    planSinglePromptFile: (promptOptions) =>
      planSinglePromptFile(bot, context.promptFiles, home, { ...promptOptions, skillPaths: context.skillPaths }),
    renderComposedPrompt,
  });
  if (!Array.isArray(command?.args) || !command.args.every((arg) => typeof arg === "string")) {
    throw new Error(`Adapter "${launch.cli}" must return args: string[].`);
  }
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(command.env ?? {})) {
    if (typeof value !== "string" || value.includes("\0")) {
      throw new Error(`Adapter "${launch.cli}" returned an invalid environment value for ${key}.`);
    }
    env[key] = value;
  }
  checkEnv(env, `Adapter "${launch.cli}" env`);
  // 优先使用原生指令通道。只有实际投递任务时才能用首条消息兜底。
  const composed = command.composedPrompt;
  const passesFile = (path: string) => command.args.some(arg => arg === path || arg.endsWith("=" + path));
  const passesComposedDir = composed && basename(composed.outputPath) === "AGENTS.md" && command.args.some(arg => {
    const bundleDir = dirname(composed.outputPath);
    return arg === bundleDir || arg.endsWith("=" + bundleDir);
  });
  const carriesRules = Boolean(command.rulesDelivered) || passesFile(SESSION_RULES_PATH) || command.args.some(arg => arg.includes(sessionRules)) ||
    (composed?.sources.some(src => src.path === SESSION_RULES_PATH) &&
      (passesFile(composed.outputPath) || Boolean(passesComposedDir)));
  if (!carriesRules && !hasTaskEnvelope) {
    throw new Error(`Adapter "${launch.cli}" must pass the session rules via prompt files or sessionRules for interactive launches. See the adapter guide.`);
  }
  const capabilities = new Set(adapter.capabilities);
  const degradationNotes: string[] = [];
  for (const missing of context.missingSkillPaths) {
    degradationNotes.push(`Skipped missing skill path: ${missing}`);
  }
  if (launch.provider && !capabilities.has("provider")) {
    degradationNotes.push(
      `Provider "${launch.provider}" is ignored: adapter "${launch.cli}" does not support provider selection.`
    );
  }
  if (launch.thinking && !capabilities.has("thinking")) {
    degradationNotes.push(
      `Thinking level "${launch.thinking}" is ignored: adapter "${launch.cli}" does not support thinking selection.`
    );
  }
  if ((Boolean(bot.tools?.length) || bot.excludeTools.length > 0) && !capabilities.has("tool-exclusions")) {
    degradationNotes.push(
      `Tool allow/exclude settings are ignored: adapter "${launch.cli}" does not support tool exclusions.`
    );
  }
  if (!effectiveBot.inheritCwdContext && !capabilities.has("cwd-context-control")) {
    degradationNotes.push(
      `Adapter "${launch.cli}" cannot disable native directory context discovery; target repository instructions may still load.`
    );
  }
  if (context.skillPaths.length > 0 && !capabilities.has("skills")) {
    degradationNotes.push(composed?.skills !== undefined
      ? `Skills are provided in the composed prompt <available_skills> index; native CLI skill discovery remains enabled.`
      : `Adapter "${launch.cli}" does not inject native skills; native CLI skill discovery remains enabled.`);
  }
  if (ephemeral && !capabilities.has("ephemeral")) {
    degradationNotes.push(
      `Adapter "${launch.cli}" does not support --ephemeral; the session will use the CLI's default storage.`
    );
  }
  const isolatedSession = sessionsDir !== bot.sessionsDir;
  if (!ephemeral && isolatedSession && !capabilities.has("sessions")) {
    degradationNotes.push(
      `Adapter "${launch.cli}" does not support custom session directories; the session will use the CLI's default storage instead of ${sessionsDir}.`
    );
  }
  return {
    trust,
    cmd: launch.command ?? adapter.binary,
    args: [...command.args, ...(launch.args ?? [])],
    needsSessionDir: Boolean(command.sessionsDir && !ephemeral),
    sessionsDir: command.sessionsDir ?? null,
    composedPrompt: command.composedPrompt ?? null,
    inlinePromptFiles: (command.inlinePromptFiles ?? []).filter(file => file.layer !== "session"),
    inlineSessionRules: carriesRules ? undefined : sessionRules,
    notes: [...degradationNotes, ...(command.notes ?? []), ...(trust.warning ? [trust.warning] : [])],
    env,
    context,
  };
}
