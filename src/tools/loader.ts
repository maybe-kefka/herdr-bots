import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";
import { schemaBuilder, serializeInputSchema } from "./schema-builder.js";
import { TOOL_NAME_RE } from "../workspace/tool-names.js";
import type { ToolDefinition, ToolMode } from "./types.js";

export const TOOL_EXTENSIONS = ["ts", "mts", "mjs", "js"] as const;
const TOOL_FILE = /\.(?:ts|mts|mjs|js)$/;
const LOCAL_FILE = /\.local\.(?:ts|mts|mjs|js)$/;

export interface LoadedTool {
  definition: ToolDefinition;
  sourcePath: string;
  local: boolean;
}

function isFile(targetPath: string): boolean {
  return statSync(targetPath, { throwIfNoEntry: false })?.isFile() ?? false;
}

function isDir(targetPath: string): boolean {
  return statSync(targetPath, { throwIfNoEntry: false })?.isDirectory() ?? false;
}

function deriveName(filePath: string): string {
  const base = basename(filePath)
    .replace(LOCAL_FILE, "")
    .replace(TOOL_FILE, "")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^[^a-z0-9]+/, "")
    .replace(/-+$/, "");
  if (!base || !TOOL_NAME_RE.test(base)) {
    throw new Error(`cannot derive a valid tool name from ${basename(filePath)}; declare "name"`);
  }
  return base;
}

function validateObjectSchema(value: unknown, filePath: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`Invalid tool (${filePath}): inputSchema must be a JSON Schema object`);
  }
  const schema = value as Record<string, unknown>;
  if (schema.type !== "object") {
    throw new Error(`Invalid tool (${filePath}): inputSchema.type must be "object"`);
  }
  if (schema.properties !== undefined) {
    if (!schema.properties || typeof schema.properties !== "object" || Array.isArray(schema.properties)) {
      throw new Error(`Invalid tool (${filePath}): inputSchema.properties must be an object`);
    }
    for (const [name, child] of Object.entries(schema.properties)) {
      if (!child || typeof child !== "object" || Array.isArray(child)) {
        throw new Error(`Invalid tool (${filePath}): inputSchema.properties.${name} must be a schema object`);
      }
    }
  }
  if (schema.required !== undefined) {
    if (!Array.isArray(schema.required) || schema.required.some((item) => typeof item !== "string")) {
      throw new Error(`Invalid tool (${filePath}): inputSchema.required must be an array of strings`);
    }
  }
  if (schema.additionalProperties !== undefined &&
      typeof schema.additionalProperties !== "boolean" &&
      (!schema.additionalProperties || typeof schema.additionalProperties !== "object" || Array.isArray(schema.additionalProperties))) {
    throw new Error(`Invalid tool (${filePath}): inputSchema.additionalProperties must be a boolean or schema`);
  }
  try {
    JSON.stringify(schema);
  } catch {
    throw new Error(`Invalid tool (${filePath}): inputSchema must be JSON serializable`);
  }
  return schema;
}

async function importModule(filePath: string): Promise<Record<string, unknown>> {
  const info = statSync(filePath);
  const href = `${pathToFileURL(filePath).href}?t=${info.mtimeMs}-${info.size}`;
  try {
    return await import(href) as Record<string, unknown>;
  } catch (error) {
    if (filePath.toLowerCase().endsWith(".js")) {
      try {
        const source = readFileSync(filePath, "utf8");
        const dataUrl = `data:text/javascript;base64,${Buffer.from(source, "utf8").toString("base64")}`;
        return await import(dataUrl) as Record<string, unknown>;
      } catch {
        // Report the original module error below.
      }
    }
    throw new Error(`Failed to load tool module ${filePath}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

export async function loadToolFile(filePath: string): Promise<LoadedTool> {
  const resolved = filePath;
  if (!isFile(resolved)) throw new Error(`Tool file not found: ${resolved}`);
  let module: Record<string, unknown>;
  try {
    module = await importModule(resolved);
  } catch (error) {
    throw error instanceof Error ? error : new Error(String(error));
  }
  let exported: unknown = module.default;
  if (typeof exported === "function") {
    try {
      exported = await (exported as (s: typeof schemaBuilder) => unknown)(schemaBuilder);
    } catch (error) {
      throw new Error(`Invalid tool (${resolved}): factory failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (!exported || typeof exported !== "object" || Array.isArray(exported)) {
    throw new Error(`Invalid tool (${resolved}): expected a default export object or zero-import factory (s) => object`);
  }
  const raw = exported as Record<string, unknown>;
  let name: string;
  if (raw.name === undefined) {
    try {
      name = deriveName(resolved);
    } catch (error) {
      throw new Error(`Invalid tool (${resolved}): ${error instanceof Error ? error.message : String(error)}`);
    }
  } else if (typeof raw.name !== "string" || !TOOL_NAME_RE.test(raw.name)) {
    throw new Error(`Invalid tool (${resolved}): name must match ^[a-z0-9][a-z0-9_-]*$`);
  } else {
    name = raw.name;
  }
  if (typeof raw.description !== "string" || !raw.description.trim() || /[\r\n]/.test(raw.description)) {
    throw new Error(`Invalid tool (${resolved}): description must be a non-empty single-line string`);
  }
  let mode: ToolMode;
  if (raw.mode === undefined) mode = "rw";
  else if (raw.mode === "ro" || raw.mode === "rw") mode = raw.mode;
  else throw new Error(`Invalid tool (${resolved}): mode must be "ro" or "rw"`);
  let inputSchema: Record<string, unknown>;
  try {
    inputSchema = validateObjectSchema(serializeInputSchema(raw.inputSchema), resolved);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith(`Invalid tool (${resolved})`)) throw error;
    throw new Error(`Invalid tool (${resolved}): ${error instanceof Error ? error.message : String(error)}`);
  }
  if (typeof raw.run !== "function") {
    throw new Error(`Invalid tool (${resolved}): run(input, ctx) must be a function`);
  }
  return {
    definition: {
      name,
      description: raw.description.trim(),
      mode,
      inputSchema,
      run: raw.run as ToolDefinition["run"],
    },
    sourcePath: resolved,
    local: LOCAL_FILE.test(basename(resolved)),
  };
}

export async function scanToolDirectory(directory: string): Promise<LoadedTool[]> {
  if (!isDir(directory)) return [];
  let entries;
  try {
    entries = readdirSync(directory, { withFileTypes: true });
  } catch (error) {
    throw new Error(`Failed to read tool directory ${directory}: ${error instanceof Error ? error.message : String(error)}`);
  }
  const files = entries
    .filter((entry) => entry.isFile() && TOOL_FILE.test(entry.name) && !entry.name.endsWith(".d.ts") && !entry.name.startsWith("."))
    .map((entry) => entry.name)
    .sort();
  const grouped = new Map<string, { shared?: string; local?: string }>();
  for (const name of files) {
    const local = LOCAL_FILE.test(name);
    const logical = name.replace(LOCAL_FILE, "").replace(TOOL_FILE, "");
    const slot = grouped.get(logical) ?? {};
    if (local) {
      if (slot.local) throw new Error(`Duplicate local tool files for "${logical}" in ${directory}`);
      slot.local = join(directory, name);
    } else {
      if (slot.shared) throw new Error(`Duplicate tool files for "${logical}" in ${directory}`);
      slot.shared = join(directory, name);
    }
    grouped.set(logical, slot);
  }
  const loaded: LoadedTool[] = [];
  for (const logical of [...grouped.keys()].sort()) {
    const slot = grouped.get(logical)!;
    loaded.push(await loadToolFile(slot.local ?? slot.shared!));
  }
  return loaded;
}

export async function loadToolPath(targetPath: string): Promise<LoadedTool[]> {
  if (isFile(targetPath)) return [await loadToolFile(targetPath)];
  if (isDir(targetPath)) return scanToolDirectory(targetPath);
  throw new Error(`Tool path not found: ${targetPath}`);
}

export function toolPathExists(targetPath: string): boolean {
  return existsSync(targetPath) && (isFile(targetPath) || isDir(targetPath));
}

export function assertUniqueToolLayer(tools: LoadedTool[], layer: string): void {
  const byName = new Map<string, LoadedTool>();
  for (const tool of tools) {
    const forName = tool.definition.name;
    const existing = byName.get(forName);
    if (!existing) {
      byName.set(forName, tool);
      continue;
    }
    if (tool.local && !existing.local) {
      byName.set(forName, tool);
      continue;
    }
    if (!tool.local && existing.local) continue;
    throw new Error(`Duplicate tool "${forName}" in ${layer} layer: ${existing.sourcePath} and ${tool.sourcePath}`);
  }
}
