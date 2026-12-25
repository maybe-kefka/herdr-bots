export const TOOL_NAME_RE = /^[a-z0-9][a-z0-9_-]*$/;
export const TOOL_EXT_RE = /\.(?:ts|mts|mjs|js)$/;

export function isToolName(value: unknown): value is string {
  return typeof value === "string" && TOOL_NAME_RE.test(value);
}

export function isToolPathEntry(entry: string): boolean {
  return /[\\/]/.test(entry) || entry.startsWith(".") || TOOL_EXT_RE.test(entry);
}
