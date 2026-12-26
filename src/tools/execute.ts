import { applySchemaDefaults, validateInput } from "./schema-validate.js";
import type { ExecuteToolOptions, ToolDefinition } from "./types.js";

function assertJsonSerializable(value: unknown, tool: string): unknown {
  if (value === undefined) return null;
  if (typeof value === "function" || typeof value === "symbol" || typeof value === "bigint") {
    throw new Error(`Tool "${tool}" returned a non-JSON-serializable ${typeof value} value`);
  }
  let text: string | undefined;
  try {
    text = JSON.stringify(value);
  } catch (error) {
    throw new Error(`Tool "${tool}" returned a non-JSON-serializable result: ${
      error instanceof Error ? error.message : String(error)
    }`);
  }
  if (text === undefined) return null;
  return JSON.parse(text);
}

export async function executeTool({ definition, input, ctx }: ExecuteToolOptions): Promise<unknown> {
  const directErrors = validateInput(definition.inputSchema, input);
  if (directErrors.length > 0) {
    throw new Error(`Invalid input for tool "${definition.name}": ${directErrors.join("; ")}`);
  }
  const normalized = applySchemaDefaults(definition.inputSchema, input);
  const errors = validateInput(definition.inputSchema, normalized);
  if (errors.length > 0) {
    throw new Error(`Invalid input for tool "${definition.name}": ${errors.join("; ")}`);
  }
  let result: unknown;
  try {
    result = await definition.run(normalized, ctx);
  } catch (error) {
    throw new Error(`Tool "${definition.name}" failed: ${error instanceof Error ? error.message : String(error)}`);
  }
  return assertJsonSerializable(result, definition.name);
}

export type { ToolDefinition };
