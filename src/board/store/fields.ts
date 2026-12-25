import { realpathSync, statSync } from "node:fs";
import { resolve } from "node:path";
import type { BoardField, BoardFieldType } from "./types.js";
import { isRecord } from "./paths.js";

const FIELD_TYPES = new Set<BoardFieldType>(["text", "textarea", "select", "multiselect", "boolean"]);
const FIELD_NAME = /^[A-Za-z_][A-Za-z0-9_-]*$/;

function normalizeField(raw: unknown, where: string): BoardField {
  if (!isRecord(raw)) throw new Error(`${where}: expected a field object`);
  const allowed = new Set(["name", "type", "label", "required", "options", "defaultValue", "default"]);
  const extra = Object.keys(raw).find(key => !allowed.has(key));
  if (extra) throw new Error(`${where}: unknown property "${extra}"`);
  const name = raw.name;
  const type = raw.type;
  if (typeof name !== "string" || !FIELD_NAME.test(name)) throw new Error(`${where}: invalid field name "${String(name)}"`);
  if (typeof type !== "string" || !FIELD_TYPES.has(type as BoardFieldType)) {
    throw new Error(`${where}: unsupported field type "${String(type)}"`);
  }
  const label = typeof raw.label === "string" && raw.label.trim() ? raw.label.trim() : name;
  if (raw.label !== undefined && typeof raw.label !== "string") throw new Error(`${where}: label must be a string`);
  if (raw.required !== undefined && typeof raw.required !== "boolean") throw new Error(`${where}: required must be boolean`);
  let options: string[] | undefined;
  if (raw.options !== undefined) {
    if (!Array.isArray(raw.options) || raw.options.some(option => typeof option !== "string" || !option.trim())) {
      throw new Error(`${where}: options must be a list of non-empty strings`);
    }
    options = [...new Set(raw.options.map(option => option.trim()))];
  }
  if ((type === "select" || type === "multiselect") && (!options || options.length === 0)) {
    throw new Error(`${where}: ${type} requires options`);
  }
  if ((type === "text" || type === "textarea" || type === "boolean") && options) {
    throw new Error(`${where}: ${type} does not accept options`);
  }
  const field: BoardField = {
    name,
    type: type as BoardFieldType,
    label,
    ...(raw.required ? { required: true } : {}),
    ...(options ? { options } : {}),
  };
  const defaultValueRaw = raw.defaultValue !== undefined ? raw.defaultValue : raw.default;
  if (defaultValueRaw !== undefined) {
    field.defaultValue = normalizeFieldValue(field, defaultValueRaw, where);
  }
  return field;
}

function normalizeFieldValue(field: BoardField, value: unknown, where: string): string | boolean | string[] {
  if (field.type === "boolean") {
    if (typeof value !== "boolean") throw new Error(`${where}: default value must be boolean`);
    return value;
  }
  if (field.type === "multiselect") {
    const list = typeof value === "string"
      ? value.split(",").map(item => item.trim()).filter(Boolean)
      : value;
    if (!Array.isArray(list) || list.some(item => typeof item !== "string" || !field.options?.includes(item))) {
      throw new Error(`${where}: default value must select from options`);
    }
    return [...new Set(list)];
  }
  if (typeof value !== "string") throw new Error(`${where}: default value must be a string`);
  if (field.type === "select") {
    if (!field.options?.includes(value)) throw new Error(`${where}: default value must select from options`);
    return value;
  }
  return value;
}

export function validateFields(fields: unknown): BoardField[] {
  if (!Array.isArray(fields)) throw new Error("Board fields must be an array");
  const result: BoardField[] = [];
  const seen = new Set<string>();
  fields.forEach((raw, index) => {
    const field = normalizeField(raw, `fields[${index}]`);
    if (seen.has(field.name)) throw new Error(`Duplicate board field "${field.name}"`);
    seen.add(field.name);
    result.push(field);
  });
  return result;
}

function normalizeSpecDefault(field: BoardField, raw: string, where: string): string | boolean | string[] {
  if (field.type === "boolean") {
    const lower = raw.trim().toLowerCase();
    if (lower === "true") return true;
    if (lower === "false") return false;
    throw new Error(`${where}: default value must be boolean (true or false)`);
  }
  return normalizeFieldValue(field, raw, where);
}

export function parseFieldSpec(spec: string): BoardField {
  const text = spec.trim();
  if (!text) throw new Error("Empty --field specification");
  const first = text.indexOf(":");
  const second = first === -1 ? -1 : text.indexOf(":", first + 1);
  if (first <= 0 || second <= first + 1) {
    throw new Error(`Invalid --field "${spec}": expected name:type:label[:options][:required][:default=value]`);
  }
  const name = text.slice(0, first).trim();
  const type = text.slice(first + 1, second).trim();
  const rest = text.slice(second + 1);
  const tokens = rest.split(":");
  const label = tokens.shift() ?? "";
  if (!FIELD_NAME.test(name)) throw new Error(`Invalid --field name "${name}"`);
  if (!FIELD_TYPES.has(type as BoardFieldType)) {
    throw new Error(`Unsupported --field type "${type}" for "${name}" (use text, textarea, select, multiselect, boolean)`);
  }
  const field: BoardField = { name, type: type as BoardFieldType, label: label.trim() || name };
  const needsOptions = field.type === "select" || field.type === "multiselect";
  let optionsSeen = false;
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i].trim();
    if (!token) continue;
    const lower = token.toLowerCase();
    if (lower === "required" || lower === "req") {
      field.required = true;
      continue;
    }
    if (lower.startsWith("default=")) {
      // default= 值可包含冒号（URL、时间戳等），末尾的 :required/:req 仍作为必填修饰符。
      const remainder = [token.slice(token.indexOf("=") + 1), ...tokens.slice(i + 1)];
      while (remainder.length > 1 && /^(required|req)$/i.test(remainder[remainder.length - 1].trim())) {
        field.required = true;
        remainder.pop();
      }
      field.defaultValue = normalizeSpecDefault(field, remainder.join(":"), `--field ${name}`);
      break;
    }
    if (needsOptions && !optionsSeen) {
      const options = token.split(",").map(item => item.trim()).filter(Boolean);
      if (options.length === 0) throw new Error(`--field ${name}: expected options after label`);
      field.options = [...new Set(options)];
      optionsSeen = true;
      continue;
    }
    throw new Error(`Invalid --field token "${token}" for "${name}"`);
  }
  if (needsOptions && !field.options?.length) {
    throw new Error(`--field ${name}: ${field.type} requires options (name:type:label:opt1,opt2)`);
  }
  return field;
}

export function validateAnswers(fields: BoardField[], rawAnswers: unknown): Record<string, unknown> {
  if (!isRecord(rawAnswers)) throw new Error("Answers must be a JSON object");
  const byName = new Map(fields.map(field => [field.name, field]));
  for (const key of Object.keys(rawAnswers)) {
    if (!byName.has(key)) throw new Error(`Unknown answer field "${key}"`);
  }
  const normalized: Record<string, unknown> = {};
  for (const field of fields) {
    let value = rawAnswers[field.name];
    if (value === undefined && field.defaultValue !== undefined) value = field.defaultValue;
    const empty = value === undefined || value === null ||
      (typeof value === "string" && value.trim() === "") ||
      (Array.isArray(value) && value.length === 0);
    if (empty) {
      if (field.required) throw new Error(`Missing required field "${field.label}" (${field.name})`);
      if (value !== undefined && value !== null) normalized[field.name] = value;
      continue;
    }
    if (field.type === "boolean") {
      if (typeof value !== "boolean") throw new Error(`Field "${field.name}" expects a boolean`);
      normalized[field.name] = value;
    } else if (field.type === "text" || field.type === "textarea") {
      if (typeof value !== "string") throw new Error(`Field "${field.name}" expects a string`);
      normalized[field.name] = value;
    } else if (field.type === "select") {
      if (typeof value !== "string" || !field.options?.includes(value)) {
        throw new Error(`Field "${field.name}" expects one of: ${field.options?.join(", ")}`);
      }
      normalized[field.name] = value;
    } else {
      if (!Array.isArray(value) || value.some(item => typeof item !== "string" || !field.options?.includes(item))) {
        throw new Error(`Field "${field.name}" expects a list from: ${field.options?.join(", ")}`);
      }
      normalized[field.name] = [...new Set(value)];
    }
  }
  return normalized;
}

export function coerceAnswerValue(field: BoardField, raw: string): unknown {
  if (field.type === "boolean") {
    if (raw === "true") return true;
    if (raw === "false") return false;
    throw new Error(`Field "${field.name}" expects true or false`);
  }
  if (field.type === "multiselect") {
    return raw.trim() === "" ? [] : raw.split(",").map(item => item.trim()).filter(Boolean);
  }
  return raw;
}

export function answersFromPairs(fields: BoardField[], pairs: string[]): Record<string, unknown> {
  const byName = new Map(fields.map(field => [field.name, field]));
  const answers: Record<string, unknown> = {};
  for (const pair of pairs) {
    const index = pair.indexOf("=");
    if (index <= 0) throw new Error(`Invalid --answer "${pair}": expected field=value`);
    const name = pair.slice(0, index).trim();
    const raw = pair.slice(index + 1);
    const field = byName.get(name);
    if (!field) throw new Error(`Unknown answer field "${name}"`);
    answers[name] = coerceAnswerValue(field, raw);
  }
  return answers;
}

export function parseSpecFields(value: unknown): BoardField[] {
  if (value === undefined) return [];
  return validateFields(value);
}

export function canonicalizeFiles(files: unknown, cwd = process.cwd()): string[] {
  if (files === undefined) return [];
  if (!Array.isArray(files)) throw new Error("files must be an array of paths");
  const result: string[] = [];
  for (const item of files) {
    if (typeof item !== "string" || !item.trim() || item.includes("\0")) {
      throw new Error("file paths must be non-empty strings");
    }
    const abs = resolve(cwd, item);
    let real: string;
    try {
      real = realpathSync(abs);
    } catch {
      throw new Error(`File not found: ${item}`);
    }
    if (!statSync(real).isFile()) throw new Error(`Not a regular file: ${item}`);
    if (!result.includes(real)) result.push(real);
  }
  return result;
}
