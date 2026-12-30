import type { ToolContext as CoreContext } from "@herdr-bots/bots/tools";
export interface ToolContext extends CoreContext { boardUrl: string | null }
export type {
  ToolDefinition, ToolResolution, ResolveToolsOptions, ExecuteToolOptions, ResolvedToolsView,
  ToolDescriptor, ToolIndexEntry, ToolMode, ToolSource, ToolStatus,
} from "@herdr-bots/bots/tools";
