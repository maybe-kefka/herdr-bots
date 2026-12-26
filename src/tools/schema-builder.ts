const BUILDER_META = Symbol("herdr.bots.schemaBuilder");

interface BuilderMeta {
  schema: Record<string, unknown>;
  optional: boolean;
}

export interface SchemaBuilder {
  [BUILDER_META]: BuilderMeta;
  describe(text: string): SchemaBuilder;
  optional(defaultValue?: unknown): SchemaBuilder;
  required(): SchemaBuilder;
}

export interface SchemaBuilderFactory {
  object(properties?: Record<string, unknown>, options?: {
    required?: string[];
    additionalProperties?: boolean | Record<string, unknown>;
  }): SchemaBuilder;
  string(): SchemaBuilder;
  number(): SchemaBuilder;
  integer(): SchemaBuilder;
  boolean(): SchemaBuilder;
  enum(values: unknown[]): SchemaBuilder;
  array(items: unknown): SchemaBuilder;
}

function cloneJson<T>(value: T): T {
  return value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T);
}

function isBuilder(value: unknown): value is SchemaBuilder {
  return Boolean(value && typeof value === "object" && BUILDER_META in (value as Record<symbol, unknown>));
}

function makeBuilder(schema: Record<string, unknown>, optional = false): SchemaBuilder {
  const builder = {
    describe(text: string): SchemaBuilder {
      if (typeof text !== "string" || !text.trim()) throw new Error("schema description must be a non-empty string");
      const next = cloneJson(schema);
      next.description = text.trim();
      return makeBuilder(next, optional);
    },
    optional(defaultValue?: unknown): SchemaBuilder {
      const next = cloneJson(schema);
      if (arguments.length > 0) next.default = cloneJson(defaultValue);
      return makeBuilder(next, true);
    },
    required(): SchemaBuilder {
      return makeBuilder(cloneJson(schema), false);
    },
    toJSON(): Record<string, unknown> {
      return cloneJson(schema);
    },
  } as unknown as SchemaBuilder;
  Object.defineProperty(builder, BUILDER_META, { value: { schema, optional }, enumerable: false });
  return builder;
}

function builderSchema(value: unknown, field: string): { schema: Record<string, unknown>; optional: boolean } {
  if (isBuilder(value)) {
    const meta = value[BUILDER_META];
    return { schema: cloneJson(meta.schema), optional: meta.optional };
  }
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return { schema: cloneJson(value as Record<string, unknown>), optional: false };
  }
  throw new Error(`${field}: expected a schema builder or JSON Schema object`);
}

function objectBuilder(
  properties: Record<string, unknown> = {},
  options: { required?: string[]; additionalProperties?: boolean | Record<string, unknown> } = {},
): SchemaBuilder {
  if (!properties || typeof properties !== "object" || Array.isArray(properties)) {
    throw new Error("s.object(properties): expected an object of property schemas");
  }
  const schemaProperties: Record<string, unknown> = {};
  const required: string[] = [];
  for (const [name, value] of Object.entries(properties)) {
    const converted = builderSchema(value, `s.object properties.${name}`);
    schemaProperties[name] = converted.schema;
    if (!converted.optional) required.push(name);
  }
  if (options.required) {
    for (const name of options.required) {
      if (!(name in schemaProperties)) throw new Error(`s.object required.${name}: property is not defined`);
      if (!required.includes(name)) required.push(name);
    }
  }
  const schema: Record<string, unknown> = { type: "object", properties: schemaProperties };
  if (required.length > 0) schema.required = required;
  if (options.additionalProperties !== undefined) {
    schema.additionalProperties = cloneJson(options.additionalProperties);
  }
  return makeBuilder(schema);
}

export const schemaBuilder: SchemaBuilderFactory = {
  object: objectBuilder,
  string: () => makeBuilder({ type: "string" }),
  number: () => makeBuilder({ type: "number" }),
  integer: () => makeBuilder({ type: "integer" }),
  boolean: () => makeBuilder({ type: "boolean" }),
  enum: (values: unknown[]) => {
    if (!Array.isArray(values) || values.length === 0) {
      throw new Error("s.enum(values): expected a non-empty array");
    }
    const schema: Record<string, unknown> = { enum: cloneJson(values) };
    const types = new Set(values.map((value) => {
      if (value === null) return "null";
      if (Array.isArray(value)) return "array";
      return typeof value;
    }));
    if (types.size === 1) {
      const inferred = [...types][0];
      if (inferred === "string" || inferred === "number" || inferred === "boolean" || inferred === "null") {
        schema.type = inferred;
      }
    }
    return makeBuilder(schema);
  },
  array: (items: unknown) => {
    const converted = builderSchema(items, "s.array items");
    return makeBuilder({ type: "array", items: converted.schema });
  },
};

export function serializeInputSchema(value: unknown, field = "inputSchema"): Record<string, unknown> {
  if (isBuilder(value)) return cloneJson(value[BUILDER_META].schema);
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return cloneJson(value as Record<string, unknown>);
  }
  throw new Error(`${field}: expected a JSON Schema object`);
}

export function isSchemaBuilder(value: unknown): value is SchemaBuilder {
  return isBuilder(value);
}
