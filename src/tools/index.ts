export { resolveCapabilityIdentity } from "./identity.js";

export type { ToolContext } from "./types.js";
export {
  schemaBuilder, serializeInputSchema, applySchemaDefaults, buildInputFromArgs, coerceArgValue,
  exampleValueForSchema, parseJsonInput, validateAgainstSchema, validateInput,
  assertUniqueToolLayer, loadToolFile, loadToolPath, scanToolDirectory, toolPathExists,
  resolveTools, resolveToolsFromStack, executeTool, renderAvailableTools,
  toolIndexEntries,
} from "@herdr-bots/bots/tools";
export type {
  ExecuteToolOptions, ResolveToolsOptions, ResolvedToolsView, ToolDefinition, ToolDescriptor,
  ToolIndexEntry, ToolMode, ToolResolution, ToolSource, ToolStatus, CapabilityIdentity,
  CapabilityIdentityOptions,
} from "@herdr-bots/bots/tools";
