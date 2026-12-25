import { readFileSync } from "node:fs";
import { parse, printParseErrorCode, type ParseError } from "jsonc-parser";

export function parseJsonc<T = unknown>(source: string, label = "<jsonc>"): T {
  const errors: ParseError[] = [];
  const parsed = parse(source, errors, {
    allowTrailingComma: true,
    disallowComments: false,
  }) as T;

  if (errors.length > 0) {
    const first = errors[0];
    const code = printParseErrorCode(first.error);
    throw new Error(`Failed to parse JSONC (${label}): ${code} at offset ${first.offset}`);
  }
  return parsed;
}

export function readJsoncFile<T = unknown>(filePath: string): T {
  const raw = readFileSync(filePath, "utf8");
  return parseJsonc<T>(raw, filePath);
}
