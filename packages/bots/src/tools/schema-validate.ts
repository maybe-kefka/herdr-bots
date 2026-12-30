type Schema = Record<string, unknown>;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function matchesType(type: string, value: unknown): boolean {
  switch (type) {
    case "object":
      return isPlainObject(value);
    case "array":
      return Array.isArray(value);
    case "string":
      return typeof value === "string";
    case "number":
      return typeof value === "number" && Number.isFinite(value);
    case "integer":
      return typeof value === "number" && Number.isInteger(value);
    case "boolean":
      return typeof value === "boolean";
    case "null":
      return value === null;
    case "json":
      return value === null || typeof value === "string" || typeof value === "number" ||
        typeof value === "boolean" || Array.isArray(value) || isPlainObject(value);
    default:
      return true;
  }
}

function sameJson(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

export function validateAgainstSchema(schema: Schema, value: unknown, path = "$"): string[] {
  const errors: string[] = [];
  if (!isPlainObject(schema)) return errors;
  if (schema.type !== undefined) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (types.every((type) => typeof type === "string") && !types.some((type) => matchesType(type as string, value))) {
      errors.push(`${path}: expected ${types.join(" or ")}`);
      return errors;
    }
  }
  if (Array.isArray(schema.enum) && !schema.enum.some((item) => sameJson(item, value))) {
    errors.push(`${path}: expected one of ${JSON.stringify(schema.enum)}`);
  }
  if (Object.hasOwn(schema, "const") && !sameJson(schema.const, value)) {
    errors.push(`${path}: expected ${JSON.stringify(schema.const)}`);
  }
  if (Array.isArray(schema.allOf)) {
    for (const branch of schema.allOf) errors.push(...validateAgainstSchema(branch as Schema, value, path));
  }
  if (Array.isArray(schema.anyOf)) {
    if (!schema.anyOf.some((branch) => validateAgainstSchema(branch as Schema, value, path).length === 0)) {
      errors.push(`${path}: value does not match any allowed schema`);
    }
  }
  if (Array.isArray(schema.oneOf)) {
    const count = schema.oneOf.filter((branch) => validateAgainstSchema(branch as Schema, value, path).length === 0).length;
    if (count !== 1) errors.push(`${path}: value must match exactly one allowed schema`);
  }
  if (schema.not && isPlainObject(schema.not) && validateAgainstSchema(schema.not as Schema, value, path).length === 0) {
    errors.push(`${path}: value matches a forbidden schema`);
  }
  if (isPlainObject(value)) {
    const properties = isPlainObject(schema.properties) ? schema.properties : {};
    if (Array.isArray(schema.required)) {
      for (const name of schema.required) {
        if (typeof name === "string" && !Object.hasOwn(value, name)) {
          errors.push(`${path}.${name}: required property is missing`);
        }
      }
    }
    for (const [name, field] of Object.entries(value)) {
      const childPath = `${path}.${name}`;
      if (Object.hasOwn(properties, name)) {
        errors.push(...validateAgainstSchema(properties[name] as Schema, field, childPath));
      } else if (schema.additionalProperties === false) {
        errors.push(`${childPath}: unexpected property`);
      } else if (isPlainObject(schema.additionalProperties)) {
        errors.push(...validateAgainstSchema(schema.additionalProperties as Schema, field, childPath));
      }
    }
  }
  if (Array.isArray(value)) {
    if (typeof schema.minItems === "number" && value.length < schema.minItems) {
      errors.push(`${path}: expected at least ${schema.minItems} items`);
    }
    if (typeof schema.maxItems === "number" && value.length > schema.maxItems) {
      errors.push(`${path}: expected at most ${schema.maxItems} items`);
    }
    if (schema.uniqueItems === true) {
      const seen = new Set(value.map((item) => JSON.stringify(item)));
      if (seen.size !== value.length) errors.push(`${path}: expected unique items`);
    }
    if (isPlainObject(schema.items)) {
      value.forEach((item, index) => {
        errors.push(...validateAgainstSchema(schema.items as Schema, item, `${path}[${index}]`));
      });
    }
  }
  if (typeof value === "string") {
    if (typeof schema.minLength === "number" && value.length < schema.minLength) {
      errors.push(`${path}: expected at least ${schema.minLength} characters`);
    }
    if (typeof schema.maxLength === "number" && value.length > schema.maxLength) {
      errors.push(`${path}: expected at most ${schema.maxLength} characters`);
    }
    if (typeof schema.pattern === "string") {
      let pattern: RegExp | null = null;
      try {
        pattern = new RegExp(schema.pattern);
      } catch {
        errors.push(`${path}: invalid schema pattern`);
      }
      if (pattern && !pattern.test(value)) errors.push(`${path}: does not match pattern ${schema.pattern}`);
    }
  }
  if (typeof value === "number") {
    if (typeof schema.minimum === "number" && value < schema.minimum) {
      errors.push(`${path}: must be >= ${schema.minimum}`);
    }
    if (typeof schema.maximum === "number" && value > schema.maximum) {
      errors.push(`${path}: must be <= ${schema.maximum}`);
    }
    if (typeof schema.exclusiveMinimum === "number" && value <= schema.exclusiveMinimum) {
      errors.push(`${path}: must be > ${schema.exclusiveMinimum}`);
    }
    if (typeof schema.exclusiveMaximum === "number" && value >= schema.exclusiveMaximum) {
      errors.push(`${path}: must be < ${schema.exclusiveMaximum}`);
    }
    if (typeof schema.multipleOf === "number" && schema.multipleOf > 0 &&
        Math.abs(value / schema.multipleOf - Math.round(value / schema.multipleOf)) > 1e-9) {
      errors.push(`${path}: must be a multiple of ${schema.multipleOf}`);
    }
  }
  return errors;
}

function cloneValue(value: unknown): unknown {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

export function applySchemaDefaults(schema: Schema, value: unknown): unknown {
  if (!isPlainObject(schema)) return value;
  if (Array.isArray(value)) {
    const itemSchema = isPlainObject(schema.items) ? (schema.items as Schema) : null;
    return itemSchema ? value.map((item) => applySchemaDefaults(itemSchema, item)) : value;
  }
  if (!isPlainObject(value)) return value;
  const properties = isPlainObject(schema.properties) ? schema.properties as Record<string, Schema> : {};
  const result: Record<string, unknown> = {};
  const setOwn = (name: string, fieldValue: unknown): void => {
    Object.defineProperty(result, name, { value: fieldValue, enumerable: true, writable: true, configurable: true });
  };
  for (const [name, fieldValue] of Object.entries(value)) {
    setOwn(name, isPlainObject(properties[name]) ? applySchemaDefaults(properties[name], fieldValue) : fieldValue);
  }
  for (const [name, fieldSchema] of Object.entries(properties)) {
    if (!Object.hasOwn(result, name) && isPlainObject(fieldSchema) && Object.hasOwn(fieldSchema, "default")) {
      setOwn(name, cloneValue(fieldSchema.default));
    }
  }
  return result;
}

export function validateInput(schema: Schema, input: unknown): string[] {
  if (!isPlainObject(input)) return ["$: expected an object input"];
  return validateAgainstSchema(schema, input);
}

function parseNumber(raw: string, path: string, integer: boolean): number {
  if (raw.trim() === "") throw new Error(`${path}: expected ${integer ? "an integer" : "a number"}`);
  const value = Number(raw);
  if (!Number.isFinite(value) || (integer && !Number.isInteger(value))) {
    throw new Error(`${path}: expected ${integer ? "an integer" : "a number"}, got ${JSON.stringify(raw)}`);
  }
  return value;
}

export function coerceArgValue(schema: Schema, raw: string, path: string): unknown {
  if (Array.isArray(schema.anyOf) || Array.isArray(schema.oneOf)) {
    const branches = (Array.isArray(schema.anyOf) ? schema.anyOf : schema.oneOf) as Schema[];
    for (const branch of branches) {
      try {
        const candidate = coerceArgValue(isPlainObject(branch) ? branch : {}, raw, path);
        if (validateAgainstSchema(isPlainObject(branch) ? branch : {}, candidate, path).length === 0) return candidate;
      } catch {
        // Try the next branch.
      }
    }
    throw new Error(`${path}: value ${JSON.stringify(raw)} does not match any allowed type`);
  }
  const type = Array.isArray(schema.type) ? schema.type.find((item) => item !== "null") : schema.type;
  if (typeof type === "string") {
    switch (type) {
      case "string":
        return raw;
      case "number":
        return parseNumber(raw, path, false);
      case "integer":
        return parseNumber(raw, path, true);
      case "boolean":
        if (raw === "true") return true;
        if (raw === "false") return false;
        throw new Error(`${path}: expected true or false, got ${JSON.stringify(raw)}`);
      case "array": {
        if (raw.trim().startsWith("[")) {
          try {
            const parsed = JSON.parse(raw);
            if (!Array.isArray(parsed)) throw new Error("not an array");
            return parsed;
          } catch {
            throw new Error(`${path}: invalid JSON array`);
          }
        }
        const itemSchema = isPlainObject(schema.items) ? (schema.items as Schema) : {};
        if (raw.trim() === "") return [];
        return raw.split(",").map((item, index) => coerceArgValue(itemSchema, item.trim(), `${path}[${index}]`));
      }
      case "object":
      case "json":
        try {
          return JSON.parse(raw);
        } catch {
          throw new Error(`${path}: expected a valid JSON value`);
        }
      case "null":
        if (raw === "null") return null;
        throw new Error(`${path}: expected null`);
      default:
        break;
    }
  }
  if (Array.isArray(schema.enum)) {
    if (schema.enum.some((item) => item === raw)) return raw;
    try {
      const parsed = JSON.parse(raw);
      if (schema.enum.some((item) => sameJson(item, parsed))) return parsed;
    } catch {
      // Fall through to the generic scalar handling below.
    }
  }
  if (raw === "true") return true;
  if (raw === "false") return false;
  if (raw === "null") return null;
  if (raw.trim() !== "" && Number.isFinite(Number(raw))) return Number(raw);
  if (/^[[{]/.test(raw.trim())) {
    try {
      return JSON.parse(raw);
    } catch {
      // Keep the raw string when it is not valid JSON.
    }
  }
  return raw;
}

function propertySchemaFor(schema: Schema, key: string): { schema: Schema; found: boolean } {
  const properties = isPlainObject(schema.properties) ? schema.properties : {};
  if (Object.hasOwn(properties, key)) {
    const value = properties[key];
    return { schema: isPlainObject(value) ? (value as Schema) : {}, found: true };
  }
  if (isPlainObject(schema.additionalProperties)) {
    return { schema: schema.additionalProperties as Schema, found: true };
  }
  return { schema: {}, found: false };
}

function setNested(target: Record<string, unknown>, key: string, value: unknown, schema: Schema): void {
  if (/^(?:__proto__|prototype|constructor)$/.test(key)) throw new Error(`Invalid argument key "${key}"`);
  const direct = propertySchemaFor(schema, key);
  if (direct.found || !key.includes(".")) {
    if (!direct.found && schema.additionalProperties === false) {
      throw new Error(`$: unexpected property "${key}"`);
    }
    target[key] = value;
    return;
  }
  const parts = key.split(".");
  if (parts.some((part) => !part || /^(?:__proto__|prototype|constructor)$/.test(part))) {
    throw new Error(`Invalid argument key "${key}"`);
  }
  let currentSchema: Schema = schema;
  let current: Record<string, unknown> = target;
  for (let index = 0; index < parts.length; index++) {
    const part = parts[index];
    const next = propertySchemaFor(currentSchema, part);
    if (!next.found && currentSchema.additionalProperties === false) {
      throw new Error(`$: unexpected property "${key}"`);
    }
    if (index === parts.length - 1) {
      current[part] = value;
      return;
    }
    if (!isPlainObject(current[part])) current[part] = {};
    current = current[part] as Record<string, unknown>;
    currentSchema = next.schema;
  }
}

export function buildInputFromArgs(schema: Schema, args: Array<{ key: string; value: string }>): Record<string, unknown> {
  if (schema.type !== "object" && !(Array.isArray(schema.type) && schema.type.includes("object"))) {
    throw new Error("inputSchema must be an object schema");
  }
  const input: Record<string, unknown> = {};
  const seen = new Set<string>();
  for (const { key, value } of args) {
    const trimmedKey = key.trim();
    if (!trimmedKey) throw new Error("--arg expects key=value with a non-empty key");
    if (seen.has(trimmedKey)) throw new Error(`Duplicate --arg key "${trimmedKey}"`);
    seen.add(trimmedKey);
    const path = `$${trimmedKey.startsWith(".") ? trimmedKey : "." + trimmedKey}`;
    const fieldSchema = propertySchemaFor(schema, trimmedKey);
    let targetSchema = fieldSchema.schema;
    if (!fieldSchema.found && trimmedKey.includes(".")) {
      let current: Schema = schema;
      for (const part of trimmedKey.split(".")) {
        const next = propertySchemaFor(current, part);
        if (!next.found) {
          if (current.additionalProperties === false) throw new Error(`${path}: unexpected property`);
          targetSchema = {};
          break;
        }
        current = next.schema;
        targetSchema = current;
      }
    } else if (!fieldSchema.found && schema.additionalProperties === false) {
      throw new Error(`${path}: unexpected property`);
    }
    const coerced = coerceArgValue(targetSchema, value, path);
    setNested(input, trimmedKey, coerced, schema);
  }
  return input;
}

export function parseJsonInput(raw: string, sourceLabel: string): unknown {
  try {
    return JSON.parse(raw);
  } catch (error) {
    throw new Error(`${sourceLabel}: invalid JSON (${error instanceof Error ? error.message : String(error)})`);
  }
}

export function exampleValueForSchema(schema: Schema): unknown {
  if (!isPlainObject(schema)) return null;
  if (Object.hasOwn(schema, "default")) return schema.default;
  if (Array.isArray(schema.enum) && schema.enum.length > 0) return schema.enum[0];
  const type = Array.isArray(schema.type) ? schema.type[0] : schema.type;
  if (type === "object" || isPlainObject(schema.properties)) {
    const result: Record<string, unknown> = {};
    const required = new Set(Array.isArray(schema.required) ? schema.required as string[] : []);
    const properties = isPlainObject(schema.properties) ? schema.properties : {};
    const names = Object.keys(properties);
    const selected = names.filter((name) => required.has(name));
    for (const name of (required.size > 0 ? selected : names)) {
      result[name] = exampleValueForSchema(properties[name] as Schema);
    }
    return result;
  }
  switch (type) {
    case "string":
      return "text";
    case "number":
    case "integer":
      return 0;
    case "boolean":
      return false;
    case "null":
      return null;
    case "array":
      return isPlainObject(schema.items) ? [exampleValueForSchema(schema.items as Schema)] : [];
    default:
      return null;
  }
}
