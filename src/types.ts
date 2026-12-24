export type BotMode = "ro" | "rw";
export type TrustPolicy = "inherit" | "always" | "never";
export interface ProjectTrust {
  requested: TrustPolicy;
  matchedRoot: string | null;
  supported: boolean;
  effective: TrustPolicy;
  warning?: string;
}

export type SpawnPolicy = "allowed" | "forbidden";
export type BotSource = "shared" | "local";
export type HomeResolutionSource = "explicit" | "env" | "ancestor";

export interface HomeOptions {
  homeDir?: string | null;
  callerCwd?: string;
}

export type HomeInput = string | HomeOptions | undefined;

export interface BotsPaths {
  packageRoot: string;
  root: string;
  home: string;
  resolvedBy: HomeResolutionSource;
  metaDir: string;
  gitignoreFile: string;
  botsDir: string;
  localBotsDir: string;
  repoDocsDir: string;
  peersFile: string;
  localConfigFile: string;
  runtimeDir: string;
  runtimeBinDir: string;
  sessionsDir: string;
  composedDir: string;
  botsCliSkillDir: string;
  templatesDir: string;
}

export interface BotDefinition {
  name: string;
  source: BotSource;
  home: string;
  dir: string;
  configFile: string | null;
  agentsFile: string | null;
  skillsDir: string | null;
  memoryPath: string;
  memoryFile: string | null;
  sessionsDir: string;
  description: string;
  role: string;
  mode: BotMode;
  spawn: SpawnPolicy;
  inheritCwdContext: boolean;
  includeBotsSkill: boolean;
  board: boolean | null;
  skillPaths: string[];
  tools: string[] | null;
  excludeTools: string[];
}

export interface LaunchEntry {
  name?: string;
  sourceFile?: string | null;
  cli: string;
  provider: string | null;
  model: string | null;
  thinking: string | null;
  fallback: LaunchEntry[];
  command?: string;
  args?: string[];
  envKeys?: string[];
  envSource?: { file: string; path: (string | number)[] };
}

export interface ResolvedLaunch extends LaunchEntry {
  matchedBy: string;
  sourceFile: string | null;
}

export interface LaunchOverrides {
  launch?: string;
  cli?: string;
  provider?: string;
  model?: string;
  thinking?: string;
}

export interface ParsedBotRef {
  raw: string;
  botName: string;
  peerLabel: string | null;
  targetHome: string;
  callerHome: string;
  isExternalPeer: boolean;
}

export interface RepoContext {
  repoRoot: string;
  encoded: string;
  dir: string;
  exists: boolean;
  agentsFile: string | null;
  skillsDir: string | null;
}

export interface PromptFileEntry {
  layer: "session" | "bot" | "bot-memory" | "repo" | "team" | "team-local" | "role" | "role-local";
  label: string;
  path: string;
}

export interface ComposedContext {
  promptFiles: PromptFileEntry[];
  skillPaths: string[];
  missingSkillPaths: string[];
}

export interface SkillIndexEntry {
  name: string;
  description: string;
  location: string;
}

export interface ComposedPromptOptions {
  /** Always create a composed file, even with a single source prompt file. */
  always?: boolean;
  /** Append an `<available_skills>` index for adapters without native skill injection. */
  includeSkills?: boolean;
  /** `agy` writes a directory bundle with AGENTS.md instead of a standalone markdown file. */
  layout?: "file" | "agy";
}

export interface ResourceCopy {
  source: string;
  destination: string;
}

export interface ComposedPromptPlan {
  outputPath: string;
  sources: PromptFileEntry[];
  /** Present when the adapter requested an `<available_skills>` index; an empty array still creates the section. */
  skills?: SkillIndexEntry[];
  /** Root-level auxiliary files copied into the composed bundle at launch time. */
  resourceCopies?: ResourceCopy[];
}

export interface AdapterBuildInput {
  hasTaskEnvelope: boolean;
  sessionRules: string;
  trust: TrustPolicy;
  team?: import("./core/teams.js").TeamMember;
  bot: BotDefinition;
  launch: ResolvedLaunch;
  mode: BotMode;
  cwd: string;
  repoContext: RepoContext | null;
  sessionsDir: string;
  ephemeral: boolean;
  context: ComposedContext;
  planSinglePromptFile(options?: ComposedPromptOptions): { path: string | null; composed: ComposedPromptPlan | null };
  renderComposedPrompt(plan: ComposedPromptPlan): string;
}

export interface AdapterCommand {
  args: string[];
  sessionsDir?: string;
  composedPrompt?: ComposedPromptPlan | null;
  inlinePromptFiles?: PromptFileEntry[];
  notes?: string[];
  env?: Record<string, string>;
  /** Set when the adapter injects the rendered composed prompt through a non-literal channel such as an escaped config value. */
  rulesDelivered?: boolean;
}

export interface AgentAdapter {
  name: string;
  binary: string;
  capabilities: string[];
  probe?(binary: string): string | null | Promise<string | null>;
  build(input: AdapterBuildInput): AdapterCommand | Promise<AdapterCommand>;
}

export interface BuiltCliCommand {
  trust: ProjectTrust;
  cmd: string;
  args: string[];
  needsSessionDir: boolean;
  sessionsDir: string | null;
  composedPrompt: ComposedPromptPlan | null;
  inlinePromptFiles: PromptFileEntry[];
  inlineSessionRules?: string;
  notes: string[];
  env: Record<string, string>;
  context: ComposedContext;
}

export interface LaunchPlan {
  team?: import("./core/teams.js").TeamMember;
  config: import("./core/local-config.js").EffectiveSettings;
  home: string;
  botHome: string;
  peerLabel: string | null;
  isExternalPeer: boolean;
  bot: BotDefinition;
  launch: ResolvedLaunch;
  mode: BotMode;
  cwd: string;
  repoContext: RepoContext | null;
  childEnvVars: Record<string, string>;
  bg: boolean;
  terminalName: string;
  cliCommand: BuiltCliCommand;
  hcCommand: { cmd: string; args: string[] } | null;
  taskEnvelope: string | null;
  watcher?: {
    name: string;
    blockedTimeout: number;
    files: string[];
    labels: string[];
    notifyOnFailure?: string;
    owner?: string;
    scope?: string;
  };
  board: import("./core/board.js").BoardPlanState;
  topLevel: boolean;
  boardMount: boolean;
  scope?: string;
  owner?: string;
}

export interface DoctorCheck {
  name: string;
  ok: boolean;
  detail: string;
}

export interface DoctorReport {
  ok: boolean;
  packageRoot: string;
  home: string;
  homeResolvedBy: HomeResolutionSource;
  checks: DoctorCheck[];
}
