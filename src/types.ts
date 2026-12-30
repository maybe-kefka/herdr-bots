import type { SessionObservability } from "./types/observability.js";

export type * from "./types/observability.js";
export type * from "./types/transcript.js";

export type BotMode = "ro" | "rw";
export type TrustPolicy = "inherit" | "always" | "never";
export interface ProjectTrust {
  requested: TrustPolicy;
  matchedRoot: string | null;
  supported: boolean;
  effective: TrustPolicy;
  warning?: string;
}

export type BotSpawnPolicy = boolean | "self" | "global" | string[];
export type LocalSpawnMap = Record<string, string[] | "*">;
export type LocalSpawnPolicy = BotSpawnPolicy | LocalSpawnMap;
export type SpawnPolicy = BotSpawnPolicy;
export interface EffectiveSpawnPolicy {
  callerHome: string;
  current: BotSpawnPolicy;
  portableExternal: BotSpawnPolicy | null;
  external: Record<string, string[] | "*">;
}
export type TaskHandlerSession = "resident" | "per-task";
export interface TaskHandlerDeclaration {
  session: TaskHandlerSession;
  capabilities: string[];
}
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
  jobsDir: string;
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
  spawn: BotSpawnPolicy;
  inheritCwdContext: boolean;
  includeBotsSkill: boolean;
  board: boolean | null;
  taskHandler: TaskHandlerDeclaration | null;
  skillPaths: string[];
  tools: string[] | null;
  toolPaths: string[];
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

export interface StaticPromptFile {
  kind: "file";
  layer: "session" | "bot" | "bot-memory" | "repo" | "repo-local" | "team" | "team-local" | "role" | "role-local";
  label: string;
  path: string;
}

/** Session rules are complete before their planned file exists. */
export type PromptFileEntry = StaticPromptFile | {
  kind: "memory";
  layer: "session";
  label: string;
  path: string;
  rendered: string;
};

export type SettingScope = "cwd" | "bot" | "repo";
export type SkillSelection = boolean | string[];

export type ToolScope = "bot" | "repo";

export interface LocalSettings {
  trust?: TrustPolicy;
  board?: boolean | null;
  context?: Partial<Record<SettingScope, boolean>>;
  skills?: Partial<Record<SettingScope, SkillSelection>>;
  tools?: Partial<Record<ToolScope, SkillSelection>>;
}

export type SettingsInput = LocalSettings | EffectiveSettings;

export interface EffectiveSettings {
  chain: string[];
  trust: TrustPolicy;
  board: boolean | null;
  spawn: EffectiveSpawnPolicy;
  trustedRoots: string[];
  context: Record<SettingScope, boolean>;
  skills: Record<SettingScope, SkillSelection>;
  tools: Record<ToolScope, SkillSelection>;
  sources: Record<string, { file: string; key: string }>;
}

export interface RoleKey {
  team: string;
  role: string;
}

export interface TeamMember extends RoleKey {
  bot: string;
  mode: BotMode;
  spawn: string[];
  /** Explicitly selected shared team skill directory names from team.jsonc. */
  skills: string[];
  /** Auto-discovered role-private skill directory names under roles/<role>/skills/. */
  roleSkills: string[];
  roleSkillPaths: string[];
  tools: string[];
  dir: string;
  runId: string;
  /** Effective discovery order: role-private paths first, then shared team skill paths. */
  skillPaths: string[];
}

export type BoardPlanReason = "default" | "--board" | "--no-board" | "config" | "hc-unavailable";
export type BoardMountMode = "board" | "agent" | null;

export interface BoardLinkPlanState {
  name: string;
  parent: string;
}

export interface BoardPlanState {
  enabled: boolean;
  action: "disabled" | "reuse" | "will-start";
  running: boolean;
  url: string | null;
  hostHome: string | null;
  host: string;
  port: number;
  publicUrl: string | null;
  pid?: number;
  hcTerminal?: string | null;
  source?: string;
  sources?: { file: string; key: string } | null;
  reason?: BoardPlanReason;
  topLevel?: boolean;
  mount?: BoardMountMode;
  parent?: string | null;
  attach?: boolean;
  attachCommand?: string | null;
  boardParent?: string | null;
  link?: BoardLinkPlanState | null;
}

export type ToolMode = "ro" | "rw";
export type ToolSource = "repo" | "bot" | "team" | "role";
export type ToolStatus = "available" | "blocked" | "filtered";

export interface ToolDescriptor {
  name: string;
  description: string;
  mode: ToolMode;
  source: ToolSource;
  sourcePath: string;
  status: ToolStatus;
  reason?: string;
}

export interface ResolvedToolsView {
  mode: ToolMode;
  available: ToolDescriptor[];
  blocked: ToolDescriptor[];
  filtered: ToolDescriptor[];
  missingToolPaths: string[];
}

export interface ToolIndexEntry {
  name: string;
  mode: ToolMode;
  description: string;
}

export interface SkillListing {
  name: string;
  source: string;
  description: string;
  location: string;
  root: string;
  files: string[];
}

export interface ComposedContext {
  promptFiles: PromptFileEntry[];
  skillPaths: string[];
  missingSkillPaths: string[];
  skillEntries?: SkillListing[];
  tools?: ToolIndexEntry[];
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
  /** Extra deterministic key for session-specific generated files or prompt layers. */
  bundleKey?: string;
}

export interface ResourceCopy {
  source: string;
  destination: string;
}

export interface GeneratedFile {
  path: string;
  content: string;
  mode?: number;
}

export interface PromptLayerFile {
  path: string;
  content: string;
}

export interface ComposedPromptPlan {
  outputPath: string;
  sources: PromptFileEntry[];
  /** Present when the adapter requested an `<available_skills>` index; an empty array still creates the section. */
  skills?: SkillIndexEntry[];
  /** Present when tools are available; omitted when no tools can be run. */
  tools?: ToolIndexEntry[];
  /** Root-level auxiliary files copied into the composed bundle at launch time. */
  resourceCopies?: ResourceCopy[];
  /** Pre-rendered prompt files (primary first) materialized instead of rendering outputPath at launch; AGY bundles also prune unmanaged bundle files. */
  promptLayers?: PromptLayerFile[];
  /** Non-sensitive generated files materialized alongside the composed prompt at launch. */
  generatedFiles?: GeneratedFile[];
}

export interface ToolIndexPlan {
  outputPath: string;
  tools: ToolIndexEntry[];
}

export interface AdapterBuildInput {
  launchId: string;
  continuingSession?: boolean;
  hasTaskEnvelope: boolean;
  sessionRules: string;
  sessionProfile: SessionPromptProfile;
  spawnLabel?: string;
  trust: TrustPolicy;
  team?: TeamMember;
  bot: BotDefinition;
  launch: ResolvedLaunch;
  mode: BotMode;
  cwd: string;
  repoContext: RepoContext | null;
  sessionsDir: string;
  ephemeral: boolean;
  home: string;
  assetsDir: string;
  boardEnabled?: boolean;
  context: ComposedContext;
  planSinglePromptFile(options?: ComposedPromptOptions): { path: string | null; composed: ComposedPromptPlan | null };
  planToolIndex(): { path: string | null; plan: ToolIndexPlan | null };
  renderComposedPrompt(plan: ComposedPromptPlan): string;
}

export interface AdapterCommand {
  args: string[];
  sessionsDir?: string;
  composedPrompt?: ComposedPromptPlan | null;
  toolIndexFiles?: ToolIndexPlan[];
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
  observability?: SessionObservability;
  probe?(binary: string): string | null | Promise<string | null>;
  build(input: AdapterBuildInput): AdapterCommand | Promise<AdapterCommand>;
}

export interface BuiltCliCommand {
  launchId: string;
  trust: ProjectTrust;
  cmd: string;
  args: string[];
  needsSessionDir: boolean;
  sessionsDir: string | null;
  composedPrompt: ComposedPromptPlan | null;
  toolIndexFiles: ToolIndexPlan[];
  inlinePromptFiles: PromptFileEntry[];
  inlineSessionRules?: string;
  notes: string[];
  env: Record<string, string>;
  context: ComposedContext;
  tools: ResolvedToolsView;
}

export interface SessionPromptProfile {
  audience: "top-level" | "delegated";
  taskRole: "owner-resident" | "owner-per-task" | "worker" | "none";
  taskId: string | null;
  mode: BotMode;
  canSpawn: boolean;
  spawnSummary: string;
  team: { team: string; role: string } | null;
  boardEnabled: boolean;
  cli: string | null;
}

export interface LaunchPlan {
  sessionProfile: SessionPromptProfile;
  sessionRulesPath: string;
  team?: TeamMember;
  config: EffectiveSettings;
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
  board: BoardPlanState;
  spawnLabel: string;
  topLevel: boolean;
  boardMount: boolean;
  tools?: ResolvedToolsView;
  skills?: SkillListing[];
  scope?: string;
  owner?: string;
  replyTo?: string;
  taskId?: string;
  taskDir?: string;
  workerTaskHome?: string;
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
