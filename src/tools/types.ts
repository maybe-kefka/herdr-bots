import type {
  BotDefinition,
  BotMode,
  HomeInput,
  LocalSettings,
  RepoContext,
  ResolvedToolsView,
  TeamMember,
  ToolDescriptor,
  ToolIndexEntry,
  ToolMode,
  ToolSource,
  ToolStatus,
} from "../types.js";

export type { ResolvedToolsView, ToolDescriptor, ToolIndexEntry, ToolMode, ToolSource, ToolStatus };

export interface ToolContext {
  home: string;
  cwd: string;
  bot: string;
  team: string | null;
  role: string | null;
  runId: string;
  mode: ToolMode;
  boardUrl: string | null;
  hcTerminalId: string | null;
}

export interface ToolDefinition {
  name: string;
  description: string;
  mode: ToolMode;
  inputSchema: Record<string, unknown>;
  run: (input: unknown, ctx: ToolContext) => unknown;
}

export interface ToolResolution {
  view: ResolvedToolsView;
  definitions: Map<string, ToolDefinition>;
}

export interface ResolveToolsOptions {
  bot: BotDefinition;
  mode: BotMode;
  cwd?: string;
  repoContext?: RepoContext | null;
  settings?: LocalSettings;
  team?: TeamMember | null;
  homeOpts?: HomeInput;
}

export interface ExecuteToolOptions {
  definition: ToolDefinition;
  input: unknown;
  ctx: ToolContext;
}
