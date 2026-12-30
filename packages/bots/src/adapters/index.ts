import { createHash, randomUUID } from "node:crypto";
import { basename, dirname, join } from "node:path";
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
  ResolvedToolsView,
  SessionPromptProfile,
  SkillIndexEntry,
  TeamMember,
  ToolIndexEntry,
  ToolIndexPlan,
} from "../types.js";
import { checkEnv, loadConfig, resolveSettings, type SettingsInput } from "../config/local-config.js";
import { runtimeEntries } from "../config/runtime-entries.js";
import { resolveBotsPaths } from "../workspace/paths.js";
import { planSessionRules, readSessionRules } from "../workspace/session-rules.js";
import { sessionProfile } from "../workspace/session-profile.js";
import { formatEffectiveSpawnLabel, formatSpawnPolicy, isEffectiveSpawnDisabled, isSpawnDisabled } from "../workspace/spawn-policy.js";
import { discoverSkillsFromPaths, resolveSkillsFromStack } from "../workspace/skills.js";
import { buildContextSubjectStack, collectSubjectPrompts } from "../workspace/context-subjects.js";
import { renderAvailableTools, resolveToolsFromStack, toolIndexEntries } from "../tools/index.js";
import { resolveProjectTrust } from "../config/project-trust.js";
import { AdapterRegistry } from "../config/adapter-registry.js";
import { readPromptSection, renderComposedContext, renderSkillsSection } from "../workspace/prompt-sections.js";

export { readSessionRules };

export interface AdapterBuildOptions {
  hasTaskEnvelope?: boolean;
  continuingSession?: boolean;
  sessionProfile?: SessionPromptProfile;
  createProfile?: typeof sessionProfile;
  team?: TeamMember;
  settings?: SettingsInput & { trustedRoots?: string[] };
  mode?: BotMode;
  cwd?: string;
  repoContext?: RepoContext | null;
  sessionsDir?: string;
  ephemeral?: boolean;
  homeOpts?: HomeInput;
  extraSessionRules?: readonly string[];
  /** Trusted absolute directories, each containing a SKILL.md. */
  extraSkillDirs?: readonly string[];
  planRules?: (profile: SessionPromptProfile, composedDir: string, extra?: readonly string[]) => ReturnType<typeof planSessionRules>;
  adapterFields?: Readonly<Record<string, unknown>>;
}

export function renderComposedPrompt(plan: ComposedPromptPlan): string {
  const sections = plan.sources.map(readPromptSection);
  let rendered = renderComposedContext(sections);
  if (plan.skills !== undefined) {
    rendered += renderSkillsSection(plan.skills);
  }
  if (plan.tools?.length) {
    rendered += renderAvailableTools(plan.tools);
  }
  return rendered;
}

function contextFromStack(
  stack: ReturnType<typeof buildContextSubjectStack>,
  {
    bot,
    cwd,
    settings,
    homeOpts,
    extraSkillDirs,
  }: {
    bot: BotDefinition;
    extraSkillDirs?: readonly string[];
    cwd?: string;
    settings?: SettingsInput;
    homeOpts?: HomeInput;
  },
): ComposedContext {
  const skills = resolveSkillsFromStack(stack, {
    cwd,
    settings,
    extraSkillDirs,
    includeBotsSkill: bot.includeBotsSkill,
    inheritCwdContext: bot.inheritCwdContext,
    homeOpts,
  });
  return {
    promptFiles: collectSubjectPrompts(stack),
    skillPaths: skills.skillPaths,
    missingSkillPaths: skills.missingSkillPaths,
    skillEntries: skills.entries.map(({ name, source, description, location, root, files }) => ({
      name, source, description, location, root, files,
    })),
  };
}

export function composeContext({
  bot,
  cwd,
  repoContext = null,
  settings = {},
  team,
  homeOpts,
}: {
  bot: BotDefinition;
  cwd?: string;
  repoContext?: RepoContext | null;
  settings?: SettingsInput;
  team?: TeamMember | null;
  homeOpts?: HomeInput;
}): ComposedContext {
  const stack = buildContextSubjectStack({ bot, repoContext, settings, team });
  return contextFromStack(stack, { bot, cwd, settings, homeOpts });
}

export function planSinglePromptFile(
  bot: BotDefinition,
  promptFiles: PromptFileEntry[],
  homeOpts?: HomeInput,
  options: ComposedPromptOptions & { skillPaths?: string[]; tools?: ToolIndexEntry[] } = {}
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
      tools: options.tools ?? [],
      ...(options.bundleKey !== undefined ? { bundleKey: options.bundleKey } : {}),
    }))
    .digest("hex")
    .slice(0, 12);
  const outPath = options.layout === "agy"
    ? join(paths.composedDir, `agy-${hash}`, "AGENTS.md")
    : join(paths.composedDir, `composed-${bot.name}-${hash}.md`);
  const skills: SkillIndexEntry[] | undefined = includeSkills
    ? discoverSkillsFromPaths(options.skillPaths ?? []).map(({ name, description, location }) => ({ name, description, location }))
    : undefined;
  const tools = options.tools?.length ? options.tools : undefined;
  return {
    path: outPath,
    composed: {
      outputPath: outPath,
      sources: promptFiles,
      ...(skills !== undefined ? { skills } : {}),
      ...(tools ? { tools } : {}),
    },
  };
}

export function planToolIndex(bot: BotDefinition, tools: ToolIndexEntry[], homeOpts?: HomeInput): {
  path: string | null;
  plan: ToolIndexPlan | null;
} {
  if (tools.length === 0) return { path: null, plan: null };
  const paths = resolveBotsPaths(homeOpts);
  const hash = createHash("sha256")
    .update(JSON.stringify({ bot: bot.name, tools }))
    .digest("hex")
    .slice(0, 12);
  const outputPath = join(paths.composedDir, `tools-${bot.name}-${hash}.md`);
  return { path: outputPath, plan: { outputPath, tools } };
}

export async function buildCliCommand(
  bot: BotDefinition,
  launch: ResolvedLaunch,
  options: AdapterBuildOptions = {}
): Promise<BuiltCliCommand> {
  const { home, metaDir, composedDir } = resolveBotsPaths(options.homeOpts ?? bot.home);
  const { adapter } = await new AdapterRegistry(metaDir).load(launch.cli);
  const cwd = options.cwd ?? process.cwd();
  const settings = options.settings ?? resolveSettings(loadConfig(home), bot, bot.name, cwd);
  const repoContext = options.repoContext ?? null;
  const stack = buildContextSubjectStack({ bot, cwd, repoContext, settings, team: options.team });
  const context = contextFromStack(stack, { bot, cwd, settings, homeOpts: home, extraSkillDirs: options.extraSkillDirs });
  const effectiveMode = options.mode ?? bot.mode;
  const toolResolution = await resolveToolsFromStack(stack, effectiveMode);
  const toolIndex = toolIndexEntries(toolResolution.view);
  context.tools = toolIndex;
  const trust = resolveProjectTrust(adapter, cwd, settings.trust, settings.trustedRoots);
  const hasTaskEnvelope = Boolean(options.hasTaskEnvelope);
  const effectiveBot = { ...bot, inheritCwdContext: settings.context?.cwd ?? bot.inheritCwdContext };
  const sessionsDir = options.sessionsDir ?? bot.sessionsDir;
  const ephemeral = Boolean(options.ephemeral);
  const spawnLabel = "spawn" in settings ? formatEffectiveSpawnLabel(settings.spawn) : formatSpawnPolicy(bot.spawn);
  const profile = options.sessionProfile ?? (options.createProfile ?? sessionProfile)({
    delegated: hasTaskEnvelope, mode: effectiveMode, spawnLabel,
    canSpawn: "spawn" in settings ? !isEffectiveSpawnDisabled(settings.spawn) : !isSpawnDisabled(bot.spawn),
    team: options.team, cli: launch.cli,
  });
  const { path: rulesPath, rendered: sessionRules } = (options.planRules ?? planSessionRules)(profile, composedDir, options.extraSessionRules);
  context.promptFiles[0] = {
    kind: "memory", layer: "session", label: context.promptFiles[0].label, path: rulesPath, rendered: sessionRules,
  };
  const launchId = randomUUID();
  const { assetsRoot, sessionAssets = "core" } = runtimeEntries();
  const command = await adapter.build({
    ...options.adapterFields,
    launchId,
    continuingSession: options.continuingSession,
    sessionProfile: profile,
    hasTaskEnvelope,
    sessionRules,
    trust: trust.effective,
    team: options.team,
    bot: effectiveBot,
    spawnLabel,
    launch,
    mode: effectiveMode,
    cwd,
    repoContext,
    sessionsDir,
    ephemeral,
    home,
    assetsDir: join(assetsRoot, sessionAssets),
    context,
    planSinglePromptFile: (promptOptions) =>
      planSinglePromptFile(bot, context.promptFiles, home, {
        ...promptOptions,
        skillPaths: context.skillPaths,
        tools: toolIndex,
      }),
    planToolIndex: () => planToolIndex(bot, toolIndex, home),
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
  const carriesRules = Boolean(command.rulesDelivered) || passesFile(rulesPath) || command.args.some(arg => arg.includes(sessionRules)) ||
    (composed?.sources.some(src => src.path === rulesPath) &&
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
  const toolIndexPlans = command.toolIndexFiles ?? [];
  const tools: ResolvedToolsView = toolResolution.view;
  return {
    launchId,
    trust,
    cmd: launch.command ?? adapter.binary,
    args: [...command.args, ...(launch.args ?? [])],
    needsSessionDir: Boolean(command.sessionsDir && !ephemeral),
    sessionsDir: command.sessionsDir ?? null,
    composedPrompt: command.composedPrompt ?? null,
    toolIndexFiles: toolIndexPlans,
    inlinePromptFiles: (command.inlinePromptFiles ?? []).filter(file => file.layer !== "session"),
    inlineSessionRules: carriesRules ? undefined : sessionRules,
    notes: [...degradationNotes, ...(command.notes ?? []), ...(trust.warning ? [trust.warning] : [])],
    env,
    context,
    tools,
  };
}
