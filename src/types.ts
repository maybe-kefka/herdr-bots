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
  localPeersFile: string;
  localConfigFile: string;
  routingFile: string;
  configExampleFile: string;
  runtimeDir: string;
  runtimeBinDir: string;
  sessionsDir: string;
  composedDir: string;
  packageConfigExample: string;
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
  taskType: string;
  mode: BotMode;
  spawn: SpawnPolicy;
  inheritCwdContext: boolean;
  includeBotsSkill: boolean;
  skillPaths: string[];
  tools: string[] | null;
  excludeTools: string[];
}

export interface RouteEntry {
  cli: string;
  provider: string | null;
  model: string | null;
  thinking: string | null;
  fallback: RouteEntry[];
}

export interface LoadedRouting {
  file: string;
  chain: string[];
  sources: Record<string, string>;
  routes: Record<string, unknown>;
  bots: Record<string, unknown>;
  roles: Record<string, unknown>;
}

export interface ResolvedRoute extends RouteEntry {
  matchedBy: string;
  routingFile: string | null;
}

export interface RouteOverrides {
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

export interface ComposedPromptPlan {
  outputPath: string;
  sources: PromptFileEntry[];
}

export interface AdapterBuildInput {
  hasTaskEnvelope: boolean;
  sessionRules: string;
  trust: TrustPolicy;
  team?: import("./core/teams.js").TeamMember;
  bot: BotDefinition;
  route: ResolvedRoute;
  mode: BotMode;
  cwd: string;
  repoContext: RepoContext | null;
  sessionsDir: string;
  ephemeral: boolean;
  context: ComposedContext;
  planSinglePromptFile(): { path: string | null; composed: ComposedPromptPlan | null };
}

export interface AdapterCommand {
  args: string[];
  sessionsDir?: string;
  composedPrompt?: ComposedPromptPlan | null;
  inlinePromptFiles?: PromptFileEntry[];
  notes?: string[];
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
  route: ResolvedRoute;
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
