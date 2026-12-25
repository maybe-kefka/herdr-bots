// Offline type definitions for herdr-bots tool modules.
// Tool modules live under `.herdr-bots/bots/<bot>/tools/`, `.herdr-bots/teams/<team>/tools/`
// or `.herdr-bots/repos/<repo>/tools/` and default-export a plain definition or a zero-import
// factory: `export default (s) => ({ name, description, mode, inputSchema, run })`.
// Reference with `/// <reference path="../../../runtime/types/tool.d.ts" />` from a tool directory
// (`.herdr-bots/{bots/<bot>,teams/<team>,repos/<repo>}/tools/`) when authoring locally.
// Module top-level code and the factory `(s) => ...` must be side-effect free: `resolve`,
// `bots tools ls/show` and `doctor` import modules to read metadata, while `run` executes only
// through `bots tools run`.

export type ToolMode = "ro" | "rw";

export interface ToolContext {
  /** Workspace home (the directory containing .herdr-bots/). */
  home: string;
  /** Working directory where the tool was invoked. */
  cwd: string;
  /** Bot name. */
  bot: string;
  /** Team name for a team session, otherwise null. */
  team: string | null;
  /** Team role for a team session, otherwise null. */
  role: string | null;
  /** Team run ID or the current invocation ID. */
  runId: string;
  /** Effective session mode: ro or rw. */
  mode: ToolMode;
  /** Board URL when a board is available, otherwise null. */
  boardUrl: string | null;
  /** Current hc terminal ID, otherwise null. */
  hcTerminalId: string | null;
}

export interface JsonSchema {
  type?: string | string[];
  properties?: Record<string, JsonSchema>;
  required?: string[];
  additionalProperties?: boolean | JsonSchema;
  items?: JsonSchema;
  enum?: unknown[];
  default?: unknown;
  description?: string;
  [keyword: string]: unknown;
}

export interface SchemaBuilder {
  /** Add a JSON Schema description to this field. */
  describe(text: string): SchemaBuilder;
  /** Mark this field optional (not in required) and optionally set its default. */
  optional(defaultValue?: unknown): SchemaBuilder;
  /** Mark this field required again. */
  required(): SchemaBuilder;
}

export interface SchemaBuilderFactory {
  object(
    properties?: Record<string, SchemaBuilder | JsonSchema>,
    options?: { required?: string[]; additionalProperties?: boolean | JsonSchema },
  ): SchemaBuilder;
  string(): SchemaBuilder;
  number(): SchemaBuilder;
  integer(): SchemaBuilder;
  boolean(): SchemaBuilder;
  enum(values: unknown[]): SchemaBuilder;
  array(items: SchemaBuilder | JsonSchema): SchemaBuilder;
}

export interface ToolDefinition {
  /** Tool name matching ^[a-z0-9][a-z0-9_-]*$; defaults to the normalized file name. */
  name?: string;
  /** Non-empty single-line summary shown in the prompt index and `bots tools ls`. */
  description: string;
  /** Defaults to rw when omitted. `ro` sessions can only run ro tools. */
  mode?: ToolMode;
  /** Standard JSON Schema object describing the input object. */
  inputSchema: JsonSchema | SchemaBuilder;
  /** Execute with validated input and session context; return a JSON-serializable value or string. */
  run(input: Record<string, unknown>, ctx: ToolContext): unknown | Promise<unknown>;
}

export type ToolFactory = (s: SchemaBuilderFactory) => ToolDefinition | Record<string, unknown>;
export type ToolModule = { default: ToolDefinition | ToolFactory };
